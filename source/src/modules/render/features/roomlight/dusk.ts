import { float, max, mix, saturate, smoothstep, vec3, type N } from '../../tsl.ts';
import { DUSK, LEANS, NEAR } from './mood.ts';

export const BY_DAY = 0.3;

export function dusk(fill: N, output: N): { pools: N; fill: N; tint: N } {
  const k = smoothstep(LEANS[0], LEANS[1], fill).mul(saturate(output.sub(0.6).mul(2.5))).toVar();
  return { pools: mix(float(1), NEAR, k), fill: mix(float(1), DUSK, k).toVar(), tint: mix(vec3(1), vec3(1.08, 0.99, 0.87), k) };
}

const DIM_BY = 3;
export const dimmed = (E: N, fill: N): N => smoothstep(0.08, 0.5, E.add(max(fill.sub(0.15), 0).mul(DIM_BY)));
