import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { FINGER } from '../arms/asset.ts';
import { POSE, mixFinger, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import type { Arms } from '../types.ts';

export type Solid = (x: number, y: number, z: number) => number;
export const newPose = () => new Float32Array(POSE);

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), seg = new THREE.Vector3();

export const slab = (hx: number, hy: number, hz: number, r = 0): Solid => (x, y, z) => {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r;
  return Math.min(Math.max(a, b, c), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) - r;
};
export const drum = (r: number, hy: number): Solid => (x, y, z) => {
  const a = Math.hypot(x, z) - r, b = Math.abs(y) - hy;
  return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0));
};
export function within(d: Solid, m: THREE.Matrix4): Solid {
  const e = m.clone().invert().elements.slice();
  return (x, y, z) => d(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
}

export class Fingers {
  readonly hands: Hands;
  private rest: THREE.Vector3[];
  private tips: THREE.Vector3[];
  readonly j = Array.from({ length: 20 }, () => new THREE.Vector3());
  readonly thick: number;
  readonly palm: number;
  private tmp = newPose();

  static of(arms: Arms) {
    const s = arms.skeleton;
    if (!s) return null;
    let f = made.get(s.hands);
    if (!f) made.set(s.hands, (f = new Fingers(s)));
    return f;
  }

  private constructor({ asset: a, hands }: NonNullable<Arms['skeleton']>) {
    this.hands = hands; this.rest = a.rest; this.tips = a.tips;
    this.palm = -a.rest[FINGER + 3].z;
    this.thick = (Math.abs(a.rest[FINGER + 9].x - a.rest[FINGER].x) / 3) * 0.47;
  }

  pose(a: Shape, b: Shape = a, k = 0, r = 0, out = newPose()) {
    this.hands.pose(shapeIndex(a), r, out);
    if (k > 0 && a !== b) mixPose(out, out, this.hands.pose(shapeIndex(b), r, this.tmp), k);
    return out;
  }

  finger(p: Float32Array, d: number) {
    const o = d * 4, J = this.j, R = this.rest;
    qa.identity(); J[o].copy(R[FINGER + d * 3]);
    for (let k = 0; k < 3; k++) {
      const n = d * 3 + k;
      qa.multiply(qb.fromArray(p, n * 4));
      seg.subVectors(k < 2 ? R[FINGER + n + 1] : this.tips[d], R[FINGER + n]).applyQuaternion(qa);
      J[o + k + 1].addVectors(J[o + k], seg);
    }
    return J;
  }

  turn(p: Float32Array, d: number, k: number, axis: THREE.Vector3, by: number) {
    const i = (d * 3 + k) * 4;
    qa.fromArray(p, i).multiply(qb.setFromAxisAngle(axis, by)).normalize().toArray(p, i);
    return p;
  }
  bend(p: Float32Array, d: number, k: number, by: number) { return this.turn(p, d, k, X, -by); }

  gap(p: Float32Array, d: number, s: Solid, from = 0) {
    const J = this.finger(p, d), o = d * 4, r = this.thick * (d === 4 ? 1.15 : d === 3 ? 0.9 : 1);
    let g = 1;
    for (let k = from; k < 3; k++) for (let t = k ? 0.34 : 0.5; t <= 1.01; t += k ? 0.33 : 0.25) {
      seg.lerpVectors(J[o + k], J[o + k + 1], t);
      g = Math.min(g, s(seg.x, seg.y, seg.z) - r * (k === 2 ? 0.85 : 1));
    }
    return g;
  }
  close(p: Float32Array, d: number, open: Float32Array, shut: Float32Array, s: Solid, most = 1, give = 0.001) {
    const N = 24;
    let at = 0;
    const set = (k: number) => { for (let i = d * 12; i < d * 12 + 12; i++) p[i] = open[i]; mixFinger(p, shut, d, k); return this.gap(p, d, s); };
    for (let n = 1; n <= N; n++) {
      const k = (n / N) * most;
      if (set(k) < -give) {
        let lo = at, hi = k;
        for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (set(m) < -give) hi = m; else lo = m; }
        at = lo; break;
      }
      at = k;
    }
    set(at);
    return at;
  }

  curlOn(p: Float32Array, d: number, s: Solid, most: readonly number[], give = 0.001) {
    const r = this.thick * (d === 3 ? 0.9 : 1), o = d * 4;
    const gap = (from: number) => {
      const J = this.finger(p, d); let g = 1;
      for (let k = from; k < 3; k++) for (let t = 0.25; t <= 1; t += 0.25) { seg.lerpVectors(J[o + k], J[o + k + 1], t); g = Math.min(g, s(seg.x, seg.y, seg.z) - r * (k === 2 ? 0.85 : 1)); }
      return g;
    };
    for (let k = 0; k < 3; k++) {
      const i = (d * 3 + k) * 4, base = new THREE.Quaternion().fromArray(p, i), step = 0.06;
      const set = (by: number) => { qa.copy(base).multiply(qb.setFromAxisAngle(X, -by)).toArray(p, i); return gap(k); };
      let by = 0;
      while (by > -0.6 && set(by) < -give) by -= step;
      while (by + step <= most[k] + 1e-6 && set(by + step) >= -give) by += step;
      if (by + step <= most[k] + 1e-6) for (let h = step / 2; h > 0.005; h /= 2) if (set(by + h) >= -give) by += h;
      set(by);
    }
    return p;
  }

  thumbTo(p: Float32Array, goal: THREE.Vector3, s: Solid, from: readonly Shape[], give = 0.001) {
    const q = newPose(), best = newPose();
    const cost = () => { const g = this.gap(q, 4, s, 1); return this.j[19].distanceTo(goal) + Math.max(0, -g - give) * 20 + Math.max(0, g - 0.002) * 0.5; };
    let low = Infinity;
    for (const f of from) { this.pose(f, f, 0, 0, q); const c = cost(); if (c < low) { low = c; best.set(q); } }
    const start = best.slice();
    const v = [0, 0, 0, 0, 0], lim = [0.6, 0.6, 0.5, 0.6, 0.7];
    const apply = () => {
      q.set(start);
      this.turn(q, 4, 0, X, v[0]); this.turn(q, 4, 0, Y, v[1]); this.turn(q, 4, 0, Z, v[2]);
      this.turn(q, 4, 1, Y, v[3]); this.turn(q, 4, 2, Y, v[4]);
      let pen = 0; for (let i = 0; i < 5; i++) pen += v[i] * v[i];
      return cost() + pen * 0.004;
    };
    low = apply();
    for (let step = 0.2; step > 0.02; step /= 2) for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < 5; i++) for (const sg of [1, -1]) {
        const was = v[i]; v[i] = Math.max(-lim[i], Math.min(lim[i], was + sg * step));
        const c = apply();
        if (c < low - 1e-5) { low = c; moved = true; break; }
        v[i] = was;
      }
      if (!moved) break;
    }
    apply();
    mixFinger(p, q, 4, 1);
    return p;
  }
}
const made = new WeakMap<Hands, Fingers>();

export function mixEach(out: Float32Array, a: Float32Array, b: Float32Array, k: ArrayLike<number>) {
  out.set(a);
  let sum = 0;
  for (let d = 0; d < 5; d++) { const t = k[d] < 0 ? 0 : k[d] > 1 ? 1 : k[d]; mixFinger(out, b, d, t); sum += t; }
  out[60] = a[60] + ((b[60] - a[60]) * sum) / 5; out[61] = a[61] + ((b[61] - a[61]) * sum) / 5;
  return out;
}
