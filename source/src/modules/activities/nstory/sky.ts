import type { Action } from '../../../core/input.ts';
import type { Ctx } from '../../../core/types.ts';
import { exposeAllowed } from '../peaceful-missions/guard.ts';

const QUIET = 6;

export function skyHeld(S: Ctx['services']): string {
  if ((S.police?.level ?? 0) > 0) return 'Lose the police first';
  return S.activities?.holdsTravel ? 'Finish or abandon the activity first' : '';
}

export function guardSky(ctx: Ctx) {
  exposeAllowed(ctx.services.activities);
  let told = -Infinity;
  ctx.input.veto = (a: Action, fresh: boolean) => {
    if (a !== 'time' && a !== 'weather') return false;
    const why = skyHeld(ctx.services);
    if (!why) return false;
    if (fresh && (ctx.time - told > QUIET || ctx.time < told)) {
      told = ctx.time;
      ctx.services.hud?.toast(`Can’t change the ${a} now. ${why}`, 2.5);
    }
    return true;
  };
}
