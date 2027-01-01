import type { Bounds } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';

const QUIET = 20;
const told = new WeakMap<object, number>();

export function atEdge(ctx: Ctx, pushing: boolean) {
  if (!pushing || ctx.time - (told.get(ctx) ?? -Infinity) < QUIET) return;
  told.set(ctx, ctx.time);
  ctx.services.hud?.toast("You've reached the edge of the map", 2.5);
}

export const inMap = (b: Bounds, x: number, z: number) => x >= b.minX + 1 && x <= b.maxX - 1 && z >= b.minZ + 1 && z <= b.maxZ - 1;
