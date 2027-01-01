
import type { Fix } from './walkin-dh-fix.ts';
import { sheer, stoopOf } from './walkin-dh-stoop.ts';
import type { Site } from './walkin-dh-steps-hook.ts';
import { lay, risersFor, type Layout } from './walkin-dh-steps-plan.ts';

const LIP = 0.03;
const NARROW = 1.2, WIDE = 3;

export function ledgeFix(id: string, exit: string): NonNullable<Fix['exits']>[string] | undefined {
  const s = stoopOf(id, exit);
  return s && sheer(s) ? { side: 'out', inY: s.sillY, outY: s.outY, landing: s.landing } : undefined;
}

export function offLedge(site: Site, base: Layout | null): Layout | null | undefined {
  const s = stoopOf(site.door), f = site.frame;
  if (!s || !sheer(s) || s.nx * f.nx + s.nz * f.nz < 0.95) return undefined;
  const dx = s.x - f.x, dz = s.z - f.z, off = dx * f.nx + dz * f.nz, side = dz * f.nx - dx * f.nz + s.shift;
  const inY = site.ask.inY;
  if (Math.abs(off) > 3 || Math.abs(side) > 1.5 || Math.abs(f.y + inY - s.sillY) > 0.1) return base;
  const half = Math.min(WIDE, Math.max(NARROW, s.span)) / 2 + LIP / 2, landing = off + s.landing + LIP;
  const ask = { ...site.ask, inY: Math.max(inY, s.sillY - f.y) + 0.005, s0: side - half, s1: side + half, side: 'out' as const, landing, outRun: Math.max(site.ask.outRun, landing - site.ask.front + roomFor(inY - site.ask.outY)), ramp: false, sinkIn: false };
  let L = lay(ask);
  for (let i = 0; L && i < 2; i++) {
    const g = site.ground(L.a1 + 0.15, side);
    if (!Number.isFinite(g) || Math.abs(g - L.outY) < 0.02 || Math.abs(g - L.outY) > 0.3) break;
    L = lay({ ...ask, outY: g }) ?? L;
  }
  return L;
}
const roomFor = (rise: number) => risersFor(rise) * 0.36 + 0.8;
