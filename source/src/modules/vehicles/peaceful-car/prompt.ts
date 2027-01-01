import type { Interaction } from '../../../core/interactions.ts';
import { MY_CAR } from '../../../core/keys/keys-text/slices.ts';
import { key } from '../../../core/keys/prompt.ts';
import type { Ctx } from '../../../core/types.ts';

export const BELOW = -1.5;
export const CALL = -2;
export const CALL_SKATING = -6;

export const callRank = (ctx: Ctx) => (ctx.services.skate?.riding ? CALL_SKATING : CALL);

export const taken = (ctx: Ctx, mine: Interaction) => ctx.interactions.active.some((q) => q.action === 'vehicle' && q.item !== mine && !!q.label);

export function yieldTo(ctx: Ctx, F: { promptAt: Interaction['at']; target: unknown }, is: (v: any) => boolean, refused: () => boolean = () => false) {
  const items = (ctx.interactions as unknown as { items?: Iterable<Interaction> }).items ?? [];
  for (const i of items) {
    if (i.at !== F.promptAt || i.action !== 'vehicle') continue;
    const rank = i.priority ?? 0, low = rank > 0 ? BELOW - 0.1 : BELOW;
    Object.defineProperty(i, 'priority', { configurable: true, enumerable: true, get: () => (is(F.target) ? low : refused() ? callRank(ctx) - 1 : rank) });
  }
}

export function callWords(ctx: Ctx, mine: readonly Interaction[]) {
  const active = ctx.interactions?.active ?? [];
  const on = (a: string) => active.find((q) => q.action === a && !!q.label);
  const f = on('vehicle'), e = on('interact');
  if (!f || mine.includes(f.item)) return `Press ${key('vehicle', 'foot')} on foot`;
  if (!e || mine.includes(e.item)) return `Press ${key('interact', 'foot')} on foot`;
  return `Hold ${key('wheel', 'foot')} and choose ${MY_CAR}`;
}
