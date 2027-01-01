import type { Blow } from '../api.ts';
import { clamp, ramp } from '../panels/motion.ts';
import { BUMPER_F, BUMPER_R, MIRROR_L, MIRROR_R } from './code.ts';

export const NAMES = ['mirrorL', 'mirrorR', 'bumperF', 'bumperR'] as const;

export const LOOSENS = [0.36, 0.36, 0.5, 0.5];
export const TEARS = [0.8, 0.8, Infinity, Infinity];
export const LEAST = 0.2;
export const MENDED = 0.6;

export const gain = (tough = 1) => clamp(1 / Math.sqrt(Math.max(0.1, tough)), 1, 1.6);

const fade = (near: number, far: number, d: number) => 1 - ramp(near, far, d);

export function shares(b: Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread'>, hw: number, hl: number, mirror: number, out: Float32Array) {
  out.fill(0);
  const end = ramp(0.3, 0.7, Math.abs(b.nz)), side = ramp(0.3, 0.7, Math.abs(b.nx)), spread = Math.min(b.spread, 1.3);
  const front = b.z < 0, right = (side > 0 ? b.nx : b.x) > 0 ? 1 : 0;
  const fromEnd = Math.max(0, hl - Math.abs(b.z)), corner = ramp(0.4, 0.95, Math.abs(b.x) / hw);
  out[front ? BUMPER_F : BUMPER_R] = Math.max(end, side * 0.7 * fade(0.4, 1.4, fromEnd - spread * 0.5));
  const gap = Math.abs(b.z - mirror) - spread;
  const jolt = front ? end * (0.45 + 0.25 * corner) * fade(1.5, 3.5, mirror + hl) : 0;
  out[MIRROR_L + right] = Math.max(side * fade(0.6, 2.2, gap), jolt);
  if (front && end > 0) out[MIRROR_L + 1 - right] = jolt * (1 - corner) * 0.9;
  return out;
}

export const gather = (was: number, a: number) => Math.min(1.5, Math.max(was, a) + Math.min(was, a) * 0.4);

export function worn(z: ArrayLike<number>, i: number) {
  if (i === BUMPER_F) return Math.max(z[0], z[1]);
  if (i === BUMPER_R) return Math.max(z[2], z[3]);
  const r = i - MIRROR_L;
  return Math.max(z[4 + r * 2], z[5 + r * 2]) * 0.9 + z[r] * 0.25;
}
