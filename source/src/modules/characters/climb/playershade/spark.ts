
import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { lum, safeNorm, sat, sq } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, clamp, dot, cross, length, smoothstep } = T;

const mark = (m: { userData?: Record<string, unknown> }, k: string) => {
  const v = m.userData?.[k];
  return typeof v === 'number' && v > 0 ? Math.min(1, v) : 0;
};
export const eyeLifeOf = (m: { userData?: Record<string, unknown> }) => mark(m, 'eye_life');
export const faceCalmOf = (m: { userData?: Record<string, unknown> }) => mark(m, 'face_calm');
export const eyeLife = (): N => sat(T.reference('material.surfLive', 'vec4', null).z);

export function spark(r: N, sky: N, src: N, px: N): N {
  const aa = max(px.mul(2 / 0.64), 0.01);
  const across = safeNorm(cross(sky, src)), up = cross(src, across), off = r.sub(src);
  const size = clamp(aa.mul(1.8), 0.09, 0.18);
  const soft = clamp(aa.div(size), 0.35, 0.8);
  const d = length(vec2(dot(off, across), dot(off, up).mul(1.15))).div(size);
  const core = smoothstep(float(1).sub(soft), float(1).add(soft), d).oneMinus();
  const halo = T.exp(sq(d.mul(0.6)).negate()).mul(0.05);
  return core.add(halo).mul(smoothstep(0.2, 0.5, dot(r, src)));
}

export function rimmed(c: N, alb: N, at: N, tone: N, k: N): N {
  const q = length(at).div(IRIS), l = max(lum(alb), 1e-4);
  const clear = mix(float(0.26), float(0.44), smoothstep(0.05, 0.35, tone));
  const white = mix(vec3(l), alb, 0.6).mul(clear.div(0.32)).mul(vec3(1.0, 0.97, 0.94));
  const own = mix(alb, white, smoothstep(0.03, 0.28, l));
  const band = smoothstep(0.6, 0.8, q).mul(smoothstep(1.25, 1.5, q).oneMinus());
  return mix(c, own, band.mul(k));
}

export function calmWhite(c: N, at: N, k: N): N {
  const white = smoothstep(0.9, 1.1, length(at).div(IRIS)).mul(smoothstep(0.08, 0.25, lum(c)));
  return c.mul(white.mul(k).mul(-0.18).add(1));
}
