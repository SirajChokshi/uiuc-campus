import type { Ctx } from '../core/types.ts';
import { cut, type Lane } from './api.ts';
import { HomeHop } from './homehop.ts';


let hop: HomeHop | null = null, since = 0;

export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.capture || ctx.config.params.get('homehop') !== 'on') return;
    hop = HomeHop.of(ctx, cut.engine);
    if (hop) cut.notes.homehop = hop.stats;
  },
  lateUpdate(dt) {
    if (!hop || (since += dt) < 0.25) return;
    hop.tick(since);
    since = 0;
  },
};
