import { isDrivable, yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { VehicleKind } from '../api.ts';
import { overlaps, type Box } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';

const HEAVY = new Set<VehicleKind>(['van', 'ambulance', 'firetruck', 'truck', 'bus']);
const WALLS = groups(GROUP.all, GROUP.static | GROUP.prop);
const TIGHT = 0.15, ROOM = 0.4;
const RUN = 4;
const FARTHEST = 24, ASIDE = 3;

const TRIES: [number, number][] = [];
for (let a = -FARTHEST; a <= FARTHEST; a += 2) for (let s = -ASIDE; s <= ASIDE; s += 0.25) if (a || s) TRIES.push([a, s]);
const cost = ([a, s]: [number, number]) => Math.abs(a) + Math.abs(s) * 4 + (a < 0 ? 0.5 : 0);
TRIES.sort((p, q) => cost(p) - cost(q));

const boxOf = (v: Car): Box => ({ x: v.position.x, z: v.position.z, yaw: v.yaw, hw: v.spec.w / 2, hl: v.spec.l / 2 });

export function berth(me: Box, others: readonly Box[], ok: (x: number, z: number) => boolean): { x: number; z: number } | null {
  if (!others.some((o) => overlaps(me, o, TIGHT))) return null;
  const [fx, fz] = yawForward(me.yaw);
  for (const run of [RUN, 0]) for (const [a, s] of TRIES) {
    const x = me.x + fx * a - fz * s, z = me.z + fz * a + fx * s;
    const b = { x: x + (fx * run) / 2, z: z + (fz * run) / 2, yaw: me.yaw, hw: me.hw, hl: me.hl + run / 2 };
    if (!others.some((o) => overlaps(b, o, ROOM)) && ok(x, z)) return { x, z };
  }
  return null;
}

export function settleLoan(ctx: Ctx, v: Car, all: readonly Car[], envelope: (k: VehicleKind) => { w: number; l: number } | undefined, ground: (x: number, z: number, near: number) => number): boolean {
  if (v.owner !== 'activities' || !HEAVY.has(v.kind) || v.driver !== 'none' || v.kinematic || !v.enterable) return false;
  const me = boxOf(v), y = v.position.y, reach = FARTHEST + 20;
  const env = v.waiting ? envelope(v.kind) : undefined;
  if (env) { me.hw = Math.max(me.hw, env.w / 2); me.hl = Math.max(me.hl, env.l / 2); }
  const others = all.filter((o) => o !== v && o.alive && Math.abs(o.position.x - me.x) < reach && Math.abs(o.position.z - me.z) < reach && Math.abs(o.position.y - y) < 2.5).map(boxOf);
  if (!others.some((o) => overlaps(me, o, TIGHT))) return false;
  const geo = ctx.geo, [fx, fz] = yawForward(me.yaw), road = geo.nearestRoad(me.x, me.z, 10);
  const shape = new RAPIER.Cuboid(me.hw, 0.6, me.hl), rot = { x: 0, y: Math.sin(me.yaw / 2), z: 0, w: Math.cos(me.yaw / 2) };
  const onRoad = (x: number, z: number) => !road || geo.roadsNear(x, z, 14, isDrivable).some((h) => h.dist <= Math.max(road.dist + 0.1, h.road.width / 2 - me.hw + 0.3));
  const to = berth(me, others, (x, z) => {
    if (!onRoad(x, z) || !onRoad(x + fx * me.hl, z + fz * me.hl) || !onRoad(x - fx * me.hl, z - fz * me.hl) || geo.buildingAt(x, z)) return false;
    const g = ground(x, z, y);
    return Math.abs(g - y) < 1 + Math.hypot(x - me.x, z - me.z) * 0.12 && !ctx.physics.world.intersectionWithShape({ x, y: g + 1.1, z }, rot, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WALLS);
  });
  if (!to) return false;
  v.position.set(to.x, ground(to.x, to.z, y), to.z);
  return true;
}
