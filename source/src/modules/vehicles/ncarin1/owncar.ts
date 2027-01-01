import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { gapTo } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';
import { borrowable, emptyDriven } from '../peaceful-borrow-keep/keep.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

const BUS_REACH = 30, ABOVE_BUS = 6;
const AT_CAR = 1.5;

const gap = (v: Car, p: V3) => gapTo({ x: v.position.x, z: v.position.z, yaw: v.yaw, w: v.spec.w, l: v.spec.l, seat: 0 }, p.x, p.z);

export function atOwnCar(p: V3, car: Car, all: readonly Car[]) {
  const d = gap(car, p);
  if (d > AT_CAR) return false;
  let bus = Infinity;
  for (const b of all) {
    if (b === car || b.owner !== 'transit' || Math.abs(b.speed) > 0.5 || Math.abs(b.position.x - p.x) > 40 || Math.abs(b.position.z - p.z) > 40) continue;
    bus = Math.min(bus, gap(b, p));
  }
  return bus < BUS_REACH && d < bus;
}

export function keepOwnCar(ctx: Ctx, all: readonly Car[], at: V3, offered: () => Car | null, label: (v: Car) => string, board: (v: Car) => void) {
  let own: unknown = null;
  ctx.events.on('vehicle:enter', (e) => { own = e.vehicle; });
  const mine = () => {
    const v = offered(), P = ctx.services.player;
    if (!v?.alive || v.spec.two || (v.driver !== 'none' && !emptyDriven(v)) || P.mode !== 'foot' || (v !== own && v.owner !== 'garage' && v.owner !== 'activities' && !borrowable(v))) return null;
    return coverMayWalk(v) && atOwnCar(P.position, v, all) ? v : null;
  };
  ctx.interactions.add({
    action: 'vehicle', at, radius: 6, priority: ABOVE_BUS,
    label: () => { const v = offered(); return v ? label(v) : ''; },
    enabled: () => !!mine(), run: () => { const v = mine(); if (v) board(v); },
  });
}
