import { cut, type Lane } from './api.ts';
import { homeKeep } from './mphomes-keep.ts';

let since = 0, on = false;

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture) return;
    on = true;
    cut.notes.mphomes = homeKeep.stats;
  },
  lateUpdate(dt) {
    if (!on || (since += dt) < 1) return;
    since = 0;
    try { homeKeep.keeper?.tend(); } catch (e) { homeKeep.keeper = undefined; console.warn('[mphomes]', e); }
  },
};
