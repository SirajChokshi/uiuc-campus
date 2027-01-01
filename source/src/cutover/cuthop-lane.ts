import type { Ctx } from '../core/types.ts';
import { cut, type Lane } from './api.ts';
import { CutHop } from './cuthop.ts';

export const lane: Lane = {
  start(ctx: Ctx) {
    if (ctx.config.capture) return;
    const hop = CutHop.of(ctx, cut.engine);
    if (hop) cut.notes.cuthop = Object.defineProperty(hop.stats, 'engine', { enumerable: true, get: () => hop.engine() });
  },
};
