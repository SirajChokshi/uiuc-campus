import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import type { Spot } from '../packs/garage/parking.ts';
import { ownCar } from './booked.ts';

interface Kerbs {
  kerbFor?(kind: VehicleKind, x: number, z: number, self: Vehicle | null, at?: { x: number; y?: number; z: number; yaw: number; street?: string }): { x: number; z: number; yaw: number; street?: string } | null;
  keepBought?(car: () => Vehicle | null): void;
}

export function kerbFor(ctx: Ctx, kind: VehicleKind, [x, z]: XZ, self: Vehicle | null | undefined, at: Spot | null, y?: number, otherwise?: () => Spot | null): Spot | null {
  const own = ownCar(ctx) as Kerbs | null;
  if (!own?.kerbFor) return at ?? otherwise?.() ?? null;
  const q = own.kerbFor(kind, x, z, self ?? null, at ? { x: at.at[0], y, z: at.at[1], yaw: at.yaw, street: at.street } : undefined);
  return q && { at: [q.x, q.z], yaw: q.yaw, street: q.street };
}

export const keepBoughtOff = (ctx: Ctx, car: () => Vehicle | null) => (ownCar(ctx) as Kerbs | null)?.keepBought?.(car);
