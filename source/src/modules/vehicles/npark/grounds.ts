import type { Polygon } from '../../../core/data.ts';
import { inPolygon, type Geo } from '../../../core/geo.ts';

const REACH = 25;
const PRIVATE = new Set(['residential', 'house']);

export function wallGap(p: Polygon, x: number, z: number) {
  if (inPolygon(p, x, z)) return 0;
  let best = Infinity;
  for (const ring of p) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], dx = ring[i][0] - ax, dz = ring[i][1] - az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function onCampusGrounds(geo: Geo, campus: ReadonlySet<string>, x: number, z: number) {
  let ours = Infinity, theirs = Infinity;
  for (const b of geo.buildingsNear(x, z, REACH)) {
    if (!b.polygon?.[0]?.length) continue;
    if (campus.has(b.kind)) ours = Math.min(ours, wallGap(b.polygon, x, z));
    else if (PRIVATE.has(b.kind)) theirs = Math.min(theirs, wallGap(b.polygon, x, z));
  }
  return ours <= REACH && ours <= theirs;
}
