
import { measureHang } from '../animdeform/hang.ts';
import * as THREE from 'three/webgpu';
import { inDefault, onDefault } from '../kit/apart.ts';
import { classify, type Humanoid } from '../retarget.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, fing, fore, hand, sx, type Rig } from '../rig.ts';
import { bindOwn } from '../climb/pose/own.ts';
import { layAhead } from '../climb/pose/folds/layout.ts';
import { FIRST } from '../climb/pose/slots.ts';
import { livingOf } from '../climb/face/living.ts';
import { addSway } from './hair.ts';
import { CHAINS, COUNT, EYE, FIST, LID_LOW, LINKS, MOUTH, SWAY, STRAIGHTEN, TAGS, THUMB, TWIST, clipJaw, digit, faceRange, slotOf, swayName, type FaceRange } from './joints.ts';
import { fitLids, holdBrows } from './lids.ts';
import { EYE as EYEBALL, fitEye, readSurface, triangles, type Read } from './surfaces.ts';
import { curled, solveThumb } from './thumb.ts';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
const sm = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;

export interface Digit {
  at: V3[];
  axis: V3[]; bend: number[];
  open: number[];
  gather: number;
}
export interface Hand {
  digits: Digit[];
  along: V3; across: V3; palm: V3;
  fan: V3;
  size: number;
  wrap: THREE.Quaternion[]; hold: THREE.Quaternion[];
}
export interface Chain {
  on: number;
  at: V3[];
  away: V3; most: number; inward: number;
  stiff: number;
  drag?: number;
}
export interface DetailRig {
  has: Uint8Array;
  pivot: Float32Array;
  hands: (Hand | null)[];
  chains: Chain[];
  range: FaceRange;
  gaze?: [number, number, number];
  lids?: { up: number[]; low: number[]; r: number[] };
  derived: { eyes: boolean; lids: boolean; twist: boolean; sway: boolean };
  freed: number[];
  driven: number;
  tag: number;
  living?: number;
  carry?: (m: number, i: number, v: THREE.Vector3) => THREE.Vector3;
}

let on = false;
export function enableDetail(yes = true) { on = yes; layAhead(yes); }

let made = 0;
type Key = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const rigs = new WeakMap<Key, DetailRig>();
export const rigOf = (g: THREE.BufferGeometry | undefined): DetailRig | null => { const a = g?.attributes.aDetail; return (a && rigs.get(a)) || null; };

export const jawShare = (face: unknown) => clipJaw(faceRange(face));

export class Weights {
  j: Int16Array; w: Float32Array;
  constructor(n: number) { this.j = new Int16Array(n * 4).fill(-1); this.w = new Float32Array(n * 4); }
  free(i: number) { return this.j[i * 4] < 0; }
  put(i: number, j: number, w: number) {
    if (w <= 1e-5) return;
    for (let c = i * 4; c < i * 4 + 4; c++) {
      if (this.j[c] === j) { this.w[c] += w; return; }
      if (this.j[c] < 0) { this.j[c] = j; this.w[c] = w; return; }
    }
  }
}
export interface Part extends Read { g: THREE.BufferGeometry; P: Float32Array; B: Float32Array; W: Float32Array; n: number; d: Weights }
export type Place = (k: number, p: V3) => void;

const ownerOf = (k: number) => (k < TWIST ? (k % 15 >= THUMB * 3 ? hand(k < 15 ? 0 : 1) : fing(k < 15 ? 0 : 1)) : k < MOUTH ? fore(k - TWIST) : k === MOUTH ? JAW : HEAD);

export function bindDetail(h: Humanoid, rig: Rig, M: THREE.Matrix4[], pieces: { geometry: THREE.BufferGeometry }[], face?: unknown, roles?: unknown) {
  if (!on || !pieces.length) return null;
  const skins: THREE.SkinnedMesh[] = [];
  h.root.traverse((o) => { const m = o as THREE.SkinnedMesh, A = m.geometry?.attributes; if (m.isSkinnedMesh && A.position && A.normal && A.skinIndex && A.skinWeight) skins.push(m); });
  if (pieces.length !== skins.length) return null;
  try { return bind(h, rig, M, skins, pieces, face, roles); } catch (err) {
    console.warn('characters: no detail rig', err);
    for (const p of pieces) { p.geometry.deleteAttribute('aDetail'); delete p.geometry.userData.bones; }
    return null;
  }
}

function bind(h: Humanoid, rig: Rig, M: THREE.Matrix4[], skins: THREE.SkinnedMesh[], pieces: { geometry: THREE.BufferGeometry }[], face?: unknown, roles?: unknown) {
  const parts: Part[] = pieces.map(({ geometry: g }, i) => {
    const A = g.attributes, n = A.position.count;
    if (skins[i].geometry.attributes.position.count !== n) throw new Error('vertices do not match');
    return { g, P: A.position.array as Float32Array, B: A.aBones.array as Float32Array, W: A.aWeights.array as Float32Array, n, d: new Weights(n),
      ...readSurface(g, skins[i].geometry, skins[i].material as THREE.Material, roles) };
  });
  const D: DetailRig = { has: new Uint8Array(COUNT), pivot: new Float32Array(COUNT * 3), hands: [null, null], chains: [], range: faceRange(face),
    derived: { eyes: false, lids: false, twist: false, sway: false }, freed: [], driven: 0, tag: (made = (made + 1) % TAGS) };
  for (const s of skins) D.living = Math.max(D.living ?? 0, livingOf(s.material as THREE.Material));
  const place = (o: THREE.Object3D) => h.pos(o).applyMatrix4(M[h.owner.get(o) ?? HIPS]);
  const piv = (k: number) => new V().fromArray(D.pivot, k * 3);
  const set: Place = (k, p) => { D.has[k] = 1; p.toArray(D.pivot, k * 3); };

  const slots = new Map<THREE.Object3D, number>(), own = new Map<number, THREE.Object3D>();
  h.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || !o.parent) return;
    const owner = h.owner.get(o), up = slots.get(o.parent), k = slotOf(o.name), sw = swayName(o.name);
    if (owner === undefined || slots.has(o)) return;
    if (k >= 0 && !own.has(k) && owner === ownerOf(k)) { slots.set(o, k); own.set(k, o); set(k, place(o)); return; }
    if (sw && sw[1] === 1 && up === undefined && D.chains.length < CHAINS && owner !== fing(0) && owner !== fing(1) && owner !== JAW) {
      const c = D.chains.length, links = [o];
      for (let l = 2; l <= LINKS; l++) { const next = links[l - 2].children.find((q) => q.name === `sway_${sw[0]}_0${l}`); if (!next) break; links.push(next); }
      links.forEach((q, l) => { slots.set(q, SWAY + c * LINKS + l); set(SWAY + c * LINKS + l, place(q)); });
      D.chains.push({ on: owner, at: links.map(place), away: new V(0, 0, 1), most: Math.min(0.45, 0.28 * (1 + 0.7 * (links.length - 1))), inward: 0.06, stiff: 1 });
      return;
    }
    if (up !== undefined && (classify(o.name) < 0 || (h.owner.get(o.parent) === owner && up < TWIST))) slots.set(o, up);
  });
  if (D.has[MOUTH]) for (const [o, b] of h.owner) if (b === JAW) slots.set(o, MOUTH);
  const dropSlots = (from: number, n: number) => {
    for (let k = from; k < from + n; k++) D.has[k] = 0;
    for (const [o, k] of slots) if (k >= from && k < from + n) slots.delete(o);
  };
  for (const s of [0, 1]) {
    const k0 = digit(s, 0, 0);
    let ok = !!h.bone[fing(s)] && h.fingers[s].every((o) => slots.has(o));
    for (let k = k0; k < k0 + 15; k++) if (!D.has[k]) ok = false;
    if (ok) for (let k = k0; k < k0 + 15; k++) if (k % 3 && piv(k).distanceTo(piv(k - 1)) < 0.003) ok = false;
    if (!ok) dropSlots(k0, 15);
  }

  const reach = new Float32Array(COUNT), tips = Array.from({ length: COUNT }, () => new V());
  parts.forEach((p, m) => {
    const skin = skins[m], list = skin.skeleton.bones.map((b) => slots.get(b) ?? -1);
    if (list.every((k) => k < 0)) return;
    const SI = skin.geometry.attributes.skinIndex, SW = skin.geometry.attributes.skinWeight;
    for (let i = 0; i < p.n; i++) {
      let total = -1;
      for (let c = 0; c < 4; c++) {
        const k = list[SI.getComponent(i, c)];
        if (k < 0) continue;
        const w = SW.getComponent(i, c);
        if (w <= 0) continue;
        if (total < 0) total = Math.max(0, SW.getX(i)) + Math.max(0, SW.getY(i)) + Math.max(0, SW.getZ(i)) + Math.max(0, SW.getW(i));
        p.d.put(i, k, w / total);
        if (w > total / 2 && (k >= SWAY || (k < TWIST && k % 3 === 2))) {
          const q = k * 3, r = Math.hypot(p.P[i * 3] - D.pivot[q], p.P[i * 3 + 1] - D.pivot[q + 1], p.P[i * 3 + 2] - D.pivot[q + 2]);
          if (r > reach[k]) { reach[k] = r; tips[k].fromArray(p.P, i * 3); }
        }
      }
    }
  });

  for (const s of [0, 1]) if (D.has[digit(s, 0, 0)]) {
    D.hands[s] = makeHand(s, rig.rest[hand(s)], (f, j) => piv(digit(s, f, j)), (f) => (reach[digit(s, f, 2)] ? tips[digit(s, f, 2)] : null));
    D.freed.push(fing(s));
  }
  if (D.has[MOUTH]) D.freed.push(JAW);

  const authoredSway = D.chains.length > 0;
  D.chains.forEach((c, i) => {
    const n = c.at.length, k = SWAY + i * LINKS + n - 1, last = c.at[n - 1];
    const prev = n > 1 ? last.clone().sub(c.at[n - 2]) : new V(0, -0.1, 0), to = reach[k] ? tips[k].clone().sub(last) : null;
    c.at.push(last.clone().add(to && to.length() > 0.02 ? (n > 1 ? prev.setLength(to.length()) : to) : prev));
    for (let l = 0; l < n; l++) if (c.at[l].distanceTo(c.at[l + 1]) < 0.005) c.at[l + 1].copy(c.at[l]).add(new V(0, -0.02, 0));
    const root = rig.rest[c.on], tip = c.at[n];
    c.away.set(tip.x - root.x, 0, tip.z - root.z);
    if (c.on > CHEST && c.on !== NECK && c.on !== HEAD) c.inward = c.most;
    else if (c.away.z > 0 && Math.abs(c.away.x) < c.away.z) c.away.x *= 0.3;
    if (c.away.lengthSq() < 1e-4) { c.away.set(0, 0, 1); c.inward = c.most * 0.5; }
    c.away.normalize();
  });

  if (parts.some((p) => p.g.userData.player)) holdBrows(D, parts);
  addEyes(D, parts, set);
  if (!D.has[TWIST] && !D.has[TWIST + 1]) addTwist(D, rig, parts, set);
  if (!authoredSway) addSway(D, rig, parts, set);
  measureHang(D.chains, parts);

  const carry = (m: number, i: number, v: V3) => {
    const skin = skins[m], G = skin.geometry.attributes, SI = G.skinIndex, SW = G.skinWeight;
    let x = 0, y = 0, z = 0, sum = 0;
    for (let c = 0; c < 4; c++) {
      const w = SW.getComponent(i, c);
      if (w <= 0) continue;
      const bone = skin.skeleton.bones[SI.getComponent(i, c)], e = M[h.owner.get(bone) ?? HIPS].elements, s = skin.matrixWorld.elements;
      const a = s[0] * v.x + s[4] * v.y + s[8] * v.z, b = s[1] * v.x + s[5] * v.y + s[9] * v.z, d = s[2] * v.x + s[6] * v.y + s[10] * v.z;
      x += w * (e[0] * a + e[4] * b + e[8] * d); y += w * (e[1] * a + e[5] * b + e[9] * d); z += w * (e[2] * a + e[6] * b + e[10] * d);
      sum += w;
    }
    return sum > 0 ? v.set(x / sum, y / sum, z / sum) : v;
  };
  bindOwn(D, rig, parts, skins, set, carry);
  const seen = new Uint8Array(COUNT), shared = new Uint8Array(NB);
  const out = parts.map((p) => {
    const a = new Float32Array(p.n * 4), { j, w } = p.d;
    for (let i = 0; i < p.n * 4; i += 4) {
      for (let c = i; c < i + 4; c++) if (p.W[c] > 0.05) shared[p.B[c]] = 1;
      a[i] = D.tag * 256;
      if (j[i] < 0) continue;
      for (let x = i + 1; x < i + 4; x++) for (let y = x; y > i && w[y] > w[y - 1]; y--) {
        const tw = w[y], tj = j[y]; w[y] = w[y - 1]; j[y] = j[y - 1]; w[y - 1] = tw; j[y - 1] = tj;
      }
      const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3], k = sum > 1 ? 1 / sum : 1;
      for (let c = i; c < i + 4; c++) if (j[c] >= 0 && w[c] * k > 0.001) { a[c] += j[c] * 2 + w[c] * k; if (w[c] > 0.05) seen[j[c]] = 1; }
    }
    return a;
  });
  let used = 0;
  for (let k = 0; k < FIRST; k++) used += seen[k];
  if (!used) return null;
  for (let b = 0; b < NB; b++) if (shared[b] && !D.freed.includes(b)) used++;
  D.driven = used;
  parts.forEach((p, i) => {
    const a = new THREE.BufferAttribute(out[i], 4);
    p.g.setAttribute('aDetail', a);
    p.g.userData.bones = used;
    rigs.set(a, D);
  });
  return D;
}

const angle = (a: V3, b: V3, axis: V3) => {
  const u = a.clone().addScaledVector(axis, -a.dot(axis)).normalize(), v = b.clone().addScaledVector(axis, -b.dot(axis)).normalize();
  return Math.atan2(new V().crossVectors(u, v).dot(axis), u.dot(v));
};

export function makeHand(s: number, wrist: V3, at: (f: number, j: number) => V3, tip: (f: number) => V3 | null): Hand {
  const idx = at(0, 0), mid = at(1, 0), pk = at(3, 0);
  const along = mid.clone().sub(wrist).normalize(), across = idx.clone().sub(pk);
  across.addScaledVector(along, -across.dot(along)).normalize();
  const palm = new V().crossVectors(along, across).normalize();
  if (palm.x * -sx(s) < 0) palm.negate();
  const fan = new V().crossVectors(along, across).normalize();
  const size = wrist.distanceTo(mid);
  const digits: Digit[] = [];
  for (let f = 0; f < 5; f++) {
    const p = [at(f, 0), at(f, 1), at(f, 2)], last = p[2].clone().sub(p[1]), L = last.length(), t = tip(f);
    last.normalize();
    p.push(p[2].clone().addScaledVector(last, t ? clamp(t.clone().sub(p[2]).dot(last) * 0.9, L * 0.6, L * 1.3) : L * 0.9));
    const seg = [0, 1, 2].map((j) => p[j + 1].clone().sub(p[j]).normalize());
    const hinge = new V().crossVectors(seg[0].clone().add(along).normalize(), palm).normalize();
    const axis = [hinge, hinge, hinge];
    const had = [0, 1, 2].map((j) => angle(j ? seg[j - 1] : along, seg[j], hinge));
    const bend = f === THUMB ? [0, 0, 0] : had.map((a, j) => clamp(FIST[j] - a, 0, 1.95));
    const open = had.map((a) => -clamp(a, 0, STRAIGHTEN));
    const gather = f === THUMB ? 0 : clamp(-angle(along, seg[0], fan) * 0.6, -0.2, 0.2);
    digits.push({ at: p, axis, bend, open, gather });
  }
  const H: Hand = { digits, along, across, palm, fan, size, wrap: [], hold: [] };
  H.wrap = solveThumb(H, curled(H, digits[0], 1), curled(H, digits[1], 1));
  H.hold = solveThumb(H, curled(H, digits[0], 0.65), curled(H, digits[1], 0.65));
  return H;
}

function addEyes(D: DetailRig, parts: Part[], set: Place) {
  onDefault(parts.filter((p) => p.kind === 'body').map((p) => p.g), () => findEyes(D, parts, set));
}
function findEyes(D: DetailRig, parts: Part[], set: Place) {
  for (let k = EYE; k < LID_LOW + 2; k++) if (D.has[k]) return;
  const bodies = parts.filter((p) => p.eyes);
  if (!bodies.length || bodies.some((p) => p.scan)) return;
  const box = [new THREE.Box3(), new THREE.Box3()], v = new V();
  for (const p of bodies) {
    const I = triangles(p.g), eye = (i: number) => (p.S[i] === EYEBALL ? 1 : 0), on = inDefault(p.g);
    for (let t = 0; t + 2 < I.length; t += 3) { const e = eye(I[t]) + eye(I[t + 1]) + eye(I[t + 2]); if (e === 1 || e === 2) return; }
    for (let i = 0; i < p.n; i++) if (eye(i) && on(i)) { v.fromArray(p.P, i * 3); box[v.x > 0 ? 1 : 0].expandByPoint(v); }
  }
  for (const b of box) { if (b.isEmpty()) return; b.getSize(v); if (v.y < v.x * 0.8 || v.z < v.x * 0.3) return; }
  const eyes = box.map(fitEye);
  D.derived.eyes = true;
  for (const s of [0, 1]) set(EYE + s, eyes[s].c);
  for (const p of parts) {
    if (!p.eyes && !p.shell) continue;
    for (let i = 0; i < p.n; i++) if ((p.shell || p.S[i] === EYEBALL) && p.d.free(i)) p.d.put(i, EYE + (p.P[i * 3] > 0 ? 1 : 0), 1);
  }
  fitLids(D, parts, eyes, set);
}

function addTwist(D: DetailRig, rig: Rig, parts: Part[], set: Place) {
  for (const s of [0, 1]) {
    const a = fore(s), y0 = rig.rest[a].y, len = y0 - rig.rest[hand(s)].y;
    let any = false;
    for (const p of parts) {
      if (p.kind !== 'body') continue;
      for (let i = 0; i < p.n; i++) for (let c = i * 4; c < i * 4 + 4 && p.W[c] > 0; c++) {
        if (p.B[c] !== a) continue;
        const k = sm((y0 - p.P[i * 3 + 1]) / len, 0.2, 0.95) * p.W[c];
        if (k > 0.01) { p.d.put(i, TWIST + s, k); any = true; }
        break;
      }
    }
    if (any) { set(TWIST + s, rig.rest[a]); D.derived.twist = true; }
  }
}
