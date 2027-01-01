import type { Road } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { pt2, type MeshBuf, type Surf } from '../mesh.ts';
import type { City, Door, Model } from '../model.ts';
import { onTerrace } from '../named.ts';
import type { Edge } from '../poly.ts';
import { owned } from '../sites/_owned.ts';

const LOW = 0.5;
const LAND = 0.9, APRON = 0.6;
const plans = new WeakMap<Door, number>();
const transoms = new WeakMap<Door, number>();
export const shopTransom = (o: Door) => (o.rise < 0.08 ? transoms.get(o) ?? 0 : 0);
const lower = (o: Door) => { transoms.set(o, o.rise); o.rise = 0; };

const treads = (rise: number) => (Math.ceil(rise / 0.17) - 1) * 0.32;
const passes = (r: Road) => !r.tunnel && !r.bridge && r.tags?.indoor !== 'yes';

function wayAhead(city: City, e: Edge, s: number, reach: number) {
  const [x, z] = pt2(e, s);
  let near = Infinity;
  for (const h of city.geo.roadsNear(...pt2(e, s, reach / 2), reach / 2 + 8, passes)) {
    const p = h.road.points, half = h.road.width / 2;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0] - x, az = p[i - 1][1] - z, bx = p[i][0] - x, bz = p[i][1] - z;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) continue;
      const sa = ax * e.tx + az * e.tz, sb = bx * e.tx + bz * e.tz, oa = ax * e.nx + az * e.nz, ob = bx * e.nx + bz * e.nz;
      if (!isDrivable(h.road) && Math.abs(sb - sa) < len * 0.7) continue;
      if (Math.max(sa, sb) < -1 || Math.min(sa, sb) > 1) continue;
      const t = Math.abs(sb - sa) < 1e-6 ? 0 : Math.min(1, Math.max(0, -sa / (sb - sa))), o = oa + (ob - oa) * t;
      if (o + half > 0) near = Math.min(near, Math.max(0, o - half));
    }
  }
  return near;
}

function beside(k: Door, o: Door) {
  const e = k.wall.e, f = o.wall.e, [x, z] = pt2(e, k.s), [u, v] = pt2(f, o.s);
  return e.nx * f.nx + e.nz * f.nz > 0.9 && Math.hypot(u - x, v - z) < 30;
}

export function seatShopDoors(city: City, m: Model, doors: Door[]): Door[] {
  const lowered: Door[] = [], free: Door[] = [];
  for (const o of doors) {
    if (o.kind !== 'store' || o.rise < 0.08) continue;
    const e = o.wall.e, run = treads(o.rise), out = LAND + run + APRON;
    if (m.terraces && onTerrace(m.terraces, pt2(e, o.s, 1), o.ground + o.rise)) continue;
    const room = Math.min(city.clearAhead(e, o.s), wayAhead(city, e, o.s, out + 1));
    if ((o.src.steps ?? 0) > 0 || o.ramp) { plans.set(o, Math.max(0.5, Math.min(LAND, room - run))); continue; }
    if (o.rise < LOW) { o.rise = 0; continue; }
    if (room < out) { lower(o); lowered.push(o); continue; }
    free.push(o);
  }
  for (const o of free) if (lowered.some((k) => beside(k, o))) lower(o); else plans.set(o, LAND);
  return doors;
}

export function shopFlight(m: Model, o: Door): [number, number, number] | undefined {
  if (o.rise < 0.08 || owned(m.id)) return undefined;
  const e = o.wall.e, r = o.wall.runs.find((k) => o.s >= k.s0 && o.s <= k.s1);
  let a = Math.max(o.room?.[0] ?? r?.s0 ?? 0, o.s - o.w / 2 - 0.3), b = Math.min(o.room?.[1] ?? r?.s1 ?? e.len, o.s + o.w / 2 + 0.3);
  for (const k of m.doors ?? []) {
    if (k === o || k.wall !== o.wall) continue;
    if (k.s > o.s) b = Math.min(b, (o.s + o.w / 2 + k.s - k.w / 2) / 2); else a = Math.max(a, (k.s + k.w / 2 + o.s - o.w / 2) / 2);
  }
  return [a, b, plans.get(o) ?? Math.max(0.5, Math.min(LAND, (r?.clear ?? 20) - (o.seat ?? 0) - APRON - treads(o.rise)))];
}

export function transomFrame(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, surf: Surf) {
  m.paint(surf);
  m.relief(e, a - 0.1, a, y0, y1, d); m.relief(e, b, b + 0.1, y0, y1, d); m.relief(e, a - 0.1, b + 0.1, y1, y1 + 0.1, d);
}
