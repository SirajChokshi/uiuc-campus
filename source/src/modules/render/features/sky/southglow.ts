import { T, mix, vec3, type N } from '../../tsl.ts';

export const DIMMEST = 0.45;

export function withGlow(base: N, glow: N, k: N, fall: N): N {
  const dim = mix(1, DIMMEST, T.saturate(k.negate().mul(1.3)).mul(fall));
  return vec3(base).mul(dim).add(glow.mul(T.max(k, 0)).mul(fall));
}
