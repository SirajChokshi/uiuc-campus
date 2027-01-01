import { isDrivable, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnSpot, VehicleKind } from '../api.ts';
import { held } from '../njobs/held.ts';
import { ruleOf, siteGround } from '../readiness/siting.ts';
import { overlaps } from '../roadlife/rules.ts';
import { onQuad } from './quad.ts';
import { mayWait, streetReach, streetSpot } from './street.ts';
import { SPECS } from '../specs.ts';
import { onPaving } from './wayout.ts';
import { occupied } from '../peaceful-impact/part.ts';
import type { Car } from '../vehicle.ts';

type Any = any;
export const LEVEL = 2.2;
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle);
const DOWN = { x: 0, y: -1, z: 0 };

interface Agent { kind: 'car'; halfWidth: number; length: number; height: number; maxSlope: number; maxStep: number; maxDrop: number; turnRadius: number; eye: number }
interface Mover {
  fits?(p: { x: number; y: number; z: number }, a: Agent, yaw?: number, self?: string): boolean;
  place?(b: unknown, to: { x: number; y: number; z: number }, why: string, o?: { yaw?: number; search?: number }): boolean;
  of?(id: string, o: () => object): unknown;
  get?(id: string): unknown;
  release?(id: string): void;
  remove?(id: string): void;
  seen?(p: { x: number; y: number; z: number }): boolean;
}
export const moverOf = (ctx: Ctx) => (ctx.services as { mover?: Mover }).mover ?? null;
const agentOf = (v: { spec: { w: number; l: number; h: number } }): Agent => ({ kind: 'car', halfWidth: v.spec.w / 2, length: v.spec.l, height: v.spec.h, maxSlope: 0.56, maxStep: 0.3, maxDrop: 0.5, turnRadius: 4.2, eye: 1.3 });

function floorAt(ctx: Ctx, x: number, z: number, y: number) {
  for (const f of ctx.services.buildings?.garageFloors?.(x, z, 40) ?? []) {
    const dx = x - f.at[0], dz = z - f.at[1], o = dx * f.dir[0] + dz * f.dir[1], s = dz * f.dir[0] - dx * f.dir[1];
    if (o >= f.o0 && o <= f.o1 && s >= f.s0 && s <= f.s1 && y >= f.floor - 1 && y < f.top) return f;
  }
  return null;
}

export function raised(ctx: Ctx, x: number, z: number, y: number) { return y - ctx.geo.height(x, z) > LEVEL; }

const PAVED = /asphalt|concrete|gravel/;
type Sees = (x: number, y: number, z: number) => boolean;

export function offWalks(ctx: Ctx, s: { w: number; l: number; h?: number }, y?: number) {
  const W = ctx.services.world, rule = ruleOf(siteGround(W, ctx.geo)), h = s.h ?? 1.5;
  return (x: number, z: number, yaw: number) => {
    if (rule?.check({ x, z, yaw, w: s.w, d: s.l, h }, 'parked')) return false;
    if (!W?.surfaceAt) return true;
    const [fx, fz] = yawForward(yaw), n = Math.max(2, Math.ceil(s.l)), near = y ?? ctx.geo.height(x, z);
    for (let i = 0; i <= n; i++) for (let k = -1; k <= 1; k++) {
      const u = (k * s.w) / 2, v = (i / n - 0.5) * s.l;
      if (W.surfaceAt(x + fx * v - fz * u, z + fz * v + fx * u, near) === 'sidewalk') return false;
    }
    return true;
  };
}

export function findSpot(ctx: Ctx, F: Any, kind: VehicleKind, x: number, z: number, y: number, self: Car | null, unseen?: Sees, reach = 60): SpawnSpot | null {
  return spotOn(ctx, F, kind, x, z, y, self, reach, false, unseen) ?? (raised(ctx, x, z, y) ? spotOn(ctx, F, kind, x, z, y, self, reach, true, unseen) : null);
}

function spotOn(ctx: Ctx, F: Any, kind: VehicleKind, x: number, z: number, y: number, self: Car | null, reach: number, street: boolean, unseen?: Sees): SpawnSpot | null {
  const G = F.life.ground, s = self?.spec ?? SPECS[kind], hw = s.w / 2, hl = s.l / 2, mover = moverOf(ctx);
  const agent = agentOf({ spec: s }), yaw = ctx.services.player?.yaw ?? 0, P = ctx.services.player;
  const people = (px: number, pz: number, py: number, a: number) => {
    const me = { x: px, z: pz, yaw: a, hw, hl };
    return !!ctx.services.pedestrians?.near?.(px, pz, 5)?.some((q: Any) => Math.abs((q.position?.y ?? py) - py) < LEVEL && overlaps(me, { x: q.position.x, z: q.position.z, yaw: 0, hw: 0.6, hl: 0.6 }));
  };
  const free = (px: number, pz: number, py: number, a: number) => !people(px, pz, py, a) && !held(F, { x: px, z: pz, yaw: a, kind }) &&
    (!mover?.fits || mover.fits({ x: px, y: py, z: pz }, agent, a, self ? `v${self.id}` : undefined));

  const deck = floorAt(ctx, x, z, y);
  if (deck) {
    const stalls = deck.stalls.filter((q) => q.width >= s.w && q.length >= s.l && Math.abs(q.y - y) < LEVEL)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const q of stalls) {
      if (unseen && !unseen(q.x, q.y, q.z)) continue;
      const me = { x: q.x, z: q.z, yaw: q.yaw, hw, hl };
      if (Math.hypot(q.x - x, q.z - z) < 3.2 || !free(q.x, q.z, q.y, q.yaw)) continue;
      if (F.near(q.x, q.z, 8).some((o: Car) => o !== self && Math.abs(o.position.y - q.y) < LEVEL && overlaps(me, { x: o.position.x, z: o.position.z, yaw: o.yaw, hw: o.spec.w / 2, hl: o.spec.l / 2 }, 0.2))) continue;
      if (ctx.physics.world.intersectionWithShape({ x: q.x, y: q.y + 1, z: q.z }, { x: 0, y: Math.sin(q.yaw / 2), z: 0, w: Math.cos(q.yaw / 2) }, new RAPIER.Cuboid(hw, 0.5, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, undefined, self?.body ?? undefined)) continue;
      return { x: q.x, y: q.y, z: q.z, yaw: q.yaw };
    }
  }

  const up = !street && !deck && raised(ctx, x, z, y), level = up ? y : street ? ctx.geo.height(x, z) : G.y(x, z, y);
  const asked = reach, hide = unseen;
  if (!up) { reach = streetReach(reach, !!unseen); unseen = undefined; }
  const fits = { hw, hl, pad: 0.3, skip: self ?? undefined, near: level };
  const off = offWalks(ctx, s, up ? level : undefined);
  const ok = (px: number, pz: number, a: number) => {
    if (unseen && (Math.hypot(px - x, pz - z) > reach || !unseen(px, level, pz))) return false;
    if (Math.hypot(px - P.position.x, pz - P.position.z) < 3.5 || onQuad(ctx, px, pz)) return false;
    const py = G.y(px, pz, level);
    if (self && occupied(self, px, py, pz, a)) return false;
    if (Math.abs(py - level) > LEVEL + Math.hypot(px - x, pz - z) * 0.04 || Math.abs(py - level) > 6) return false;
    if (up && Math.abs(py - level) > LEVEL) return false;
    if (!up && raised(ctx, px, pz, py)) return false;
    if (unseen && !unseen(px, py, pz)) return false;
    return off(px, pz, a) && G.fits(px, pz, a, fits) && free(px, pz, py, a);
  };
  const near = walkable(ctx, x, z, y, ok), mapped = !!F.parking?.starter && !!ctx.geo.nearestRoad?.(x, z, 300, isDrivable);
  if (!up) {
    const kerbside = streetSpot(ctx, F, kind, x, z, level, self, s, near, asked, hide);
    if (kerbside !== undefined) return kerbside;
    reach = asked; unseen = hide;
  }
  const wait = (px: number, pz: number, a: number) => (!mapped || (mayWait(ctx, px, pz, a) && onPaving(ctx, s, px, G.y(px, pz, level), pz, a, self))) && near(px, pz, a);
  const curb = F.parking?.starter(kind, x, z, wait);
  const kerb = () => ({ x: curb.x, y: G.floor(curb.x, curb.z, level), z: curb.z, yaw: curb.yaw, street: curb.street });
  if (curb && Math.hypot(curb.x - x, curb.z - z) <= reach) return kerb();
  if (up) {
    const lane = G.lane(x, z, reach, fits, yaw);
    if (lane && ok(lane.x, lane.z, lane.yaw)) return lane;
  } else {
    const stalls = [...(ctx.services.world?.parkingStalls?.(x, z, reach) ?? [])].filter((q) => q.width >= s.w && q.length >= s.l - 0.5)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const q of stalls) if (wait(q.x, q.z, q.yaw)) return { x: q.x, y: G.floor(q.x, q.z, level), z: q.z, yaw: q.yaw };
  }
  if (mapped) return null;
  let open: SpawnSpot | null = null;
  for (let d = 5; d <= reach; d += d < 15 ? 2 : 5) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n), [fx, fz] = yawForward(a), px = x + fx * d, pz = z + fz * d;
      const py = G.y(px, pz, level), paved = PAVED.test(ctx.services.world?.surfaceAt?.(px, pz, py) ?? '');
      if (open && !paved) continue;
      if (unseen && !unseen(px, level, pz)) continue;
      const road = paved ? ctx.geo.nearestRoad?.(px, pz, 8, isDrivable) : null;
      const b = road ? yawFromDir(road.dx, road.dz) : a;
      if (!near(px, pz, b)) continue;
      const hit = ctx.physics.raycast({ x: px, y: py + 1.5, z: pz }, DOWN, 4, GROUP.ground | GROUP.static);
      const at = hit ? Math.max(py, hit.point.y) : py;
      if (Math.abs(at - py) > 0.6) continue;
      if (paved) return { x: px, y: at, z: pz, yaw: b };
      open = { x: px, y: at, z: pz, yaw: b };
    }
  }
  return open ?? (curb ? kerb() : null);
}

export const reachable = (ctx: Ctx, x: number, z: number, y: number, v: Car) => walkable(ctx, x, z, y, () => true)(v.position.x, v.position.z, v.yaw);

function walkable(ctx: Ctx, x: number, z: number, y: number, ok: (x: number, z: number, a: number) => boolean) {
  const W = ctx.services.world, seen = new Map<string, boolean>();
  let asked = 0;
  return (px: number, pz: number, a: number) => {
    if (!ok(px, pz, a)) return false;
    const d = Math.hypot(px - x, pz - z);
    if (!W?.route || d < 6 || asked > 12) return true;
    const k = `${Math.round(px / 6)},${Math.round(pz / 6)}`;
    let yes = seen.get(k);
    if (yes !== undefined) return yes;
    asked++;
    const path = W.route([x, z], [px, pz], 'walk') ?? [];
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (path.length) {
      const e = path[path.length - 1];
      len += Math.hypot(path[0][0] - x, path[0][1] - z) + Math.hypot(e[0] - px, e[1] - pz);
      yes = len < d * 2.2 + 15 && Math.hypot(e[0] - px, e[1] - pz) < 25;
    } else yes = !ctx.physics.raycast({ x, y: y + 1, z }, { x: (px - x) / d, y: 0, z: (pz - z) / d }, d, GROUP.static);
    seen.set(k, yes);
    return yes;
  };
}

export function freeNow(ctx: Ctx, F: Any, kind: VehicleKind, q: SpawnSpot, self: Car | null) {
  const s = self?.spec ?? SPECS[kind], hw = s.w / 2, hl = s.l / 2, me = { x: q.x, z: q.z, yaw: q.yaw, hw, hl };
  if (onQuad(ctx, q.x, q.z) || (self && occupied(self, q.x, q.y, q.z, q.yaw))) return false;
  if (ctx.services.pedestrians?.near?.(q.x, q.z, 5)?.some((o: Any) => Math.abs((o.position?.y ?? q.y) - q.y) < LEVEL && overlaps(me, { x: o.position.x, z: o.position.z, yaw: 0, hw: 0.6, hl: 0.6 }))) return false;
  return !F.near(q.x, q.z, 8).some((o: Car) => o !== self && Math.abs(o.position.y - q.y) < LEVEL && overlaps(me, { x: o.position.x, z: o.position.z, yaw: o.yaw, hw: o.spec.w / 2, hl: o.spec.l / 2 }, 0.1));
}

export function setDown(ctx: Ctx, v: Car, q: SpawnSpot) {
  const mover = moverOf(ctx), id = `v${v.id}`;
  if (mover?.place && mover.of) {
    const b = mover.get?.(id) ?? mover.of(id, () => ({ at: v.position, agent: agentOf(v), yaw: v.yaw, vehicle: v, ref: v, alive: () => v.alive }));
    const ok = mover.place(b, { x: q.x, y: q.y, z: q.z }, 'travel', { yaw: q.yaw, search: 0 });
    if (mover.release) mover.release(id); else mover.remove?.(id);
    return ok;
  }
  v.place(q.x, q.y, q.z, q.yaw, 0);
  return true;
}
