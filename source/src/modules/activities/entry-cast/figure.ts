import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import type { Appearance } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { carDoor } from '../nfollow/doorclimb.ts';
import { driverOut } from '../nfollow/owndoor.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';
import { freeDoor, taken } from './door.ts';
import { parked, watched } from './view.ts';

export function caughtOut(sh: Shift<unknown>, v: Vehicle, given: Appearance, done: (f: Figure) => void): Figure | null {
  const ctx = sh.s.ctx, look = personLook(given, { role: given.role ?? 'driver' }, ctx.services.characters);
  const own = carDoor(ctx, v), hemmed = !!own && taken(ctx, v, [own.at.x, own.at.z]) && watched(ctx, v.position);
  const out = hemmed ? null : driverOut(sh, v, look, done);
  if (out || !parked(ctx, v) || !watched(ctx, v.position)) return out;
  const d = freeDoor(ctx, v, (q: XZ) => sh.s.sites.blocked(q, 0.3));
  const f = d && sh.person([d.at.x, d.at.z], v.yaw, look);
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
