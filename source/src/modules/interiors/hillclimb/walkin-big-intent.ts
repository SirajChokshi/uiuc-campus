
import type { Gate, Mover } from '../ewperf/inwalk-pick.ts';

const CLOSE = 8;
const STRAIGHT = 0.65, MISS = 1.5, SPREAD = 0.12;
export const STEADY = 0.4;
const ASIDE = 0.45, OFF = 3, WIDE = 0.2;

interface Aim { d: number; speed: number; into: number; miss: number; run: number; off: number }

function aimOf(m: Mover, g: Gate): Aim {
  const dx = g.x - m.x, dz = g.z - m.z, d = Math.hypot(dx, dz) || 1e-3, speed = Math.hypot(m.vx, m.vz), n = speed || 1;
  const vx = m.vx / n, vz = m.vz / n, into = -(vx * g.nx + vz * g.nz), front = -(dx * g.nx + dz * g.nz);
  const run = Math.max(0, front) / Math.max(into, 0.05), hx = m.x + vx * run - g.x, hz = m.z + vz * run - g.z;
  return { d, speed, into, run, miss: Math.abs(hz * g.nx - hx * g.nz), off: Math.abs(dz * vx - dx * vz) };
}

export function straight(m: Mover, g: Gate) {
  const a = aimOf(m, g);
  return a.speed >= 0.8 && a.into > STRAIGHT && a.miss < MISS + a.run * SPREAD;
}

export function aside(m: Mover, g: Gate) {
  const a = aimOf(m, g);
  return a.d >= CLOSE && a.speed >= 0.8 && (a.into < ASIDE || a.off > OFF + a.d * WIDE);
}

export class Steady<T extends object> {
  private since = new WeakMap<T, { from: number; last: number }>();

  holds(t: T, ok: boolean, now: number) {
    if (!ok) { this.since.delete(t); return false; }
    let s = this.since.get(t);
    if (!s || now - s.last > 0.5) this.since.set(t, (s = { from: now, last: now }));
    s.last = now;
    return now - s.from >= STEADY - 1e-6;
  }
}
