
import { groundsOf } from '../../../core/building-grounds.ts';
import type { Entrance } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';

const owners = new WeakMap<object, Set<string>>();

export function cutFloor(geo: Geo, id: string, src: Entrance, x: number, z: number, nx: number, nz: number): number | undefined {
  if (!geo || !Object.hasOwn(geo, 'height')) return undefined;
  for (const d of [1, 0.5, 1.5, 2]) {
    const px = x + nx * d, pz = z + nz * d, y = geo.height(px, pz);
    if (!(geo.grade(px, pz) - y >= 0.3)) continue;
    let set = owners.get(geo.world);
    if (!set) owners.set(geo.world, (set = new Set((groundsOf(geo.world)?.cuts ?? []).map((c) => c.building))));
    if (!set.has(id)) return undefined;
    const given = (src as { doorY?: number }).doorY;
    return typeof given === 'number' && Math.abs(given - y) < 1 ? given : y;
  }
  return undefined;
}
