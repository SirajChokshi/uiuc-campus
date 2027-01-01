import type { Ctx } from '../core/types.ts';
import type { Any, Lane } from './api.ts';
import { Chooser, part } from './dxgenlight-choose.ts';

let ctx: Ctx | null = null, of: Any = null, now: Chooser | null = null;

export const lane: Lane = {
  start(c) { if (!c.config.capture) ctx = c; },
  lateUpdate() {
    if (!ctx || !part.on) return;
    const W = (globalThis as Any).__inwalk;
    if (!W || W === of || !W.O?.shown || typeof W.large?.began !== 'function') return;
    now?.end();
    of = W;
    (globalThis as Any).__dxgenlight = now = new Chooser(ctx, W);
  },
};
