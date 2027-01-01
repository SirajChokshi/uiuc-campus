import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Chassis } from '../chassis.ts';
import { ZONE } from '../dents.ts';
import { clamp, ramp } from '../drive/tune.ts';
import type { Car } from '../vehicle.ts';
import { limping } from '../wreck/limp/hook.ts';

export interface Wear { power: number; grip: number; pull: number }
interface Host { view?: { dents?: { get(v: Vehicle): { zones: ArrayLike<number> } | null } } }
type Worn = Chassis & { wear?: Wear };

const MOST = 0.3;

export function wearFrom(zones: ArrayLike<number>, health: number, id: number, braking: number, out: Wear) {
  const felt = ramp(health, 80, 45);
  const left = Math.max(zones[ZONE.fl], zones[ZONE.leftF], 0.6 * Math.max(zones[ZONE.rl], zones[ZONE.leftR]));
  const right = Math.max(zones[ZONE.fr], zones[ZONE.rightF], 0.6 * Math.max(zones[ZONE.rr], zones[ZONE.rightR]));
  const bent = ramp(Math.max(left, right), 0.2, 0.7) * felt, lean = left - right;
  const side = Math.abs(lean) > 0.05 ? Math.sign(lean) : id % 2 ? 1 : -1;
  out.power = 1;
  out.grip = 1 - 0.05 * bent;
  out.pull = bent > 0 ? side * MOST * bent * (0.55 + 0.45 * clamp(Math.abs(lean) / 0.3, 0, 1)) * (1 + 0.5 * braking) : 0;
  return out;
}

export function limp(ctx: Ctx, v: Car, c: Chassis) {
  const W = c as Worn;
  if (limping.now) { const w = limping.now.feel(ctx, v, c); if (w || W.wear) W.wear = w; return; }
  const d = v.health > 0 && v.health < 80 && !v.spec.two && v.owner !== 'activities' && !ctx.services.activities?.active
    ? (ctx.services.vehicles as unknown as Host | undefined)?.view?.dents?.get(v) : null;
  if (!d) { if (W.wear) W.wear = undefined; return; }
  const braking = c.speed > 1 ? clamp(Math.max(-v.ctl.throttle, v.ctl.brake), 0, 1) : 0;
  W.wear = wearFrom(d.zones, v.health, v.id, braking, W.wear ?? { power: 1, grip: 1, pull: 0 });
}
