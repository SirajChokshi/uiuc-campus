import type { Ctx } from '../../../core/types.ts';
import { missionAllowed } from './index.ts';
import { isRide, taxiAllowed } from './taxi.ts';

interface Job { id: string; kind: string; name: string; description?: string }

export const rideAllowed = (ctx: Ctx, a: Job) => taxiAllowed(a) && (!isRide(a) || missionAllowed(ctx, a));

export function guardLaunch(ctx: Ctx, d: object, refuse: () => void) {
  const o = d as { launch?(a: Job, ...rest: unknown[]): void }, launch = o.launch;
  if (!launch) return;
  o.launch = function (a, ...rest) {
    if (rideAllowed(ctx, a)) launch.call(this, a, ...rest);
    else refuse();
  };
}
