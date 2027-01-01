import { exitwarm } from '../core/exitwarm.ts';
import { aheadOfTrip } from '../core/seamless/tripnow-ahead.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Lane } from './api.ts';
import { BOOT, ExitWarm, TRIP } from './exitwarm.ts';
import { homeHooks } from './inbind-hooks.ts';
import { likeHome } from './tripnow-ahead.ts';

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture || ctx.config.params.get('exitwarm') === 'off' || !cut.engine) return;
    const W = ExitWarm.of(ctx);
    if (!W) return;
    cut.notes.exitwarm = W.report;
    exitwarm.boot = () => W.hold(BOOT);
    homeHooks.leave = () => W.holdAfter(TRIP, covered);
    aheadOfTrip.outside = (s) => W.ahead(likeHome(s), s.going);
  },
};
