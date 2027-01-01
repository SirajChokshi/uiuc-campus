import { openTo } from '../../../core/seamless/threshold.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Estate } from '../estate.ts';

export function keepOcclusion(ctx: Ctx, homes: readonly Pick<Estate, 'b' | 'here'>[]) {
  if (homes.length && ctx.camera) openTo(ctx.camera, () => {
    const id = ctx.services.interiors?.inside?.building.id;
    return homes.some((e) => e.here && e.b.id === id);
  });
}
