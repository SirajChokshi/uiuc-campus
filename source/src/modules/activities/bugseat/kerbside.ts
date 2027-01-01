import type { XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export function kerbside(ctx: Ctx, v: Vehicle, goal: XZ): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), { x, z } = v.position;
  const right = (px: number, pz: number) => (px - x) * c - (pz - z) * s;
  if (Math.abs(right(goal[0], goal[1])) > 3) return goal;
  const h = ctx.geo?.nearestRoad(x, z, 10, (r) => isDrivable(r) && r.kind !== 'service');
  const mid = h ? right(h.x, h.z) : 0;
  if (Math.abs(mid) < 0.8) return goal;
  const out = -Math.sign(mid) * 5;
  return [x + out * c, z - out * s];
}
