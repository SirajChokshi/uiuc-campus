
import { outside, reach, type Opening } from './peek-opening.ts';
import type { PeekTier } from './peek-sites.ts';

const STILL = 1;
const AHEAD = 60, STEP = 4;
const SLACK = 5;

function nearest(O: Opening[], x: number, y: number, z: number) {
  let d = Infinity;
  for (const o of O) if (outside(o, x, y, z)) d = Math.min(d, reach(o, x, y, z));
  return d;
}

export function worthLoading(ride: { kind?: string } | null | undefined, v: { x: number; z: number } | undefined, O: Opening[], d: number, x: number, y: number, z: number, tier: PeekTier) {
  if (!ride || !v || ride.kind === 'bike' || ride.kind === 'scooter') return true;
  if (d <= tier.near + SLACK) return true;
  const sp = Math.hypot(v.x, v.z);
  if (sp < STILL) return d <= tier.load;
  for (let s = STEP; s <= AHEAD; s += STEP) if (nearest(O, x + (v.x / sp) * s, y, z + (v.z / sp) * s) <= tier.near + SLACK) return true;
  return false;
}
