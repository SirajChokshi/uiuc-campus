
import { spawnGuard } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { collide } from './collide.ts';
import { followFit, openFit, settleFit } from './recess-follow.ts';
import { fuel, watchShapes, type Wrap } from './recess-shapes.ts';

const declared = (ctx: Ctx) => !!ctx.assets?.find?.('storefronts').some((e: Any) => e.extra?.storefront?.wall_cut);
let lay: ((wrap: Wrap) => boolean) | null = null, game: Ctx | null = null;

export const lane: Lane = {
  async open(ctx) {
    if (declared(ctx)) lay = watchShapes(spawnGuard(ctx));
    game = ctx;
    void openFit(ctx);
    await fuel.load?.(ctx);
  },
  async settle(x, z) {
    if (!game) return;
    await collide.settle(x, z);
    settleFit(game, x, z);
  },
  lateUpdate: followFit,
  parts: {
    buildings: {
      init() {},
      async start(ctx) {
        if (!lay) return;
        try {
          const { outsideRecesses, recessWays } = await import('./recess-guard.ts');
          const ways = recessWays(ctx);
          cut.notes.recess = { walkable: ways.reduce((n, w) => n + w.volumes.length, 0), opened: lay((s) => outsideRecesses(ways, s)) };
        } catch (e) { console.warn('[recess] recesses stay shut to placement', e); }
      },
    },
  },
};
