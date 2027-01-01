import { ridersMayBeRunOver } from '../peaceful-riders/rules.ts';
import type { Ctx } from '../../../core/types.ts';
import { mayHarm } from '../peaceful-impact/block.ts';
import type { Vehicle } from '../api.ts';
import { noKnock, riderKnockRefused } from '../peaceful-knock/block.ts';
import { isLight } from '../impact/anchor.ts';
import { meet, type Exchange, type Moving } from '../impact/boxes.ts';
import type { Blow } from '../impact/index.ts';
import type { Car } from '../vehicle.ts';

const RIDDEN = 100;
const THROWN = 9;

export function ridden(ctx: Ctx, v: Car, o: Car, dv: number, soon: boolean) {
  if (!ridersMayBeRunOver() || dv < 2.5 || soon || isLight(v.spec) || v.driver !== 'player' || !v.chassis) return false;
  if (!mayHarm()) return false;
  if (dv < 2.5 || soon || isLight(v.spec) || v.driver !== 'player' || !v.chassis) return false;
  if (!o.spec.two || !o.kinematic || o.chassis || o.driver !== 'ai' || o.owner !== 'traffic' || (o as Vehicle).giveWay) return false;
  const T = ctx.services.traffic;
  return !!T?.info?.(o) && !T.driver?.(o);
}

export function knockRider(a: Moving, b: Moving, lean: number): Exchange {
  if (riderKnockRefused('knockRider')) return noKnock();
  const rx = a.vx - b.vx, rz = a.vz - b.vz, closing = Math.hypot(rx, rz), ux = rx / (closing || 1), uz = rz / (closing || 1);
  const lost = (closing * RIDDEN) / (a.mass + RIDDEN);
  const sx = -uz, sz = ux, off = (b.x - a.x) * sx + (b.z - a.z) * sz, side = Math.abs(off) > 0.1 ? Math.sign(off) : lean;
  const on = closing * 0.7, aside = Math.min(4, 1 + closing * 0.3) * side;
  let x = b.vx + ux * on + sx * aside, z = b.vz + uz * on + sz * aside;
  const k = Math.min(1, THROWN / (Math.hypot(x, z) || 1));
  x *= k; z *= k;
  return { closing, ax: -ux * lost, az: -uz * lost, aspin: 0, bx: x - b.vx, bz: z - b.vz, bspin: -side * Math.min(3, closing * 0.25) };
}

export function riderBlow(v: Car, o: Car, a: Moving, b: Moving, pvx: number, pvz: number, dv: number): Blow | null {
  if (!mayHarm()) return null;
  const e = knockRider(a, b, o.id % 2 ? 1 : -1);
  if (e.closing < 2) return null;
  return { v, o, a, b, at: meet(a, b, pvx, pvz), e, dva: Math.min(dv, (e.closing * o.spec.mass) / (o.spec.mass + v.spec.mass)), dvb: dv, held: true, late: false, frame: true };
}
