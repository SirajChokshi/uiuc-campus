import { Object3D } from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { wayOut } from '../../characters/animcarin/across.ts';
import type { Cabin, Vehicle } from '../../vehicles/api.ts';
import { besideDriver } from '../../vehicles/bugseat/passengers.ts';
import type { CabinSeat } from '../../vehicles/cabinfit/api.ts';
import type { Car } from '../../vehicles/vehicle.ts';

const standIn = new Object3D();

export function farDoor(ctx: Ctx, v: Vehicle, spots: XZ[], passenger: boolean) {
  const cabin = v.cabin as (Cabin & { claimed?: Iterable<{ seat: CabinSeat | null }> }) | undefined, d = cabin?.seats[0];
  if (passenger || !cabin || !d || v.size.z >= 7 || v.kind === 'bike' || v.kind === 'scooter' || Math.abs(v.speed) > 3) return;
  const q = v.object.quaternion, side = Math.sign(d.at.x);
  if (1 - 2 * (q.x * q.x + q.z * q.z) <= 0.9 || Math.abs(d.at.x) < 0.2) return;
  const door = ctx.services.characters?.clipInfo?.('car_exit')?.door;
  if (!door || Math.abs(door.x) <= 0.4) return;
  const way = wayOut(cabin, standIn, d.at, { x: side * Math.abs(door.x), y: 0, z: door.z }, { x: -side, z: 0 });
  if (!way.follow || cabin.partner || besideDriver(v as Car)) return;
  for (const { seat } of cabin.claimed ?? []) if (seat && !seat.rear && seat.at.x * side < -0.2) return;
  const end = spots.findIndex(([r]) => r === 0);
  if (end >= 0) spots.splice(end, 0, [way.seat.x + way.door.x, -(way.seat.z + way.door.z)]);
}
