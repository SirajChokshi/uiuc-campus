import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist } from '../graph.ts';

const offeredAt = new WeakMap<object, { at: XZ; left: boolean }>();

export function retryRank(offer: object, ctx: Ctx, here: XZ, first: number, last: number) {
  let o = offeredAt.get(offer);
  if (!o) offeredAt.set(offer, (o = { at: here, left: false }));
  if (!o.left && dist(o.at, here) > 2.5) o.left = true;
  return o.left && ctx.services.player.mode === 'foot' ? last : first;
}
