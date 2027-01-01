import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { carDoor, type CarDoor } from '../nfollow/doorclimb.ts';

export function under(v: Pick<Vehicle, 'position' | 'yaw' | 'size'>, q: XZ, pad = 0.4) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = q[0] - v.position.x, dz = q[1] - v.position.z;
  return Math.abs(dx * c - dz * s) < v.size.x / 2 + pad && Math.abs(dx * s + dz * c) < v.size.z / 2 + pad;
}

export const taken = (ctx: Ctx, own: Vehicle, q: XZ, pad = 0.4) => ctx.services.vehicles.all.some((o) => o !== own && under(o, q, pad));

export function freeDoor(ctx: Ctx, v: Vehicle, blocked: (q: XZ) => boolean): CarDoor | null {
  for (const s of v.cabin?.seats ?? []) {
    if (s.rear) continue;
    const d = carDoor(ctx, v, s);
    if (d && !blocked([d.at.x, d.at.z]) && !taken(ctx, v, [d.at.x, d.at.z])) return d;
  }
  return null;
}
