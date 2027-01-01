import { GROUP, type Physics, type RayHit, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { below } from '../../interiors/hillclimb/walkin-dh-ground-body.ts';

const STEP = 0.25;

export function underfoot(ctx: { physics: Physics; services: Pick<Ctx['services'], 'interiors'> }, from: V3, down: V3, reach: number, y: number, hit: RayHit | null): RayHit | null {
  if (hit && below(ctx.physics, from.x, y, from.z) && hit.collider.collisionGroups() >>> 16 === GROUP.ground) return ctx.physics.raycast(from, down, reach, GROUP.static) ?? hit;
  if (!hit || hit.tag?.kind !== 'ground') return hit;
  const over = hit.point.y - y;
  if (over < 0.005 || !ctx.services.interiors?.inside) return hit;
  const floor = ctx.physics.raycast(from, down, reach, GROUP.static), kind = floor?.tag?.kind;
  if (!floor || (kind !== 'interior' && kind !== 'interior_floor') || floor.normal.y < 0.6) return hit;
  return floor.point.y > y - Math.max(STEP, over) ? floor : hit;
}
