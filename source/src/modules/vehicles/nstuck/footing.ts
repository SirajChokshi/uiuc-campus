import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const FLOOR = GROUP.ground | GROUP.static;
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle);
const LEDGE = 0.32;
const ROOM = 1.8;
const REACH = 16;

type Fits = (x: number, z: number, yaw: number) => boolean;
export interface Footprint { hw: number; hl: number; body?: RAPIER.RigidBody | null }

const floorAt = (p: Physics, x: number, y: number, z: number) => {
  const hit = p.raycast({ x, y: y + 1.2, z }, DOWN, 3, FLOOR);
  return hit ? hit.point.y : NaN;
};

function walk(p: Physics, x0: number, z0: number, x1: number, z1: number, y: number) {
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.7));
  let last = floorAt(p, x0, y, z0);
  if (Number.isNaN(last)) return NaN;
  for (let i = 1; i <= n; i++) {
    const q = floorAt(p, x0 + ((x1 - x0) * i) / n, last, z0 + ((z1 - z0) * i) / n);
    if (!(Math.abs(q - last) < LEDGE)) return NaN;
    last = q;
  }
  return last;
}

export function sound(p: Physics, f: Footprint, x: number, y: number, z: number, yaw: number) {
  const [fx, fz] = yawForward(yaw), L = f.hl * 0.9, W = f.hw * 0.85;
  const at = (a: number, b: number): [number, number] => [x + fx * a - fz * b, z + fz * a + fx * b];
  const mid = floorAt(p, x, y, z);
  if (Number.isNaN(mid)) return true;
  const ends: number[] = [];
  for (const b of [-W, 0, W]) for (const dir of [1, -1]) {
    const [ex, ez] = at(dir * L, b), e = walk(p, x, z, ex, ez, mid);
    if (Number.isNaN(e)) return false;
    ends.push(e);
  }
  for (const dir of [1, -1]) {
    const e = ends[dir > 0 ? 2 : 3], [sx, sz] = at(dir * L, 0), [ex, ez] = at(dir * (f.hl + ROOM), 0);
    const far = walk(p, sx, sz, ex, ez, e);
    if (Number.isNaN(far)) continue;
    const [mx, mz] = at(dir * (f.hl + ROOM / 2), 0);
    const hit = p.world.intersectionWithShape({ x: mx, y: Math.max(e, far) + 0.95, z: mz }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new RAPIER.Cuboid(f.hw * 0.9, 0.45, ROOM / 2), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, undefined, f.body ?? undefined);
    if (!hit) return true;
  }
  return false;
}

export function settle(ctx: Ctx, v: Car, x: number, z: number, yaw: number, near: number, ok: Fits): [number, number] {
  if (v.spec.two || v.trailer) return [x, z];
  const p = ctx.physics, f = { hw: v.spec.w / 2, hl: v.spec.l / 2, body: v.body };
  const good = (px: number, pz: number) => {
    const g = ctx.services.world?.groundY(px, pz, near);
    const y = g !== undefined && Number.isFinite(g) ? g : ctx.geo.height(px, pz);
    const hit = p.raycast({ x: px, y: y + 1.5, z: pz }, DOWN, 4, FLOOR);
    return sound(p, f, px, hit ? Math.max(y, hit.point.y) : y, pz, yaw);
  };
  if (good(x, z)) return [x, z];
  for (let r = 2; r <= REACH; r += 2) for (let i = 0; i < 12; i++) {
    const px = x + Math.cos(i * 0.5236) * r, pz = z + Math.sin(i * 0.5236) * r;
    if (ok(px, pz, yaw) && good(px, pz)) return [px, pz];
  }
  return [x, z];
}
