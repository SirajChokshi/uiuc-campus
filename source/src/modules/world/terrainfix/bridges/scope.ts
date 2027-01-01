import type { Zone, Zones } from '../../areas.ts';
import { segDist } from '../../util.ts';

const REACH = 40;

const inside = (z: Zone, x: number, y: number) => z.poly[0].some((p, i, r) => segDist(x, y, p, r[(i + 1) % r.length]) < REACH);

export function onBoneyard(zones: Zones, x: number, z: number) {
  for (const q of zones.grid.near(x, z, REACH)) {
    if (!q.water || !/boneyard/i.test(q.a.name ?? '')) continue;
    if (x < q.b.minX - REACH || x > q.b.maxX + REACH || z < q.b.minZ - REACH || z > q.b.maxZ + REACH) continue;
    if (inside(q, x, z)) return true;
  }
  return false;
}
