import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { DoorSide } from '../api.ts';
import { spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { nearby } from './squeeze.ts';

export const CRASH_REACH = 55;
const REST = 0.6;
const PATIENCE = 4;

export const restsNow = (v: Car, waited: number) => Math.abs(v.speed) < REST || waited > PATIENCE;

interface Door { at: V3; side: DoorSide; lx: number; lz: number }

export function squeezeOut(ctx: Ctx, v: Car, e: readonly [number, number], avoid: V3 | null, ground: (x: number, z: number, y: number) => number): Door | null {
  const hw = v.spec.w / 2, hl = v.spec.l / 2, side = Math.sign(e[0]);
  const fits = (lx: number, lz: number): Door | null => {
    if (Math.abs(lz) >= hl) return null;
    const at = spot(v, lx, 0, lz);
    at.y = ground(at.x, at.z, v.position.y);
    if (Math.abs(at.y - v.position.y) > 1 || ctx.geo.buildingAt(at.x, at.z) || (avoid && Math.hypot(at.x - avoid.x, at.z - avoid.z) < 1.1)) return null;
    const edge = spot(v, side * (hw - 0.2), 0, lz), dx = at.x - edge.x, dz = at.z - edge.z, d = Math.hypot(dx, dz);
    if (ctx.physics.raycast({ x: edge.x, y: at.y + 1, z: edge.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.25, GROUP.static | GROUP.prop | GROUP.vehicle, v.body ?? undefined)) return null;
    return { at, side: side > 0 ? 'right' : 'left', lx, lz };
  };
  return fits(e[0], e[1]) ?? nearby(hw, e[0], e[1], fits);
}
