import { Quaternion, Vector3, type Material } from 'three/webgpu';
import { HIPS, shin, thigh } from '../../../rig.ts';

export const KNEE = 0, HIP = 1;
export type Driver = [joint: number, side: number, lo: number, hi: number, settle?: number];

export interface Wrap {
  x: number; z: number; lean?: number; side: number;
  y0: number; y1: number;
  r: number; depth: number;
  a: number; b?: number; map: number; more?: number;
}

export interface Spec {
  gain?: number;
  drivers: Driver[];
  groups: number[][];
  trousers?: boolean;
  relief?: { w: number; h: number; wraps: Wrap[]; data: string; bump?: number; shade?: number; dark?: number; lift?: number };
}

export const MAX_DRIVERS = 16, MAX_GROUPS = 3;

export function specOf(m: Material | Material[] | undefined): Spec | null {
  const s = (m as Material | undefined)?.userData?.cloth_sim as Spec | undefined;
  return s && typeof s === 'object' && Array.isArray(s.drivers) && Array.isArray(s.groups) && s.drivers.length <= MAX_DRIVERS ? s : null;
}

const qa = new Quaternion(), qb = new Quaternion(), d = new Vector3();
const ramp = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const sm = (x: number, a: number, b: number) => { const t = ramp(x, a, b); return t * t * (3 - 2 * t); };

export const SEATED = 4;
export const readings = () => new Float32Array(SEATED + 1);

export function angles(t: Float32Array, at: number, out: Float32Array) {
  const down = (p: number, b: number) => d.set(0, -1, 0).applyQuaternion(qa.fromArray(t, at + p * 8).invert().multiply(qb.fromArray(t, at + b * 8)));
  for (let s = 0; s < 2; s++) {
    out[s] = Math.acos(Math.min(1, Math.max(-1, -down(thigh(s), shin(s)).y)));
    const h = down(HIPS, thigh(s));
    out[2 + s] = Math.atan2(-h.z, -h.y);
  }
  out[SEATED] = sm(Math.min(out[2], out[3]), 0.8, 1.2);
  return out;
}

export function drive(D: Driver, A: Float32Array) {
  const w = sm(A[(D[0] === HIP ? 2 : 0) + (D[1] ? 1 : 0)], D[2], D[3]);
  return D[4] ? w * (1 - D[4] * A[SEATED]) : w;
}
