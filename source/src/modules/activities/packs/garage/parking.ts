import type { Road, XZ } from '../../../../core/data.ts';
import { GROUP, groups } from '../../../../core/physics.ts';
import type { Vehicle, VehicleKind, VehiclesService } from '../../../vehicles/api.ts';
import { dist, Path } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { moreVehicles } from './extras.ts';
import type { Owned } from './ledger.ts';
import { openRoad } from './lots.ts';

export interface Spot { at: XZ; yaw: number; street?: string }
export const where = (v: Vehicle): XZ => [v.position.x, v.position.z];

export function clear(h: PackHost, [x, z]: XZ, yaw: number, self?: Vehicle | null, spare = 0.4) {
  const { ctx, sites } = h, P = ctx.physics, vs = ctx.services.vehicles;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  for (const o of vs.near(x, z, 10)) {
    if (o === self) continue;
    const dx = o.position.x - x, dz = o.position.z - z, a = Math.abs(dx * fx + dz * fz), s = Math.abs(dz * fx - dx * fz);
    const c = Math.abs(Math.cos(o.yaw - yaw)), q = Math.abs(Math.sin(o.yaw - yaw));
    if (a < 2.9 + (o.size.z * c + o.size.x * q) / 2 + spare && s < 1.1 + (o.size.x * c + o.size.z * q) / 2 + spare) return false;
  }
  if (sites.blocked([x, z]) || sites.blocked([x + fx * 2.8, z + fz * 2.8]) || sites.blocked([x - fx * 2.8, z - fz * 2.8])) return false;
  const me = h.here;
  if (!h.car && dist(me, [x, z]) < 3.6) return false;
  const y = h.ground([x, z]).y;
  return !P.world.intersectionWithShape({ x, y: y + 1.2, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new P.R.Cuboid(1.25, 0.6, 3.1),
    P.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static | GROUP.prop), undefined, self?.body ?? undefined);
}

const usable = (r: Road) => openRoad(r) && r.points.length > 1 && r.width >= (r.kind === 'service' ? 5 : 6);

export function findSpot(h: PackHost, p: XZ, self?: Vehicle | null, reach = 260): Spot | null {
  const { ctx, sites } = h, vs = moreVehicles(ctx.services.vehicles);
  const q = vs.findSpawnSpot?.('sedan', p[0], p[1], { radius: reach, where: 'curb' });
  if (q && (h.car || dist([q.x, q.z], h.here) > 3.6)) return { at: [q.x, q.z], yaw: q.yaw, street: q.street };
  let best: Spot | null = null, low = Infinity;
  for (const s of (ctx.services.world?.parkingStalls?.(p[0], p[1], 45) ?? []).sort((a, b) => Math.hypot(a.x - p[0], a.z - p[1]) - Math.hypot(b.x - p[0], b.z - p[1])).slice(0, 16)) {
    const at: XZ = [s.x, s.z];
    if (s.length >= 4.5 && sites.inBounds(at) && sites.clearLine(p, at) && clear(h, at, s.yaw, self, 0.1)) { best = { at, yaw: s.yaw, street: 'the lot' }; low = dist(at, p); break; }
  }
  const streets = (r: Road) => usable(r) && r.kind !== 'service';
  const near = ctx.geo.roadsNear(p[0], p[1], Math.min(reach, 90), usable);
  search(near);
  if ((!best || low > 70) && reach > 90) search(ctx.geo.roadsNear(p[0], p[1], reach, streets));
  if (!best) search(ctx.geo.roadsNear(p[0], p[1], reach, usable), true);
  return best;

  function walked(a: XZ, b: XZ) {
    const r = ctx.services.world?.route(a, b, 'walk') ?? [];
    let len = 0;
    for (let i = 1; i < r.length; i++) len += dist(r[i - 1], r[i]);
    return len;
  }

  function search(hits: typeof near, any = false) {
    let tried = 0;
    for (const hit of hits) {
      const r = hit.road, minor = r.kind === 'service';
      const base = minor ? 12 : r.kind === 'primary' ? 10 : 0;
      if (hit.dist + base > low) continue;
      if (++tried > 6) break;
      const there: XZ = [hit.x, hit.z], shut = !any && hit.dist > 25 && (sites.fenced(p, there) || !sites.clearLine(p, there));
      const detour = shut ? Math.max(0, walked(p, there) - hit.dist - 20) : 0;
      const bias = base + Math.min(200, detour);
      if (hit.dist + bias > low) continue;
      const path = new Path(r.points.map((at) => ({ at, width: r.width }))), s0 = path.project([hit.x, hit.z]).s;
      for (const k of [0, 7, -7, 14, -14, 22, -22, 32, -32]) {
        const s = s0 + k;
        if (!any && (s < 6 || s > path.length - 6)) { if (path.length > 12 || k) continue; }
        const q = path.sample(s);
        for (const dir of r.oneway ? [1] : [1, -1]) {
          const dx = q.dx * dir, dz = q.dz * dir, yaw = Math.atan2(-dx, -dz);
          for (const side of minor ? [Math.max(0, r.width / 2 - 1.6)] : [Math.max(1.2, r.width / 2 - 1.4), Math.max(1.2, r.oneway ? r.width / 5 : r.width / 4)]) {
            const at: XZ = [q.at[0] - dz * side, q.at[1] + dx * side], cost = dist(at, p) + bias;
            if (cost >= low || !sites.inBounds(at)) continue;
            if (!clear(h, at, yaw, self)) continue;
            const c = cost + (sites.clearLine(p, at) ? 0 : 25);
            if (c < low) { low = c; best = { at, yaw, street: r.name }; }
            break;
          }
        }
      }
    }
  }
}

export function around(h: PackHost, at: XZ, yaw: number, self?: Vehicle | null): Spot | null {
  for (const d of [0, 8, -8, 14, -14]) {
    const q: XZ = [at[0] - Math.sin(yaw) * d, at[1] - Math.cos(yaw) * d];
    if (clear(h, q, yaw, self)) return { at: q, yaw };
  }
  return findSpot(h, at, self, 90);
}

const lookOf = (v: Vehicle) => `${v.name ?? v.kind}/${v.size.x.toFixed(2)}/${v.size.y.toFixed(2)}/${v.size.z.toFixed(2)}`;
export const OWNER = 'garage';

export function spawnOwned(vs: VehiclesService, c: Pick<Owned, 'kind' | 'paint' | 'look' | 'style'>, x: number, z: number, yaw: number, usual?: string) {
  const make = (modelId?: string) => vs.spawn(c.kind, x, z, yaw, { owner: OWNER, driver: 'none', color: c.paint, modelId });
  const fit = (v: Vehicle) => (v.topSpeed ?? 30) > 20;
  let kept: Vehicle | null = null;
  if (c.look && !c.style) {
    for (let i = 0; i < 8; i++) {
      const v = make();
      if (!v) break;
      if (fit(v) && lookOf(v) === c.look) { if (kept) vs.remove(kept); return v; }
      if (!kept && fit(v)) kept = v; else vs.remove(v);
    }
  }
  for (const id of [c.style, usual]) {
    if (!id) continue;
    const v = make(id);
    if (v?.modelId === id) { if (kept) vs.remove(kept); return v; }
    if (v) vs.remove(v);
  }
  for (let i = 0; i < 4 && !kept; i++) {
    const v = make();
    if (!v) break;
    if (fit(v) || i === 3) kept = v; else vs.remove(v);
  }
  return kept;
}
