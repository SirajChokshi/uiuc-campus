import type { Blow } from '../api.ts';

export const FRONT = 0, REAR = 2;

export type Cause = 'crash' | 'land' | 'slide' | 'over';

export const clamp01 = (x: number) => (x > 0 ? Math.min(1, x) : 0);
export const ramp = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));
export const smooth = (a: number, b: number, x: number) => { const t = ramp(a, b, x); return t * t * (3 - 2 * t); };
export const hash = (n: number) => { const q = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return q - Math.floor(q); };

export const FROM = { fixed: 5.5, car: 4, ride: 6 } as const;
export type Met = keyof typeof FROM;

export function crashMark(force: number, met: Met) {
  const from = FROM[met];
  if (!(force >= from)) return 0;
  const full = met === 'car' ? 22 : met === 'ride' ? 20 : 17;
  const k = 0.18 + 0.82 * Math.pow(ramp(from, full, force), 0.75);
  return met === 'ride' ? k * 0.7 : k;
}

export const slideMark = (force: number) => (force >= 4 ? 0.25 + 0.6 * ramp(4, 16, force) : 0);
export const landMark = (force: number) => 0.3 + 0.6 * ramp(10, 20, force);
export const overMark = (speed: number) => (speed >= 2.5 ? 0.4 + 0.55 * ramp(2.5, 16, speed) : 0);

export const gather = (had: number, more: number) => (more < 0.03 ? had : Math.min(1, Math.max(had, more) + 0.45 * Math.min(had, more)));

type Hit = Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread' | 'amount'>;

export function reach(b: Hit, cause: Cause, z: number, r: number) {
  const fore = z < 0 ? -1 : 1;
  if (cause === 'land') return fore < 0 ? 0.9 : 0.75;
  if (cause === 'slide') return 0;
  const gap = Math.abs(b.z - z) - Math.min(b.spread, 0.6);
  if (cause === 'over') return 0.7 + 0.3 * (1 - smooth(0, 0.6, gap));
  const end = smooth(0.35, 0.75, b.nz * fore), side = smooth(0.35, 0.75, Math.abs(b.nx));
  return Math.max(end, 0.85 * side * (1 - smooth(r * 0.2, r + 0.5, gap)));
}

export interface Build { give: number;   stout: boolean;   lamps: boolean }

export function buildOf(kind: string, name: string, motor: boolean, share: boolean, r: number): Build {
  if (/moped/i.test(name)) return { give: 0.7, stout: true, lamps: true };
  if (kind === 'scooter') return { give: 0.85, stout: r < 0.26, lamps: true };
  return { give: share ? 0.85 : 1, stout: false, lamps: motor || share };
}

export function bendOf(a: number, share: number, cause: Cause, B: Build) {
  const k = a * share * B.give * (cause === 'over' ? 1.25 : 1);
  return ramp(B.stout ? 0.25 : 0.15, B.stout ? 1.05 : 0.95, k);
}

export function bursts(a: number, share: number, had: number, cause: Cause, B: Build) {
  if (cause === 'slide' || share < 0.75) return false;
  const need = (cause === 'over' ? 0.6 : 0.82) + (B.stout ? 0.1 : 0);
  return a >= need || (had >= 0.5 && a >= need - 0.2);
}

export const CRACKS = 0.2, DEAD = 0.7;

export function lampHarm(b: Hit, cause: Cause, front: boolean, B: Build) {
  const a = b.amount, fore = front ? -1 : 1;
  let k: number;
  if (cause === 'land') k = 0.3;
  else if (cause === 'slide') k = front ? 0.5 : 0.35;
  else if (cause === 'over') k = 0.7 + 0.6 * ramp(-0.3, 0.4, b.z * fore);
  else k = Math.max(1.2 * smooth(0.35, 0.75, b.nz * fore), 0.8 * smooth(0.35, 0.75, Math.abs(b.nx)) * ramp(-0.4, 0.3, b.z * fore));
  const harm = a * k * (B.lamps ? 1 : 0.75);
  return harm < (B.lamps ? 0.42 : 0.6) ? 0 : clamp01(harm);
}
