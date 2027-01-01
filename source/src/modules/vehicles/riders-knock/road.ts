import type { Road } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { ridersKept } from '../peaceful-riders/borrow.ts';
import type { Car } from '../vehicle.ts';

const ridable = (r: Road) => (isDrivable(r) || r.kind === 'cycleway') && !r.tunnel;
const TURNS = [0, 0.8, -0.8, 1.6, -1.6, Math.PI];

export function freeFromTraffic(ctx: Ctx, v: Car) {
  const T = ctx.services.traffic;
  if (!T?.release) return;
  T.release(v);
  T.release(v);
  v.indicator = null; v.signalled = false;
}

export interface Onward { v: Car; t: number; leg: number; over: boolean; still: number }

export function rideAway(ctx: Ctx, v: Car): 'ambient' | Onward | null {
  const T = ctx.services.traffic;
  if (!T || ridersKept(v)) return null;
  v.speed = 0;
  if (T.density > 0 && T.adopt?.(v)) return 'ambient';
  const o: Onward = { v, t: 0, leg: 0, over: false, still: 0 };
  return nextLeg(ctx, o) ? o : null;
}

export function nextLeg(ctx: Ctx, o: Onward) {
  const T = ctx.services.traffic, v = o.v;
  if (!T?.info) return false;
  const me = ctx.services.player.position, [fx, fz] = yawForward(v.yaw);
  const ax = v.position.x - me.x, az = v.position.z - me.z, away = Math.hypot(ax, az) || 1;
  const skip = o.leg % 3;
  for (let i = 0; i < TURNS.length; i++) {
    const turn = TURNS[(i + skip) % TURNS.length];
    const c = Math.cos(turn), s = Math.sin(turn);
    const dx = fx * c - fz * s + (ax / away) * 0.3, dz = fz * c + fx * s + (az / away) * 0.3, d = Math.hypot(dx, dz) || 1;
    const h = ctx.geo.nearestRoad(v.position.x + (dx / d) * 300, v.position.z + (dz / d) * 300, 120, ridable);
    if (!h) continue;
    const leg = ++o.leg, before = v.driver;
    o.over = false; o.still = 0;
    void T.driveTo(v, h.x, h.z).then(() => { if (o.leg === leg) o.over = true; });
    if (!T.info(v)) { v.driver = before; continue; }
    return true;
  }
  return false;
}
