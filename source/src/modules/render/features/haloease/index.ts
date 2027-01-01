import { defineFeature } from '../../features.ts';
import { HaloEase } from '../../lightpop/halo-ease.ts';
import type { N } from '../../tsl.ts';

export default defineFeature({
  name: 'haloease',
  order: 69,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const slots = (h.lamps as N)?.slots;
    if (h.capture || !Array.isArray(slots)) return null;
    const ease = new HaloEase(slots);
    h.shared.haloEase = ease;
    return { preRender: (f) => ease.step(h.ctx.camera.position, f.dt, f.snap) };
  },
});
