import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { overlaps } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';

export const SOFT = /grass|lawn|mulch|soil|dirt|sand|garden|water|bed|turf|field|bark|wood|sidewalk/;
const LOW = groups(GROUP.all, GROUP.static | GROUP.prop);
const BED = /planter|bed|hedge|bush|shrub|wall|fence|bench|bollard/;

export function onPaving(ctx: Ctx, s: { w: number; l: number }, x: number, y: number, z: number, yaw: number, self?: Car | null) {
  const W = ctx.services.world, [fx, fz] = yawForward(yaw), hw = s.w / 2, hl = s.l / 2;
  if (W?.surfaceAt) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
    const k = W.surfaceAt(x + fx * hl * a - fz * hw * b, z + fz * hl * a + fx * hw * b, y);
    if (k && SOFT.test(k)) return false;
  }
  const me = { x, z, yaw, hw, hl };
  if (W?.footprintsNear?.(x, z, hl + 4)?.some((f) => BED.test(f.kind) && overlaps(me, { x: f.x, z: f.z, yaw: f.yaw, hw: f.w / 2, hl: f.d / 2 }))) return false;
  if (W?.propsNear?.(x, z, hl + 2)?.some((p) => BED.test(p.kind) && overlaps(me, { x: p.x, z: p.z, yaw: 0, hw: p.radius ?? 0.4, hl: p.radius ?? 0.4 }))) return false;
  const y0 = W?.groundY?.(x, z, y) ?? y;
  return !ctx.physics.world.intersectionWithShape({ x, y: y0 + 0.65, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    new RAPIER.Cuboid(hw, 0.4, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, LOW, undefined, self?.body ?? undefined);
}
