import type { Bounds, Polygon, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, type Geo } from '../../../core/geo.ts';

export function nearEdge(ring: XZ[], p: XZ, r: number): boolean {
  const x = p[0], z = p[1], n = ring.length, m = r + 1e-6;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[i + 1 < n ? i + 1 : 0], ax = a[0], az = a[1], bx = b[0], bz = b[1];
    if (ax < bx ? x < ax - m || x > bx + m : x < bx - m || x > ax + m) continue;
    if (az < bz ? z < az - m || z > bz + m : z < bz - m || z > az + m) continue;
    const len = Math.hypot(ax - bx, az - bz);
    if (len < 1e-6) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const t = Math.min(Math.max((x - ax) * dx + (z - az) * dz, 0), len);
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r) return true;
  }
  return false;
}

export const beyond = (box: Bounds, x: number, z: number, m = 0) => x < box.minX - m || x > box.maxX + m || z < box.minZ - m || z > box.maxZ + m;

const boxes = new WeakMap<XZ[], Bounds>();
export function boxOf(ring: XZ[]): Bounds {
  let b = boxes.get(ring);
  if (!b) boxes.set(ring, (b = boundsOf(ring)));
  return b;
}

export const within = (poly: Polygon, x: number, z: number) => !beyond(boxOf(poly[0]), x, z) && inPolygon(poly, x, z);

export function anyOf(polys: readonly Polygon[]): (p: XZ) => boolean {
  const list = polys.map((poly) => ({ poly, box: boundsOf(poly[0]) }));
  return ([x, z]) => {
    for (let i = 0; i < list.length; i++) { const { poly, box } = list[i]; if (!beyond(box, x, z) && inPolygon(poly, x, z)) return true; }
    return false;
  };
}

export function roadway(geo: Geo): (x: number, z: number) => boolean {
  const roads: readonly Road[] | undefined = geo.world?.roads;
  if (!roads) return (x, z) => geo.roadsNear(x, z, 20, isDrivable).some((h) => h.dist < h.road.width / 2 + 0.8);
  let widest = 0;
  for (const r of roads) if (isDrivable(r) && r.width > widest) widest = r.width;
  const reach = Math.min(20, widest / 2 + 0.8 + 1e-6);
  return (x, z) => {
    const h = geo.nearestRoad(x, z, reach, isDrivable);
    if (!h) return false;
    if (h.dist < h.road.width / 2 + 0.8) return true;
    return geo.roadsNear(x, z, reach, isDrivable).some((o) => o.dist < o.road.width / 2 + 0.8);
  };
}
