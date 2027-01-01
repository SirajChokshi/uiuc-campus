import type { Road, XZ } from '../../../core/data.ts';
import { yawForward, type Geo, type RoadHit } from '../../../core/geo.ts';
import type { TrafficService } from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist, Path, type RoadGraph } from '../graph.ts';
import { isCarRoad } from '../sites.ts';
import { rideSeconds } from './fare.ts';

export type Traffic = TrafficService & {
  pullUp?(v: Vehicle, ahead: number): Promise<boolean>;
  tripCost?(x: number, z: number, yaw: number, tx: number, tz: number, v?: Vehicle): number;
};
type Roads = Pick<Geo, 'nearestRoad' | 'roadsNear'>;

const MARGIN = 12;
const TURN = 18;

export const braking = (speed: number) => (speed < 0.5 ? 0 : 4 + speed * 0.5 + (speed * speed) / 5);

export type Router = (a: XZ, b: XZ) => XZ[];

export function driveCost(g: RoadGraph, from: XZ, yaw: number, to: XZ, route?: Router) {
  const crow = dist(from, to);
  if (crow < 8) return 2;
  let way = g.empty ? null : g.route(from, to);
  if (route && crow > 40) {
    const pts = route(from, to), other = pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 8 }))) : null;
    if (other && (!way || other.length > way.length)) way = other;
  }
  if (!way) return rideSeconds(crow * (g.empty || crow < 60 ? 1.3 : 4));
  const len = Math.max(crow, way.length + dist(from, way.points[0].at) + dist(to, way.points[way.points.length - 1].at));
  const [fx, fz] = yawForward(yaw), on = way.project(from, 0, 150).s, next = way.sample(Math.min(way.length, on + 25)).at;
  const back = (next[0] - from[0]) * fx + (next[1] - from[1]) * fz < -5;
  return rideSeconds(len) / 1.2 + (back ? TURN : 0);
}

export function costTo(T: Traffic, g: () => RoadGraph, from: XZ, yaw: number, to: XZ, v?: Vehicle, route?: Router) {
  return T.tripCost ? T.tripCost(from[0], from[1], yaw, to[0], to[1], v) : driveCost(g(), from, yaw, to, route);
}

function walk(hit: RoadHit, dir: number, d: number) {
  const P = hit.road.points;
  let at: XZ = [hit.x, hit.z], i = dir > 0 ? hit.seg + 1 : hit.seg, dx = hit.dx * dir, dz = hit.dz * dir;
  for (; i >= 0 && i < P.length; i += dir) {
    const len = dist(at, P[i]);
    if (len < 1e-6) continue;
    dx = (P[i][0] - at[0]) / len; dz = (P[i][1] - at[1]) / len;
    if (len >= d) return { at: [at[0] + dx * d, at[1] + dz * d] as XZ, dx, dz, left: 0 };
    d -= len; at = P[i];
  }
  return { at, dx, dz, left: d };
}

const run = (hit: RoadHit, dir: number, most: number) => most - walk(hit, dir, most).left;

function onward(geo: Roads, from: Road, at: XZ, dx: number, dz: number) {
  let best: { hit: RoadHit; dir: number; dot: number } | null = null;
  for (const h of geo.roadsNear(at[0], at[1], 6, isCarRoad)) {
    if (h.road === from) continue;
    const P = h.road.points, dir = dist(P[0], at) < 6 ? 1 : dist(P[P.length - 1], at) < 6 && !h.road.oneway ? -1 : 0;
    if (!dir) continue;
    const w = walk(h, dir, 0.5), dot = w.dx * dx + w.dz * dz;
    if (dot > 0.8 && (!best || dot > best.dot)) best = { hit: h, dir, dot };
  }
  return best;
}

export function stopAhead(geo: Roads, at: XZ, yaw: number, speed: number): XZ | null {
  const [fx, fz] = yawForward(yaw);
  let hit = geo.roadsNear(at[0], at[1], 14, isCarRoad).find((h) => Math.abs(h.dx * fx + h.dz * fz) > 0.7 && h.dist < h.road.width / 2 + 3);
  if (!hit) return null;
  let dir = hit.dx * fx + hit.dz * fz > 0 ? 1 : -1;
  const side = Math.min(hit.road.width / 2, Math.max(hit.road.oneway ? -hit.road.width / 2 : 1.2, (at[0] - hit.x) * -hit.dz * dir + (at[1] - hit.z) * hit.dx * dir));
  const least = braking(speed);
  let want = least;
  for (let hop = 0; hop < 4; hop++) {
    const room = run(hit, dir, want + MARGIN + 1);
    if (room >= want + MARGIN) {
      const w = walk(hit, dir, want);
      return [w.at[0] - w.dz * side, w.at[1] + w.dx * side];
    }
    if (room - MARGIN >= want * 0.6 && room > MARGIN + 4) {
      const w = walk(hit, dir, room - MARGIN);
      return [w.at[0] - w.dz * side, w.at[1] + w.dx * side];
    }
    const end = walk(hit, dir, room + 1), next = onward(geo, hit.road, end.at, end.dx, end.dz);
    if (!next) return null;
    hit = next.hit; dir = next.dir;
    want = Math.max(MARGIN, want - room);
  }
  return null;
}

export function upstream(geo: Roads, to: XZ, lengths: readonly number[], bend = false): { at: XZ; yaw: number; bent: boolean }[] {
  const hit = geo.roadsNear(to[0], to[1], 12, isCarRoad).find((h) => h.dist < h.road.width / 2 + 2);
  if (!hit) return [];
  const right = (to[0] - hit.x) * -hit.dz + (to[1] - hit.z) * hit.dx;
  const ways = hit.road.oneway ? [1] : right >= 0 ? [1, -1] : [-1, 1], out: { at: XZ; yaw: number; bent: boolean }[] = [];
  for (const len of lengths) for (const way of ways) {
    let h: RoadHit = hit, back = -way, left = len, w = walk(h, back, left), bent = false;
    for (let hop = 0; hop < 4 && w.left > 0; hop++) {
      let next: { hit: RoadHit; dir: number; dot: number } | null = null;
      for (const o of geo.roadsNear(w.at[0], w.at[1], 6, isCarRoad)) {
        if (o.road === h.road) continue;
        const P = o.road.points, dir = dist(P[P.length - 1], w.at) < 6 ? -1 : dist(P[0], w.at) < 6 && !o.road.oneway ? 1 : 0;
        if (!dir) continue;
        const s = walk(o, dir, 0.5), dot = s.dx * w.dx + s.dz * w.dz;
        if ((dot > 0.7 || (bend && dot > -0.3 && o.road.kind !== 'service')) && (!next || dot > next.dot)) next = { hit: o, dir, dot };
      }
      if (!next) break;
      bent ||= next.dot <= 0.7;
      h = next.hit; back = next.dir; left = w.left; w = walk(h, back, left);
    }
    if (w.left > 0) continue;
    const dx = -w.dx, dz = -w.dz, off = h.road.width / (h.road.oneway ? 8 : 4);
    out.push({ at: [w.at[0] - dz * off, w.at[1] + dx * off], yaw: Math.atan2(-dx, -dz), bent });
  }
  return out;
}
