import { doors } from '../core/hillclimb/walkin-doors.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Lane } from './api.ts';
import { opening } from './boot-view.ts';
import { ExitHold, siteOf } from './exitres-hold.ts';
import { IndoorStart, Tiles } from './exitres.ts';

let start: IndoorStart | null = null, tiles: Tiles | null = null, hold: ExitHold | null = null, since = 0;

export const lane: Lane = {
  open(ctx: Ctx) {
    if (ctx.config.capture || ctx.config.params.get('exitres') === 'off') return;
    start = new IndoorStart(ctx, () => cut.engine, () => opening.full);
    tiles = new Tiles(ctx, () => cut.engine);
    cut.notes.exitres = Object.assign(start.stats, { tiles: tiles.stats });
  },
  start(ctx: Ctx) {
    const E = start && cut.engine?.app?.exitres;
    if (E) { hold = new ExitHold(ctx, E, () => siteOf(ctx, doors())); cut.notes.exitres.hold = hold.stats; }
  },
  lateUpdate(dt) {
    if (!tiles || (since += dt) < 0.2) return;
    hold?.tick(since);
    tiles.tick();
    since = 0;
  },
  settle: async (x, z) => { if (start) await Promise.all([start.settle(x, z), tiles?.settle(x, z)]); },
};
