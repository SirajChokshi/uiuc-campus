
import { isDrivable } from '../../../core/geo.ts';
import type { Road } from '../../../core/data.ts';
import { isStreet, type Obstacles, type RoadGraph } from '../nav.ts';

type Walls = Pick<Obstacles, 'sees' | 'inBuilding'>;

export const walled = (o: Walls, ax: number, az: number, bx: number, bz: number) => (o.inBuilding(bx, bz) && !o.inBuilding(ax, az)) || !o.sees(ax, az, bx, bz);

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);

export function wallsAround(o: Walls, x: number, z: number, r: number) {
  let m = 0;
  for (let i = 0; i < 8; i++) if (walled(o, x, z, x + DIRS[i][0] * r, z + DIRS[i][1] * r)) m |= 1 << i;
  return m;
}
const bits = (m: number) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const opposed = (m: number) => (m & (m >> 4) & 15) !== 0;

export type Nook = 'gap' | 'corner' | 'lane' | 'back';

export function nookAt(o: Walls, roads: Pick<RoadGraph, 'snap'>, x: number, z: number, driving: boolean, lane?: (x: number, z: number) => { road: Road; dist: number } | null | undefined): Nook | null {
  if (o.inBuilding(x, z)) return null;
  const s = roads.snap(x, z, 60, (e) => isStreet(e.road)), depth = s ? s.dist - s.edge.road.width / 2 : 99;
  if (depth < 7) return null;
  if (driving) {
    const m = wallsAround(o, x, z, 16);
    if (bits(m) < 5) return null;
    const l = lane?.(x, z);
    return l && l.dist < l.road.width / 2 + 2 && l.road.tags?.service !== 'parking_aisle' && opposed(m) ? 'lane' : bits(m) >= 6 ? 'corner' : null;
  }
  const m = wallsAround(o, x, z, 9);
  if (bits(m) >= 5) return opposed(m) && opposed(~m & 255) ? 'gap' : 'corner';
  const close = wallsAround(o, x, z, 4);
  if (bits(close) >= 3 && bits(m) >= 4) return 'corner';
  if (close && s && depth > 12 && !o.sees(s.x, s.z, x, z) && wallsAround(o, x, z, 2.5)) return 'back';
  return null;
}

export const isLane = (r: Road) => isDrivable(r) && !isStreet(r);
