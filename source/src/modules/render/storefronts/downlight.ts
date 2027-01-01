
import { eased } from '../nearfalloff.ts';
import { T, max, mix, select, smoothstep, step, vec4, type N } from '../tsl.ts';

const SPREAD = 1;
const CUT = 0.02, FULL = 0.3;
const LEAN = 0.55;

export const DOWNLIGHT_BELOW = 2048;
export const downlightMark = (ref2: number) => -DOWNLIGHT_BELOW - SPREAD * ref2;
export const DOWNLIGHT_GAIN = (1 + SPREAD) * 1.8;

export const viewUp = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;

export function lampFalloff(mark: N, v: N, d: N, d2: N, up: N): N {
  const below = smoothstep(CUT, FULL, T.dot(v, up).div(max(d, 1e-3)));
  const neg = mark.negate().toVar(), plain = step(DOWNLIGHT_BELOW, neg).oneMinus().toVar();
  const soft = mix(neg.sub(DOWNLIGHT_BELOW), max(mark, 0), plain);
  return mix(below, 1, plain).div(max(eased(d2, max(neg, 0).mul(plain)), 0.6).add(soft));
}

export function lampDirection(mark: N, v: N, d: N, up: N): N {
  const plain = v.div(max(d, 1e-3)), lean = v.sub(up.mul(T.dot(v, up).mul(LEAN)));
  return select(mark.lessThan(-DOWNLIGHT_BELOW), lean.div(max(T.length(lean), 1e-3)), plain);
}

export function downlightFalloff(range: number, drop: number, d: number) {
  const ref2 = Math.max(1, range / 3) ** 2, w = Math.max(0, 1 - (d / range) ** 4);
  const t = Math.min(1, Math.max(0, (drop / Math.max(d, 1e-3) - CUT) / (FULL - CUT)));
  return (DOWNLIGHT_GAIN * w * w * t * t * (3 - 2 * t)) / (Math.max(d * d, 0.6) + SPREAD * ref2);
}
