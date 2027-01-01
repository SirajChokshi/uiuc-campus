import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { carWatched } from './view.ts';

type Rider = Pick<Actor, 'position' | 'vehicle' | 'enter' | 'exit'> & { stop?(): void; readonly state?: string; readonly cabinSeat?: Actor['cabinSeat'] };
type Role = 'fare' | 'companion';

const CLOSE = 5;
const ROLLING = 6;

export interface LateClimb {
  tick(dt: number): boolean;
  end(): void;
  drop?(): void;
}

export function climbOn(ctx: Ctx | undefined, a: Rider, v: Vehicle, role: Role, close = CLOSE, grace = 2.5): LateClimb | null {
  const seat = a.cabinSeat;
  if (!ctx?.services?.vehicles || !seat || !v.cabin || !a.enter || a.state !== 'board' || (a.vehicle && a.vehicle !== v) || Math.abs(v.speed) > 1.5 || !carWatched(ctx, v)) return null;
  if (!a.vehicle) {
    const d = v.cabin.doorAt(seat);
    if (Math.hypot(d.x - a.position.x, d.z - a.position.z) > close) return null;
  }
  let t = 0, over = false, lost = false;
  const end = () => {
    if (over) return;
    over = true;
    if (a.state !== 'removed' && ctx.services.vehicles.all.includes(v)) void a.enter!(v, { seat: 'passenger', role, instant: true });
  };
  void a.enter(v, { seat: 'passenger', role }).then((ok) => { if (ok) over = true; else lost = true; }, () => { lost = true; });
  return {
    end,
    drop() { if (a.vehicle) end(); else { over = true; a.stop?.(); } },
    tick(dt) {
      if (!over && (lost || (t += dt) > grace || (!a.vehicle && Math.abs(v.speed) > 1.5))) end();
      return !over;
    },
  };
}

export const canStepOut = (ctx: Ctx | undefined, v: Vehicle | null | undefined): v is Vehicle =>
  !!ctx && !!v?.cabin && v.driver === 'player' && Math.abs(v.speed) <= ROLLING && carWatched(ctx, v);
