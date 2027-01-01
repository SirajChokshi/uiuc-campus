import type { Ctx } from '../../../core/types.ts';
import { guardOffers } from '../peaceful-offers/guard.ts';
import { seatCards } from './cards.ts';
import { Desk, type Loop } from './desk.ts';

interface Game {
  flow?: Loop & { cards: object };
  active?: { kind: string } | null;
  mapped?: boolean;
}

export function keyOffers(ctx: Ctx, game: object): (dt: number) => void {
  const calm = guardOffers(game), offers = keyLoop(ctx, game);
  return (dt) => { calm(); offers(dt); };
}

function keyLoop(ctx: Ctx, game: object): (dt: number) => void {
  const g = game as Game, f = g.flow;
  if (!ctx.input?.controls || !f?.cards) return () => {};
  const desk = new Desk(ctx, f);
  seatCards(f.cards, desk);
  ctx.events?.on('game:pause', ({ paused }) => { if (paused && g.active?.kind === 'intro' && ctx.ui?.querySelector?.('.gc-bigmap:not([hidden])')) g.mapped = true; });
  return (dt) => desk.tick(dt);
}
