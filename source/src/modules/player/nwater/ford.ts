import type { Area, Bounds, Polygon } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';

interface Body extends Bounds { poly: Polygon; shallow: boolean }
const cache = new WeakMap<readonly Area[], Body[]>();

export function fordable(areas: readonly Area[] | undefined, x: number, z: number) {
  if (!areas) return false;
  let all = cache.get(areas);
  if (!all) {
    all = [];
    for (const a of areas) {
      if (a.kind !== 'water' || (a.polygon?.[0]?.length ?? 0) < 3) continue;
      const t = a.tags ?? {};
      all.push({ poly: a.polygon, ...boundsOf(a.polygon[0]), shallow: /river|stream|canal|ditch|drain/.test(t.water ?? t.waterway ?? '') });
    }
    cache.set(areas, all);
  }
  let found = false;
  for (const b of all) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !inPolygon(b.poly, x, z)) continue;
    if (!b.shallow) return false;
    found = true;
  }
  return found;
}
