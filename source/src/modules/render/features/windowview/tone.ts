
import { T, vec3, float, mix, max, min, clamp, smoothstep, u3, type N } from '../../tsl.ts';
import { VIEW } from './model.ts';

type RGB = [number, number, number];

export const TONE = {
  shade: [-4.5, -2.5] as [number, number],
  adapt: 0.3,
  adaptWarm: 0.8,
  castMost: 0.7,
  vivid: 0.18,
  ceiling: 0.2,
  free: 0.55,
  grip: 1.6,
  most: 2,
};

const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function castOf(sky: ArrayLike<number>): RGB {
  const l = lum(sky);
  if (!(l > 1e-6) || !(sky[2] > sky[0])) return [0, 0, 0];
  return [0, 1, 2].map((i) => Math.min(TONE.castMost, Math.max(-TONE.castMost * 0.5, sky[i] / l - 1))) as RGB;
}

export function held(rel: number, peak: number, shift = 0) {
  return Math.min(Math.max(rel + peak + Math.min(shift, 0) - TONE.ceiling, 0), Math.max(peak - TONE.free, 0) * TONE.grip, TONE.most);
}

export function viewTone() {
  const cast = u3(0, 0, 0), KEY = Math.log2(VIEW.key);
  const unit = (c: N): N => c.div(max(T.luminance(c), 1e-4)).toVar();
  const leafy = (c: N): N => smoothstep(0.05, 0.4, c.y.sub(max(c.x, c.z))).toVar();
  return {
    set(sky: ArrayLike<number>) { cast.value.fromArray(castOf(sky)); },
    apply(lit: N, x: N, stops: N, rel: N, shift: N, k: N): N {
      const c0 = vec3(lit).toVar(), y = T.luminance(c0).toVar(), aim = float(KEY).add(shift).add(rel).sub(x).toVar();
      const on = smoothstep(0, 2, aim).mul(k).toVar();
      const c = unit(c0);
      const shade = smoothstep(TONE.shade[0], TONE.shade[1], x).oneMinus().toVar();
      const pink = smoothstep(0.05, 0.25, c.x.sub(c.y)).mul(smoothstep(0.85, 1.1, c.z.div(max(c.y, 1e-3)))).toVar();
      const adapt = mix(leafy(c).oneMinus().mul(TONE.adapt), float(TONE.adaptWarm), pink).mul(shade).mul(on);
      const d = unit(c.div(cast.mul(adapt).add(1)));
      const gain = leafy(d).oneMinus().mul(pink.oneMinus()).mul(on).mul(TONE.vivid).add(1);
      const e = unit(max(d.sub(1).mul(gain).add(1), 0));
      const peak = T.log2(max(max(e.x, max(e.y, e.z)), 1)).toVar();
      const hold = min(min(max(rel.add(peak).add(min(shift, 0)).sub(TONE.ceiling), 0), max(peak.sub(TONE.free), 0).mul(TONE.grip)), TONE.most);
      const up = clamp(aim.sub(hold), 0, max(shift, 0).add(VIEW.most)).mul(k);
      return e.mul(y).mul(T.exp2(up.sub(stops)));
    },
  };
}
