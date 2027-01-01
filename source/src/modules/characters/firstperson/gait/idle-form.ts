
import * as THREE from 'three/webgpu';
import { FINGER, type ArmAsset } from '../arms/asset.ts';
import { POSE, shapeIndex, type Hands } from '../arms/hand.ts';
import { linked } from '../arms/link.ts';
import { Profile } from '../arms/profile.ts';
import type { Shape } from '../api.ts';
import type { Arms } from '../types.ts';
import { clamp } from './kit.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const GATHER = [-0.05, 0, 0.07, 0.14];
const YAX = new THREE.Vector3(0, 1, 0);

const NX = 17, NZ = 19;
const DIGIT = [0.52, 0.44, 0.38], THUMB = [0.7, 0.52, 0.46];
const NS = 16;

export class Form {
  readonly hands: Hands;
  readonly rest: THREE.Vector3[];
  readonly seg: THREE.Vector3[] = [];
  readonly len = new Float32Array(15);
  readonly thick = new Float32Array(15);
  readonly hinge: THREE.Vector3[] = [];
  readonly even = new Float32Array(4);
  readonly size: number;
  readonly knuckle: number; readonly reach: number;
  readonly mid: number; readonly half: number;
  under = -0.016; over = 0.013;
  readonly fore: number; readonly upper: number;

  private x0 = 0; private z0 = 0; private dx = 1; private dz = 1;
  private lo = new Float32Array(NX * NZ); private hi = new Float32Array(NX * NZ); private lat = new Float32Array(NX * NZ);
  readonly palmPts: THREE.Vector3[] = []; readonly backPts: THREE.Vector3[] = [];
  readonly rx = new Float32Array(NS); readonly ry = new Float32Array(NS);
  private bare: Profile;
  private cloth: THREE.BufferGeometry | null | undefined = undefined;
  cuff = 9;

  constructor(a: ArmAsset, H: Hands, upper: number, fore: number, profile?: Profile) {
    this.hands = H; this.rest = a.rest; this.upper = upper; this.fore = fore;
    this.bare = profile ?? new Profile(a);
    const R = a.rest, k = R[FINGER + 3];
    this.knuckle = -k.z; this.reach = -a.tips[1].z; this.size = this.reach / 0.17;
    this.mid = (R[FINGER].x + R[FINGER + 9].x) / 2; this.half = (R[FINGER + 9].x - R[FINGER].x) / 2 + 0.01 * this.size;
    for (let j = 0; j < 15; j++) {
      const b = FINGER + j, s = (j % 3 < 2 ? R[b + 1] : a.tips[(j - 2) / 3]).clone().sub(R[b]);
      this.seg.push(s); this.len[j] = s.length();
      this.hinge.push(V().crossVectors(YAX, s).normalize());
    }
    for (let d = 0; d < 4; d++) { const s = this.seg[d * 3]; this.even[d] = -Math.atan2(-s.x, -s.z); }
    this.measure(a);
    this.cover(null);
  }

  private measure(a: ArmAsset) {
    const n = a.pos.length / 3, P = a.pos, S = this.size, v = V();
    const lead = new Int8Array(n), own = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let b = 0;
      for (let c = 1; c < 4; c++) if (a.weights[i * 4 + c] > a.weights[i * 4 + b]) b = c;
      lead[i] = a.bones[i * 4 + b]; own[i] = a.weights[i * 4 + b];
    }
    const gap = (this.rest[FINGER + 9].x - this.rest[FINGER].x) / 3;
    const sum = new Float32Array(15), num = new Float32Array(15);
    for (let i = 0; i < n; i++) {
      const j = lead[i] - FINGER;
      if (j < 0 || own[i] < 0.6) continue;
      v.fromArray(P, i * 3).sub(this.rest[FINGER + j]);
      const t = v.dot(this.seg[j]) / (this.len[j] * this.len[j]);
      if (t < 0.3 || t > 0.75) continue;
      sum[j] += v.addScaledVector(this.seg[j], -t).length(); num[j]++;
    }
    for (let j = 0; j < 15; j++) {
      const guess = gap * (j >= 12 ? THUMB : DIGIT)[j % 3];
      this.thick[j] = num[j] > 8 ? clamp((sum[j] / num[j]) * 1.08, guess * 0.85, guess * 1.35) : guess;
    }

    this.x0 = this.mid - this.half * 1.5; this.dx = (this.half * 3) / (NX - 1);
    this.z0 = -this.knuckle - 0.012 * S; this.dz = (this.knuckle + 0.03 * S) / (NZ - 1);
    const N = NX * NZ, lo = this.lo.fill(1), hi = this.hi.fill(-1), cnt = new Uint16Array(N);
    const put = (x: number, y: number, z: number) => {
      const i = Math.round((x - this.x0) / this.dx), k = Math.round((z - this.z0) / this.dz);
      if (i < 0 || k < 0 || i >= NX || k >= NZ) return;
      const o = k * NX + i;
      if (y < lo[o]) lo[o] = y; if (y > hi[o]) hi[o] = y; cnt[o]++;
    };
    const edge = this.rest[FINGER].x - 0.012 * S;
    const I = a.index, palm = (i: number) => lead[i] <= FINGER + 12 && P[i * 3 + 2] < 0.03 && !(lead[i] === FINGER + 12 && P[i * 3] < edge);
    for (let t = 0; t < I.length; t += 3) {
      const i = I[t], j = I[t + 1], k = I[t + 2];
      if (P[i * 3 + 2] < this.z0 - 0.01 || !palm(i) || !palm(j) || !palm(k)) continue;
      const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2], bx = P[j * 3] - ax, by = P[j * 3 + 1] - ay, bz = P[j * 3 + 2] - az, cx = P[k * 3] - ax, cy = P[k * 3 + 1] - ay, cz = P[k * 3 + 2] - az;
      const m = clamp(Math.ceil(Math.sqrt(Math.max(bx * bx + bz * bz, cx * cx + cz * cz)) / (this.dx * 0.8)), 1, 8);
      for (let p = 0; p <= m; p++) for (let q = 0; q <= m - p; q++) put(ax + (bx * p + cx * q) / m, ay + (by * p + cy * q) / m, az + (bz * p + cz * q) / m);
    }
    const occ = new Uint8Array(N);
    let any = 0;
    for (let o = 0; o < N; o++) if (cnt[o] && hi[o] - lo[o] > 0.006 * S) { occ[o] = 1; any++; }
    if (any < 20) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const x = this.x0 + i * this.dx - this.mid, z = this.z0 + k * this.dz, o = k * NX + i;
      occ[o] = Math.abs(x) < this.half && z > -this.knuckle ? 1 : 0; lo[o] = -0.016 * S; hi[o] = 0.013 * S;
    }
    const cell = (this.dx + this.dz) / 2, rim: number[] = [];
    for (let o = 0; o < N; o++) {
      const i = o % NX, k = (o / NX) | 0;
      if ((i > 0 && occ[o - 1] !== occ[o]) || (i < NX - 1 && occ[o + 1] !== occ[o]) || (k > 0 && occ[o - NX] !== occ[o]) || (k < NZ - 1 && occ[o + NX] !== occ[o])) rim.push(o);
    }
    for (let o = 0; o < N; o++) {
      const i = o % NX, k = (o / NX) | 0;
      let best = 1e9, from = o;
      for (let r = 0; r < rim.length; r++) {
        const p = rim[r];
        if (occ[p] === occ[o]) continue;
        const ex = ((p % NX) - i) * this.dx, ez = (((p / NX) | 0) - k) * this.dz, d = Math.sqrt(ex * ex + ez * ez);
        if (d < best) { best = d; from = p; }
      }
      const d = Math.min(best, 0.05) - cell / 2;
      this.lat[o] = occ[o] ? -d : d;
      if (!occ[o]) { lo[o] = lo[from]; hi[o] = hi[from]; }
    }
    for (const G of [this.lat, lo, hi]) {
      const L = G.slice();
      for (let k = 1; k < NZ - 1; k++) for (let i = 1; i < NX - 1; i++) { const o = k * NX + i; G[o] = (L[o] * 4 + L[o - 1] + L[o + 1] + L[o - NX] + L[o + NX]) / 8; }
    }
    this.under = this.at(lo, this.mid, -this.knuckle * 0.85); this.over = this.at(hi, this.mid, -this.knuckle * 0.7);
    for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) {
      const z = -this.knuckle * (0.12 + (r / 6) * 0.95), x = this.mid + this.half * (c / 3 - 0.5) * 1.5;
      if (this.at(this.lat, x, z) > 0) continue;
      this.palmPts.push(new THREE.Vector3(x, this.at(lo, x, z), z));
      this.backPts.push(new THREE.Vector3(x, this.at(hi, x, z), z));
    }
  }

  private at(G: Float32Array, x: number, z: number) {
    const fx = clamp((x - this.x0) / this.dx, 0, NX - 1.001), fz = clamp((z - this.z0) / this.dz, 0, NZ - 1.001);
    const i = fx | 0, k = fz | 0, u = fx - i, w = fz - k, o = k * NX + i;
    return (G[o] * (1 - u) + G[o + 1] * u) * (1 - w) + (G[o + NX] * (1 - u) + G[o + NX + 1] * u) * w;
  }

  palm(x: number, y: number, z: number) {
    const fx = clamp((x - this.x0) / this.dx, 0, NX - 1.001), fz = clamp((z - this.z0) / this.dz, 0, NZ - 1.001);
    const i = fx | 0, k = fz | 0, u = fx - i, w = fz - k, o = k * NX + i;
    const w00 = (1 - u) * (1 - w), w10 = u * (1 - w), w01 = (1 - u) * w, w11 = u * w;
    const A = this.lat, B = this.lo, C = this.hi;
    const ox = x - (this.x0 + fx * this.dx), oz = z - (this.z0 + fz * this.dz);
    let l = A[o] * w00 + A[o + 1] * w10 + A[o + NX] * w01 + A[o + NX + 1] * w11;
    if (ox || oz) l = Math.max(l + Math.hypot(ox, oz), Math.hypot(ox, oz) - 0.004);
    const lo = B[o] * w00 + B[o + 1] * w10 + B[o + NX] * w01 + B[o + NX + 1] * w11, hi = C[o] * w00 + C[o + 1] * w10 + C[o + NX] * w01 + C[o + NX + 1] * w11;
    const h = Math.max(lo - y, y - hi);
    if (l > 0 && h > 0) return Math.hypot(l, h);
    return h < 0 && l < 0 ? Math.max(h, l * 2) : Math.max(l, h);
  }

  girth(s: number, c: number) {
    const f = clamp(s / this.fore, 0, 1) * (NS - 1.001), i = f | 0, G = c ? this.ry : this.rx;
    return G[i] + (G[i + 1] - G[i]) * (f - i);
  }

  cover(g: THREE.BufferGeometry | null) {
    if (g === this.cloth) return;
    this.cloth = g; this.cuff = 9;
    for (let i = 0; i < NS; i++) {
      const s = (i / (NS - 1)) * this.fore;
      this.rx[i] = this.bare.at(Math.max(s, 0.01), 2); this.ry[i] = this.bare.at(Math.max(s, 0.01), 3);
    }
    const pos = g?.attributes.position as THREE.InterleavedBufferAttribute | undefined, D = pos?.data?.array;
    if (!D || pos!.data.stride !== 20) return;
    const sx = new Float32Array(NS), sy = new Float32Array(NS), step = this.fore / (NS - 1);
    for (let o = 0; o < D.length; o += 20) {
      if (D[o + 8] > 1) break;
      if (D[o + 8] !== 1) continue;
      if (D[o + 13] > 0) continue;
      const s = D[o + 2];
      if (s < this.cuff) this.cuff = s;
      const i = Math.round(s / step);
      if (i < 0 || i >= NS) continue;
      sx[i] = Math.max(sx[i], Math.abs(D[o + 1])); sy[i] = Math.max(sy[i], Math.abs(D[o]));
    }
    for (let i = 0; i < NS; i++) if (sx[i] > 0) {
      const a = Math.max(i - 1, 0), b = Math.min(i + 1, NS - 1);
      this.rx[i] = Math.max(this.rx[i], ((sx[a] || sx[i]) + 2 * sx[i] + (sx[b] || sx[i])) * 0.24);
      this.ry[i] = Math.max(this.ry[i], ((sy[a] || sy[i]) + 2 * sy[i] + (sy[b] || sy[i])) * 0.24);
    }
  }

  shape(s: Shape) { return this.hands.poses[shapeIndex(s)]; }
}

const forms = new WeakMap<Arms, Form>();
export function formOf(arms: Arms): Form | null {
  let F = forms.get(arms);
  if (!F) {
    if (!arms.skeleton) return null;
    forms.set(arms, (F = new Form(arms.skeleton.asset, arms.skeleton.hands, arms.upper, arms.fore, linked(arms)?.profile)));
  }
  const kids = arms.object?.parent?.children;
  let g: THREE.BufferGeometry | null = null;
  if (kids) for (let i = 0; i < kids.length; i++) if (kids[i].name === 'firstperson-cloth') g = (kids[i] as THREE.Mesh).geometry;
  F.cover(g);
  return F;
}

export type Bend = Float32Array;
export const bend = (): Bend => new Float32Array(16);
export function setBend(b: Bend, d: number, fan: number, a0: number, a1: number, a2 = a1 * 0.6) { const o = d * 4; b[o] = fan; b[o + 1] = a0; b[o + 2] = a1; b[o + 3] = a2; return b; }
export function curlBend(b: Bend, c: number, cascade = 0.25, spread = 0) {
  for (let d = 0; d < 4; d++) {
    const k = Math.max(0, c + (d - 1.2) * cascade);
    setBend(b, d, (1.3 - d) * spread, 0.32 * k, 0.45 * k, 0.24 * k);
  }
  return b;
}

const q0 = Q(), q1 = Q(), W3 = [Q(), Q(), Q()], J4 = [V(), V(), V(), V()], t0 = V(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), goal = V(), L3 = [Q(), Q(), Q()], sw = Q(), none = Q();

function toSeg(px: number, py: number, pz: number, a: THREE.Vector3, b: THREE.Vector3) {
  const ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z;
  let t = ((px - a.x) * ex + (py - a.y) * ey + (pz - a.z) * ez) / (ex * ex + ey * ey + ez * ez || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a.x + ex * t - px, y = a.y + ey * t - py, z = a.z + ez * t - pz;
  return Math.sqrt(x * x + y * y + z * z);
}

export class Posed {
  F!: Form;
  x = 1;
  S = V(); E = V(); W = V();
  q = Q();
  fore = V();
  pose = new Float32Array(POSE);
  J = Array.from({ length: 20 }, V);
  private ax = V(); private ay = V();
  private m = new Float64Array(9);

  init(F: Form, s: number) { this.F = F; this.x = s ? 1 : -1; return this; }

  place() {
    const { x, y, z, w } = this.q, m = this.m;
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w);
    m[3] = 2 * (x * y - z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z + x * w);
    m[6] = 2 * (x * z + y * w); m[7] = 2 * (y * z - x * w); m[8] = 1 - 2 * (x * x + y * y);
    return this;
  }
  arm() {
    this.fore.subVectors(this.W, this.E).normalize();
    this.ax.set(this.m[0], this.m[1], this.m[2]);
    this.ax.addScaledVector(this.fore, -this.ax.dot(this.fore)).normalize();
    this.ay.crossVectors(this.fore, this.ax).negate();
    return this;
  }
  out(bx: number, by: number, bz: number, o: THREE.Vector3) {
    const m = this.m, x = bx * this.x;
    return o.set(this.W.x + m[0] * x + m[3] * by + m[6] * bz, this.W.y + m[1] * x + m[4] * by + m[7] * bz, this.W.z + m[2] * x + m[5] * by + m[8] * bz);
  }
  outV(v: THREE.Vector3, o: THREE.Vector3) { return this.out(v.x, v.y, v.z, o); }
  dir(bx: number, by: number, bz: number, o: THREE.Vector3) {
    const m = this.m, x = bx * this.x;
    return o.set(m[0] * x + m[3] * by + m[6] * bz, m[1] * x + m[4] * by + m[7] * bz, m[2] * x + m[5] * by + m[8] * bz);
  }
  into(p: THREE.Vector3, o: THREE.Vector3) {
    const m = this.m, x = p.x - this.W.x, y = p.y - this.W.y, z = p.z - this.W.z;
    return o.set((m[0] * x + m[1] * y + m[2] * z) * this.x, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z);
  }
  seat(bx: number, by: number, bz: number, at: THREE.Vector3) {
    this.place();
    this.W.subVectors(at, this.dir(bx, by, bz, t0));
    return this;
  }

  sleeve(px: number, py: number, pz: number) {
    const F = this.F, x = px - this.W.x, y = py - this.W.y, z = pz - this.W.z, f = this.fore;
    const s = -(x * f.x + y * f.y + z * f.z);
    const u = x * this.ax.x + y * this.ax.y + z * this.ax.z, v = x * this.ay.x + y * this.ay.y + z * this.ay.z;
    const rx = F.girth(s, 0), ry = F.girth(s, 1), r = Math.sqrt(u * u + v * v);
    const e = r > 1e-6 ? (rx * ry * r) / Math.sqrt(ry * ry * u * u + rx * rx * v * v) : ry;
    const d = r - e, end = Math.max(Math.min(F.cuff, 0) - s, s - F.fore - 0.03);
    return end > 0 && d > 0 ? Math.hypot(d, end) : Math.max(d, end);
  }
  slab(px: number, py: number, pz: number) {
    const m = this.m, x = px - this.W.x, y = py - this.W.y, z = pz - this.W.z;
    return this.F.palm((m[0] * x + m[1] * y + m[2] * z) * this.x, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z);
  }
  fingers(px: number, py: number, pz: number, from = 0, to = 5) {
    let d = 1;
    const T = this.F.thick, J = this.J;
    for (let f = from; f < to; f++) {
      const c = J[f * 4 + 1], cx = px - c.x, cy = py - c.y, cz = pz - c.z;
      if (cx * cx + cy * cy + cz * cz > 0.0144) continue;
      for (let k = f === 4 ? 1 : 0; k < 3; k++) {
        const r = toSeg(px, py, pz, J[f * 4 + k], k === 2 ? t4.lerpVectors(J[f * 4 + 2], J[f * 4 + 3], 0.72) : J[f * 4 + k + 1]) - T[f * 3 + k];
        if (r < d) d = r;
      }
    }
    return d;
  }
  dist(p: THREE.Vector3) {
    return Math.min(this.slab(p.x, p.y, p.z), this.sleeve(p.x, p.y, p.z), this.fingers(p.x, p.y, p.z));
  }

  finger(b: Bend, d: number) {
    const F = this.F, o = d * 4;
    for (let k = 0; k < 3; k++) {
      q0.setFromAxisAngle(F.hinge[d * 3 + k], b[o + 1 + k]);
      if (!k) q0.premultiply(q1.setFromAxisAngle(YAX, F.even[d] + GATHER[d] + b[o]));
      q0.toArray(this.pose, (d * 3 + k) * 4);
    }
    this.joints(d);
  }
  bendAll(b: Bend) { for (let d = 0; d < 4; d++) this.finger(b, d); this.morph(b); }
  morph(b: Bend) {
    const c = (b[5] + b[6] + b[7] + b[9] + b[10] + b[11]) / 2;
    this.pose[60] = 0; this.pose[61] = clamp((c - 1.2) / 2, 0, 1) * 0.5;
  }
  aim(base: Shape, to: THREE.Vector3, curl: number, most = 0.7) {
    const F = this.F, A = F.shape(base);
    for (let k = 0; k < 3; k++) L3[k].fromArray(A, 48 + k * 4);
    this.into(to, goal);
    for (let k = 1; k < 3; k++) L3[k].multiply(q1.setFromAxisAngle(F.hinge[12 + k], curl * (k === 1 ? 0.6 : 1)));
    const root = F.rest[FINGER + 12];
    W3[0].copy(L3[0]); J4[1].copy(F.seg[12]).applyQuaternion(W3[0]).add(root);
    for (let k = 1; k < 3; k++) { W3[k].multiplyQuaternions(W3[k - 1], L3[k]); J4[k + 1].copy(F.seg[12 + k]).applyQuaternion(W3[k]).add(J4[k]); }
    sw.setFromUnitVectors(t2.subVectors(J4[3], root).normalize(), t3.subVectors(goal, root).normalize());
    const ang = 2 * Math.acos(Math.min(1, Math.abs(sw.w)));
    if (ang > most) sw.slerp(none, 1 - most / ang);
    L3[0].premultiply(sw);
    for (let k = 0; k < 3; k++) L3[k].toArray(this.pose, 48 + k * 4);
    this.joints(4);
  }
  joints(d: number) {
    const F = this.F, o = d * 4;
    J4[0].copy(F.rest[FINGER + d * 3]);
    this.outV(J4[0], this.J[o]);
    for (let k = 0; k < 3; k++) {
      q0.fromArray(this.pose, (d * 3 + k) * 4);
      if (k) W3[k].multiplyQuaternions(W3[k - 1], q0); else W3[k].copy(q0);
      J4[k + 1].copy(F.seg[d * 3 + k]).applyQuaternion(W3[k]).add(J4[k]);
      this.outV(J4[k + 1], this.J[o + k + 1]);
    }
  }
  allJoints() { for (let d = 0; d < 5; d++) this.joints(d); }

  room(d: number, O: Posed, from = 0) {
    let r = 1;
    const o = d * 4, T = this.F.thick;
    for (let k = from; k < 3; k++) {
      const th = T[d * 3 + k] * 0.92;
      const a = this.J[o + k], b = this.J[o + k + 1];
      r = Math.min(r, O.dist(t1.lerpVectors(a, b, k ? 0.5 : 0.65)) - th, O.dist(t1.lerpVectors(a, b, k === 2 ? 0.8 : 1)) - th);
    }
    return r;
  }
  gap(O: Posed, back = false) {
    let r = 1;
    const L = back ? this.F.backPts : this.F.palmPts;
    for (let i = 0; i < L.length; i++) { const d = O.dist(this.outV(L[i], t1)); if (d < r) r = d; }
    return r;
  }
}
