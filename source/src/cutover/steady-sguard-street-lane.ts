import { cut, type Any, type Lane } from './api.ts';
import { doorView } from './doorexpo.ts';
import { StreetHold, streetOn } from './steady-sguard-street.ts';

let hold: StreetHold | null = null;

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture || !streetOn(ctx.config.params)) return;
    const h = (hold = new StreetHold(ctx, doorView));
    cut.notes.sguardStreet = h.stats;
    const r: Any = ctx.renderer, list = r._renderObjects;
    if (typeof list === 'function') r._renderObjects = function (this: Any, ...a: Any[]) { h.join(); return list.apply(this, a); };
  },
  lateUpdate() { hold?.join(); },
};
