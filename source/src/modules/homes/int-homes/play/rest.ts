import type { Ctx } from '../../../../core/types.ts';
import type { MenuItem } from '../../../hud/api.ts';

export const unrest = (ctx: Ctx) => ((ctx.services.police?.level ?? 0) > 0 ? 'Lose the police first' : undefined);

export function restItems(ctx: Ctx, items: MenuItem[]): MenuItem[] {
  const why = unrest(ctx);
  return why ? items.map((i) => ({ ...i, detail: why, disabled: true })) : items;
}

export function mayRest(ctx: Ctx) {
  const why = unrest(ctx);
  if (why) ctx.services.hud?.toast(why, 3);
  return !why;
}
