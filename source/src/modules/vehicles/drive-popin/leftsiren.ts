import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

const left = new WeakSet<Car>();

export function leaveSiren(ctx: Ctx, v: Car) {
  if (!v.siren) return;
  if (ctx.services.activities?.active) left.add(v);
  else v.siren = false;
}

export function tendSiren(ctx: Ctx, v: Car) {
  if (!left.has(v)) return;
  if (v.driver === 'none') {
    if (ctx.services.activities?.active) return;
    v.siren = false;
  }
  left.delete(v);
}
