import { defineFeature } from '../../features.ts';
import type { N } from '../../tsl.ts';
import { crownLight } from './ambient.ts';
import { isFoliage, lightFoliage } from './light.ts';
import { leafShadow, type CascadeMaps } from './shadow.ts';

export default defineFeature({
  name: 'foliage',
  order: 39,
  create(h) {
    const lit = new WeakSet<object>();
    const crown = crownLight(h);
    return {
      start() {
        crown.lend();
        const soft = h.sun.cascades?.soft, maps: CascadeMaps | undefined = (soft?.rows as N)?.maps?.();
        if (!soft || !maps) return;
        const full = soft.build;
        soft.build = (b, needed) => (lit.has(b.context.lightingModel) && b.material.receivedShadowPositionNode ? leafShadow(maps) : full(b, needed));
      },
      shade(b, model) {
        if (!isFoliage(b, model)) return false;
        lit.add(model);
        crown.take(b);
        lightFoliage(b, model);
        return true;
      },
      ambient: (b) => crown.apply(b),
      preRender: () => crown.follow(),
    };
  },
});
