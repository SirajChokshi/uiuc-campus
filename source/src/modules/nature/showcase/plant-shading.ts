
import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';
import { HOST_TOP, LIFT } from './stems.ts';

const { vec3, vec4, float, max, mix, abs, clamp, select, smoothstep, step, sin, cos, positionGeometry, normalGeometry } = TSL as N;

export function body(B: N, L: N): N {
  const p = positionGeometry, lifted = B.y.lessThan(0), stem = L.x.lessThan(-0.5), wood = L.x.lessThan(0);
  const t = clamp(p.y.div(HOST_TOP), 0, 1), ph = B.w.mul(6.283);
  const swell = sin(p.x.mul(3.1).add(ph)).mul(cos(p.z.mul(2.7).sub(ph))).mul(0.07);
  const k = mix(float(0.6), float(1), smoothstep(-0.05, 0.4, t)).add(swell);
  const sag = smoothstep(0.1, 0.8, p.xz.length()).mul(0.1).mul(smoothstep(0, 0.4, t).oneMinus());
  const y = max(p.y, 0).mul((HOST_TOP - LIFT) / HOST_TOP).add(LIFT).add(sag).add(swell.mul(0.8));
  const crown = vec3(p.x.mul(k), y, p.z.mul(k));
  const raised = select(stem, p, select(wood, vec3(0), crown)).mul(vec3(B.x, abs(B.y), B.z));
  return select(lifted, raised, select(stem, vec3(0), p.mul(vec3(B.x, B.y.mul(step(0, B.z).mul(2).sub(1)), abs(B.z)))));
}

export function facing(B: N, L: N): N {
  const t = clamp(positionGeometry.y.div(HOST_TOP), 0, 1);
  const under = smoothstep(0.05, 0.45, t).oneMinus().mul(step(B.y, 0)).mul(step(0, L.x));
  return normalGeometry.sub(vec3(0, under.mul(0.9), 0));
}

export function paintOf(C: N, T: N, leaf: N): N {
  return vec4(C.xyz, select(C.w.lessThan(-1.5), float(-1), select(C.w.lessThan(0), C.w.mul(leaf), T.w.mul(C.w))));
}
export const paintWeight = (w: N, mask: N): N => select(w.lessThan(0), w.negate(), w.mul(mask));
