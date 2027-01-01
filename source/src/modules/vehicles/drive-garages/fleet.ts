import type { Ctx } from '../../../core/types.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../api.ts';
import type { Garage } from '../garage.ts';
import type { Pool } from '../uses.ts';
import type { Car } from '../vehicle.ts';
import { GarageParking } from './parked.ts';

export { inGarage } from './parked.ts';

interface Fleet { remove(v: Vehicle): void; near(x: number, z: number, r: number): Vehicle[] }
type Make = (k: VehicleKind, x: number, z: number, yaw: number, o: SpawnOpts, rng: () => number, role: VehicleKind, pool: Pool) => Car;

const open = new WeakMap<Fleet, GarageParking>();

export function openGarages(ctx: Ctx, fleet: Fleet, parked: Map<string, Car>, taken: Set<string>, garage: Garage, life: { kept(v: Car): boolean }, make: Make, radius: number) {
  open.set(fleet, new GarageParking(ctx, fleet, {
    parked, taken,
    pending: (k) => garage.pending(k),
    pick: (k, r, pool) => garage.pick(k, r, pool),
    make: (k, x, z, yaw, o, rng, pool) => make(k, x, z, yaw, o, rng, k, pool),
    remove: (v) => fleet.remove(v),
    near: (x, z, r) => fleet.near(x, z, r),
    kept: (v) => life.kept(v),
  }, radius));
}

export const tendGarages = (fleet: Fleet, dt: number) => open.get(fleet)?.update(dt);

export const garageCars = (fleet: Fleet) => open.get(fleet)?.count() ?? 0;
