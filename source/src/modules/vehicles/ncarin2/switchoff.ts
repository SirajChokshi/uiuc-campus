import type { Ctx } from '../../../core/types.ts';
import { leaveSiren } from '../drive-popin/leftsiren.ts';
import type { Car } from '../vehicle.ts';

export function switchOff(ctx: Ctx, v: Car) {
  if (v.lightsManual) v.lights = v.lightsManual = false;
  leaveSiren(ctx, v);
}
