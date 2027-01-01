import type { Ctx } from '../../../../../core/types.ts';
import type { CastBrawls } from '../../../../pedestrians/api.ts';
import type { Fighter } from '../../../../player/api.ts';

export function watchBouts(ctx: Ctx, C: CastBrawls) {
  const ev = ctx.events, of = (f: Fighter | undefined) => (f && !f.scripted ? C.lesson(f) : null);
  ev.on('melee:swing', (e) => { if (e.by === 'player') C.swung(); });
  ev.on('melee:hit', (e) => {
    if (e.by !== 'opponent') return;
    const l = of(e.fighter);
    if (e.outcome === 'blocked') l?.passed(); else l?.landed(e.damage);
  });
  ev.on('melee:evade', (e) => of(e.fighter)?.passed());
}
