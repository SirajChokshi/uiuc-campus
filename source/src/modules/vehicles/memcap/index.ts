import { memcap } from '../../../core/memcap/index.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Garage } from '../garage.ts';
import type { Car } from '../vehicle.ts';
import type { VehicleView } from '../view.ts';
import { VehicleCap } from './shelf.ts';

export interface Owner { readonly all: Car[]; current(): Car | null; starter(): Car | null }

export function capVehicles(ctx: Ctx, F: Owner, garage: Garage, view: VehicleView, lod: readonly number[]) {
  let last: Car | null = null;
  ctx.events.on('vehicle:enter', (e) => { last = e.vehicle as Car; });
  const shelf = garage.shelf(), now = () => ctx.time;
  const cap = new VehicleCap(memcap, shelf, {
    now, cars: () => F.all, eye: ctx.camera,
    mine: (w) => {
      const v = w as Car;
      return v === F.current() || v === ctx.services.player?.vehicle || v === last || v === F.starter() || v.leftAt === Infinity || v.owner === 'garage' || v.owner === 'rental';
    },
    elsewhere: (m) => !!view.displays?.holds(m),
  }, lod, ctx.renderer);
  cap.join();
}
