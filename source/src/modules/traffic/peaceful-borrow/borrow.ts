import { borrowed, borrowing, mayBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ridersOpenWhen, ridersShow } from '../../vehicles/peaceful-riders/shown.ts';
import { ridersWatchTraffic } from './inside.ts';

type Any = (...a: any[]) => any;
type Bag = Record<string, any>;

export const ridersKept = (v: Vehicle | null | undefined) => borrowed(v) && v!.owner !== 'activities';

export function ridersOpen(v: Vehicle) {
  if (!borrowing()) return;
  ridersShow(v);
  ridersOpenWhen(v, () => (v.owner === 'responders' || v.owner === 'traffic') && ((v.driver === 'player' && borrowed(v)) || mayBorrow(v)));
}

let scan = 0;
export function ridersOpenNear(ctx: Ctx) {
  if (!borrowing() || --scan > 0) return;
  scan = 10;
  for (const v of ctx.services.vehicles.all) if (v.owner === 'responders' || v.owner === 'traffic') ridersOpen(v);
}

function refuse(o: object | undefined, name: string, answer: () => unknown) {
  const b = o as Bag | undefined, was = b?.[name] as Any | undefined;
  if (!b || typeof was !== 'function') return;
  b[name] = function (this: unknown, v: Vehicle, ...a: unknown[]) { return borrowed(v) ? answer() : was.call(this, v, ...a); };
}

export function ridersTrafficBorrow(service: object, seated: (v: Vehicle) => boolean, call: Parameters<typeof ridersWatchTraffic>[0]['call']) {
  ridersWatchTraffic({ seated, call });
  if (!borrowing()) return;
  refuse(service, 'cruise', () => false);
  refuse(service, 'adopt', () => false);
  for (const k of ['driveTo', 'race', 'lead']) refuse(service, k, () => Promise.resolve(false));
  for (const k of ['pursue', 'flee']) refuse(service, k, () => undefined);
  refuse((service as Bag).curbside, 'depart', () => false);
}
