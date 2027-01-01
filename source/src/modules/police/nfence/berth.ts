
import type { Road, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { overlap, type Body } from '../driver.ts';
import { clamp, dist, isStreet, laneOf, Path, type RoadGraph, type Snap } from '../nav.ts';

export interface Berth {
  x: number; z: number; yaw: number;
  s: number; lat: number;
  tilt: number;
  road: Road;
}
export interface Hull { hw: number; hl: number }
export interface Scene {
  roads: RoadGraph;
  free(x: number, z: number, r: number): boolean;
}

export const TILT = [0, 0, 0.22, 0.38, 0.45, 0.45];
export const SPACING = 10;

const side = (q: { x: number; z: number; dx: number; dz: number }, x: number, z: number) => -(x - q.x) * q.dz + (z - q.z) * q.dx;

export function carryOn(G: RoadGraph, pts: XZ[], len: number): XZ[] {
  const p = new Path(pts);
  if (p.len < 4) return pts;
  const e = p.at(p.len), b = p.at(p.len - 4), l = dist(e.x, e.z, b.x, b.z) || 1, dx = (e.x - b.x) / l, dz = (e.z - b.z) / l;
  const s = G.snap(e.x, e.z, 4, (o) => isStreet(o.road));
  if (!s || Math.abs(s.dx * dx + s.dz * dz) < 0.8) return pts;
  const fwd = s.dx * dx + s.dz * dz > 0;
  if (s.edge.road.oneway && !fwd) return pts;
  const out = pts.slice();
  for (let k = 4; k <= len; k += 4) {
    const q = G.ahead(s, fwd, k);
    if (!q || G.atJunction(q.edge, q.s, 6) || q.edge.road.tunnel) break;
    const m = q.fwd ? 1 : -1;
    if ((q.dx * dx + q.dz * dz) * m < 0.85) break;
    out.push([q.x, q.z]);
  }
  return out;
}

export interface Ask {
  way: Path; s: number; lat: number; speed: number;
  hull: Hull; level: number;
  at: XZ;
  mates: Body[];
  others: Body[];
}

export function findBerth(W: Scene, a: Ask): Berth | null {
  const { way, hull } = a, [tx, tz] = a.at;
  const end = way.project(tx, tz, a.s, way.len - a.s + 1).s;
  const least = a.s + Math.max(4, (Math.max(0, a.speed) ** 2) / 20);
  const ideal = end - 4;
  let limit = way.len;
  for (const m of a.mates) {
    const q = way.project(m.x, m.z, a.s - 4, way.len - a.s + 12);
    if (q.s <= a.s + 1 || q.d > 9) continue;
    const l = side(way.at(q.s), m.x, m.z);
    if (l > -0.5 || Math.abs(l - a.lat) < 2.6) limit = Math.min(limit, q.s - SPACING + 1.5);
  }
  let best: Berth | null = null, low = Infinity;
  const cands: number[] = [];
  for (let k = -9; k <= 40; k += 2.5) cands.push(ideal - k);
  for (const s of cands) {
    if (s < least || s > limit || s < end - 48) continue;
    const q = way.at(s), back = way.at(s - 7);
    if (q.dx * back.dx + q.dz * back.dz < 0.9) continue;
    const sn = W.roads.snap(q.x, q.z, 5);
    if (!sn || Math.abs(sn.dx * q.dx + sn.dz * q.dz) < 0.8) continue;
    const road = sn.edge.road, half = road.width / 2, wrong = road.oneway && sn.dx * q.dx + sn.dz * q.dz < 0;
    if (road.tunnel) continue;
    const shift = side(q, sn.x, sn.z), who = side(q, tx, tz);
    const junction = (W.roads.atJunction(sn.edge, sn.s, 9) ? 12 : 0) + (isStreet(road) ? 0 : 10) + (deadEnd(W.roads, sn, sn.dx * q.dx + sn.dz * q.dz > 0) ? 12 : 0) + (wrong ? 3 : 0);
    const along = Math.abs(s - ideal) * (s > ideal ? 1.6 : 1);
    const tiltMax = road.width >= 7 && isStreet(road) ? TILT[clamp(a.level, 0, 5)] : 0;
    const sides = road.oneway && road.width >= 6 ? (who < 0 ? [-1, 1] : [1, -1]) : [1];
    for (const k of sides) for (const tilt of tiltMax ? [tiltMax, 0] : [0]) {
      const t = tilt * k, wide = hull.hw * Math.cos(tilt) + hull.hl * Math.sin(tilt) * 0.6;
      const kerb = half - wide - 0.35, home = road.oneway ? k * Math.abs(laneOf(road, 9)) : laneOf(road, 9);
      const floor = road.oneway ? -half : road.width < 5 ? -0.5 : hull.hw + 0.2;
      for (let o = Math.max(kerb, road.oneway ? 0 : Math.min(home, kerb)); o >= floor - 0.01; o -= 1.1) {
        const lat = shift + k * o;
        if (Math.abs(lat - a.lat) > 2 + (s - a.s) * 0.3) continue;
        const cost = along + junction + (kerb - o) * 4 + (k !== sides[0] ? 5 : 0) + (tiltMax && !tilt ? 4 : 0);
        if (cost >= low) break;
        const x = q.x - q.dz * lat, z = q.z + q.dx * lat, yaw = yawFromDir(q.dx, q.dz) + t;
        if (fits(W, a, x, z, yaw)) { low = cost; best = { x, z, yaw, s, lat, tilt: t, road }; break; }
      }
    }
  }
  return best;
}

function deadEnd(G: RoadGraph, s: Snap, fwd: boolean) {
  const q = G.ahead(s, fwd, 40, true);
  return !!q && dist(q.x, q.z, s.x, s.z) < 30;
}

function fits(W: Scene, a: Ask, x: number, z: number, yaw: number) {
  const { hw, hl } = a.hull, [fx, fz] = yawForward(yaw), [tx, tz] = a.at;
  if (dist(x, z, tx, tz) < hl + 2) return false;
  for (const m of a.mates) {
    const ox = m.x - x, oz = m.z - z, al = Math.abs(ox * fx + oz * fz), sd = Math.abs(-ox * fz + oz * fx);
    if (al < SPACING - 1 && sd < 4.2) return false;
  }
  for (const b of a.others) if (dist(b.x, b.z, x, z) < 16 && overlap(x + fx * 0.5, z + fz * 0.5, fx, fz, hw + 0.6, hl + 2.5, b)) return false;
  return W.free(x, z, hw) && W.free(x + fx * hl, z + fz * hl, hw * 0.8) && W.free(x - fx * hl, z - fz * hl, hw * 0.8);
}

export function sweepIn(x: number, z: number, yaw: number, b: { x: number; z: number; yaw: number }): Path {
  const [ax, az] = yawForward(yaw), [bx, bz] = yawForward(b.yaw), l = dist(x, z, b.x, b.z), k = l * 0.45, out: XZ[] = [];
  const n = Math.max(4, Math.ceil(l / 1.5));
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    out.push([w0 * x + w1 * (x + ax * k) + w2 * (b.x - bx * k) + w3 * b.x, w0 * z + w1 * (z + az * k) + w2 * (b.z - bz * k) + w3 * b.z]);
  }
  return new Path(out);
}
