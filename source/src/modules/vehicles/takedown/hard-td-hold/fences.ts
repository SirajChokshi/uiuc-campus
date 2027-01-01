import type { RAPIER } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Breakable } from '../../../world/api.ts';

const STOUT = 6;

export function fenceHolds(p: Breakable | undefined, player: boolean) {
  if (!p?.panel || p.down || !p.post) return false;
  return !player || ((p as Breakable & { speed?: number }).speed ?? 0) >= STOUT;
}

export const fenceOf = (ctx: Ctx, c: RAPIER.Collider | undefined): Breakable | undefined => (c ? ctx.services.world?.breakables?.of(c) : undefined);
