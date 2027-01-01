
import * as TSL from 'three/tsl';
import type { N } from '../../../material.ts';

const T: N = TSL;
const { float, vec3, min, vec4, mix, max, dot, exp, smoothstep, luminance } = T;

export const SKY = {
  low: 1.1, high: 2.6, rise: 6,
  neutral: 0.55,
  dome: 0.7, turn: 0.25,
  thrown: 0.35,
  enclose: 0.45,
  porous: 0.8,
};
const K: Record<keyof typeof SKY, N> = Object.fromEntries(Object.entries(SKY).map(([k, v]) => [k, float(v)])) as never;

export const skyGain = (h: number) => SKY.low + (SKY.high - SKY.low) * (1 - Math.exp(-Math.max(h, 0) / SKY.rise));

export const UNKNOWN = 6;

export function skyLight() {
  const at = vec4(UNKNOWN, 100, 100, 0).toVar('bSky');
  const place = (h: N, inside: N, down: N, solid: N) => { at.assign(vec4(h, inside, down, solid)); };

  const shape = (c: N, Ng: N, az: N, k0: N, lifted: N): N => {
    const k = k0.mul(at.w).toVar();
    const open = float(1).sub(exp(max(at.x, 0).div(K.rise).negate()));
    const shut = max(exp(at.y.mul(-1 / 5)), exp(at.z.mul(-1 / 2.5)));
    const gain = mix(K.low, K.high, open).mul(dot(Ng.xz, az).add(0.6).mul(K.turn).add(1)).toVar();
    const extra = max(gain.sub(1), 0).mul(mix(K.thrown, 1, smoothstep(0.3, -0.2, dot(Ng.xz, az)))).mul(K.enclose.mul(shut).oneMinus()).div(lifted.add(1).sqrt()).add(min(gain, 1));
    const form = vec3(T.normalWorld).y.mul(K.dome).add(1).clamp(0.5, 1.6);
    const irr = vec3(c.irradiance).toVar();
    const col = mix(irr, vec3(1.04, 1, 0.95).mul(luminance(irr)), K.neutral.mul(k));
    c.irradiance.assign(col.mul(mix(1, extra.mul(form), k)));
    return K.porous.mul(k).mul(smoothstep(0.55, 0.75, T.roughness)).toVar();
  };

  const scatter = (R: N, cut: N) => {
    const alb = vec3(T.diffuseContribution), hue = alb.div(max(luminance(alb), 0.01)).min(3);
    const moved = luminance(R.indirectSpecular).mul(cut).toVar();
    R.indirectSpecular.mulAssign(cut.oneMinus());
    R.indirectDiffuse.addAssign(hue.mul(moved).mul(0.9));
  };
  return { place, shape, scatter };
}
