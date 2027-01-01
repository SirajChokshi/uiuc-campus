import { defineFeature } from '../../features.ts';
import { output } from './output.ts';

export default defineFeature({
  name: 'crisp',
  order: 190,
  on: ['ultra'],
  create(h) {
    const asked = h.ctx.config.params.get('crisp'), v = asked ? Number(asked) : NaN;
    const strength = Number.isFinite(v) ? Math.min(3, Math.max(0, v)) : 1;
    if (h.preset.aa !== 'smaa' || strength === 0) return null;
    return { aa: (ldr) => output(ldr, strength) };
  },
});
