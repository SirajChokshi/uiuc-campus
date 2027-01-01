import type { Road } from '../../../core/data.ts';
import { isDrivable, type Geo, type RoadHit } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';

const REACH = 25;
const MARGIN = 1;
const HALF = 16;

const isWalk = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.tunnel;
const isStreet = (r: Road) => isDrivable(r) && !r.tunnel && (r.kind !== 'service' || (r.sidewalk !== undefined && r.sidewalk !== 'none'));
const level = (r: Road) => Number(r.layer ?? 0) || 0;

export function inStreet(geo: Geo, x: number, z: number, margin = MARGIN, at = 0) {
  return geo.roadsNear(x, z, HALF + margin, isStreet).some((h) => level(h.road) === at && h.dist < h.road.width / 2 + margin);
}

export function streetAt(geo: Geo, x: number, z: number) {
  const all = geo.roadsNear?.(x, z, HALF, isStreet).filter((h) => h.dist < h.road.width / 2 + MARGIN) ?? [];
  return all.find((h) => !level(h.road)) ?? all[0];
}

function along(geo: Geo, h: RoadHit, dir: 1 | -1, at: number): { x: number; z: number } | null {
  const pts = h.road.points;
  let x = h.x, z = h.z, left = REACH, step = 0;
  for (let i = dir > 0 ? h.seg + 1 : h.seg; i >= 0 && i < pts.length && left > 0; i += dir) {
    const [bx, bz] = pts[i], len = Math.hypot(bx - x, bz - z);
    for (; step <= len && left > 0; step += 1.5, left -= 1.5) {
      const k = len ? step / len : 0, px = x + (bx - x) * k, pz = z + (bz - z) * k;
      if (!inStreet(geo, px, pz, MARGIN, at) && !geo.buildingAt(px, pz)) return { x: px, z: pz };
    }
    step -= len; x = bx; z = bz;
  }
  return null;
}

export function refuge(geo: Geo, p: V3, open: (x: number, z: number) => boolean = () => true): V3 | null {
  const first = geo.nearestRoad(p.x, p.z, REACH, isWalk);
  if (!geo.roadsNear) return first ? { x: first.x, y: p.y, z: first.z } : null;
  const under = streetAt(geo, p.x, p.z);
  const at = under ? level(under.road) : 0;
  if (first && !inStreet(geo, first.x, first.z, MARGIN, at)) return { x: first.x, y: p.y, z: first.z };
  let best: V3 | null = null, bd = REACH;
  const offer = (q: { x: number; z: number } | null) => {
    if (!q) return;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd && open(q.x, q.z)) { bd = d; best = { x: q.x, y: p.y, z: q.z }; }
  };
  for (const h of geo.roadsNear(p.x, p.z, REACH, isWalk)) {
    if (h.dist >= bd) break;
    if (level(h.road) !== at) continue;
    if (!inStreet(geo, h.x, h.z, MARGIN, at)) { offer(h); continue; }
    offer(along(geo, h, 1, at)); offer(along(geo, h, -1, at));
  }
  if (best || !under) return best;
  const nx = -under.dz, nz = under.dx, s = (p.x - under.x) * nx + (p.z - under.z) * nz < 0 ? -1 : 1, off = under.road.width / 2 + MARGIN + 0.8;
  for (const k of [s, -s]) {
    const x = under.x + nx * off * k, z = under.z + nz * off * k;
    if (!inStreet(geo, x, z, MARGIN, at) && !geo.buildingAt(x, z) && open(x, z)) return { x, y: p.y, z };
  }
  return null;
}
