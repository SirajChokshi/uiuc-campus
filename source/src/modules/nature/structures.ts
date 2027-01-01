import { inPolygon } from '../../core/geo.ts';
import type { Structure } from '../world/api.ts';
import { ringDist } from './site.ts';
import { solid, Solids, type Solid } from './volumes.ts';

export const STANDOFF = 0.6;

type Test = (x: number, z: number) => boolean;

export function structureSolids(list: readonly Structure[] | undefined): Solid[] {
  return (list ?? []).filter((q) => q.polygon?.[0]?.length >= 3 && q.hi > q.lo).map((q) => solid(q.polygon, q.lo, q.hi));
}

export function structureClearance(list: Solid[], also?: Test): Test | undefined {
  if (!list.length) return also;
  const set = new Solids(list), found: Solid[] = [], m = STANDOFF;
  return (x, z) => {
    if (also?.(x, z)) return true;
    found.length = 0;
    for (const s of set.within(x - m, z - m, x + m, z + m, found)) if (inPolygon(s.poly, x, z) || ringDist(s.poly[0], x, z, m) < m) return true;
    return false;
  };
}
