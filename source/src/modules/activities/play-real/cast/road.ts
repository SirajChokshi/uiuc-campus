import type { V3 } from '../../../../core/physics.ts';
import type { RideState, Vehicle } from '../../../vehicles/api.ts';

export const LEAST = 4.5, LEAST_LIGHT = 5;
export const MEANT = 9, MEANT_LIGHT = 11.5;
export const STEP_OUT = 1.5, GRACE = 6;

export interface Walker {
  at: V3; doing: string; goal: { x: number; z: number } | null; sinceRide: number;
  vx?: number; vz?: number;
  close?: boolean;
  foe?: boolean;
  ride?: Readonly<RideState> | null;
}

export const isLight = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export function bearing(at: { x: number; z: number }, v: Vehicle) {
  const s = Math.sign(v.speed) || 1, b = v.body;
  let fx = -Math.sin(v.yaw) * s, fz = -Math.cos(v.yaw) * s;
  const l = b?.isValid?.() && b.isDynamic() ? b.linvel() : null;
  if (l) { const m = Math.hypot(l.x, l.z); if (m > 1) { fx = l.x / m; fz = l.z / m; } }
  const ox = at.x - v.position.x, oz = at.z - v.position.z;
  return { fx, fz, ahead: ox * fx + oz * fz, side: oz * fx - ox * fz };
}

export function familiar(w: Walker, v: Vehicle) {
  if (w.foe) return false;
  if (w.close || w.sinceRide < GRACE || w.doing === 'follow' || w.doing === 'lead') return true;
  return !!w.goal && Math.hypot(w.goal.x - v.position.x, w.goal.z - v.position.z) < 8;
}

export function meantFrom(v: Vehicle, ride?: Readonly<RideState> | null) {
  if (!isLight(v)) return MEANT;
  const cruise = ride?.cruise, top = ride?.sprint;
  if (!cruise || !top) return MEANT_LIGHT;
  return top - cruise > 1 ? cruise + Math.min(1.5, (top - cruise) * 0.4) : cruise * 0.92;
}

export function fairHit(w: Walker, v: Vehicle, speed: number) {
  const light = isLight(v);
  if (speed < (light ? LEAST_LIGHT : LEAST)) return false;
  if (w.doing === 'board' || w.sinceRide < STEP_OUT) return false;
  const f = bearing(w.at, v);
  if (f.ahead <= -0.5) return false;
  if (!familiar(w, v)) return true;
  const need = meantFrom(v, w.ride);
  if (speed < need || v.braking || (v.handling?.emergency ?? 0) > 0 || (w.ride?.skid ?? 0) > 0.3) return false;
  const along = Math.max(0, (w.vx ?? 0) * f.fx + (w.vz ?? 0) * f.fz);
  if (speed - along < need * 0.75) return false;
  const hw = (v.size?.x || (light ? 0.6 : 1.9)) / 2;
  return Math.abs(f.side) < (light ? hw + 0.2 : hw * 0.8);
}
