import { clamp, type Slab } from './boxes.ts';

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);

export interface Clearance {
  side: number;
  across: number;
  away: number; turn: number;
}

export function clearance(a: Slab, b: Slab, speed: number, was: number): Clearance | null {
  const dx = b.x - a.x, dz = b.z - a.z, rx = -a.fz, rz = a.fx, ahead = dx * a.fx + dz * a.fz, off = dx * rx + dz * rz;
  const wide = a.hw + reach(b, rx, rz), long = a.hl + reach(b, a.fx, a.fz);
  if (ahead < 0.5 || ahead > long + 0.6 || Math.abs(off) > wide + 0.3) return null;
  const side = was || (Math.abs(off) > 0.15 ? Math.sign(off) : b.fx * rx + b.fz * rz >= 0 ? 1 : -1);
  const across = clamp((0.95 - Math.abs(b.fx * a.fx + b.fz * a.fz)) / 0.5, 0, 1);
  let rate = 0;
  if (across > 0 && speed > 0.5) {
    rate = -side * 1.4;
    rate *= clamp(speed / 5, 0, 1);
  }
  return { side, across, away: (0.8 + 1.4 * across) * clamp(0.5 + speed / 8, 0, 1.2), turn: rate };
}

export const toward = (v: number, goal: number, by: number) => v + clamp(goal - v, -by, by);
