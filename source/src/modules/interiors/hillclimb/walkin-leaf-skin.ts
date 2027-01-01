
import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../core/matrices.ts';
import type { Steps } from '../hero-pace.ts';
import { piece, type Attr, type Corner } from './walkin-leaf-cut.ts';
import type { Found } from './walkin-leaf-find.ts';
import { emptyBox, gather, localOf, normalOf, sourcesNear, triBox, worldOf, type Frame, type Source } from './walkin-leaf-near.ts';

export interface Declared { x: number; y?: number; z: number; width?: number; height?: number }
interface Box { s0: number; s1: number; y0: number; y1: number }
type Hung = Pick<Found, 'f' | 's0' | 's1' | 'y0' | 'y1' | 'a' | 'half' | 'kind' | 'leaves'>;

const DEEP = 0.6, ASIDE = 0.3, SIZE = 0.3, RISE = 1;
const BEHIND = 0.1, BEFORE = 0.14;
const FILL = 0.75, BODY = 0.5, GLAZED = 0.25, LIGHTS = 4;
const THICK = 0.04;
const C = 0.05;

const SKIP = /^emissive|interior|inside|lobby|decal|poster|sticker|neon|sign|halo|glow|foliage|plant|flower|ivy|shadow|caster|occluder|grime|film/i;
const GLASS = /glass|glaz|window/i, FRAMED = /frame|block|spandrel|sash|mullion|trim/i;
const MASONRY = /brick|concrete|stone|asphalt|sidewalk|paving|paver|granite|limestone|masonry|roof|grass|ground|terrain/i;

type Poly = number[][];
const polyOf = (p: ArrayLike<number>, i: number): Poly => [0, 1, 2].map((c) => [p[i * 9 + c * 3], p[i * 9 + c * 3 + 1], p[i * 9 + c * 3 + 2], +(c === 0), +(c === 1), +(c === 2)]);
function clip(P: Poly, ax: number, v: number, dir: number): Poly {
  const o: Poly = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], da = (A[ax] - v) * dir, db = (B[ax] - v) * dir;
    if (da >= 0) o.push(A);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); o.push(A.map((x, k) => x + (B[k] - x) * t)); }
  }
  return o.length >= 3 ? o : [];
}
const within = (P: Poly, b: Box) => { for (const [ax, v, d] of [[0, b.s0, 1], [0, b.s1, -1], [1, b.y0, 1], [1, b.y1, -1]]) { if (!P.length) break; P = clip(P, ax, v, d); } return P; };
function areaOf(P: Poly) { let s = 0; for (let i = 1; i + 1 < P.length; i++) s += (P[i][0] - P[0][0]) * (P[i + 1][1] - P[0][1]) - (P[i + 1][0] - P[0][0]) * (P[i][1] - P[0][1]); return Math.abs(s) / 2; }
function emit(P: Poly, t: number, out: Corner[]) { for (let i = 1; i + 1 < P.length; i++) for (const q of [P[0], P[i], P[i + 1]]) out.push({ t, w: [q[3], q[4], q[5]] }); }

const N = [0, 0, 0];
function facing(S: Source, i: number) {
  normalOf(S.p, i, N);
  const len = Math.hypot(N[0], N[1], N[2]);
  if (len < 1e-10 || Math.abs(N[2]) < 0.5 * len) return 0;
  return (N[2] < 0) !== S.flip ? 1 : -1;
}

class Depths {
  w: number; h: number; d: Float32Array; g: Uint8Array; b: Box;
  constructor(b: Box) { this.b = b; this.w = Math.max(1, Math.round((b.s1 - b.s0) / C)); this.h = Math.max(1, Math.round((b.y1 - b.y0) / C)); this.d = new Float32Array(this.w * this.h).fill(NaN); this.g = new Uint8Array(this.w * this.h); }
  paint(p: ArrayLike<number>, i: number, glass: boolean, a0 = -Infinity, a1 = Infinity) {
    const o = i * 9, x0 = p[o], y0 = p[o + 1], z0 = p[o + 2], ux = p[o + 3] - x0, uy = p[o + 4] - y0, uz = p[o + 5] - z0, vx = p[o + 6] - x0, vy = p[o + 7] - y0, vz = p[o + 8] - z0;
    const det = ux * vy - vx * uy, b = this.b, cw = (b.s1 - b.s0) / this.w, ch = (b.y1 - b.y0) / this.h;
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.max(0, Math.floor((Math.min(0, ux, vx) + x0 - b.s0) / cw)), i1 = Math.min(this.w - 1, Math.floor((Math.max(0, ux, vx) + x0 - b.s0) / cw));
    const j0 = Math.max(0, Math.floor((Math.min(0, uy, vy) + y0 - b.y0) / ch)), j1 = Math.min(this.h - 1, Math.floor((Math.max(0, uy, vy) + y0 - b.y0) / ch));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const x = b.s0 + (k + 0.5) * cw - x0, y = b.y0 + (j + 0.5) * ch - y0, u = (x * vy - vx * y) / det, v = (ux * y - x * uy) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const a = z0 + u * uz + v * vz, q = j * this.w + k;
      if (a < a0 || a > a1 || a <= this.d[q]) continue;
      this.d[q] = a; this.g[q] = +glass;
    }
  }
  median(q = 0.5) { const v = Array.from(this.d).filter((x) => x === x).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) * q)] : NaN; }
}

function lights(front: readonly { S: Source; i: number }[], box: Box, a0: number, a1: number) {
  let n = 0;
  for (const { S, i } of front) {
    if (!S.glass) continue;
    const p = S.p, o = i * 9, x = (p[o] + p[o + 3] + p[o + 6]) / 3, y = (p[o + 1] + p[o + 4] + p[o + 7]) / 3, a = p[o + 2];
    if (x > box.s0 && x < box.s1 && y > box.y0 && y < box.y1 && a >= a0 && a <= a1) n++;
  }
  return n / 2;
}

export function boxFor(F: Hung, D: Declared | null | undefined): (Box & { a: number; said: boolean }) | null {
  const own = { s0: F.s0, s1: F.s1, y0: Math.min(F.y0, 0), y1: F.y1, a: F.a, said: false };
  if (!D || D.y === undefined || !D.width || !D.height) return own;
  const [s, y, a] = localOf(F.f, D.x, D.y, D.z), w = F.s1 - F.s0, h = own.y1 - own.y0;
  if (Math.abs(s - (F.s0 + F.s1) / 2) > ASIDE || Math.abs(a - F.a) > DEEP || Math.abs(y - own.y0) > RISE) return null;
  if (Math.abs(D.width - w) > Math.max(SIZE, w * 0.2) || D.height < 1.7 || D.height > Math.max(4, h + 0.5)) return null;
  return { s0: s - D.width / 2, s1: s + D.width / 2, y0: y, y1: y + D.height, a, said: true };
}

export interface Bit { src: Source; leaf: number; cut: Corner[]; backs: Corner[] }
export interface Cut { box: Box;   face: number; back: number; leaves: { s0: number; s1: number; side: number }[]; bits: Bit[] }

export function* cutSkin(F: Hung, B: Box & { a: number; said: boolean }, srcs: readonly Source[], why: (s: string) => void = () => {}): Steps<Cut | null> {
  const no = (s: string) => { why(s); return null; };
  const w = B.s1 - B.s0, mid = (B.s0 + B.s1) / 2;
  const front: { S: Source; i: number }[] = [];
  const core = new Depths({ s0: mid - w * 0.35, s1: mid + w * 0.35, y0: B.y0 + 0.3, y1: B.y1 - 0.3 });
  for (const S of srcs) {
    for (let i = 0; i < S.tri.length; i++) {
      if (i % 2000 === 1999) yield;
      const v = facing(S, i);
      if (!v || (v < 0 && S.mat.side !== THREE.DoubleSide)) continue;
      front.push({ S, i }); core.paint(S.p, i, S.glass, B.a - DEEP, B.a + DEEP);
    }
    yield;
  }
  const face = core.median();
  if (!(face === face)) return no('nothing drawn');
  yield;
  const a0 = face - BEHIND, a1 = face + BEFORE;
  let box: Box = { s0: B.s0, s1: B.s1, y0: B.y0, y1: B.y1 };
  const around = new Depths({ s0: B.s0 - 0.5, s1: B.s1 + 0.5, y0: B.y0, y1: B.y1 + 0.5 });
  for (let n = 0; n < front.length; n++) { const { S, i } = front[n]; around.paint(S.p, i, S.glass, B.a - DEEP, B.a + DEEP + 0.4); if (n % 2000 === 1999) yield; }
  const at = (s: number, y: number) => around.d[Math.max(0, Math.min(around.h - 1, Math.floor((y - B.y0) / C))) * around.w + Math.max(0, Math.min(around.w - 1, Math.floor((s - around.b.s0) / C)))];
  const on = (s: number, y: number) => { const d = at(s, y); return d >= a0 && d <= a1; };
  const col = (s: number) => { let n = 0; for (let k = 0; k < 8; k++) if (on(s, B.y0 + 0.4 + k * 0.18)) n++; return n / 8; };
  const row = (y: number) => { let n = 0; for (let k = 0; k < 8; k++) if (on(mid + (k / 7 - 0.5) * w * 0.6, y)) n++; return n / 8; };
  const edge = (from: number, dir: number, f: (v: number) => number, most: number) => { let v = from; while (Math.abs(v - from) < most && f(v + dir * C / 2) > 0.5) v += dir * C / 2; return v; };
  if (!B.said) {
    const l = edge(mid, -1, col, w / 2 + 0.4), r = edge(mid, 1, col, w / 2 + 0.4), t = edge(B.y0 + 1.2, 1, row, B.y1 - B.y0);
    if (Math.abs(l - B.s0) > 0.25 || Math.abs(r - B.s1) > 0.25 || Math.abs(t - B.y1) > 0.4) return no('no recess');
    box = { s0: l, s1: r, y0: B.y0, y1: t };
  } else {
    const l = edge(mid, -1, col, w / 2), r = edge(mid, 1, col, w / 2);
    if (l - B.s0 > 0.04 && l - B.s0 < 0.25 && B.s1 - r > 0.04 && B.s1 - r < 0.25) box = { ...box, s0: l, s1: r };
  }
  yield;

  const G = new Depths(box);
  for (let n = 0; n < front.length; n++) { const { S, i } = front[n]; G.paint(S.p, i, S.glass, a0, a1); if (n % 2000 === 1999) yield; }
  let fill = 0, body = 0;
  for (let k = 0; k < G.d.length; k++) if (G.d[k] === G.d[k]) { fill++; if (!G.g[k]) body++; }
  if (fill < FILL * G.d.length) return no('gaps');
  if (body < BODY * G.d.length && (body < GLAZED * G.d.length || lights(front, box, a0, a1) < LIGHTS * F.leaves.length)) return no('glass');

  const k = (box.s1 - box.s0) / (F.s1 - F.s0), map = (s: number) => box.s0 + (s - F.s0) * k;
  const order = F.leaves.map((L, i) => ({ L, i })).sort((p, q) => p.L.s0 - q.L.s0);
  const leaves = F.leaves.map((L) => ({ s0: map(L.s0), s1: map(L.s1), side: L.side }));
  order.forEach(({ i }, n) => { if (!n) leaves[i].s0 = box.s0; else leaves[i].s0 = leaves[order[n - 1].i].s1; if (n === order.length - 1) leaves[i].s1 = box.s1; else leaves[i].s1 = (map(order[n].L.s1) + map(order[n + 1].L.s0)) / 2; });

  const bits: Bit[] = [], b = emptyBox(), whole = (box.s1 - box.s0) * (box.y1 - box.y0);
  let stone = 0, back = face;
  for (const S of srcs) {
    const mine = leaves.map((_, leaf): Bit => ({ src: S, leaf, cut: [], backs: [] }));
    const masonry = MASONRY.test(S.mat.name || S.mesh.name);
    for (let i = 0; i < S.tri.length; i++) {
      if (i % 1500 === 1499) yield;
      triBox(S.p, i, b);
      if (b[2] < a0 - 0.02 || b[5] > a1 || b[3] <= box.s0 || b[0] >= box.s1 || b[4] <= box.y0 || b[1] >= box.y1) continue;
      const v = facing(S, i), two = S.mat.side === THREE.DoubleSide;
      if (v < 0 && !two) continue;
      if (!v && (b[0] < box.s0 - 0.05 || b[3] > box.s1 + 0.05 || b[1] < box.y0 - 0.05 || b[4] > box.y1 + 0.1)) continue;
      const P = polyOf(S.p, i);
      for (let l = 0; l < leaves.length; l++) {
        const L = leaves[l];
        if (b[3] <= L.s0 || b[0] >= L.s1) continue;
        const Q = b[0] >= L.s0 && b[3] <= L.s1 && b[1] >= box.y0 && b[4] <= box.y1 ? P : within(P, { s0: L.s0, s1: L.s1, y0: box.y0, y1: box.y1 });
        if (!Q.length) continue;
        const A = areaOf(Q);
        if (v && A < 1e-7) continue;
        if (masonry) stone += A;
        if (v && !S.glass && A > 0.01) back = Math.min(back, b[2]);
        emit(Q, S.tri[i], mine[l].cut);
        if (v && !two) emit(Q, S.tri[i], mine[l].backs);
      }
    }
    for (const q of mine) if (q.cut.length) bits.push(q);
    yield;
  }
  if (stone > 0.5 * whole || !bits.length) return no('wall');
  return { box, face, back, leaves, bits };
}

function shape(q: Bit, f: Frame, plane: number): THREE.BufferGeometry {
  const g = piece(q.src.g, [], q.cut, [], q.backs);
  if (!q.backs.length) return g;
  let A = g.attributes.position as Attr;
  if (!(A.array instanceof Float32Array)) {
    const X = new Float32Array(A.count * 3);
    for (let i = 0; i < A.count; i++) { X[i * 3] = A.getX(i); X[i * 3 + 1] = A.getY(i); X[i * 3 + 2] = A.getZ(i); }
    g.setAttribute('position', (A = new THREE.BufferAttribute(X, 3)));
  }
  const M = q.src.mesh.matrixWorld, inv = M.clone().invert(), v = new THREE.Vector3();
  for (let i = q.cut.length; i < A.count; i++) {
    v.fromBufferAttribute(A, i).applyMatrix4(M);
    const [s, y, a] = localOf(f, v.x, v.y, v.z), p = worldOf(f, s, y, q.src.glass ? a : 2 * plane - a);
    v.set(p.x, p.y, p.z).applyMatrix4(inv); A.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

interface Part { m: THREE.Mesh; src: THREE.Mesh; leaf: number; rest: THREE.Matrix4 }
const T = new THREE.Matrix4(), R = new THREE.Matrix4();

function sceneOf(o: THREE.Object3D): THREE.Object3D | null {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { if (!n.visible) return null; if (!n.parent) return (n as THREE.Scene).isScene ? n : null; }
  return null;
}

export class Skin {
  readonly F: Hung; readonly C: Cut;
  private parts: Part[] = [];
  private on = false;
  private root = new THREE.Group();
  constructor(F: Hung, C: Cut) {
    this.F = F; this.C = C;
    this.root.name = 'walkin-skin'; this.root.userData.walkinShared = true;
  }
  static *make(F: Hung, C: Cut): Steps<Skin> {
    const K = new Skin(F, C);
    for (const q of C.bits) { K.add(q); yield; }
    return K;
  }
  private add(q: Bit) {
    const { F, C } = this;
    const src = q.src.mesh, m = new THREE.Mesh(shape(q, F.f, C.back - THICK / 2), src.material);
    m.name = `walkin-leaf:skin:${src.name}`;
    m.userData = { walkinLeaf: true, noOcclude: true };
    m.castShadow = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
    m.matrixAutoUpdate = false; m.raycast = () => {};
    this.parts.push({ m, src, leaf: q.leaf, rest: new THREE.Matrix4() }); this.root.add(m);
  }

  away: () => boolean = () => false;
  get live() { return this.parts.length > 0 && !this.away() && this.parts.every((p) => !!sceneOf(p.src)); }
  get meshes() { return this.parts.map((p) => p.m); }

  show(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (!on) { this.root.removeFromParent(); return; }
    for (const p of this.parts) {
      const s = p.src;
      s.updateWorldMatrix(true, false);
      p.rest.copy(s.matrixWorld);
      p.m.material = s.material; p.m.layers.mask = s.layers.mask;
    }
    sceneOf(this.parts[0].src)?.add(this.root);
  }

  move(l: number, side: number, turn: number, out: THREE.Matrix4) {
    const f = this.F.f, L = this.C.leaves[l], h = worldOf(f, L.side < 0 ? L.s0 : L.s1, 0, side > 0 ? this.C.face : this.C.back - THICK);
    const ux = -f.nz * -L.side, uz = f.nx * -L.side, dir = Math.sign(uz * f.nx - ux * f.nz) * side;
    return out.makeTranslation(h.x, 0, h.z).multiply(T.makeRotationY(dir * turn)).multiply(R.makeTranslation(-h.x, 0, -h.z));
  }

  pose(side: number, turns: readonly number[], k: number, M: THREE.Matrix4) {
    if (!this.on) return;
    for (let l = 0; l < this.C.leaves.length; l++) {
      this.move(l, side, turns[l] * k, M);
      for (const p of this.parts) {
        if (p.leaf !== l) continue;
        if (p.m.material !== p.src.material) p.m.material = p.src.material;
        p.m.matrix.multiplyMatrices(M, p.rest);
        p.m.matrixWorldNeedsUpdate = true; wakeMatrix(p.m);
      }
    }
  }

  dispose() { this.show(false); for (const p of this.parts) p.m.geometry.dispose(); this.parts = []; }
}

export function* skinOf(F: Hung, roots: readonly THREE.Object3D[], D: Declared | null | undefined, why: (s: string) => void = () => {}): Steps<Skin | null> {
  if (F.kind !== 'swing' || !roots.length) { why(F.kind !== 'swing' ? 'slides' : 'no model'); return null; }
  const B = boxFor(F, D);
  if (!B) { why('apart'); return null; }
  const r = { c: (B.s0 + B.s1) / 2, s: (B.s1 - B.s0) / 2 + 0.5, y0: B.y0, y1: B.y1 + 0.5, a0: B.a - DEEP, a1: B.a + DEEP + 0.4 };
  const all: Source[] = [];
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    for (const S of sourcesNear(root, F.f, r, '', new Set())) {
      const mat = S.mat as unknown as THREE.MeshPhysicalNodeMaterial, name = mat.name || S.mesh.name;
      if (!S.mesh.visible || mat.alphaTest > 0 || mat.alphaHash) continue;
      const clear = !!(mat.transparent || mat.transmission > 0 || mat.transmissionNode);
      if (clear ? !GLASS.test(name) : SKIP.test(name)) continue;
      S.glass = clear || (GLASS.test(name) && !FRAMED.test(name));
      all.push(S);
    }
  }
  const srcs = yield* gather(all, F.f, r);
  const cut = yield* cutSkin(F, B, srcs, why);
  return cut ? yield* Skin.make(F, cut) : null;
}
