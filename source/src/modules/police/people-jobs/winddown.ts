
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../activities/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export const GRACE = 4;
export const MOVING = 6;

const SHIFTS = new Set(['pursuit', 'firefighter', 'chase', 'getaway', 'joyride_chase']);
const ENDS = new Set<string | undefined>(['won', 'failed', 'quit', undefined]);

interface Coasting { car: Vehicle; until: number }
const coasting = new WeakMap<object, Coasting>();

export function watchWindDown(ctx: Ctx) {
  const ev = ctx.events, S = ctx.services;
  if (!ev?.on) return;
  const over = () => { coasting.delete(ctx); };
  ev.on('activity:end', (e) => {
    over();
    const P = S.player, car = P?.mode === 'drive' ? P.vehicle : null;
    if (!car || !SHIFTS.has(e.activity.kind) || !ENDS.has(e.cause) || (S.police?.level ?? 0) > 0) return;
    if (Math.abs(car.speed) >= MOVING) coasting.set(ctx, { car, until: ctx.time + GRACE });
  });
  ev.on('activity:start', over);
  ev.on('vehicle:exit', over);
  ev.on('police:level', (e) => { if (e.level > 0) over(); });
}

export function windingDown(ctx: Ctx, car: Vehicle) {
  const w = coasting.get(ctx);
  if (!w) return false;
  if (ctx.time < w.until) return w.car === car;
  coasting.delete(ctx);
  return false;
}
