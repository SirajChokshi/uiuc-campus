
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { Cleared, type ClearOptions, type Pits } from './seatfloor-pits.ts';

const G = globalThis as Any;
let own: Cleared | null = null;

export const clearing: {
  now: Cleared | null;
  yields: boolean;
  through?: (c: Pits) => () => void;
} = { now: null, yields: false };

export function startClearing(ctx: Ctx, wired = false): Cleared {
  const D = G.__doorgen;
  if (D?.cleared && typeof D.clear === 'function') { clearing.yields = wired; return (clearing.now = D.cleared as Cleared); }
  clearing.yields = false;
  const C = (own = new Cleared());
  C.terrain = (x, z) => ctx.geo.height(x, z);
  ctx.events.on('game:ready', () => C.warm());
  return (clearing.now = C);
}

export function clearHere(c: Pits & { authored?: boolean }): (() => void) | null {
  if (!clearing.now || clearing.yields) return null;
  const o: ClearOptions = c.authored ? { take: 'ground', by: 'authored' } : { by: 'interiors' };
  return own ? own.clear(c, o) : G.__doorgen.clear(c, o);
}
