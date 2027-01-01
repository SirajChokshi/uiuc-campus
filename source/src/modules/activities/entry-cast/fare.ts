import { ownRide } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { letOut } from '../bugseat/dropoff.ts';
import { canStepOut, climbOn, type LateClimb } from './late.ts';
import { carWatched } from './view.ts';

const ACROSS = 30;

interface Fare { a: Actor; car?: Vehicle; late?: LateClimb | null }

export function seatFare(ctx: Ctx, w: Fare, v: Vehicle) {
  w.late = climbOn(ctx, w.a, v, 'fare');
  if (!w.late) void ownRide(w.a, v).enter?.(v, { seat: 'passenger', role: 'fare', instant: true });
}

export function changeCar(ctx: Ctx, w: Fare, v: Vehicle) {
  w.late?.end(); w.late = null; w.car = v;
  const a = w.a, far = Math.hypot(a.position.x - v.position.x, a.position.z - v.position.z);
  const quick = () => void ownRide(a, v).enter?.(v, { seat: 'passenger', role: 'fare', instant: true });
  if (!v.cabin || !a.enter || !a.exit || far > ACROSS || Math.abs(v.speed) > 1.5 || !carWatched(ctx, v)) { quick(); return; }
  let walk: LateClimb | null = null, over = false, t = 0;
  const end = () => {
    if (over) return;
    over = true;
    if (walk) walk.end(); else if (a.state !== 'removed' && ctx.services.vehicles.all.includes(v)) quick();
  };
  const go = () => {
    if (over) return;
    void ownRide(a, v).enter!(v, { seat: 'passenger', role: 'fare', run: true });
    walk = climbOn(ctx, a, v, 'fare', ACROSS + 5, 3 + far / 3);
    if (!walk) end();
  };
  if (a.vehicle) void a.exit().then(go, end); else go();
  if (over) return;
  w.late = {
    end,
    tick(dt) {
      if (over) return false;
      if (walk) { if (!walk.tick(dt)) over = true; } else if ((t += dt) > 3 || Math.abs(v.speed) > 1.5) end();
      return !over;
    },
  };
}

export function tendFare(w: Fare, dt: number) { if (w.late && !w.late.tick(dt)) w.late = null; }
export function settleFare(w: Fare) { w.late?.end(); w.late = null; }

const leaving: ((dt: number) => boolean)[] = [];
export function letFareOut(ctx: Ctx, w: Fare, hold: (v: Vehicle) => void) {
  settleFare(w);
  const a = w.a, v = a.vehicle;
  if (!v) return;
  if (!canStepOut(ctx, v)) { void a.exit?.(); return; }
  const tick = letOut(a, hold);
  let t = 0;
  leaving.push((dt) => { tick(dt); return (t += dt) < 2.6 && a.vehicle === v; });
}
export function tendLeaving(dt: number) { for (let i = leaving.length - 1; i >= 0; i--) if (!leaving[i](dt)) leaving.splice(i, 1); }
