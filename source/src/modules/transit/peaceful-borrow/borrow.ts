import { borrowed, borrowing, mayBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ridersOpenWhen, ridersShow } from '../../vehicles/peaceful-riders/shown.ts';
import { ridersWatchBuses } from './inside.ts';

export { ridersWatchBuses };

export const ridersBusKept = (v: Vehicle | null | undefined) => borrowed(v);

export function ridersOpenBus(v: Vehicle) {
  if (!borrowing()) return;
  ridersShow(v);
  ridersOpenWhen(v, () => (v.driver === 'player' && borrowed(v)) || mayBorrow(v));
}

let scan = 0;
export function ridersOpenBuses(ctx: Ctx) {
  if (!borrowing() || --scan > 0) return;
  scan = 10;
  for (const v of ctx.services.vehicles.all) if (v.owner === 'transit') ridersOpenBus(v);
}
