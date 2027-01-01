
import type { Host } from '../../features.ts';
import { T, float, mix, smoothstep, saturate, dot, type N } from '../../tsl.ts';
import { smooth, type WeatherParams } from '../../weather.ts';

export const DAWN_MIST = {
  height: 5,
  keep: 0.85,
  even: 0.6,
  level: 0.9,
  near: 0.3,
  sun: 0.6,
  toward: 0.6,
};

export const dryAir = (p: WeatherParams) => smooth(0.3, 0.65, p.sun) * smooth(0.0011, 0.0007, p.fog) * smooth(0.1, 0, p.rain + p.snow);

export class DawnMist {
  private w: N = T.uniform(0);

  constructor(h: Host) {
    this.w.onRenderUpdate(() => { this.w.value = dryAir(h.state.weather); });
  }

  height(was: N): N { return mix(was, DAWN_MIST.height, this.w); }

  patch(p: N): N { return mix(p, float(0.5), this.w.mul(DAWN_MIST.even)); }

  depth(tau: N, end: N): N {
    const M = DAWN_MIST, x = tau.mul(mix(1, M.keep, this.w)).mul(mix(float(1), smoothstep(5, 80, end), this.w.mul(M.near))).toVar();
    return x.div(x.mul(this.w).mul(M.level).add(1));
  }

  sun(d: N, key: N, was = 0.35): N {
    const c = saturate(dot(d, key)).toVar();
    const lobe = mix(float(1), c.mul(c).mul(c).mul(1.6).add(0.2), DAWN_MIST.toward);
    return mix(was, lobe.mul(DAWN_MIST.sun), this.w);
  }
}
