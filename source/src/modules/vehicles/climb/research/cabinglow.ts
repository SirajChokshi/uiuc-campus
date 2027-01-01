import * as TSL from 'three/tsl';
import { FILL } from './buscabin.ts';

type N = any;
const { abs, float, max, mix, positionGeometry, smoothstep, step, vec3 } = TSL as N;

const WARM = vec3(1.0, 0.84, 0.62);

export const fillOf = (ch: N): N => abs(ch).div(FILL).clamp(0, 1).mul(step(abs(ch), FILL + 0.01));

export const cabinOn = (on: N, night: N): N => on.mul(smoothstep(0.1, 0.6, night));

export function cabinLit(glow: N, lamps: N, albedo: N, ch: N): N {
  const k = max(glow.negate(), 0);
  const pane = step(ch, -0.001);
  const p = positionGeometry;
  const row = abs(p.z.mul(1.25).add(p.x.mul(0.4)).fract().sub(0.5)).mul(2);
  const inside = vec3(0.11).mul(mix(float(0.6), float(1.15), smoothstep(0.2, 0.8, row)));
  const lit = mix(albedo.max(vec3(0.07)), inside, pane);
  return lamps.mul(max(glow, 0)).add(lit.mul(WARM).mul(k).mul(1.9));
}
