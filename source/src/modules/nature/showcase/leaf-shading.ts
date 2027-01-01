
import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';
import { CRISP } from './leaf-grow.ts';

const { float, vec3, step, dot, clamp, mix, max } = TSL as N;

export const crispOf = (z: N): N => step(CRISP - 0.5, z);
export const glossOf = (z: N): N => z.sub(crispOf(z).mul(CRISP));

export function crispColor(tex: N, crisp: N): N {
  const lum = max(dot(tex, vec3(0.3, 0.59, 0.11)), 0.004);
  const k = clamp(lum.div(0.075).pow(0.45), 0.55, 1.6);
  return tex.mul(mix(float(1), k, crisp));
}
export const crispRelief = (crisp: N): N => mix(float(0.8), float(1.5), crisp);
export const crispAo = (open: N, crisp: N): N => mix(mix(float(0.6), float(1), open), mix(float(0.35), float(1), open), crisp);
