import type { BrawlClipInfo } from '../../characters/api.ts';
import { wayOf, type Way } from '../melee/rules.ts';

export const fallsThatWay = (k: BrawlClipInfo | undefined) => !!k && (k.recorded || !!k.aimed);

export function asideWay(way: Way, yaw: number, fx: number, fz: number, has: (w: Way) => boolean): Way {
  const w = wayOf(yaw, fx, fz);
  return w === 'back' || has(w) ? w : way;
}

export function fallFor(yaw: number, across: readonly [number, number], dx: number, dz: number, sx: number, sz: number): { way: Way; fx: number; fz: number } {
  const way = wayOf(yaw, dx, dz);
  if (way !== 'back' || Math.hypot(across[0], across[1]) < 0.8) return { way, fx: dx, fz: dz };
  const swung = wayOf(yaw, sx, sz);
  return swung === 'left' || swung === 'right' ? { way: swung, fx: sx, fz: sz } : { way, fx: dx, fz: dz };
}
