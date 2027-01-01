import { max, mix, saturate, type N } from '../../tsl.ts';
import { S } from './beams.ts';
import { FIRST, KNOTS, LAST } from './field.ts';

export const beams = { on: false };

export function beamGain(P: N, Q: N, down: N, H: N, up: N, side: N): N {
  const x = down.mul(max(H.mul(1 / S.deep), 1)).sub(FIRST).mul((KNOTS - 1) / (LAST - FIRST)).toVar();
  let v: N = P.y;
  [P.z, P.w, Q.x, Q.y, Q.z, Q.w].forEach((k, i) => { v = mix(v, k, saturate(x.sub(i))); });
  return max(v.mul(side).add(P.x.mul(up)).add(1), 0);
}
