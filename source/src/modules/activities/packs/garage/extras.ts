import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { hiddenDamage, saveDamage, type SavedDamage } from '../../../vehicles/wreck/keep/saved.ts';
import { scraped } from '../../drive-brake/scrapes.ts';

interface MoreVehicles {
  status?(v: Vehicle): { drivable?: boolean; flipped?: boolean } | null | undefined;
  findSpawnSpot?(kind: VehicleKind, x: number, z: number, opts?: { yaw?: number; radius?: number; where?: 'curb' | 'lane' | 'any' }): { x: number; y: number; z: number; yaw: number; street?: string } | null;
  repair?(v: Vehicle, health?: number): void;
  setDamageRules?(v: Vehicle, rules: { floor?: number; scale?: number } | null): void;
}
export const moreVehicles = (vs: object) => vs as MoreVehicles;
export const repaintable = (v: Vehicle) => v as Vehicle & { repaint?(color: string): void };

export function stranded(ctx: Ctx, v: Vehicle) {
  const s = moreVehicles(ctx.services.vehicles).status?.(v);
  const q = v.object.quaternion;
  return !!s?.flipped || s?.drivable === false || 1 - 2 * (q.x * q.x + q.z * q.z) < 0.5;
}

export function keepDamage(c: { damage?: SavedDamage }, v: Vehicle) {
  const d = saveDamage(v, c.damage);
  if (d) c.damage = d; else delete c.damage;
}
export const wornHealth = (v: Vehicle) => (v.health >= 99 && (hiddenDamage(v) || scraped(v)) ? 95 : v.health);

export function restore(ctx: Ctx, v: Vehicle) {
  const m = moreVehicles(ctx.services.vehicles);
  if (m.repair) m.repair(v, 100);
  else v.health = 100;
}
