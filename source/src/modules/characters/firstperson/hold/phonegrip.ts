
import * as THREE from 'three/webgpu';
import { FINGER, type ArmAsset } from '../arms/asset.ts';
import { POSE, shapeIndex, type Hands } from '../arms/hand.ts';
import { clamp, mix, onto } from './hand.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();

const SLANT = 0.58, ROLL = 0.15, PITCH = 0.12;
const KNUCKLE = [0.008, -0.024];
const PEEK = [-0.003, 0.008, 0.009, 0.005], TIPZ = [-0.012, -0.002, -0.001, -0.005], TIPY = [0.7, 0.55, 0.3, 0.0], FAN = [0.1, 0.08, 0.1, 0.14];
const PADAT = 0.6;

class Slab {
  hx: number; hy: number; hz: number; r: number;
  constructor(hx: number, hy: number, hz: number) { this.hx = hx; this.hy = hy; this.hz = hz; this.r = Math.min(0.01, hx * 0.3); }
  dist(x: number, y: number, z: number) {
    const a = Math.abs(x) - this.hx + this.r, b = Math.abs(y) - this.hy + this.r;
    const side = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - this.r, c = Math.abs(z) - this.hz;
    return Math.min(Math.max(side, c), 0) + Math.hypot(Math.max(side, 0), Math.max(c, 0));
  }
}

class Bones {
  a: ArmAsset; hands: Hands;
  seg: THREE.Vector3[] = []; dir: THREE.Vector3[] = [];
  len = new Float32Array(15); thick = new Float32Array(15);
  hinge: THREE.Vector3[] = [];
  nail = V(-0.83, 0.4, 0.38).normalize();
  pad = V();
  size: number;
  palm: THREE.Vector3[] = [];
  constructor(a: ArmAsset, hands: Hands) {
    this.a = a; this.hands = hands;
    this.size = -a.rest[FINGER + 3].z / 0.0735;
    const gap = Math.abs(a.rest[FINGER + 9].x - a.rest[FINGER].x) / 3;
    for (let j = 0; j < 15; j++) {
      const s = (j % 3 < 2 ? a.rest[FINGER + j + 1] : a.tips[(j - 2) / 3]).clone().sub(a.rest[FINGER + j]);
      this.seg.push(s); this.len[j] = s.length(); this.dir.push(s.clone().normalize());
    }
    const n = a.pos.length / 3, dom = new Int16Array(n), w8 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let b = 0, w = 0;
      for (let c = 0; c < 4; c++) if (a.weights[i * 4 + c] > w) { w = a.weights[i * 4 + c]; b = a.bones[i * 4 + c]; }
      dom[i] = b - FINGER; w8[i] = w;
    }
    const v = V(), sum = V();
    if (a.mask) {
      let k = 0;
      for (let i = 0; i < n; i++) if (dom[i] === 14 && a.mask[i * 4] > 0.5) { sum.add(v.fromArray(a.nrm, i * 3)); k++; }
      if (k > 5 && sum.lengthSq() > 1) this.nail.copy(sum.normalize());
    }
    this.nail.addScaledVector(this.dir[14], -this.nail.dot(this.dir[14])).normalize();
    const up = V(0, 1, 0);
    for (let j = 0; j < 15; j++) {
      const back = j < 12 ? up : this.nail;
      this.hinge.push(V().crossVectors(back, this.dir[j]).normalize());
    }
    const tot = new Float32Array(15), cnt = new Float32Array(15);
    for (let i = 0; i < n; i++) {
      const j = dom[i];
      if (j < 0 || w8[i] < 0.6) continue;
      v.fromArray(a.pos, i * 3).sub(a.rest[FINGER + j]);
      const t = v.dot(this.dir[j]) / this.len[j];
      if (t < 0.3 || t > 0.7) continue;
      v.addScaledVector(this.dir[j], -t * this.len[j]);
      tot[j] += v.length(); cnt[j]++;
    }
    for (let j = 0; j < 15; j++) {
      const guess = gap * (j < 12 ? [0.52, 0.43, 0.38][j % 3] * (j >= 9 ? 0.85 : 1) : [0.7, 0.5, 0.47][j - 12]);
      this.thick[j] = cnt[j] > 8 && j !== 12 ? clamp(tot[j] / cnt[j], guess * 0.8, guess * 1.2) : guess;
    }
    this.pad.copy(this.dir[14]).multiplyScalar(this.len[14] * PADAT).addScaledVector(this.nail, -this.thick[14] * 0.85);
    const cell = 0.008 * this.size, seen = new Map<number, THREE.Vector3>();
    for (let i = 0; i < n; i++) {
      const j = dom[i];
      if (j >= 12 || (j >= 0 && j % 3 > 0)) continue;
      v.fromArray(a.pos, i * 3);
      if (v.z > 0.02 || v.z < -0.082 * this.size || v.y > 0) continue;
      const key = Math.round(v.x / cell) * 1000 + Math.round(v.z / cell), o = seen.get(key);
      if (!o) seen.set(key, v.clone()); else if (v.y < o.y) o.copy(v);
    }
    this.palm = [...seen.values()];
  }
}

const J = [V(), V(), V(), V()], W = [Q(), Q(), Q()], L = [Q(), Q(), Q()], t1 = V(), t2 = V(), q1 = Q(), q2 = Q();
const YAX = V(0, 1, 0);

function chain(B: Bones, G: PhoneGrip, d: number) {
  J[0].copy(B.a.rest[FINGER + d * 3]).applyMatrix4(G.m);
  for (let k = 0; k < 3; k++) {
    W[k].multiplyQuaternions(k ? W[k - 1] : G.turn, L[k]);
    J[k + 1].copy(B.seg[d * 3 + k]).applyQuaternion(W[k]).add(J[k]);
  }
}
function store(p: Float32Array, d: number) { for (let k = 0; k < 3; k++) L[k].toArray(p, (d * 3 + k) * 4); }

function seek(x: number[], lo: number[], hi: number[], step: number, rounds: number, cost: () => number) {
  let c = cost();
  for (let r = 0; r < rounds; r++, step *= 0.5) for (let it = 0; it < 8; it++) {
    let moved = false;
    for (let i = 0; i < x.length; i++) for (const s of [1, -1]) {
      const was = x[i];
      x[i] = clamp(was + s * step, lo[i], hi[i]);
      if (x[i] === was) continue;
      const n = cost();
      if (n < c) { c = n; moved = true; break; }
      x[i] = was;
    }
    if (!moved) break;
  }
  return c;
}


const TLO = [-0.9, -0.9, -0.7, -0.05, -0.18, 0.05], THI = [0.9, 0.9, 0.7, 0.75, 0.18, 1.0];
const STRETCH = 0.88;
const NAILWARD = V(0.25, 0.15, 0.9).normalize();

class Thumb {
  B: Bones; G: PhoneGrip;
  base = Q(); ax = V(); ay = V(); side = V();
  x = [0, 0, 0, 0.25, 0, 0.25];
  at = V();
  constructor(B: Bones, G: PhoneGrip) {
    this.B = B; this.G = G;
    this.base.fromArray(B.hands.poses[shapeIndex('phone')], 48);
    this.ax.copy(B.hinge[12]); this.ay.crossVectors(B.dir[12], this.ax).normalize();
    this.side.crossVectors(B.dir[13], B.hinge[13]).normalize();
  }
  set() {
    const B = this.B, x = this.x;
    L[0].setFromAxisAngle(B.dir[12], x[2]).premultiply(q1.setFromAxisAngle(this.ax, x[0])).premultiply(q2.setFromAxisAngle(this.ay, x[1])).premultiply(this.base);
    L[1].setFromAxisAngle(B.hinge[13], x[3]).premultiply(q1.setFromAxisAngle(this.side, x[4]));
    L[2].setFromAxisAngle(B.hinge[14], x[5]);
    chain(B, this.G, 4);
    this.at.copy(B.pad).applyQuaternion(W[2]).add(J[2]);
  }
  cost(goal: THREE.Vector3, prior: number[] | null) {
    this.set();
    const B = this.B, S = this.G.slab, x = this.x;
    let c = this.at.distanceToSquared(goal) * 3e4;
    for (let k = 1; k < 3; k++) for (let i = 0; i <= 3; i++) {
      t1.lerpVectors(J[k], J[k + 1], i * 0.3);
      const g = S.dist(t1.x, t1.y, t1.z) - B.thick[12 + k] * (k === 2 ? (i === 3 ? 0.6 : 0.75) : 0.85);
      if (g < 0) c += g * g * 5e4;
    }
    t1.lerpVectors(J[0], J[1], 0.8);
    const g0 = S.dist(t1.x, t1.y, t1.z) - B.thick[12] * 0.7;
    if (g0 < 0) c += g0 * g0 * 2e4;
    const high = Math.max(J[1].z, J[2].z) - (goal.z + 0.025);
    if (high > 0) c += high * high * 1e4;
    const flat = 0.6 - t1.subVectors(J[3], J[2]).normalize().y;
    if (flat > 0) c += flat * flat * 3;
    t2.copy(B.nail).applyQuaternion(W[2]);
    c += 1 - t2.dot(NAILWARD);
    c += (x[0] * x[0] + x[1] * x[1]) * 0.04 + x[2] * x[2] * 0.2 + x[4] * x[4] * 2;
    c += ((x[3] - 0.25) ** 2) * 0.4 + ((x[5] - 0.1 - x[3] * 0.9) ** 2) * 0.4;
    if (prior) for (let i = 0; i < 6; i++) c += (x[i] - prior[i]) ** 2 * 0.1;
    return c;
  }
  solve(goal: THREE.Vector3, from: number[], step = 0.2, prior: number[] | null = null) {
    for (let i = 0; i < 6; i++) this.x[i] = from[i];
    seek(this.x, TLO, THI, step, 5, () => this.cost(goal, prior));
    this.set();
    return this.x.slice();
  }
}


const NX = 5, NY = 7;
export const HOVER = 0.014;

export class PhoneGrip {
  slab: Slab;
  turn = Q(); m = new THREE.Matrix4();
  seat = V();
  shut = new Float32Array(POSE); loose = new Float32Array(POSE);
  x0: number; x1: number; y0: number; y1: number;
  private grid = new Float32Array(NX * NY * 2 * 12);
  private land = new Float32Array(NX * NY * 2);
  private B: Bones;
  home = new THREE.Vector2();

  constructor(a: ArmAsset, hands: Hands, hx: number, hy: number, hz: number) {
    const B = (this.B = new Bones(a, hands)), s = B.size;
    this.slab = new Slab(hx, hy, hz);
    const f = V(-Math.sin(SLANT), Math.cos(SLANT), 0), across = V(f.y, -f.x, 0);
    const palm = V(0, 0, Math.cos(ROLL)).addScaledVector(across, -Math.sin(ROLL));
    f.z = Math.sin(PITCH); f.normalize();
    onto(V(0, 0, -1), V(0, -1, 0), f, palm, this.turn);
    const off = V(hx - 0.034 * s + KNUCKLE[0] * s, -hy + 0.071 * s + KNUCKLE[1] * s, 0).sub(a.rest[FINGER + 3].clone().applyQuaternion(this.turn));
    off.z = 0;
    let top = -1;
    for (const p of B.palm) {
      t1.copy(p).applyQuaternion(this.turn).add(off);
      if (Math.abs(t1.x) > hx || Math.abs(t1.y) > hy) continue;
      const give = 0.003 + 0.008 * clamp(Math.max((p.z + 0.045 * s) / (0.02 * s), (-p.x - 0.01 * s) / (0.015 * s)));
      top = Math.max(top, t1.z - give);
    }
    off.z = top > -1 ? -hz - top : -0.03;
    this.m.makeRotationFromQuaternion(this.turn).setPosition(off);
    this.seat.copy(off).negate().applyQuaternion(q1.copy(this.turn).invert());

    for (let d = 0; d < 4; d++) this.finger(d);
    this.shut[61] = this.loose[61] = 0.15;

    const root = a.rest[FINGER + 12].clone().applyMatrix4(this.m), long = B.len[12] + B.len[13] + B.len[14] * PADAT;
    const cx = root.x - long * 0.44, cy = root.y + long * 0.68;
    const zx = clamp(cx, -hx * 0.3, hx * 0.6), zy = clamp(cy, -hy * 0.6, hy * 0.4);
    this.x0 = Math.max(-hx * 0.5, zx - 0.016 * s); this.x1 = Math.min(hx * 0.9, zx + 0.016 * s);
    this.y0 = Math.max(-hy * 0.8, zy - 0.024 * s); this.y1 = Math.min(hy * 0.6, zy + 0.012 * s);
    const T = new Thumb(B, this), goal = V();
    const within = (x: number, y: number, z: number) => {
      const dz = z - root.z, most = Math.sqrt(Math.max((long * STRETCH) ** 2 - dz * dz, 1e-6)), d = Math.hypot(x - root.x, y - root.y), k = d > most ? most / d : 1;
      return goal.set(root.x + (x - root.x) * k, root.y + (y - root.y) * k, z);
    };
    within(zx, zy, hz + 0.003);
    let best: number[] = [], bc = Infinity;
    for (const st of [[0, 0, 0, 0.25, 0, 0.3], [0.3, 0, 0, 0.3, 0, 0.3], [-0.3, 0, 0, 0.3, 0, 0.3], [0, 0.3, 0, 0.3, 0, 0.3], [0, -0.3, 0, 0.3, 0, 0.3], [0, 0, 0.4, 0.3, 0, 0.4]]) {
      const r = T.solve(goal, st, 0.3), c = T.cost(goal, null);
      if (c < bc) { bc = c; best = r; }
    }
    const sol: number[][] = [], order: [number, number][] = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) order.push([i, j]);
    const far = (o: [number, number]) => Math.hypot(o[0] - (NX - 1) / 2, o[1] - (NY - 1) / 2);
    order.sort((p, q) => far(p) - far(q));
    for (const [i, j] of order) {
      let from = best, near = Infinity;
      for (const [i2, j2] of order) { const o = sol[j2 * NX + i2]; if (o) { const dd = Math.hypot(i2 - i, j2 - j); if (dd < near) { near = dd; from = o; } } }
      for (let k = 0; k < 2; k++) {
        within(mix(this.x0, this.x1, i / (NX - 1)), mix(this.y0, this.y1, j / (NY - 1)), hz + k * HOVER);
        const r = T.solve(goal, k ? sol[j * NX + i] : from, 0.1, best);
        if (!k) { sol[j * NX + i] = r; this.land[(j * NX + i) * 2] = T.at.x; this.land[(j * NX + i) * 2 + 1] = T.at.y; }
        const o = ((k * NY + j) * NX + i) * 12;
        for (let n = 0; n < 3; n++) L[n].toArray(this.grid, o + n * 4);
      }
    }
    this.home.set(mix(this.x0, this.x1, 0.85), mix(this.y0, this.y1, 0.6));
    this.reach(this.home.x, this.home.y, 0.006, this.shut);
    this.reach(this.home.x, this.home.y, 0.006, this.loose);
  }

  private finger(d: number) {
    const B = this.B, S = this.slab, s = B.size;
    const x = [0, 0.2, 0.5];
    const set = (ease = 0) => {
      L[0].setFromAxisAngle(B.hinge[d * 3], x[1] - ease * 0.06).premultiply(q1.setFromAxisAngle(YAX, x[0]));
      L[1].setFromAxisAngle(B.hinge[d * 3 + 1], x[2] - ease * 0.12);
      L[2].setFromAxisAngle(B.hinge[d * 3 + 2], x[2] * 0.65 - ease * 0.06);
      chain(B, this, d);
    };
    const own = Math.atan2(-B.dir[d * 3].x, -B.dir[d * 3].z);
    const fan0 = -own + FAN[d];
    const peek = PEEK[d] * s, zt = TIPZ[d] * s;
    const cost = () => {
      set();
      let c = 0;
      for (let k = 0; k < 3; k++) for (let i = 1; i <= 4; i++) {
        t1.lerpVectors(J[k], J[k + 1], (k === 2 ? 0.2 : 0.25) * i);
        const g = S.dist(t1.x, t1.y, t1.z) - B.thick[d * 3 + k] * 0.85;
        c += g < 0 ? g * g * 1e5 : g * g * (k < 2 ? 1.5e3 : 3e2);
      }
      const out = -S.hx - J[3].x;
      c += ((out - peek) ** 2) * (out > peek ? 1.2e4 : 4e3) + ((J[3].z - zt) ** 2) * 5e3;
      c += ((J[3].y - TIPY[d] * S.hy) ** 2) * 2500;
      const o2 = -S.hx - J[2].x - 0.008 * s;
      if (o2 > 0) c += o2 * o2 * 1e4;
      if (J[3].z > S.hz) c += (J[3].z - S.hz) ** 2 * 3e4;
      if (J[3].y < J[1].y) c += (J[1].y - J[3].y) ** 2 * 2e4;
      c += ((x[0] - fan0) ** 2) * 2 + ((x[2] - 0.6) ** 2) * 0.1 + ((x[1] - 0.2) ** 2) * 0.15;
      return c;
    };
    let best = x.slice(), bc = Infinity;
    for (let i = -1; i <= 1; i++) for (let m = 0; m <= 6; m++) for (let n = 0; n <= 8; n++) {
      x[0] = fan0 + i * 0.12; x[1] = -0.3 + m * 0.17; x[2] = 0.1 + n * 0.18;
      const c = cost(); if (c < bc) { bc = c; best = x.slice(); }
    }
    for (let i = 0; i < 3; i++) x[i] = best[i];
    seek(x, [fan0 - 0.18, -0.35, 0.1], [fan0 + 0.18, 0.9, 1.6], 0.08, 4, cost);
    set(); store(this.shut, d);
    set(1); store(this.loose, d);
  }

  reach(x: number, y: number, lift: number, p: Float32Array) {
    const u = clamp((x - this.x0) / (this.x1 - this.x0)) * (NX - 1), v = clamp((y - this.y0) / (this.y1 - this.y0)) * (NY - 1), w = clamp(lift / HOVER);
    const i = Math.min(NX - 2, Math.floor(u)), j = Math.min(NY - 2, Math.floor(v)), fu = u - i, fv = v - j, g = this.grid;
    for (let n = 0; n < 12; n += 4) {
      const o0 = (j * NX + i) * 12 + n;
      let X = 0, Y = 0, Z = 0, Wq = 0;
      for (let c = 0; c < 8; c++) {
        const di = c & 1, dj = (c >> 1) & 1, dk = c >> 2;
        let k = (di ? fu : 1 - fu) * (dj ? fv : 1 - fv) * (dk ? w : 1 - w);
        if (k <= 0) continue;
        const o = ((dk * NY + j + dj) * NX + i + di) * 12 + n;
        if (g[o] * g[o0] + g[o + 1] * g[o0 + 1] + g[o + 2] * g[o0 + 2] + g[o + 3] * g[o0 + 3] < 0) k = -k;
        X += g[o] * k; Y += g[o + 1] * k; Z += g[o + 2] * k; Wq += g[o + 3] * k;
      }
      const l = 1 / (Math.hypot(X, Y, Z, Wq) || 1);
      p[48 + n] = X * l; p[49 + n] = Y * l; p[50 + n] = Z * l; p[51 + n] = Wq * l;
    }
    return p;
  }

  landed(x: number, y: number, out: THREE.Vector2) {
    const u = clamp((x - this.x0) / (this.x1 - this.x0)) * (NX - 1), v = clamp((y - this.y0) / (this.y1 - this.y0)) * (NY - 1);
    const i = Math.min(NX - 2, Math.floor(u)), j = Math.min(NY - 2, Math.floor(v)), o = (j * NX + i) * 2, l = this.land, n = NX * 2;
    return out.set(mix(mix(l[o], l[o + 2], u - i), mix(l[o + n], l[o + n + 2], u - i), v - j), mix(mix(l[o + 1], l[o + 3], u - i), mix(l[o + n + 1], l[o + n + 3], u - i), v - j));
  }

  aim(x: number, y: number, out: THREE.Vector2) {
    let gx = clamp(x, this.x0, this.x1), gy = clamp(y, this.y0, this.y1);
    for (let i = 0; i < 4; i++) {
      this.landed(gx, gy, out);
      gx = clamp(gx + (x - out.x), this.x0, this.x1); gy = clamp(gy + (y - out.y), this.y0, this.y1);
    }
    return out.set(gx, gy);
  }

  padOf(p: Float32Array, out: THREE.Vector3) {
    for (let k = 0; k < 3; k++) L[k].fromArray(p, 48 + k * 4);
    chain(this.B, this, 4);
    return out.copy(this.B.pad).applyQuaternion(W[2]).add(J[2]);
  }
  jointOf(p: Float32Array, d: number, k: number, out: THREE.Vector3) {
    for (let i = 0; i < 3; i++) L[i].fromArray(p, (d * 3 + i) * 4);
    chain(this.B, this, d);
    return out.copy(J[k]);
  }
}
