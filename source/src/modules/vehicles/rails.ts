import type { RailClearance } from '../world/api.ts';
import type { SpawnSpot } from './api.ts';
import type { Fit, Ground } from './roadlife/ground.ts';

export const BESIDE = 1.5;
const TALL = 3.5;

interface Body { w: number; l: number; two?: unknown }
type Finder = Pick<Ground, 'inside' | 'y' | 'lane' | 'open'>;

export function clearOfRails(rails: RailClearance | undefined, x: number, z: number, yaw: number, w: number, l: number, y?: number) {
  return !rails || rails.clearBox(x, z, yaw, w + 2 * BESIDE, l + 2 * BESIDE, TALL, y);
}

export function offRails(rails: RailClearance, find: Finder, ground: (x: number, z: number) => number, b: Body, x: number, z: number, yaw: number, skip?: Fit['skip']): SpawnSpot | null {
  const f: Fit = { hw: b.w / 2, hl: b.l / 2, pad: b.two ? 0.2 : 0.4, skip };
  const found = b.two
    ? find.open(x, z, yaw, 30, { ...f, near: ground(x, z) })
    : find.lane(x, z, 120, f, yaw) ?? find.open(x, z, yaw, 60, { ...f, near: ground(x, z) });
  if (found) return found;
  const at = rails.aside(x, z, Math.hypot(f.hw, f.hl) + 2 * BESIDE, { height: TALL, reach: 40, fits: (px, pz) => find.inside(px, pz, f.hl + 2) });
  return at && { x: at[0], y: find.y(at[0], at[1], ground(at[0], at[1])), z: at[1], yaw };
}
