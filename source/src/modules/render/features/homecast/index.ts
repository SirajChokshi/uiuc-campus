import type { LampShadowHook } from '../../../homes/api.ts';
import { defineFeature } from '../../features.ts';
import { Fn, type N } from '../../tsl.ts';

export default defineFeature({
  name: 'homecast',
  order: 64,
  needs: ['normal', 'indirect'],
  create(h) {
    const hook: LampShadowHook = ((h.env as N).lampShadows = {});
    return {
      scene(color, g) {
        const out = g.layer(Fn(() => { const res = g.here(color).rgb.toVar(); hook.use?.shade(res, g); return res; })(), color);
        out.value.name = 'env.homecast';
        return out;
      },
      preRender: (f) => hook.use?.frame(f.dt, f.snap),
    };
  },
});
