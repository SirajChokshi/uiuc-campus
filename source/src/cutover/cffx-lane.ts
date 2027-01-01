import { pacingOf } from '../core/pipelines.ts';
import { cut, type Any, type Lane } from './api.ts';
import { EffectWarm } from './cffx-warm.ts';

export const lane: Lane = {
  start(ctx) {
    const env: Any = ctx.services.env, movers = env?.movers;
    if (!movers?.paint) return;
    const warm = new EffectWarm(ctx.scene, (o) => { const p = pacingOf(ctx.renderer); return !!p?.pacing && p.drew(o); }), paint = movers.paint;
    cut.notes.cffxWarm = warm.stats;
    movers.paint = function (over: boolean) {
      if (warm.done || env.housed || env.indoors || !pacingOf(ctx.renderer)) { paint.call(this, over); return; }
      warm.around(() => paint.call(this, over));
    };
  },
};
