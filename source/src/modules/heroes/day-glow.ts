import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export const DAY_GLOW = 1 / 2.2;

export const daylit = (name: string) => name.toLowerCase().startsWith('emissive_daylit_');

export function nightGlow(L: { night: N; glow(key: string, make: () => N): N }, name: string): N {
  if (daylit(name ?? '')) return L.glow('daylit', () => T.materialEmissive.mul(T.mix(DAY_GLOW, 1, T.smoothstep(0.15, 0.8, L.night))));
  return L.glow('night', () => T.materialEmissive.mul(T.smoothstep(0.15, 0.8, L.night)));
}
