import { dx } from '../core/dx-sim8.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Adopt, record } from './dxback-adopt.ts';

const part = dx('back');
let adopt: Adopt | null = null, on = false;

export const lane: Lane = {
  open(ctx) {
    if (!ctx.config.capture) record();
  },
  start(ctx) {
    if (!cut.engine || ctx.config.capture) return;
    on = true;
    adopt = new Adopt(ctx, part);
    cut.notes.dxback = part.stats;
    adopt.join((globalThis as Any).__inwalk);
  },
  lateUpdate() {
    if (on) adopt?.join((globalThis as Any).__inwalk);
  },
};
