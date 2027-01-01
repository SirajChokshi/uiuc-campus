import { homeLeave } from '../core/homes-leave.ts';
import { latecomers } from '../core/seamless/indoor-view.ts';
import { cut, type Any, type Lane } from './api.ts';
import { KeepHome } from './homes-keep.ts';

export const lane: Lane = {
  start(ctx) {
    const env: Any = ctx.services.env;
    if (!env?.movers || typeof env.cross !== 'function' || ctx.config.params.get('homeskeep') === 'off') return;
    const keep = new KeepHome(ctx.scene, latecomers, () => ctx.time);
    homeLeave.chosen = () => { if (env.within) keep.chose((ctx.services.interiors as Any)?.inside?.building?.id); };
    const cross = env.cross;
    env.cross = function (within: boolean) {
      const was = env.within;
      cross.call(env, within);
      if (was !== env.within) keep.crossed(!!env.within);
    };
    cut.notes.homes = keep.stats;
  },
};
