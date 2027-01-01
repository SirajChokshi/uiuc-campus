import * as TSL from 'three/tsl';
import { SMEAR } from './skid.ts';

type N = any;
const { abs, float, fract, mix, sin, smoothstep }: N = TSL;

export function smeared(skid: N, v: N, grain: N, fine: N): N {
  const k = v.w.div(SMEAR).saturate(), u = abs(v.x.sub(0.5)).mul(2);
  const edge = float(1).sub(smoothstep(0.55, 1, u.add(grain.mul(0.25)).sub(0.12)));
  const slant = v.y.mul(7).add(v.x.mul(1.6)).add(grain.mul(0.8));
  const streak = mix(float(0.85), sin(slant.mul(6.283)).mul(0.1).add(smoothstep(0.2, 0.8, abs(fract(slant.mul(0.37)).sub(0.5)).mul(2)).mul(0.15)).add(0.78), fine);
  const drag = edge.mul(streak).mul(grain.mul(0.3).add(0.95));
  return mix(skid, drag, k);
}
