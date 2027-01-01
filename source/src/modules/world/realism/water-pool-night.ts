import { T, type N } from './water-surface.ts';

export function poolCaustics(sun: N, pool: N): N {
  return T.mix(T.float(1), T.smoothstep(0, 0.1, sun.y), pool);
}
