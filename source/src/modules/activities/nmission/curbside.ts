import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, groups } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Activity, Plan } from '../plan.ts';
import { isCarRoad, type Sites } from '../sites.ts';

const SIZE: Partial<Record<VehicleKind, [number, number]>> = { firetruck: [2.6, 10], ambulance: [2.4, 7], pickup: [2.1, 6], bus: [2.7, 12], truck: [2.6, 9] };
const SLIDES = [0, 6, -6, 12, -12, 18, -18, 25, -25, 32, -32];

export interface Kerb { at: XZ; yaw: number }

const cycleLane = (r: Road) => !!r.bikeLane || ['', ':both', ':left', ':right'].some((s) => /lane|track/.test(r.tags?.[`cycleway${s}`] ?? ''));

function parking(ctx: Ctx, kind: VehicleKind, [x, z]: XZ, yaw: number): Kerb | null {
  const vs = ctx.services.vehicles, q = vs?.findSpawnSpot?.(kind, x, z, { yaw, radius: 70, where: 'curb' });
  if (!q) return null;
  const lane = vs.findSpawnSpot!(kind, x, z, { yaw, radius: 70, where: 'lane' });
  return lane && Math.hypot(lane.x - q.x, lane.z - q.z) < 0.5 ? null : { at: [q.x, q.z], yaw: q.yaw };
}

export function curbside(ctx: Ctx, sites: Sites, a: Activity, plan: Plan, free = (k: Kerb, hw: number, hl: number) => roomy(ctx, sites, k, hw, hl)): Kerb | null {
  const v = plan.vehicle;
  if (!v || !a.dynamic || plan.course || (plan.from && plan.script?.countdown) || v.kind === 'bike' || v.kind === 'scooter') return null;
  const [w, l] = SIZE[v.kind] ?? [2, 5], hw = w / 2, hl = l / 2;
  const [fx, fz] = yawForward(v.yaw), geo = ctx.geo;
  const under = (x: number, z: number, ux: number, uz: number, r: number) => geo.roadsNear(x, z, r, isCarRoad)
    .filter((q) => Math.abs(q.dx * ux + q.dz * uz) > 0.85 && q.dist < q.road.width / 2 + 1).sort((p, q) => p.dist - q.dist)[0];
  const h = under(v.at[0], v.at[1], fx, fz, 14);
  if (!h || h.road.bridge || h.road.layer) return null;
  if (cycleLane(h.road)) return parking(ctx, v.kind, v.at, v.yaw);
  const was = Math.abs((v.at[0] - h.x) * -fz + (v.at[1] - h.z) * fx);
  const stops = (ctx.data.transit?.stops ?? []).filter((q) => dist(q.at, v.at) < 70);
  for (const d of SLIDES) {
    const q = under(h.x + fx * d, h.z + fz * d, fx, fz, 8);
    if (!q || q.road.bridge || q.road.layer || cycleLane(q.road)) continue;
    const dir = q.dx * fx + q.dz * fz > 0 ? 1 : -1, dx = q.dx * dir, dz = q.dz * dir, off = q.road.width / 2 - hw - 0.35;
    if (dir < 0 && q.road.oneway) continue;
    if (off < was + 0.5) continue;
    const straight = [hl + 6, -hl - 2].every((m) => { const e = under(q.x + dx * m, q.z + dz * m, dx, dz, 3); return !!e && e.dist < 1.2 && Math.abs(e.dx * dx + e.dz * dz) > 0.97; });
    if (!straight) continue;
    const at: XZ = [q.x - dz * off, q.z + dx * off];
    if (geo.roadsNear(at[0], at[1], 25, isDrivable).some((o) => o.road !== q.road && Math.abs(o.dx * dx + o.dz * dz) < 0.85 && o.dist < o.road.width / 2 + hl + (o.road.kind === 'service' ? 2 : 6))) continue;
    if (stops.some((o) => dist(o.at, at) < 14)) continue;
    const k = { at, yaw: yawFromDir(dx, dz) };
    if (free(k, hw, hl)) return k;
  }
  return null;
}

function roomy(ctx: Ctx, sites: Sites, { at: [x, z], yaw }: Kerb, hw: number, hl: number) {
  const { vehicles, world, player } = ctx.services, [fx, fz] = yawForward(yaw), ahead = 7, back = 2;
  const inside = (px: number, pz: number, ra: number, rs: number) => { const a = (px - x) * fx + (pz - z) * fz, s = (pz - z) * fx - (px - x) * fz; return a < hl + ahead + ra && a > -hl - back - ra && Math.abs(s) < hw + 0.3 + rs; };
  if (vehicles?.near(x, z, hl + ahead + 8).some((o) => {
    const c = Math.abs(Math.cos(o.yaw - yaw)), q = Math.abs(Math.sin(o.yaw - yaw));
    return inside(o.position.x, o.position.z, (o.size.z * c + o.size.x * q) / 2, (o.size.x * c + o.size.z * q) / 2);
  })) return false;
  if (player && !player.vehicle && dist([player.position.x, player.position.z], [x, z]) < hl + 1.5) return false;
  if ([-1, 0, 1].some((k) => sites.blocked([x + fx * hl * k, z + fz * hl * k]))) return false;
  if (world?.propsNear?.(x, z, hl + 1).some((p) => p.kind !== 'crossing' && Math.hypot(p.x - x, p.z - z) < hw + (p.radius ?? 0.4))) return false;
  if (world?.propsNear?.(x, z, 8).some((p) => /crossing|crosswalk|hydrant/.test(p.kind))) return false;
  const P = ctx.physics, y = world?.groundY(x, z) ?? ctx.geo.height(x, z);
  return !P?.world.intersectionWithShape({ x, y: y + 1.2, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new P.R.Cuboid(hw + 0.15, 0.6, hl + 0.5),
    P.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static | GROUP.prop));
}
