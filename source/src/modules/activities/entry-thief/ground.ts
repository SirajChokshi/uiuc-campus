import type { Road, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist } from '../graph.ts';
import { floorAt, Surroundings } from '../nplay/sidestep.ts';
import { add, fwd } from '../packs/encounters/layout.ts';
import { groundAt } from '../packs/encounters/stage.ts';
import { isCarRoad, type Sites } from '../sites.ts';

export interface Patch {
  free(p: XZ, d: XZ, len: number): number;
  road(p: XZ): boolean;
}

export const REACH = 2.4, ENOUGH = 0.8, TIGHT = 0.7;
const SPOKES = Array.from({ length: 8 }, (_, i) => fwd((i * Math.PI) / 4));
const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';

export function roomAt(g: Patch, p: XZ) {
  let sum = 0;
  for (const d of SPOKES) sum += Math.min(1, g.free(p, d, REACH) / REACH);
  return sum / SPOKES.length;
}

const way = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const open = (g: Patch, a: XZ, b: XZ) => { const d = dist(a, b); return d < 0.05 || g.free(a, way(a, b), d) >= d - 0.01; };

export function fightingSpot(g: Patch, from: XZ, me: XZ): XZ | null {
  const inRoad = g.road(from), here = roomAt(g, from);
  if (here >= TIGHT && !inRoad) return null;
  const a0 = yawFromDir(from[0] - me[0], from[1] - me[1]);
  let best: XZ | null = null, top = here + (inRoad ? -0.5 : 0) + 0.2;
  for (const r of inRoad ? [3, 5, 7.5, 10] : [2.5, 4.5, 6.5]) {
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
      const q = add(from, fwd(a0 + turn), r);
      if (dist(q, me) < 2 || g.road(q) || !open(g, from, q) || !open(g, me, q)) continue;
      const room = roomAt(g, q), score = room - r * 0.02;
      if (room >= ENOUGH) return q;
      if (score > top) { top = score; best = q; }
    }
  }
  return best;
}

export function boltSpot(g: Patch, from: XZ, me: XZ): XZ | null {
  const a0 = yawFromDir(from[0] - me[0], from[1] - me[1]), inRoad = g.road(from);
  let best: XZ | null = null, top = 0;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const d = fwd(a0 + turn);
    let len = Math.min(7, g.free(from, d, 7.5) - 0.5);
    if (!inRoad) for (let s = 1.5; s <= len; s += 1.5) if (g.road(add(from, d, s))) { len = s - 1.5; break; }
    if (len < 5) continue;
    const q = add(from, d, len);
    if (g.road(q)) continue;
    const room = roomAt(g, q), score = len / 7 + room - Math.abs(turn) * 0.15;
    if (room >= 0.65 && score > top) { top = score; best = q; }
  }
  return best;
}

export function patchAt(ctx: Ctx, sites: Sites, y: number, climb = 0.35): Patch {
  const feel = Surroundings.of(ctx), q: XZ = [0, 0];
  const cars = (ctx.services.vehicles?.near?.(ctx.services.player.position.x, ctx.services.player.position.z, 25) ?? []).filter((v) => Math.abs(v.position.y - y) < 2.5);
  const road = (p: XZ) => sites.geo.roadsNear(p[0], p[1], 20, street).some((h) => h.dist < h.road.width / 2 + 0.3);
  const inCar = (x: number, z: number) => cars.some((v) => {
    const dx = x - v.position.x, dz = z - v.position.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return Math.abs(dx * c - dz * s) < v.size.x / 2 + 0.35 && Math.abs(dx * s + dz * c) < v.size.z / 2 + 0.35;
  });
  const floor = (x: number, z: number, near: number) => floorAt(ctx, x, z, groundAt(ctx, x, z, near), near);
  return {
    road,
    free(p, d, len) {
      const end = add(p, d, len);
      let most = len;
      if (feel) { feel.begin(y); if (!feel.touches(p)) most = Math.min(len, feel.sweep(p, end)); }
      if (sites.fenced(p, end)) {
        for (let s = 0.5; s <= most; s += 0.5) if (sites.fenced(p, add(p, d, s))) { most = s - 0.5; break; }
      }
      const stuck = sites.blocked(p, 0.3), parked = inCar(p[0], p[1]);
      const n = Math.max(1, Math.ceil(most / 0.6));
      let h = floor(p[0], p[1], y), gone = 0;
      for (let i = 1; i <= n; i++) {
        const s = (most * i) / n;
        q[0] = p[0] + d[0] * s; q[1] = p[1] + d[1] * s;
        if ((!stuck && sites.blocked(q, 0.3)) || (!parked && inCar(q[0], q[1]))) break;
        const f = floor(q[0], q[1], h);
        if (Math.abs(f - h) > climb) break;
        h = f; gone = s;
      }
      return gone;
    },
  };
}

export function shunning(sites: Sites, pos: XZ, me: () => XZ, wall: (p: XZ) => boolean) {
  const q: XZ = [0, 0];
  const road = (p: XZ, m: number) => sites.geo.roadsNear(p[0], p[1], 20, street).some((h) => h.dist < h.road.width / 2 + m);
  return (x: number, z: number) => {
    q[0] = x; q[1] = z;
    return wall(q) || (road(q, 0.1) && !road(pos, 0.1) && !road(me(), -0.6));
  };
}
