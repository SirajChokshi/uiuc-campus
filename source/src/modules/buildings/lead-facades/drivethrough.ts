import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable, type Geo } from '../../../core/geo.ts';

const lanes = new Set<string>();
const touches = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;

const tunnelled = (r: Road) => {
  const t = r.tags;
  return !!t && t.service === 'drive-through' && (!!r.tunnel || t.tunnel === 'yes') && isDrivable(r) && !r.bridge && r.points?.length > 1
    && t.indoor !== 'yes' && t.location !== 'underground' && !(Number(r.layer ?? 0) > 0);
};
const open = (r: Road) => isDrivable(r) && !r.tunnel && !r.bridge;
const joins = (geo: Geo, p: XZ) => geo.roadsNear(p[0], p[1], 1, open).some(({ road }) => touches(road.points[0], p) || touches(road.points[road.points.length - 1], p));

export function throughLanes(geo: Geo, known: (r: Road) => boolean): Road[] {
  const out = geo.roadsNear(0, 0, 1e6, (r) => tunnelled(r) && !known(r)).map((h) => h.road).filter((r) => joins(geo, r.points[0]) && joins(geo, r.points[r.points.length - 1]));
  for (const r of out) lanes.add(r.id);
  return out;
}

export const pavingRoad = (id: string | undefined) => (id !== undefined && lanes.has(id) ? undefined : id);

export const laneTop = (r: Road, top: number, ground: number) => (lanes.has(r.id) ? Math.min(top, ground + 3.6) : top);
