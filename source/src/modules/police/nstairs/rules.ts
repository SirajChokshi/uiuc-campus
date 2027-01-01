import type { XZ } from '../../../core/data.ts';

const at = (level: number, row: number[]) => row[Math.min(row.length, Math.max(1, level)) - 1];

export const leadFor = (level: number) => at(level, [10, 12, 15, 18, 22]);
export const graceFor = (level: number) => at(level, [0.8, 0.9, 1, 1.1, 1.4]);
export const patienceFor = (level: number) => at(level, [12, 14, 15, 18, 24]);
export const paceFor = (level: number, total: number, roomy = 0) => (5 + 2 * roomy) * (at(level, [0.82, 0.84, 0.86, 0.89, 0.95]) + (level >= 4 ? Math.min(0.15, Math.max(0, total - 45) * 0.008) : 0));
export const wearFor = (level: number) => at(level, [0.35, 0.33, 0.3, 0.24, 0.15]);
export const breathFor = (level: number) => at(level, [7, 8, 8, 9, 12]);
export const WINDED = 5;
export const hunchFor = (level: number) => at(level, [0.1, 0.15, 0.2, 0.3, 0.5]);
export const SWEEP = 2.4;

export function earshot(speed: number, level: number) {
  const k = 0.8 + level * 0.1;
  return speed > 3.8 ? 8 * k : speed > 2.2 ? 4.5 * k : speed > 0.8 ? 2 * k : 0;
}

export function notices(fx: number, fz: number, dx: number, dz: number, moving = true) {
  const d = Math.hypot(dx, dz);
  return d < 3.5 || (d < (moving ? 20 : 14) && (fx * dx + fz * dz) / d > 0.5);
}

export const makesOut = (d: number) => (d < 5 ? 0 : 0.3 + (d - 5) * 0.06);

export interface Sweep {
  from: XZ; dir: XZ;
  done: XZ[];
  hunch: XZ; pull: number;
}

export function nextSpot(spots: readonly XZ[], s: Sweep, rnd: () => number): XZ | null {
  let best: XZ | null = null, top = -Infinity;
  const hx = s.hunch[0] - s.from[0], hz = s.hunch[1] - s.from[1], hl = Math.hypot(hx, hz) || 1;
  for (const q of spots) {
    const dx = q[0] - s.from[0], dz = q[1] - s.from[1], d = Math.hypot(dx, dz) || 1;
    let room = 14;
    for (const o of s.done) room = Math.min(room, Math.hypot(o[0] - q[0], o[1] - q[1]));
    const on = (dx * s.dir[0] + dz * s.dir[1]) / d, toward = (dx * hx + dz * hz) / (d * hl);
    const score = on * 4 * (1 - s.pull) + toward * 8 * s.pull + room * 0.8 + rnd() * 4;
    if (score > top) { top = score; best = q; }
  }
  return best;
}
