import type { Lane } from './wide.ts';
import { claimedBy } from './claimed.ts';
import { refit } from './wide-kitchen-fit.ts';
import { drawKitchen } from './wide-kitchen-gear.ts';

export const lane: Lane = {
  mend(f, r, laid) {
    if (r.kind !== 'kitchen_pro' || claimedBy(f.plan, r.i) !== 'service' || r.h < 2.2 || (f.opts.density ?? 1) < 1) return undefined;
    return refit(f, r, laid);
  },
  after: { draw: (_f, stage) => drawKitchen(stage) },
};
