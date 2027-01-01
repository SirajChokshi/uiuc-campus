import type { SpawnSpot, Vehicle } from '../../../modules/vehicles/api.ts';

export interface RideOwner {
  keep(): void;
  bring(at: SpawnSpot): Vehicle | null;
}

const owners = new WeakMap<object, Map<string, RideOwner>>();

export function ownRides(ctx: object, owner: string, o: RideOwner) {
  const m = owners.get(ctx) ?? new Map<string, RideOwner>();
  owners.set(ctx, m.set(owner, o));
}

export const rideOwner = (ctx: object, owner: string) => owners.get(ctx)?.get(owner);
