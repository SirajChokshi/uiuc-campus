import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { taken } from '../entry-cast/door.ts';
import { carDoor, type CarDoor } from '../nfollow/doorclimb.ts';

export function cabWay(ctx: Ctx, v: Vehicle, blocked: (q: XZ) => boolean): CarDoor | null {
  const cabin = v.cabin;
  if (!cabin || cabin.partner || !ctx.services.vehicles?.all) return null;
  const seat = cabin.pick('companion');
  if (!seat?.index) return null;
  const d = carDoor(ctx, v, seat);
  if (!d) return null;
  const q: XZ = [d.at.x, d.at.z], me = ctx.services.player;
  if (me && me.vehicle !== v && me.position && Math.hypot(me.position.x - q[0], me.position.z - q[1]) < 1.2) return null;
  return blocked(q) || taken(ctx, v, q) ? null : d;
}
