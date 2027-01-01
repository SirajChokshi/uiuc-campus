
import * as TSL from 'three/tsl';

type N = any;
const T = TSL as N;

export const DAY_GLOW = 1 / 2.2;
export const DAY_ONLY = -1;

export const dayGlow = (name: string) => (name.startsWith('emissive_daylit_') ? DAY_GLOW : name.startsWith('emissive_dayonly_') ? DAY_ONLY : 0);

export const glowAt = (day: number, night: number) => (day === DAY_ONLY ? 1 - night : day + (1 - day) * night);

export function glowFlag(own: boolean, glow: number, name: string) {
  const day = glow > 0 ? dayGlow(name ?? '') : 0;
  return (own ? 1 : 0) + (day === DAY_ONLY ? 4 : day ? 2 : 0);
}

export function rowGlow(em: N, tint: N, lit: N, night: N): N {
  const alone = T.step(3.5, lit.w), rest = lit.w.sub(alone.mul(4));
  const daylit = T.step(1.5, rest), own = rest.sub(daylit.mul(2));
  return em.mul(T.mix(T.vec3(1), tint.rgb, own)).mul(lit.rgb).mul(T.mix(daylit.mul(DAY_GLOW).add(alone), alone.oneMinus(), night));
}
