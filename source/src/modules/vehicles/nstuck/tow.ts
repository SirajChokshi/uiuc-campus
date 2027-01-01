import type { Bounds, Road } from '../../../core/data.ts';
import { isDrivable, wrapAngle, yawFromDir, type Geo, type RoadHit } from '../../../core/geo.ts';
import { inset, inward, NEAR_EDGE, TURN_BACK } from '../limits.ts';
import { along } from '../roadlife/rules.ts';

type Fits = (x: number, z: number, yaw: number) => boolean;
export interface TowSpot { x: number; z: number; yaw: number }
export type Roads = Pick<Geo, 'roadsNear' | 'nearestRoad'>;

const SLIDES = [0, 6, -6, 12, -12, 20, -20, 30, -30];
const TURN = 6, SERVICE = 10, JUNCTION = 14, ENDS = 40, BLOCKED = 80;
const RUN = 12, CLEAR = 8;

const usable = (r: Road) => isDrivable(r) && !r.tunnel && r.kind !== 'busway';

function goesOn(geo: Roads, h: RoadHit, x: number, z: number, dx: number, dz: number, t: number, dir: number) {
  const q = along(h.road.points, h.seg, h.x, h.z, t + dir * RUN);
  if (q) return ((q.x - x) * dx + (q.z - z) * dz) * dir > RUN * 0.9;
  for (const d of [RUN / 2, RUN]) {
    const q = geo.nearestRoad(x + dx * dir * d, z + dz * dir * d, 10, usable);
    if (!q || q.dist > q.road.width / 2) return false;
  }
  return true;
}

function junction(geo: Roads, road: Road, x: number, z: number, dx: number, dz: number) {
  return geo.roadsNear(x, z, 12, (r) => r !== road && usable(r) && (r.kind !== 'service' || road.kind === 'service'))
    .some((q) => q.dist < q.road.width / 2 + 3 && Math.abs(q.dx * dx + q.dz * dz) < 0.7);
}

export function towSpot(geo: Roads, b: Bounds, x: number, z: number, r: number, yaw: number, ok: Fits): TowSpot | null {
  const roads = geo.roadsNear(x, z, r, usable).map((h) => ({ h, c: h.dist + (h.road.kind === 'service' ? SERVICE : 0) + (h.road.bridge ? 20 : 0) })).sort((p, q) => p.c - q.c).slice(0, 6);
  let best: TowSpot | null = null, least = Infinity, tried = 0;
  for (const { h, c } of roads) {
    if (c >= least || tried > 160) break;
    const road = h.road;
    for (const t of SLIDES) {
      const base = c + Math.abs(t);
      if (base >= least) continue;
      const p = along(road.points, h.seg, h.x, h.z, t);
      if (!p) continue;
      const ahead = yawFromDir(p.dx, p.dz), edge = inset(b, p.x, p.z) < TURN_BACK;
      const want = inward(b, p.x, p.z, Math.abs(wrapAngle(ahead - yaw)) > Math.PI / 2 ? wrapAngle(ahead + Math.PI) : ahead);
      const first = (!road.oneway || edge) && Math.abs(wrapAngle(ahead - want)) > Math.PI / 2 ? -1 : 1;
      let cross: boolean | undefined;
      for (const dir of road.oneway || edge ? [first] : [first, -first]) {
        let cost = base + (dir === first ? 0 : TURN);
        if (cost >= least) continue;
        const a = yawFromDir(p.dx * dir, p.dz * dir), off = road.oneway ? 0 : road.width / 4;
        const px = p.x - p.dz * off * dir, pz = p.z + p.dx * off * dir;
        if (inset(b, px, pz) < NEAR_EDGE / 2) continue;
        tried++;
        if (!ok(px, pz, a)) continue;
        if (!goesOn(geo, h, p.x, p.z, p.dx, p.dz, t, dir)) cost += ENDS;
        if (cost >= least) continue;
        cross ??= junction(geo, road, p.x, p.z, p.dx, p.dz);
        if (cross) cost += JUNCTION;
        if (cost >= least) continue;
        if (!ok(px + p.dx * dir * CLEAR / 2, pz + p.dz * dir * CLEAR / 2, a) || !ok(px + p.dx * dir * CLEAR, pz + p.dz * dir * CLEAR, a)) cost += BLOCKED;
        if (cost < least) { least = cost; best = { x: px, z: pz, yaw: a }; }
      }
    }
  }
  return best;
}
