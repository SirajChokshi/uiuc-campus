import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export function steadyTilt(du: N, dv: N): N {
  const up = T.abs(du.y).add(T.abs(dv.y));
  return T.smoothstep(0.02, 0.009, up);
}
