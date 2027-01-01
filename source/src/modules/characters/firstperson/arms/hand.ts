import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import type { Hold } from '../types.ts';
import { FINGER, type ArmAsset } from './asset.ts';

export const SHAPES: Shape[] = ['relaxed', 'open', 'fist', 'point', 'pinch', 'grip', 'cup', 'phone', 'flat', 'loose', 'grip_wide', 'ball', 'dart', 'hang', 'hang2', 'clasp'];
const INDEX = new Map<string, number>(SHAPES.map((s, i) => [s, i]));
export const shapeIndex = (s: Shape) => INDEX.get(s) ?? 0;
export const directed = (i: number) => SHAPES[i] === 'phone' || SHAPES[i] === 'dart';
const LIKE: Record<Shape, Shape> = { relaxed: 'relaxed', open: 'flat', fist: 'loose', point: 'open', pinch: 'grip', grip: 'grip_wide', cup: 'grip_wide', phone: 'cup', flat: 'open', loose: 'fist', grip_wide: 'grip', ball: 'cup', dart: 'pinch', hang: 'relaxed', hang2: 'hang', clasp: 'grip_wide' };
const HANG: Partial<Record<Shape, number[]>> = { hang: [0.18, 0.3, 0.4, 0.48, 0.2], hang2: [0.26, 0.36, 0.42, 0.5, 0.3] };
const RADIUS: Partial<Record<Shape, number>> = { grip: 0.017, grip_wide: 0.035, cup: 0.04, ball: 0.12, pinch: 0.005, dart: 0.004, phone: 0.01, clasp: 0.03 };
const FITS = new Set<Shape>(['grip', 'grip_wide', 'cup', 'ball']);
const LADDER: Shape[] = ['grip', 'grip_wide', 'cup', 'ball'];

export const POSE = 62;

export const makeHold = (): Hold => ({ at: new THREE.Vector3(), axis: new THREE.Vector3(-1, 0, 0), normal: new THREE.Vector3(0, -1, 0), radius: 0 });

export function mixPose(out: Float32Array, a: Float32Array, b: Float32Array, k: number) {
  if (k <= 0) { if (out !== a) out.set(a); return out; }
  if (k >= 1) { if (out !== b) out.set(b); return out; }
  for (let i = 0; i < 60; i += 4) {
    const d = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3], s = d < 0 ? -k : k, r = 1 - k;
    const x = a[i] * r + b[i] * s, y = a[i + 1] * r + b[i + 1] * s, z = a[i + 2] * r + b[i + 2] * s, w = a[i + 3] * r + b[i + 3] * s, l = 1 / (Math.hypot(x, y, z, w) || 1);
    out[i] = x * l; out[i + 1] = y * l; out[i + 2] = z * l; out[i + 3] = w * l;
  }
  out[60] = a[60] + (b[60] - a[60]) * k; out[61] = a[61] + (b[61] - a[61]) * k;
  return out;
}

export function mixFinger(out: Float32Array, to: Float32Array, d: number, k: number) {
  for (let i = d * 12; i < d * 12 + 12; i += 4) {
    const s = out[i] * to[i] + out[i + 1] * to[i + 1] + out[i + 2] * to[i + 2] + out[i + 3] * to[i + 3] < 0 ? -k : k, r = 1 - k;
    const x = out[i] * r + to[i] * s, y = out[i + 1] * r + to[i + 1] * s, z = out[i + 2] * r + to[i + 2] * s, w = out[i + 3] * r + to[i + 3] * s, l = 1 / (Math.hypot(x, y, z, w) || 1);
    out[i] = x * l; out[i + 1] = y * l; out[i + 2] = z * l; out[i + 3] = w * l;
  }
}

const v3 = (a: number[] | undefined, d: THREE.Vector3) => (Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every(Number.isFinite) ? new THREE.Vector3(a[0], a[1], a[2]) : d.clone());

interface Rung { r: number; pose: Float32Array; hold: Hold }

export class Hands {
  readonly poses: Float32Array[] = [];
  readonly holds: Hold[] = [];
  readonly reach = new Float32Array(SHAPES.length);
  private ladder: Rung[] = [];
  private fits = SHAPES.map((s) => FITS.has(s));
  private rest: THREE.Vector3[];
  private tips: THREE.Vector3[];

  constructor(a: ArmAsset) {
    this.rest = a.rest; this.tips = a.tips;
    const find = (s: Shape): Float32Array | null => {
      for (let i = 0, k = s; i < 4; i++, k = LIKE[k]) { const p = a.poses.get(k); if (p) return p; }
      return a.poses.get('relaxed') ?? a.poses.values().next().value ?? null;
    };
    const raw = SHAPES.map((s) => {
      const p = new Float32Array(POSE), f = find(s);
      if (f) p.set(f); else for (let i = 0; i < 15; i++) p[i * 4 + 3] = 1;
      return p;
    });
    SHAPES.forEach((s, i) => {
      const H = HANG[s];
      if (!H || a.poses.has(s) || (s === 'hang2' && a.poses.has('hang'))) return;
      for (let d = 0; d < 5; d++) mixFinger(raw[i], raw[shapeIndex('loose')], d, H[d]);
    });
    const curlOf = (p: Float32Array, d: number) => { let c = 0; for (let j = d * 3; j < d * 3 + 3; j++) c += 2 * Math.acos(Math.min(1, Math.abs(p[j * 4 + 3]))); return c; };
    const curl = (p: Float32Array) => (curlOf(p, 1) + curlOf(p, 2) + curlOf(p, 3)) / 3;
    const open = Math.max(Math.min(curl(raw[shapeIndex('flat')]), curl(raw[shapeIndex('open')])), curl(raw[shapeIndex('relaxed')])), shut = curl(raw[shapeIndex('fist')]), held = curl(raw[shapeIndex('grip')]);
    const fistIndex = curlOf(raw[shapeIndex('fist')], 0);
    SHAPES.forEach((s, i) => {
      const p = raw[i], c = curl(p), span = Math.max(shut - held, 0.2);
      const fist = FITS.has(s) ? 0 : THREE.MathUtils.smoothstep((c - held) / span, 0.6, 0.97) * THREE.MathUtils.smoothstep(curlOf(p, 0) / Math.max(fistIndex, 0.1), 0.7, 0.95);
      const grip = THREE.MathUtils.clamp((c - open) / Math.max(held - open, 0.2), 0, 1);
      const near = s === 'grip_wide' ? 0.6 : FITS.has(s) || s === 'loose' ? 0.5 : 0.25;
      p[60] = s === 'fist' ? 1 : fist; p[61] = s === 'grip' ? 1 : s === 'fist' ? 0 : grip * (1 - fist) * near;
      this.poses.push(p);
      const J = this.joints(p);
      let far = 0.08;
      for (const q of J) far = Math.max(far, q.length());
      this.reach[i] = far;
      this.holds.push(this.holdOf(s, a, J));
    });
    for (const s of LADDER) {
      const i = shapeIndex(s), h = this.holds[i];
      if (a.poses.has(s) && a.meta.holds?.[s] && (!this.ladder.length || h.radius > this.ladder[this.ladder.length - 1].r + 0.002)) this.ladder.push({ r: h.radius, pose: raw[i], hold: h });
    }
    const first = this.ladder[0];
    if (first && first.r > 0.008) {
      const p = mixPose(new Float32Array(POSE), first.pose, raw[shapeIndex('fist')], 0.45), h = makeHold();
      h.at.copy(first.hold.at).addScaledVector(first.hold.normal, 0.006 - first.r); h.axis.copy(first.hold.axis); h.normal.copy(first.hold.normal); h.radius = 0.006;
      this.ladder.unshift({ r: 0.006, pose: p, hold: h });
    }
  }

  joints(p: Float32Array) {
    const out: THREE.Vector3[] = [];
    for (let d = 0; d < 5; d++) {
      const q = new THREE.Quaternion(), at = this.rest[FINGER + d * 3].clone();
      for (let k = 0; k < 3; k++) {
        const j = d * 3 + k, b = FINGER + j;
        out.push(at.clone());
        q.multiply(new THREE.Quaternion().fromArray(p, j * 4));
        const next = k < 2 ? this.rest[b + 1] : this.tips[d];
        at.add(next.clone().sub(this.rest[b]).applyQuaternion(q));
      }
      out.push(at.clone());
    }
    return out;
  }

  private holdOf(s: Shape, a: ArmAsset, J: THREE.Vector3[]): Hold {
    const m = a.meta.holds?.[s], h = makeHold(), knuckle = this.rest[FINGER + 3];
    const mid = (k: number) => { const c = new THREE.Vector3(); for (let d = 0; d < 4; d++) c.add(J[d * 4 + k]); return c.multiplyScalar(0.25); };
    const palm = -0.016;
    if (s === 'point') h.at.copy(J[3]);
    else if (s === 'fist' || s === 'loose') h.at.copy(mid(0).add(mid(1)).add(mid(2)).add(mid(3)).multiplyScalar(0.25));
    else if (s === 'pinch' || s === 'dart') h.at.lerpVectors(J[3], J[19], 0.5);
    else if (s === 'flat' || s === 'open' || s === 'relaxed' || s === 'hang' || s === 'hang2') h.at.set(knuckle.x, knuckle.y + palm, knuckle.z * 0.7);
    else h.at.set(knuckle.x, knuckle.y + palm - (RADIUS[s] ?? 0.02), knuckle.z * 0.95);
    h.radius = RADIUS[s] ?? 0;
    if (m) {
      h.at.copy(v3(m.at, h.at)); h.axis.copy(v3(m.axis, h.axis)); h.normal.copy(v3(m.normal, h.normal));
      if (Number.isFinite(m.radius) && m.radius! > 0) h.radius = m.radius!;
    }
    if (h.axis.lengthSq() < 1e-8) h.axis.set(-1, 0, 0);
    if (h.normal.lengthSq() < 1e-8) h.normal.set(0, -1, 0);
    h.axis.normalize(); h.normal.normalize();
    return h;
  }

  private rung(r: number) {
    const L = this.ladder;
    let i = 0;
    while (i < L.length - 2 && r > L[i + 1].r) i++;
    return i;
  }

  pose(i: number, radius: number, out: Float32Array) {
    const L = this.ladder;
    if (!(radius > 0) || !this.fits[i] || L.length < 2) { out.set(this.poses[i]); return out; }
    const k = this.rung(radius), A = L[k], B = L[k + 1];
    return mixPose(out, A.pose, B.pose, THREE.MathUtils.clamp((radius - A.r) / (B.r - A.r), 0, 1));
  }

  bend(p: Float32Array, curl: ArrayLike<number>) {
    for (let d = 0; d < 5; d++) {
      const c = curl[d];
      if (c > 1e-3) mixFinger(p, this.poses[shapeIndex('fist')], d, Math.min(1, c));
      else if (c < -1e-3) mixFinger(p, this.poses[shapeIndex('flat')], d, Math.min(1, -c));
    }
    return p;
  }

  hold(i: number, radius: number, out: Hold) {
    const L = this.ladder, own = this.holds[i];
    out.axis.copy(own.axis); out.normal.copy(own.normal);
    if (!(radius > 0)) { out.at.copy(own.at); out.radius = own.radius; return out; }
    out.radius = radius;
    if (!this.fits[i] || L.length < 2) {
      out.at.copy(own.at).addScaledVector(own.normal, own.radius > 0 ? THREE.MathUtils.clamp(radius - own.radius, -own.radius, 0.1) : 0);
      return out;
    }
    const k = this.rung(radius), A = L[k], B = L[k + 1], t = (radius - A.r) / (B.r - A.r), c = THREE.MathUtils.clamp(t, 0, 1);
    out.at.lerpVectors(A.hold.at, B.hold.at, c);
    if (t > 1) out.at.addScaledVector(B.hold.normal, Math.min(radius - B.r, 0.2));
    if (t < 0) out.at.addScaledVector(A.hold.normal, radius - A.r);
    out.normal.lerpVectors(A.hold.normal, B.hold.normal, c).normalize();
    if (A.hold.axis.dot(B.hold.axis) >= 0.7) out.axis.lerpVectors(A.hold.axis, B.hold.axis, c).normalize();
    else out.axis.copy(c < 0.75 ? A.hold.axis : B.hold.axis);
    return out;
  }
}
