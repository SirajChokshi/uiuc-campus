import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export function keepDoor(ctx: Ctx, v: Vehicle, spots: XZ[], passenger: boolean) {
  const seat = v.cabin?.seats[0]?.at ?? v.seat, side = Math.sign(spots[0][0]);
  if (passenger || !seat || v.size.z >= 7 || v.kind === 'bike' || v.kind === 'scooter' || seat.x * side < 0.2) return;
  const reach = Math.abs(ctx.services.characters?.clipInfo?.('car_exit')?.door?.x ?? 0.95);
  spots.splice(1, 0, [seat.x + side * reach, -seat.z]);
}
