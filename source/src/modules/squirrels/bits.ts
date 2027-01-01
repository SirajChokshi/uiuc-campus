import type { Snack } from './sim.ts';

export const SNACKS = 4;
export interface Loose { x: number; y: number; z: number; spin: number; yaw: number; size: number }

export function looseSnacks(snacks: readonly Snack[], out: Loose[]) {
  let n = 0;
  for (let i = 0; i < snacks.length && n < SNACKS; i++) {
    const k = snacks[i];
    if (k.t < 0 || k.t >= 1e8) continue;
    const o = (out[n++] ??= { x: 0, y: 0, z: 0, spin: 0, yaw: 0, size: 0 }), since = k.t - k.dur;
    o.x = k.x; o.z = k.z; o.y = k.y + 0.011 + (k.landed && since < 0.25 ? Math.sin((since / 0.25) * Math.PI) * 0.05 : 0);
    o.spin = k.landed ? 0 : k.t * 14; o.yaw = k.tx * 3.1; o.size = 1.25 * Math.min(1, Math.max(0, (45 - k.age) / 1));
  }
  return n;
}
