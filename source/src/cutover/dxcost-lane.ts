import { cut, type Lane } from './api.ts';
import { Exit, part } from './dxcost.ts';

let X: Exit | null = null;

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture || !cut.engine) return;
    X = Exit.of(ctx);
    if (X) cut.notes.dxcost = part.stats;
  },
  lateUpdate() { X?.tick(); },
};
