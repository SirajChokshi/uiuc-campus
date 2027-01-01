import type { Ctx } from '../core/types.ts';
import { homeLeave } from '../core/homes-leave.ts';
import { latecomers } from '../core/seamless/indoor-view.ts';
import { KeptHome } from '../modules/homes/seamless/tripcalm-keep.ts';
import { cut, type Any, type Lane } from './api.ts';
import { KeepHome } from './homes-keep.ts';

let kept: KeptHome | null = null;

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
      if (was === env.within) return;
      follow(ctx);
      kept?.join();
    };
    kept = new KeptHome(ctx.scene, latecomers);
    cut.notes.homes = keep.stats;
    follow(ctx);
    kept.join();
    cut.notes.homesKept = kept.stats;
  },
  lateUpdate(_dt, ctx) { follow(ctx); },
};

function follow(ctx: Ctx) {
  const p = ctx.services.player?.position;
  if (p) kept?.follow(p, ctx.time);
}
