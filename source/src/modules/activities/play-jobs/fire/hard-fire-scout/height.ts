import { inPolygon } from '../../../../../core/geo.ts';
import type { Facade } from '../api.ts';
import { isPorch, massesOf, type Mass } from '../scout/walls.ts';
import { stacked } from './glazing.ts';

const ODD = /chimney|smokestack|silo|penthouse|stair|spire|steeple|cupola|turret|bell|clock|canopy|porch|portico/;

export function wallMass(f: Facade, u: number): Mass | undefined {
  const ms = massesOf(f.building).filter((m) => m.lo < 0.5 && m.hi >= 2.6 && m.area >= 20 && !isPorch(m) && !ODD.test(m.kind));
  const at = (o: number) => [f.at[0] + f.along[0] * u + f.out[0] * o, f.at[1] + f.along[1] * u + f.out[1] * o] as const;
  for (const o of [-0.5, -1.5]) {
    const [x, z] = at(o);
    let best: Mass | undefined;
    for (const m of ms) if (inPolygon(m.poly, x, z) && (!best || m.hi > best.hi)) best = m;
    if (best) return stacked(f.building, best, f);
  }
  return undefined;
}
