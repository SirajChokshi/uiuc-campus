import type { XZ } from '../../../../../core/data.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { Appearance } from '../../../../characters/api.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { carDoor, type CarDoor } from '../../../nfollow/doorclimb.ts';
import type { Figure, Shift } from '../../../packs/jobs/shift.ts';
import { stampLook } from '../../../play-world/persona.ts';

type Body = Pick<Vehicle, 'position' | 'yaw' | 'size'>;
type Cabin = NonNullable<Vehicle['cabin']>;
type Seat = Cabin['seats'][number];

export function under(v: Body, q: XZ, pad = 0.4) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = q[0] - v.position.x, dz = q[1] - v.position.z;
  return Math.abs(dx * c - dz * s) < v.size.x / 2 + pad && Math.abs(dx * s + dz * c) < v.size.z / 2 + pad;
}

export const taken = (ctx: Ctx, own: Vehicle, q: XZ, pad = 0.4) => !!ctx.services.vehicles?.all?.some((o) => o !== own && under(o, q, pad));

function doorAt(ctx: Ctx, v: Vehicle, seat: Seat): CarDoor | null {
  const cabin = v.cabin!;
  if (seat === cabin.seats[0]) return carDoor(ctx, v);
  const view = { seats: [seat], sit: (...a: Parameters<Cabin['sit']>) => cabin.sit(...a), board: (...a: Parameters<Cabin['board']>) => cabin.board(...a) };
  const shown = new Proxy(v, { get: (o, k) => (k === 'cabin' ? view : Reflect.get(o, k, o)) });
  return carDoor(ctx, shown);
}

export function freeDoor(ctx: Ctx, v: Vehicle, blocked: (q: XZ) => boolean): CarDoor | null {
  const me = ctx.services.player?.position;
  if (!me || Math.abs(v.speed) > 1.5 || Math.hypot(me.x - v.position.x, me.z - v.position.z) > 45 || ctx.services.vehicles?.status?.(v)?.flipped) return null;
  for (const seat of v.cabin?.seats ?? []) {
    if (Math.abs(seat.at.z - v.cabin!.seats[0].at.z) > 0.4) continue;
    const d = doorAt(ctx, v, seat);
    if (!d) continue;
    const q: XZ = [d.at.x, d.at.z];
    if (!blocked(q) && !taken(ctx, v, q)) return d;
  }
  return null;
}

export function climbFree(sh: Shift<unknown>, v: Vehicle, look: Appearance, done: (f: Figure) => void): Figure | null {
  const d = freeDoor(sh.s.ctx, v, (q) => sh.s.sites.blocked(q, 0.3));
  const f = d && sh.person([d.at.x, d.at.z], v.yaw, stampLook(look, { role: 'driver' }, sh.s.ctx.services.characters));
  const c = f && d.climb(f.ch, true);
  if (!f || !c) { sh.drop(f); return null; }
  v.unoccupied = true;
  const tick = f.tick.bind(f);
  sh.sound('car_door_open', 0.7, v.position);
  f.tick = (dt) => {
    if (!c.update(dt)) return;
    f.tick = tick;
    c.end();
    f.p = [d.at.x, d.at.z]; f.yaw = v.yaw; f.place(); f.play('idle'); f.ch.update(0);
    sh.sound('car_door', 0.7, v.position);
    done(f);
  };
  return f;
}
