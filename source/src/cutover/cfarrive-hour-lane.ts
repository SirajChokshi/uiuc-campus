import type { Ctx } from '../core/types.ts';
import { cut, type Lane } from './api.ts';
import { TripHour } from './cfarrive-hour.ts';

export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.capture) return;
    const h = TripHour.of(ctx, cut.engine);
    if (h) cut.notes.cfarriveHour = h.stats;
  },
};
