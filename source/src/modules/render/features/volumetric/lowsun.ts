
import { T, float, mix, min, smoothstep, saturate, type N } from '../../tsl.ts';
import { smooth, type WeatherParams } from '../../weather.ts';
import { cineStrength } from '../grade/cine.ts';

export const LOW_SUN = {
  floor: 0.3,
  lobe: 0.75,
  cap: 4,
  level: 4,
  open: 0.45,
  mistNear: 0.2,
  mistFar: 0.55,
  from: 15,
  to: 120,
  mistSun: 0.5,
};

export function lowSunOn(quality: string, fx: string | null) {
  return cineStrength(quality, fx) > 0 && !(fx ?? '').split(',').includes('-daywalls');
}

export function lowSunShare(p: WeatherParams, sunY: number) {
  return smooth(0.3, 0.65, p.sun) * smooth(0.0011, 0.0007, p.fog) * smooth(0.1, 0, p.rain + p.snow) * smooth(0, 0.12, sunY);
}

export class LowSun {
  readonly w: N = T.uniform(0);

  phase(phase: N, hg: N, sum: N, all: N): N {
    const L = LOW_SUN, lit = saturate(sum.add(1e-3).div(all.add(1e-3))).toVar();
    const lobe = mix(float(L.floor), min(hg, L.cap), L.lobe);
    const k = smoothstep(0.4, 1, lit).mul(L.open).oneMinus().div(sum.mul(L.level).add(1));
    return mix(phase, lobe.mul(k), this.w);
  }

  mist(tau: N, end: N): N {
    const L = LOW_SUN;
    return tau.mul(mix(float(1), mix(float(L.mistNear), float(L.mistFar), smoothstep(L.from, L.to, end)), this.w));
  }

  mistSun(was: N): N { return was.mul(mix(float(1), float(LOW_SUN.mistSun), this.w)); }
}
