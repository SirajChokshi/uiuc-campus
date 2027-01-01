import * as THREE from 'three/webgpu';
import { gaitFor, type Clip } from './anims.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, PARENT, SPINE, Rig, clav, fing, foot, fore, hand, shin, thigh, toe, upper } from './rig.ts';

const { Vector3, Quaternion, Matrix4 } = THREE;
type V3 = THREE.Vector3; type Q = THREE.Quaternion;

export function classify(raw: string): number {
  const low = raw.toLowerCase();
  if (low.startsWith('sway_')) return -1;
  let n = low.replace(/^.*[:|]/, '').replace(/^mixamorig\d*/, '').replace(/^(def|bip0?1)[-_ .]?/, '').replace(/^j_bip_([clr])_/, '$1_');
  let s = -1;
  const side = (re: RegExp, v: number) => { if (s < 0 && re.test(n)) { s = v; n = n.replace(re, ''); } };
  side(/left|^l[_.\- ]|[_.\- ]l$/, 0); side(/right|^r[_.\- ]|[_.\- ]r$/, 1);
  n = n.replace(/[^a-z0-9]/g, '');
  if (/twist|roll|ik|end|nub|target|pole|anchor|helper|corrective/.test(n)) return -1;
  if (s < 0) {
    if (/^(hips?|pelvis)$/.test(n)) return HIPS;
    if (/^neck/.test(n)) return NECK;
    if (n === 'head') return HEAD;
    if (n === 'jaw') return JAW;
    if (/^(spine|chest|upperchest|torso|abdomen)/.test(n)) return SPINE;
    return -1;
  }
  if (/thumb/.test(n)) return -1;
  if (/(index|middle|ring|pinky|little|finger|fingers)/.test(n)) return fing(s);
  if (/clavicle|shoulder|collar/.test(n)) return clav(s);
  if (/^(fore|lower|low)arm|^elbow/.test(n)) return fore(s);
  if (/^(upper)?arm\d*$/.test(n)) return upper(s);
  if (/^(hand|wrist)$/.test(n)) return hand(s);
  if (/^(upleg|upperleg|thigh)/.test(n)) return thigh(s);
  if (/^(leg|lowerleg|calf|shin|knee)\d*$/.test(n)) return shin(s);
  if (/^(foot|ankle)$/.test(n)) return foot(s);
  if (/toe|ball/.test(n)) return toe(s);
  return -1;
}

const DOWN = new Vector3(0, -1, 0), FWD = new Vector3(0, 0, -1);
function basis(d: V3, h: V3) {
  const y = d.clone().normalize(), z = h.clone().addScaledVector(y, -h.dot(y)).normalize();
  return new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z);
}
const align = (d0: V3, h0: V3, d1: V3, h1: V3): Q => new Quaternion().setFromRotationMatrix(basis(d1, h1).multiply(basis(d0, h0).transpose()));

export class Humanoid {
  root: THREE.Object3D;
  bone: (THREE.Object3D | undefined)[] = new Array(NB);
  owner = new Map<THREE.Object3D, number>();
  restP: V3[] = []; restQ: Q[] = [];
  A: Q[] = [];
  fingers: THREE.Object3D[][] = [[], []];
  private spineTop?: { o: THREE.Object3D; q: Q };
  private inv = new Matrix4();
  private saved: { o: THREE.Object3D; p: V3; q: Q }[] = [];

  static read(root: THREE.Object3D) { const h = new Humanoid(root); return h.ok ? h : null; }
  constructor(root: THREE.Object3D) {
    this.root = root;
    root.updateMatrixWorld(true);
    this.inv.copy(root.matrixWorld).invert();
    const spine: THREE.Object3D[] = [];
    root.traverse((o) => {
      this.saved.push({ o, p: o.position.clone(), q: o.quaternion.clone() });
      if ((o as THREE.Mesh).isMesh) return;
      const c = classify(o.name), up = o.parent ? this.owner.get(o.parent) : undefined;
      if (c === SPINE) spine.push(o);
      else if (c >= 0) {
        const s = c === fing(1) ? 1 : 0;
        if (c === fing(s)) this.fingers[s].push(o);
        if (!this.bone[c] || (c === fing(s) && /middle|f_middle|finger3/.test(o.name.toLowerCase()) && !/middle|finger3/.test(this.bone[c]!.name.toLowerCase()))) this.bone[c] = o;
        this.owner.set(o, c);
      } else if (up !== undefined) this.owner.set(o, up);
    });
    if (spine.length) {
      const y0 = this.pos(spine[0]).y, y1 = this.bone[NECK] ? this.pos(this.bone[NECK]!).y : this.pos(spine[spine.length - 1]).y + 0.1;
      let ci = spine.length > 1 ? 1 : 0;
      for (let i = 2; i < spine.length; i++) if (Math.abs((this.pos(spine[i]).y - y0) / (y1 - y0) - 0.3) < Math.abs((this.pos(spine[ci]).y - y0) / (y1 - y0) - 0.3)) ci = i;
      if (spine.length > 1) this.spineTop = { o: spine[spine.length - 1], q: this.quat(spine[spine.length - 1]) };
      this.bone[SPINE] = spine[0]; this.bone[CHEST] = spine[ci];
      spine.forEach((o, i) => this.owner.set(o, i < ci ? SPINE : CHEST));
      root.traverse((o) => { if (classify(o.name) < 0 || (o as THREE.Mesh).isMesh) { const up = o.parent && this.owner.get(o.parent); if (up !== undefined && up !== null) this.owner.set(o, up); } });
    }
    if (!this.ok) return;
    for (let i = 0; i < NB; i++) {
      const o = this.bone[i] ?? this.bone[PARENT[i]]!;
      this.restP[i] = this.pos(o); this.restQ[i] = this.quat(o); this.A[i] = new Quaternion();
    }
    for (const s of [0, 1]) {
      const dir = (a: number, b: number) => this.restP[b].clone().sub(this.restP[a]).normalize();
      const du = dir(upper(s), fore(s)), df = dir(fore(s), hand(s));
      const f = (re: RegExp) => this.fingers[s].find((o) => re.test(o.name.toLowerCase()));
      const ix = f(/index/), pk = f(/pinky|little/);
      let thumb = ix && pk ? this.pos(ix).sub(this.pos(pk)) : FWD.clone();
      if (!ix || !pk) { const t = this.bone[hand(s)]!.children.find((o) => /thumb/i.test(o.name)); if (t) thumb = this.pos(t).sub(this.restP[hand(s)]); }
      const dh = this.bone[fing(s)] ? dir(hand(s), fing(s)) : df;
      const Au = new Quaternion().setFromUnitVectors(DOWN, du);
      const Af0 = new Quaternion().setFromUnitVectors(du, df).multiply(Au);
      const Af1 = align(DOWN, FWD, df, thumb);
      this.A[upper(s)] = Au; this.A[fore(s)] = Af0.slerp(Af1, 0.5);
      this.A[hand(s)] = align(DOWN, FWD, dh, thumb); this.A[fing(s)] = this.A[hand(s)].clone();
      this.A[thigh(s)].setFromUnitVectors(DOWN, dir(thigh(s), shin(s)));
      this.A[shin(s)].setFromUnitVectors(DOWN, dir(shin(s), foot(s)));
    }
  }
  get ok() { return [HIPS, SPINE, CHEST, HEAD, ...[0, 1].flatMap((s) => [upper(s), fore(s), hand(s), thigh(s), shin(s), foot(s)])].every((i) => this.bone[i]); }
  restore() { for (const { o, p, q } of this.saved) { o.position.copy(p); o.quaternion.copy(q); } this.root.updateMatrixWorld(true); }
  pos(o: THREE.Object3D, out = new Vector3()) { return out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(this.inv); }
  quat(o: THREE.Object3D, out = new Quaternion()) { tmp.multiplyMatrices(this.inv, o.matrixWorld).decompose(tv, out, ts); return out; }
  legLength() { return this.restP[thigh(0)].distanceTo(this.restP[shin(0)]) + this.restP[shin(0)].distanceTo(this.restP[foot(0)]); }

  ratio(r: Rig) { return (r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0))) / this.legLength(); }
  private delta(o: THREE.Object3D, rest: Q, out: Q): Q { return this.quat(o, out).multiply(tq.copy(rest).invert()); }

  chain(): THREE.Object3D[] {
    if (this.links) return this.links;
    const need = new Set<THREE.Object3D>();
    for (const b of [...this.bone, this.spineTop?.o]) for (let o = b ?? null; o && !need.has(o); o = o === this.root ? null : o.parent) need.add(o);
    return (this.links = this.saved.map((s) => s.o).filter((o) => need.has(o)));
  }
  private links: THREE.Object3D[] | null = null;
  node(name: string) {
    if (!this.named) {
      const m = (this.named = new Map<string, THREE.Object3D>());
      for (const { o } of this.saved) { if (!m.has(o.name)) m.set(o.name, o); if (!m.has(o.uuid)) m.set(o.uuid, o); }
    }
    return name === '' || name === '.' ? this.root : this.named.get(name);
  }
  private named: Map<string, THREE.Object3D> | null = null;

  toRig(r: Rig) {
    const links = this.chain();
    for (let i = 0; i < links.length; i++) {
      const o = links[i];
      if (o.matrixAutoUpdate) o.updateMatrix();
      if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); }
    }
    const k = this.ratio(r);
    const hips = mid(v0, this.pos(this.bone[thigh(0)]!, v1), this.pos(this.bone[thigh(1)]!, v2)).multiplyScalar(k);
    const hips0 = mid(v3, this.restP[thigh(0)], this.restP[thigh(1)]).multiplyScalar(k);
    const hipC = mid(v4, r.rest[thigh(0)], r.rest[thigh(1)]);
    this.delta(this.bone[HIPS]!, this.restQ[HIPS], r.local[HIPS]); r.root.set(0, 0, 0);
    r.fk1(HIPS); r.fk1(thigh(0)); r.fk1(thigh(1));
    r.root.copy(hips).sub(mid(v1, r.at[thigh(0)], r.at[thigh(1)])); r.fk1(HIPS);
    const carried = (i: number, w: Q): V3 => {
      const src = v5.copy(this.restP[i]).multiplyScalar(k).sub(hips0);
      return v6.copy(r.rest[i]).sub(hipC).sub(src).applyQuaternion(w).addScaledVector(this.pos(this.bone[i]!, v5), k);
    };
    const aim = (i: number, child: number, w: Q, target: V3) => {
      r.fk1(i);
      const now = v7.subVectors(r.rest[child], r.rest[i]).applyQuaternion(w).normalize(), to = target.sub(r.at[i]).normalize();
      w.premultiply(tq.setFromUnitVectors(now, to));
    };
    const chest = this.spineTop ? this.delta(this.spineTop.o, this.spineTop.q, qc) : this.delta(this.bone[CHEST]!, this.restQ[CHEST], qc);
    const far = this.bone[NECK] ? NECK : HEAD;
    for (let i = SPINE; i < NB; i++) {
      const o = this.bone[i];
      if (!o) { r.local[i].identity(); if (i === fing(0) || i === fing(1)) r.grip(i === fing(0) ? 0 : 1, 0.15); r.fk1(i); continue; }
      const w = i === CHEST ? chest : this.delta(o, this.restQ[i], qw);
      if (i === SPINE) aim(i, CHEST, w.slerp(chest, 0.4), carried(far, chest).sub(v7.subVectors(r.rest[far], r.rest[CHEST]).applyQuaternion(chest)));
      if (i === clav(0) || i === clav(1)) aim(i, i + 1, w, carried(i + 1, chest));
      if (i === fing(0) || i === fing(1)) {
        const s = i === fing(0) ? 0 : 1, rel = this.delta(this.bone[hand(s)]!, this.restQ[hand(s)], qh).invert().multiply(w);
        r.grip(s, Math.min(1, Math.max(0, (2 * Math.acos(Math.min(1, Math.abs(rel.w))) - 0.2) / 1.2)));
        r.fk1(i); continue;
      }
      w.multiply(this.A[i]);
      r.setWorld(i, w);
    }
  }
}
const tmp = new Matrix4(), tq = new Quaternion(), tv = new Vector3(), ts = new Vector3();
const [v0, v1, v2, v3, v4, v5, v6, v7] = Array.from({ length: 8 }, () => new Vector3());
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), qw = new Quaternion(), qh = new Quaternion();
const mid = (out: V3, a: V3, b: V3) => out.copy(a).add(b).multiplyScalar(0.5);

type Track = THREE.KeyframeTrack & { createInterpolant(result?: ArrayLike<number>): THREE.Interpolant };
type Raw = { _x: number; _y: number; _z: number; _w: number };
const ODD = /[\[\].:/]/;
const ENDS = { endingStart: THREE.ZeroCurvatureEnding, endingEnd: THREE.ZeroCurvatureEnding };

function sampler(h: Humanoid, clip: THREE.AnimationClip) {
  if (clip.blendMode !== THREE.NormalAnimationBlendMode) return null;
  const need = new Set(h.chain()), seen = new Set<unknown>(), to: (V3 | Q)[] = [], from: THREE.Interpolant[] = [];
  const turn: boolean[] = [];
  for (const t of clip.tracks as Track[]) {
    const dot = t.name.lastIndexOf('.'), key = t.name.slice(dot + 1), name = t.name.slice(0, dot);
    if (dot < 0 || (key !== 'position' && key !== 'quaternion' && key !== 'scale') || ODD.test(name)) return null;
    const o = h.node(name);
    if (!o) return null;
    if (!need.has(o)) continue;
    const target = o[key];
    if (seen.has(target) || t.getValueSize() !== (key === 'quaternion' ? 4 : 3)) return null;
    seen.add(target);
    const i = t.createInterpolant(new Float64Array(t.getValueSize()));
    i.settings = ENDS;
    to.push(target); from.push(i); turn.push(key === 'quaternion');
  }
  return (time: number) => {
    for (let j = 0; j < to.length; j++) {
      const v = from[j].evaluate(time) as ArrayLike<number>;
      if (turn[j]) {
        const q = to[j] as unknown as Raw;
        q._x = v[0]; q._y = v[1]; q._z = v[2]; q._w = v[3];
      } else (to[j] as V3).set(v[0], v[1], v[2]);
    }
  };
}

export interface ClipInfo { loop?: boolean; speed?: number }

export function retargetClip(h: Humanoid, clip: THREE.AnimationClip, name: string, info: ClipInfo, like: Clip | undefined, rig: Rig): Clip | null {
  if (!(clip.duration > 0.05)) return null;
  h.restore();
  let play = sampler(h, clip), mixer: THREE.AnimationMixer | null = null;
  if (!play) {
    const m = (mixer = new THREE.AnimationMixer(h.root)), act = m.clipAction(clip);
    act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
    play = (time) => { m.setTime(time); };
  }
  const n = Math.min(150, Math.max(8, Math.round(clip.duration * 30)));
  const W = NB * 4 + 3, data = new Float32Array((n + 1) * W), fy = new Float64Array(n + 1), fz = new Float64Array(n + 1);
  for (let f = 0; f <= n; f++) {
    play(Math.min((f / n) * clip.duration, clip.duration - 1e-4));
    h.toRig(rig); rig.fk1(thigh(0)); rig.fk1(shin(0)); rig.fk1(foot(0));
    let d = f * W, sum = 0;
    for (let i = 0; i < NB; i++, d += 4) {
      const q = rig.local[i] as unknown as Raw, x = q._x, y = q._y, z = q._z, w = q._w;
      data[d] = x; data[d + 1] = y; data[d + 2] = z; data[d + 3] = w;
      sum += x + y + z + w;
    }
    const p = rig.root;
    data[d] = p.x; data[d + 1] = p.y; data[d + 2] = p.z;
    if (!(Math.abs(sum + p.x + p.y + p.z) < 1e38)) for (let i = f * W; i < d + 3; i++) if (!Number.isFinite(data[i])) return null;
    fy[f] = rig.at[foot(0)].y; fz[f] = rig.at[foot(0)].z;
  }
  rig.fk();
  if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(h.root); }
  h.restore();
  const loop = info.loop ?? like?.loop ?? true;
  const o = NB * 4, dx = data[n * W + o] - data[o], dz = data[n * W + o + 2] - data[o + 2];
  if (Math.hypot(dx, dz) > 0.2 && loop) for (let f = 0; f <= n; f++) { data[f * W + o] -= (dx * f) / n; data[f * W + o + 2] -= (dz * f) / n; fz[f] -= (dz * f) / n; }

  let shift = 0, stride: number | undefined, speed: number | undefined;
  if (info.speed !== undefined || like?.stride) {
    const zs = fz.subarray(0, n), half = (Math.min(...zs) + Math.max(...zs)) / 2, lo = Math.min(...fy);
    let cross = 0;
    for (let f = 0, best = Infinity; f < n; f++) if (fz[f] <= half && fz[f + 1] > half && fy[f] < best) { best = fy[f]; cross = f; }
    let sp = info.speed;
    const seen: number[] = [];
    for (let f = 0; f < n; f++) if (fy[f] < lo + 0.03 && fz[f + 1] > fz[f]) seen.push(((fz[f + 1] - fz[f]) * n) / clip.duration);
    const paced = seen.length > 2 ? seen.sort((a, b) => a - b)[seen.length >> 1] : 0;
    if (!sp) sp = paced < 0.3 ? like?.speed ?? 1.4 : paced;
    else {
      sp *= h.ratio(rig);
      if (paced > 0.3 && Math.abs(paced / sp - 1) > 0.2) sp = paced;
    }
    speed = sp; stride = sp * clip.duration;
    shift = (((cross - Math.round((gaitFor(sp).duty / 2) * n)) % n) + n) % n;
  }
  return {
    name, dur: clip.duration, loop: stride ? true : loop, stride, speed, fade: like?.fade ?? 0.25, frames: Math.min(n, clip.duration > 3 ? 72 : 48),
    pose(r, t) {
      const xf = shift ? (t * n + shift) % n : Math.min(t * n, n);
      const i = Math.min(Math.floor(xf), n - 1), u = xf - i, a = i * W, b = a + W;
      for (let k = 0; k < NB; k++) r.local[k].slerpQuaternions(qa.fromArray(data, a + k * 4), qb.fromArray(data, b + k * 4), u);
      r.root.set(data[a + o] + (data[b + o] - data[a + o]) * u, data[a + o + 1] + (data[b + o + 1] - data[a + o + 1]) * u, data[a + o + 2] + (data[b + o + 2] - data[a + o + 2]) * u);
    },
  };
}
