import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Landing } from './mqlod-land.ts';

let land: Landing | null = null;

export const lane: Lane = {
  start(ctx: Ctx) {
    const e = cut.engine;
    if (ctx.config.capture || ctx.config.params.has('prompt') || !(e?.app as Any)?.landing) return;
    ctx.events.on('game:ready', () => {
      const until = performance.now() + 60000;
      const wait = () => {
        if (!(window as Any).game?.ready && performance.now() < until) { setTimeout(wait, 100); return; }
        land = new Landing(ctx, e!); cut.notes.mqlod = land.stats;
      };
      wait();
    });
  },
  settle: async (x, z) => { await land?.beside(x, z); },
};
