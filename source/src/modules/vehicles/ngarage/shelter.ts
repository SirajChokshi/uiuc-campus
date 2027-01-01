import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';

export interface Rider { position: V3; driver: string; body: RAPIER.RigidBody | null; spec: { h: number }; trailer?: unknown }

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const DROP = 0.3;

export function standsUnder(ph: Physics, inside: (x: number, y: number, z: number) => boolean, v: Rider, x: number, y: number, z: number, yaw: number, hw: number, hl: number) {
  const p = v.position;
  if (v.driver !== 'player' || v.trailer || Math.hypot(p.x - x, p.z - z) > 0.5 || Math.abs(p.y - y) > 2.5) return false;
  const [fx, fz] = yawForward(yaw);
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
    const px = x + fx * hl * a - fz * hw * b, pz = z + fz * hl * a + fx * hw * b;
    if (inside(px, y + 0.3, pz)) return false;
    if (ph.raycast({ x: px, y: y + 1.5, z: pz }, { x: 0, y: -1, z: 0 }, 1.1, GROUP.static)) return false;
  }
  const lo = 0.5, hi = Math.max(1.7, v.spec.h + DROP + 0.1);
  return !ph.world.intersectionWithShape({ x, y: y + (lo + hi) / 2, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new RAPIER.Cuboid(hw, (hi - lo) / 2, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, SOLID), undefined, v.body ?? undefined);
}

export function sheltered(ctx: Ctx, v: Rider | undefined, x: number, y: number, z: number, yaw: number, hw: number, hl: number) {
  if (!v || v.driver !== 'player') return false;
  const guard = spawnGuard(ctx);
  return standsUnder(ctx.physics, (px, py, pz) => !!guard.inside(px, py, pz), v, x, y, z, yaw, hw, hl);
}
