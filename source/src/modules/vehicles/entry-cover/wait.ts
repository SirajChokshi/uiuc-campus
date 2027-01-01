import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

interface Driven { halt: number; ambient: boolean; siren?: boolean; cruising?: boolean; trip?: { urgent: boolean } | null }

export function willWait(v: Vehicle, a: Driven) {
  if (coverTheftOff()) return false;
  return a.ambient || (v.owner === 'traffic' && !!a.trip && !a.trip.urgent && !a.siren && !a.cruising);
}

export function stranded(ctx: Ctx, v: Car) {
  if (coverTheftOff()) return false;
  const T = ctx.services.traffic;
  return !!T?.info && v.owner === 'traffic' && v.driver === 'ai' && !v.kinematic && Math.abs(v.speed) < 0.5 && !T.info(v);
}
