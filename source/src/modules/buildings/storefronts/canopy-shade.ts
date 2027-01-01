import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { CEILING_TAG } from './canopy-tag.ts';

const { select, vec3 }: N = TSL;
const GLOW = 0.34;

export function glowCeiling(tag: N, col: N, on: N, emis: N) {
  const lit = select(tag.sub(CEILING_TAG).abs().lessThan(0.5), GLOW, 0);
  emis.addAssign(col.mul(vec3(1, 0.95, 0.88)).mul(on.mul(lit)));
}
