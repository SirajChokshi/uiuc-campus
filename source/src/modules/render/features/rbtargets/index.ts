import { targetKeeper } from '../../budget/targets/index.ts';
import { defineFeature } from '../../features.ts';

export default defineFeature({
  name: 'rbtargets',
  order: -90,
  create(h) {
    if (!h.webgpu) return null;
    const targets = targetKeeper(h.ctx.renderer, !!h.shared.budgetMips, (s) => { h.shared.rbtargets = s; });
    return targets ? { targets } : null;
  },
});
