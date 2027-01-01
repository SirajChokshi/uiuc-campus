import * as TSL from 'three/tsl';
import type { N } from '../material.ts';

const { If, max, min, pow, vec3 }: N = TSL;

export function shadeBacklit(bay: N, tint: N, on: N, col: N, emis: N) {
  If(bay.lessThan(0).and(bay.greaterThan(-100)), () => {
    const lo = min(tint.r, min(tint.g, tint.b)), hi = max(tint.r, max(tint.g, tint.b)).max(0.02);
    const ink = pow(max(tint.sub(lo.mul(hi.sub(lo).div(hi))), vec3(0)), vec3(1.15));
    col.assign(tint.mul(0.85));
    emis.assign(ink.mul(on.mul(bay.negate())));
  });
}
