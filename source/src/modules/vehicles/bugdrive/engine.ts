import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';
import { limping } from '../wreck/limp/hook.ts';

const ELSEWHERE = 0.6, FLANK = 0.8;

interface Host { view?: { dents?: { get(v: Vehicle): { zones: ArrayLike<number> } | null } } }

export function engineShare(zones: ArrayLike<number>) {
  const nose = zones[0] + zones[1], front = zones[4] + zones[6], rest = zones[2] + zones[3] + zones[5] + zones[7];
  const all = nose + front + rest;
  return all > 0.01 ? (nose + front * FLANK + rest * ELSEWHERE) / all : 1;
}

export function engineHealth(ctx: Ctx, v: Vehicle) {
  const h = v.health;
  if (!(h > 0 && h < 99.5) || v.driver !== 'player' || v.kind === 'bus' || v.kind === 'bike' || v.kind === 'scooter' || v.object?.userData?.electric) return h;
  if (v.owner === 'activities' || ctx.services.activities?.active) return h;
  const d = (ctx.services.vehicles as unknown as Host | undefined)?.view?.dents?.get(v);
  if (!d) return h;
  const near = Math.min(1, Math.max(0, (22 - h) / 10));
  const plain = 100 - (100 - h) * (1 - (1 - engineShare(d.zones)) * (1 - near));
  return limping.now ? limping.now.engine(v as Car, plain) : plain;
}
