import type { Ctx } from '../../../core/types.ts';
import { addRiderTicker, setReactor } from '../riders-shared/punch.ts';
import { Reactions } from './react.ts';

let now: Reactions | null = null, owner: Ctx | null = null;
const of = (ctx: Ctx) => {
  if (!now || owner !== ctx) { owner = ctx; now = new Reactions(ctx); }
  return now;
};

setReactor((ctx, d) => of(ctx).up(d));
addRiderTicker((ctx, all, dt) => of(ctx).tick(all, dt));

export const riderReactions = () => now?.log ?? [];
