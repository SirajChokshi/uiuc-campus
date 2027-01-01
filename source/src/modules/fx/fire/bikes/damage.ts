import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { ridersMayBeRunOver, shielded } from '../../../vehicles/peaceful-riders/rules.ts';
import type { Car } from '../../../vehicles/vehicle.ts';
import { sheltered } from '../../../vehicles/wipeout/pane.ts';
import { damageReport, type DamageReport } from '../../../vehicles/wreck/api.ts';
import { allowed } from '../../../vehicles/wreck/bike/link.ts';
import { ramp } from '../../driving/model.ts';

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const MISSION = new Set(['activities', 'scenario', 'mission']);

export function immuneBike(ctx: Ctx | undefined, v: Vehicle) {
  return MISSION.has(v.owner) || sheltered(v) || allowed(ctx, v as Car) <= 0;
}

export function bikeMayBurn(ctx: Ctx | undefined, v: Vehicle) {
  if (immuneBike(ctx, v) || shielded(v)) return false;
  return v.driver !== 'player' || ridersMayBeRunOver();
}

export function bikeDamage(v: Vehicle, r: DamageReport | null = damageReport(v)) {
  const h = Number.isFinite(v.health) ? v.health : 100;
  if (h <= 0) return 1;
  if (h >= 99.5) return 0;
  const lost = 1 - h / 100, worn = 0.85 * lost + 0.15 * ramp(0.6, 1, lost);
  if (!r) return clamp01(worn);
  let zone = 0, wheel = 0, tyre = 0;
  for (let i = 0; i < r.zones.length; i++) zone = Math.max(zone, r.zones[i]);
  for (let i = 0; i < 4; i++) { wheel = Math.max(wheel, r.wheels[i] ?? 0); tyre = Math.max(tyre, r.tyres[i] ?? 0); }
  const marks = 0.07 * zone + 0.03 * wheel + 0.02 * tyre;
  return Math.min(0.98, Math.max(worn, Math.min(worn + marks * Math.min(1, lost * 3), 0.8 + 0.18 * ramp(0.8, 0.95, lost))));
}

export function frontHurt(r: DamageReport | null) {
  if (!r) return false;
  return Math.max(r.zones[0], r.zones[1]) + r.wheels[0] > Math.max(r.zones[2], r.zones[3]) + r.wheels[2] + 0.05;
}

export function bikeBias(r: DamageReport | null) {
  if (!r) return 0;
  const z = r.zones;
  return Math.max(-1, Math.min(1, (z[6] + z[7] - z[4] - z[5]) * 2));
}
