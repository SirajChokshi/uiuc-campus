
import * as THREE from 'three/webgpu';
import { FINGER, type ArmAsset } from '../arms/asset.ts';
import { POSE, makeHold, mixFinger, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import type { Arms } from '../types.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const FAN = [0.05, 0.01, -0.02, -0.05], TIGHT = [0.05, 0.08, 0.1, 0.12];
const MCP = 1.2, PIP = 1.2;
const THUMB = 3.6;

class Lie {
  at = V();
  tan = V(); out = V(); back = V();
  hub = V();
  R = 0.18; tube = 0.017;
}

const X = V(), Y = V();
function lay(L: Lie, wrap: number, slant: number) {
  const dip = slant * 0.1;
  L.tan.set(-Math.cos(slant), -Math.sin(dip) * Math.cos(slant), -Math.sin(slant)).normalize();
  X.set(0, 0, -1).addScaledVector(L.tan, L.tan.z).normalize();
  Y.crossVectors(X, L.tan);
  L.out.copy(Y).multiplyScalar(Math.cos(wrap)).addScaledVector(X, -Math.sin(wrap));
  L.back.copy(X).multiplyScalar(-Math.cos(wrap)).addScaledVector(Y, -Math.sin(wrap));
  L.hub.copy(L.at).addScaledVector(L.out, -L.R);
  return L;
}

const d0 = V();
function toRim(L: Lie, p: THREE.Vector3) {
  d0.subVectors(p, L.hub);
  const h = d0.dot(L.back);
  return Math.hypot(Math.sqrt(Math.max(d0.lengthSq() - h * h, 0)) - L.R, h);
}
function rimAt(L: Lie, s: number, o: THREE.Vector3, out: THREE.Vector3) {
  const a = s / L.R;
  out.copy(L.out).multiplyScalar(Math.cos(a)).addScaledVector(L.tan, Math.sin(a));
  return o.copy(L.hub).addScaledVector(out, L.R);
}

class Bones {
  rest: THREE.Vector3[];
  seg: THREE.Vector3[] = [];
  len = new Float32Array(15);
  thick = new Float32Array(15);
  size: number;
  loose: Float32Array; hands: Hands;
  constructor(a: ArmAsset, H: Hands) {
    this.rest = a.rest; this.hands = H;
    this.size = -a.rest[FINGER + 3].z / 0.087;
    const gap = Math.abs(a.rest[FINGER + 9].x - a.rest[FINGER].x) / 3;
    const sum = new Float32Array(15), cnt = new Float32Array(15), v = V();
    for (let j = 0; j < 15; j++) {
      const b = FINGER + j, s = (j % 3 < 2 ? a.rest[b + 1] : a.tips[(j - 2) / 3]).clone().sub(a.rest[b]);
      this.seg.push(s); this.len[j] = s.length();
    }
    for (let i = 0; i < a.pos.length / 3; i++) {
      let b = 0, w = 0;
      for (let c = 0; c < 4; c++) if (a.weights[i * 4 + c] > w) { w = a.weights[i * 4 + c]; b = a.bones[i * 4 + c]; }
      const j = b - FINGER;
      if (j < 0 || w < 0.7) continue;
      v.fromArray(a.pos, i * 3).sub(a.rest[b]);
      const t = v.dot(this.seg[j]) / (this.len[j] * this.len[j]);
      if (t < 0.25 || t > 0.75) continue;
      sum[j] += v.addScaledVector(this.seg[j], -t).length(); cnt[j]++;
    }
    for (let j = 0; j < 15; j++) {
      const guess = gap * [0.52, 0.45, 0.36][j % 3];
      this.thick[j] = cnt[j] > 8 ? clamp(sum[j] / cnt[j], guess * 0.75, guess * 1.3) : guess;
    }
    this.loose = H.pose(shapeIndex('relaxed'), 0, new Float32Array(POSE));
  }
}

const J = [V(), V(), V(), V()], W = [Q(), Q(), Q()], lq = [Q(), Q(), Q()], hinge = [V(), V(), V()];
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), YAX = new THREE.Vector3(0, 1, 0);

function chain(B: Bones, d: number) {
  J[0].copy(B.rest[FINGER + d * 3]);
  for (let k = 0; k < 3; k++) {
    if (k) W[k].multiplyQuaternions(W[k - 1], lq[k]); else W[k].copy(lq[0]);
    J[k + 1].copy(B.seg[d * 3 + k]).applyQuaternion(W[k]).add(J[k]);
  }
}
function store(p: Float32Array, d: number) { for (let k = 0; k < 3; k++) lq[k].toArray(p, (d * 3 + k) * 4); }

function room(B: Bones, L: Lie, d: number, k: number, from = 0.3) {
  const r = L.tube + B.thick[d * 3 + k] * 0.85;
  let least = 1;
  for (let i = 0; i <= 4; i++) {
    const t = from + ((k === 2 ? 0.75 : 1) - from) * (i / 4);
    least = Math.min(least, toRim(L, t1.lerpVectors(J[k], J[k + 1], t)) - r);
  }
  return least;
}

const ang = [0, 0, 0];
function setFinger(fan: number) {
  for (let k = 0; k < 3; k++) lq[k].setFromAxisAngle(hinge[k], ang[k]);
  lq[0].premultiply(q1.setFromAxisAngle(YAX, fan));
}

const fans = [0, 0, 0, 0], most = [1.55, 1.8, 1.3];
function prep(B: Bones, L: Lie, d: number) {
  const own = B.seg[d * 3], across = Math.atan2(-L.tan.z, -L.tan.x);
  fans[d] = clamp(across * 0.7, -0.35, 0.35) - Math.atan2(-own.x, -own.z) * 0.8 + FAN[d];
  for (let k = 0; k < 3; k++) hinge[k].crossVectors(YAX, B.seg[d * 3 + k]).normalize();
}
function cost(B: Bones, L: Lie, d: number) {
  setFinger(fans[d]); chain(B, d);
  let c = 0;
  for (let k = 0; k < 3; k++) {
    const r = room(B, L, d, k, k ? 0.2 : 0.5);
    c += r < 0 ? r * r * 20 : r * r * (k ? 2 : 0.5);
    const tip = toRim(L, t1.lerpVectors(J[k], J[k + 1], k === 2 ? 0.7 : 1)) - L.tube - B.thick[d * 3 + k] * 0.85;
    c += tip * tip * (k ? 1.5 : 0.4);
  }
  return c;
}
const shared = [0, 0];
function curl(m: number, n: number, d: number) { ang[0] = m + 0.1 * (d - 1.5) + (d ? 0 : 0.45); ang[1] = n; ang[2] = n * 0.65; }
function seat(B: Bones, L: Lie) {
  const z0 = L.at.z, y0 = L.at.y;
  let best = Infinity, bi = 0, bj = 0, bm = 0, bn = 0;
  const probe = (i: number, j: number, m: number, n: number) => {
    L.at.z = z0 + i * 0.004 * B.size; L.at.y = y0 - j * 0.003 * B.size;
    L.hub.copy(L.at).addScaledVector(L.out, -L.R);
    let c = (m * m + n * n) * 0.0144 * 8e-4 + j * j * 8e-6 + i * i * 4e-6;
    for (let d = 0; d < 4 && c < best; d++) { prep(B, L, d); curl(MCP + m * 0.12, PIP + n * 0.12, d); c += cost(B, L, d); }
    if (c < best) { best = c; bi = i; bj = j; bm = m; bn = n; return true; }
    return false;
  };
  probe(0, 0, 0, 0);
  for (const st of [2, 1]) for (let it = 0; it < 6; it++) {
    let moved = false;
    for (const g of [st, -st]) {
      if (Math.abs(bi + g) <= 2 && probe(bi + g, bj, bm, bn)) moved = true;
      if (bj + g >= -1 && bj + g <= 2 && probe(bi, bj + g, bm, bn)) moved = true;
      if (Math.abs(bm + g) <= 2 && probe(bi, bj, bm + g, bn)) moved = true;
      if (Math.abs(bn + g) <= 2 && probe(bi, bj, bm, bn + g)) moved = true;
    }
    if (!moved) break;
  }
  L.at.z = z0 + bi * 0.004 * B.size; L.at.y = y0 - bj * 0.003 * B.size;
  L.hub.copy(L.at).addScaledVector(L.out, -L.R);
  shared[0] = MCP + bm * 0.12; shared[1] = PIP + bn * 0.12;
}
function closeFingers(B: Bones, L: Lie, p: Float32Array) {
  for (let d = 0; d < 4; d++) {
    prep(B, L, d); curl(shared[0], shared[1], d);
    const s0 = ang[0], s1 = ang[1];
    const own = () => { const e0 = ang[0] - s0, e1 = ang[1] - s1, e2 = ang[2] - ang[1] * 0.65; return cost(B, L, d) + (e0 * e0 + e1 * e1) * 5e-4 + e2 * e2 * 1e-4; };
    let c0 = own();
    for (let step = 0.12; step > 0.02; step *= 0.5) for (let it = 0; it < 5; it++) {
      let moved = false;
      for (let k = 0; k < 3; k++) for (const sg of [1, -1]) {
        const was = ang[k];
        ang[k] = clamp(was + sg * step, 0.2, most[k]);
        const c = own();
        if (c < c0) { c0 = c; moved = true; break; }
        ang[k] = was;
      }
      if (!moved) break;
    }
    ang[1] += TIGHT[d]; ang[2] += TIGHT[d] * 0.6;
    setFinger(fans[d]); store(p, d);
  }
}

const c0 = V(), o0 = V(), n0 = V(), T1 = V(), T2 = V(), T3 = V(), segs = [V(), V(), V()];
function onRim(L: Lie, s: number, a: number, r: number, o: THREE.Vector3) {
  rimAt(L, s, c0, o0);
  n0.copy(o0).multiplyScalar(Math.cos(a)).addScaledVector(L.back, Math.sin(a));
  return o.copy(c0).addScaledVector(n0, L.tube + r);
}

const fa = new THREE.Matrix4(), fb = new THREE.Matrix4(), fx = V(), fy = V(), fz = V(), NAIL = new THREE.Vector3(-0.87, 0.38, 0.32).normalize(), nail = V();
function basis(z: THREE.Vector3, y: THREE.Vector3, m: THREE.Matrix4) {
  fz.copy(z).normalize(); fy.copy(y).addScaledVector(fz, -y.dot(fz)).normalize(); fx.crossVectors(fy, fz);
  return m.makeBasis(fx, fy, fz);
}
function align(a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, o: THREE.Quaternion) {
  basis(a0, b0, fa).transpose(); basis(a1, b1, fb);
  return o.setFromRotationMatrix(fb.multiply(fa));
}

const C1 = V(), C2 = V();
function onto(L: Lie, p: THREE.Vector3, r: number, pull: number) {
  C1.subVectors(p, L.hub); C1.addScaledVector(L.back, -C1.dot(L.back)).setLength(L.R).add(L.hub);
  C2.subVectors(p, C1); const d = C2.length(), want = L.tube + r;
  if (d < want || pull > 0) p.copy(C1).addScaledVector(C2, (d < want ? want : d + (want - d) * pull) / (d || 1));
  return p;
}

function restThumb(B: Bones, L: Lie, p: Float32Array, lift = 0) {
  const root = B.rest[FINGER + 12], l0 = B.len[12], l1 = B.len[13], l2 = B.len[14], all = l0 + l1 + l2;
  const r0 = B.thick[12] * 1.0, r1 = B.thick[13] * 1.0 + lift, r2 = B.thick[14] * 1.2 + lift;
  const reach = all * 0.85;
  let s = t1.subVectors(root, L.at).dot(L.tan) + all * 1.3;
  for (let i = 0; i < 100; i++, s -= 0.002) { onRim(L, s, THUMB, r2, T3); if (T3.distanceTo(root) < reach) break; }
  nail.copy(n0);
  onRim(L, s - l2 * 0.85, THUMB - 1.0, r1, T2);
  onRim(L, s - (l2 + l1) * 0.85, THUMB - 1.6, r0, T1);
  T1.lerp(t1.lerpVectors(root, T2, 0.5), 0.15);
  for (let i = 0; i < 20; i++) {
    T2.sub(T3).setLength(l2).add(T3); onto(L, T2, r1, 0.3);
    T1.sub(T2).setLength(l1).add(T2);
    T1.sub(root).setLength(l0).add(root); onto(L, T1, r0 * 0.9, 0);
    T2.sub(T1).setLength(l1).add(T1); onto(L, T2, r1, 0); T2.sub(T1).setLength(l1).add(T1);
    T3.sub(T2).setLength(l2).add(T2); onto(L, T3, r2, 0.5); T3.sub(T2).setLength(l2).add(T2);
  }
  segs[0].subVectors(T1, root).normalize(); segs[1].subVectors(T2, T1).normalize(); segs[2].subVectors(T3, T2).normalize();
  nail.addScaledVector(L.back, 0.6).normalize();
  align(B.seg[14], NAIL, segs[2], nail, W[2]);
  t1.copy(NAIL).applyQuaternion(W[2]);
  align(B.seg[13], NAIL, segs[1], t1, W[1]);
  align(B.seg[12], NAIL, segs[0], t1, W[0]);
  q2.setFromUnitVectors(t2.copy(B.seg[12]).normalize(), segs[0]);
  W[0].slerp(q2, 0.6);
  lq[0].copy(W[0]);
  lq[1].copy(W[0]).invert().multiply(W[1]);
  lq[2].copy(W[1]).invert().multiply(W[2]);
  store(p, 4);
}

export class Grip {
  lie = new Lie();
  q = Q();
  shut = new Float32Array(POSE);
  ease = new Float32Array(POSE);
  open = new Float32Array(POSE);
}

export const WRAP0 = -1.05, WRAP1 = -0.45, SLANT0 = 0.4, SLANT1 = 0.65;
const STEPS = 3;
export const BAR0 = 0.4, BAR1 = 0.65;
const STRAIGHT = 5;

function fit(B: Bones, slant: number, R: number, tube: number) {
  const G = new Grip(), L = G.lie;
  L.R = R; L.tube = tube;
  L.at.copy(B.hands.hold(shapeIndex('grip'), tube, makeHold()).at);
  L.at.x -= 0.01 * B.size; L.at.z += 0.006 * B.size;
  lay(L, -0.7, slant);
  seat(B, L);
  closeFingers(B, L, G.shut);
  restThumb(B, L, G.shut);
  G.shut[60] = 0; G.shut[61] = 1;
  mixPose(G.ease, G.shut, B.loose, 0.35);
  mixPose(G.open, G.shut, B.loose, 0.7);
  restThumb(B, L, G.ease, 0.006);
  restThumb(B, L, G.open, 0.012);
  mixFinger(G.open, B.loose, 4, 0.15);
  G.open[61] = 0.5;
  return G;
}

const m4 = new THREE.Matrix4();
export class Grips {
  list: Grip[] = [];
  private from: number; private to: number;
  constructor(B: Bones, R: number, tube: number, from = SLANT0, to = SLANT1) {
    this.from = from; this.to = to;
    for (let j = 0; j < STEPS; j++) this.list.push(fit(B, from + ((to - from) * j) / (STEPS - 1), R, tube));
  }
  at(wrap: number, slant: number, o: Grip) {
    const sl = clamp(slant, this.from, this.to), y = ((sl - this.from) / (this.to - this.from)) * (STEPS - 1), j = Math.min(STEPS - 2, Math.floor(y)), k = y - j;
    const A = this.list[j], B = this.list[j + 1], L = o.lie;
    L.at.lerpVectors(A.lie.at, B.lie.at, k); L.R = A.lie.R; L.tube = A.lie.tube;
    lay(L, wrap, sl);
    o.q.setFromRotationMatrix(m4.makeBasis(L.out, L.tan, L.back).transpose());
    mixPose(o.shut, A.shut, B.shut, k); mixPose(o.ease, A.ease, B.ease, k); mixPose(o.open, A.open, B.open, k);
    return o;
  }
}

class Fingers {
  grip = new Grip();
  pose = new Float32Array(POSE);
  set(open: number, ease: ArrayLike<number>) {
    const G = this.grip;
    this.pose.set(G.shut);
    for (let d = 0; d < 5; d++) if (ease[d] > 0.005) mixFinger(this.pose, G.ease, d, Math.min(1, ease[d]));
    if (open > 0.005) mixPose(this.pose, this.pose, G.open, Math.min(1, open));
    return this;
  }
}

export class Handset {
  fingers = [new Fingers(), new Fingers()];
  private bones: Bones;
  private made = new Map<number, Grips>();
  private last: Grips | null = null; private key = -1;
  constructor(a: ArmAsset, H: Hands) { this.bones = new Bones(a, H); }
  fit(R: number, tube: number) { return this.holds(Math.round(R * 50) / 50, tube, SLANT0, SLANT1); }
  bar(tube: number) { return this.holds(STRAIGHT, tube, BAR0, BAR1); }
  private holds(R: number, tube: number, from: number, to: number) {
    const t = Math.round(tube * 500), key = Math.round(R * 50) * 100 + t;
    if (key === this.key && this.last) return this.last;
    let g = this.made.get(key);
    if (!g) { if (this.made.size > 12) this.made.clear(); this.made.set(key, (g = new Grips(this.bones, R, t / 500, from, to))); }
    this.key = key;
    return (this.last = g);
  }
}

const sets = new WeakMap<Arms, Handset>();
export function handset(arms: Arms): Handset | null {
  let S = sets.get(arms);
  if (S) return S;
  if (!arms.skeleton) return null;
  sets.set(arms, (S = new Handset(arms.skeleton.asset, arms.skeleton.hands)));
  return S;
}
