import { allowStorage, backendOf } from '../../budget/fold/gpu.ts';
import { Mips } from '../../budget/fold/mips.ts';
import { defineFeature } from '../../features.ts';

export default defineFeature({
  name: 'budget',
  order: -100,
  create(h) {
    if (!h.webgpu) return null;
    const b = h.quality === 'ultra' ? backendOf(h.ctx.renderer) : null;
    if (b) {
      allowStorage(b);
      h.shared.budgetMips = new Mips(b, h.capture);
    }
    let asked = false;
    return {
      preRender() { if (!asked) { asked = true; h.post.replay = undefined; } },
    };
  },
});
