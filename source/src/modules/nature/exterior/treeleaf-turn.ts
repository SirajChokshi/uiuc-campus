import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';

const { float, mix, smoothstep } = TSL as N;

export function sprayTurn(facing: N, dist: N): N {
  const far = smoothstep(8, 80, dist);
  const k = mix(mix(float(0.45), float(0.6), far), mix(float(0.2), float(0.35), far), smoothstep(0.2, 0.9, facing));
  return smoothstep(0.02, 0.25, facing).mul(k);
}
