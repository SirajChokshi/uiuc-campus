import type { Road } from '../../../core/data.ts';
import { isDrivable, wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { buried } from '../bugseat/buried.ts';
import { keptOf, sunk } from '../kept.ts';
import type { Car } from '../vehicle.ts';

export interface Pose { x: number; z: number; yaw: number }
type Move = [ahead: number, right: number, turn: number];

const RUN = 5;
const REACH = 6;
const ROW = 3, AROUND = 14;
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop), FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const DOWN = { x: 0, y: -1, z: 0 };

const shift = (p: Pose, [a, r, t]: Move): Pose => {
  const [fx, fz] = yawForward(p.yaw);
  return { x: p.x + fx * a - fz * r, z: p.z + fz * a + fx * r, yaw: wrapAngle(p.yaw + t) };
};

const MOVES: Move[] = [];
for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
  const a = i * 1.2, r = j * 1.2, d = Math.hypot(a, r);
  if (d > 1 && d <= REACH) MOVES.push([a, r, 0], [a, r, Math.PI], [a, r, Math.PI / 2], [a, r, -Math.PI / 2]);
}
const cost = (m: Move) => Math.hypot(m[0], m[1]) + (m[2] ? (Math.abs(m[2]) < 2 ? 3 : 1) : 0);
MOVES.sort((m, n) => cost(m) - cost(n));

const beside = (n: Pose): Pose[] => [0.9, -0.9, 1.8, -1.8, 2.7, -2.7].map((r) => shift(n, [0, r, 0]));

export function rehome(p: Pose, ok: (q: Pose) => boolean, good: (q: Pose) => boolean = () => true, mates: readonly Pose[] = []): Pose | null {
  if (mates.length) return mates.flatMap(beside).find((q) => Math.hypot(q.x - p.x, q.z - p.z) <= AROUND && ok(q)) ?? null;
  let best: Pose | null = null, top = -1, tried = 0;
  for (const m of MOVES) {
    const q = shift(p, m);
    if (!ok(q)) continue;
    const room = beside(q).slice(0, 4).filter(ok).length >= 2;
    const score = (room ? 2 : 0) + (good(q) ? 1 : 0);
    if (score === 3) return q;
    if (score > top) { best = q; top = score; }
    if (++tried > 16) break;
  }
  return best;
}

interface Lot { moved: Set<string>; body: RAPIER.Cuboid }
const lots = new WeakMap<Ctx, Lot>();
const way = (r: Road) => !r.tunnel && !r.bridge;
const street = (r: Road) => way(r) && (isDrivable(r) || r.kind === 'rail');

export function freePlace(ctx: Ctx, all: readonly Car[], id: string, p: Pose, shared: boolean, self?: Car): (Pose & { y: number }) | null {
  let lot = lots.get(ctx);
  if (!lot) lots.set(ctx, (lot = { moved: new Set(), body: new RAPIER.Cuboid(0.3, 0.35, 0.9) }));
  const mates: Pose[] = [];
  let standing = 0;
  for (const o of all) {
    if (o === self || !o.spec.two || !o.spot || !!o.model.shared !== shared || Math.hypot(o.position.x - p.x, o.position.z - p.z) > AROUND) continue;
    standing++;
    if (lot.moved.has(o.spot)) mates.push({ x: o.position.x, z: o.position.z, yaw: o.yaw });
  }
  if (standing >= ROW) return null;
  const S = ctx.services, W = S.world, ph = ctx.physics, geo = ctx.geo, kept = keptOf(S), body = lot.body;
  const floor = (x: number, z: number) => { const y = W?.groundY(x, z); return y !== undefined && Number.isFinite(y) ? y : geo.height(x, z); };
  const y0 = floor(p.x, p.z), R = REACH + RUN + 2;
  const others = all.filter((o) => o !== self && Math.abs(o.position.x - p.x) < R + 6 && Math.abs(o.position.z - p.z) < R + 6);
  const trees = S.nature?.treesNear?.(p.x, p.z, R) ?? [];
  const props = W?.propsNear?.(p.x, p.z, REACH + 4) ?? [];
  const me = S.player?.position;

  const ok = (q: Pose) => {
    const [fx, fz] = yawForward(q.yaw);
    if (me && Math.hypot(me.x - q.x, me.z - q.z) < 3) return false;
    for (const o of others) {
      const dx = o.position.x - q.x, dz = o.position.z - q.z, f = dx * fx + dz * fz, l = Math.abs(dz * fx - dx * fz);
      const c = Math.abs(Math.cos(o.yaw - q.yaw)), s = Math.abs(Math.sin(o.yaw - q.yaw)), hw = o.spec.two ? 0.3 : o.spec.w / 2, hl = o.spec.l / 2;
      const wide = c * hw + s * hl + 0.4, long = c * hl + s * hw + 0.9;
      if (l < wide && f > -long && f < long + RUN) return false;
      if (o.spec.two && o.driver === 'none') {
        const [ox, oz] = yawForward(o.yaw), g = -(dx * ox + dz * oz);
        if (g > 0 && g < RUN + 2 && Math.abs(dx * oz - dz * ox) < 0.7) return false;
      }
    }
    for (const t of trees) {
      const dx = t.x - q.x, dz = t.z - q.z, f = dx * fx + dz * fz;
      if (f > -1.2 - t.trunk && f < RUN + 1 && Math.abs(dz * fx - dx * fz) < (t.trunk || 0.3) + 0.6) return false;
    }
    for (const o of props) {
      const dx = o.x - q.x, dz = o.z - q.z, f = Math.max(-0.9, Math.min(0.9, dx * fx + dz * fz));
      if (Math.hypot(dx - fx * f, dz - fz * f) < (o.radius ?? 0.6) + 0.5) return false;
    }
    const y = floor(q.x, q.z);
    if (Math.abs(y - y0) > 0.6 || Math.abs(floor(q.x + fx, q.z + fz) - floor(q.x - fx, q.z - fz)) > 0.25) return false;
    for (const a of [-1, 0, 1]) { const x = q.x + fx * a, z = q.z + fz * a; if (geo.buildingAt(x, z) || kept?.(x, z)) return false; }
    if (/water|sand/.test(W?.surfaceAt(q.x, q.z, y) ?? '') || W?.walkways?.blocks(q.x, q.z, fx, fz, 0.9, 0.3)) return false;
    for (const h of geo.roadsNear(q.x, q.z, 14, way)) {
      const r = h.road, half = r.width / 2, reach = 0.3 + 0.6 * (1 - Math.abs(h.dx * fx + h.dz * fz));
      const keep = r.kind === 'rail' ? half + 6 : isDrivable(r) || r.kind === 'steps' ? half + 0.4 : r.kind === 'cycleway' || r.tags?.footway === 'crossing' ? half : Math.max(0.6, half - 0.9);
      if (h.dist < keep + reach) return false;
    }
    const turn = { x: 0, y: Math.sin(q.yaw / 2), z: 0, w: Math.cos(q.yaw / 2) }, at = { x: q.x, y: y + 0.85, z: q.z };
    if (ph.world.intersectionWithShape(at, turn, body, FLAGS, SOLID) || buried(ph, q.x, y, q.z, q.yaw) || sunk(ph, q.x, y, q.z, q.yaw)) return false;
    for (const a of [-0.6, 0.6]) if (ph.raycast({ x: q.x + fx * a, y: y + 1.6, z: q.z + fz * a }, DOWN, 1.3, GROUP.static | GROUP.prop)) return false;
    const rise = floor(q.x + fx * RUN, q.z + fz * RUN) - y;
    return Math.abs(rise) < 1 && !ph.world.castShape(at, turn, { x: fx, y: rise / RUN, z: fz }, body, 0, RUN, false, FLAGS, SOLID);
  };

  const good = (q: Pose) => {
    const [fx, fz] = yawForward(q.yaw), y = floor(q.x, q.z), turn = { x: 0, y: Math.sin(q.yaw / 2), z: 0, w: Math.cos(q.yaw / 2) };
    for (const a of [4, 8, 11]) { const h = geo.nearestRoad(q.x + fx * a, q.z + fz * a, 10, street); if (h && h.dist < h.road.width / 2 + 0.5) return false; }
    return !ph.world.castShape({ x: q.x, y: y + 0.85, z: q.z }, turn, { x: fx, y: (floor(q.x + fx * 9, q.z + fz * 9) - y) / 9, z: fz }, body, 0, 9, false, FLAGS, SOLID);
  };

  const to = rehome(p, ok, good, mates);
  if (!to) return null;
  lot.moved.add(id);
  return { ...to, y: floor(to.x, to.z) };
}

export function rehomeSpot<T extends Pose & { id: string; pool?: string }>(ctx: Ctx, all: readonly Car[], s: T): T | null {
  const q = freePlace(ctx, all, s.id, s, s.pool === 'shared');
  return q && { ...s, x: q.x, z: q.z, yaw: q.yaw };
}

export function rehomeBike(ctx: Ctx, all: readonly Car[], v: Car) {
  const q = freePlace(ctx, all, v.spot!, { x: v.position.x, z: v.position.z, yaw: v.yaw }, !!v.model.shared, v);
  if (q) v.place(q.x, q.y, q.z, q.yaw, 0);
  return !!q;
}
