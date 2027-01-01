import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { genderOf, type Appearance } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Person, Stage as Scene } from '../packs/encounters/stage.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';
import { nearDoor } from '../../vehicles/entry-hands/grip.ts';
import { carDoor, type CarDoor } from './doorclimb.ts';

export function ownDoor(ctx: Ctx, v: Vehicle, blocked: (p: XZ) => boolean): CarDoor | null {
  const me = ctx.services.player.position;
  if (Math.abs(v.speed) > 1.5 || Math.hypot(me.x - v.position.x, me.z - v.position.z) > 45) return null;
  const d = carDoor(ctx, v);
  return d && !blocked([d.at.x, d.at.z]) ? d : null;
}

export function driverOut(sh: Shift<unknown>, v: Vehicle, look: Appearance, done: (f: Figure) => void): Figure | null {
  const d = ownDoor(sh.s.ctx, v, (p) => dist(p, sh.here) < 2.6 || sh.s.sites.blocked(p, 0.3));
  const f = d && sh.person([d.at.x, d.at.z], v.yaw, personLook(look, { role: look.role ?? 'driver' }, sh.s.ctx.services.characters));
  const c = f && d.climb(f.ch, true);
  if (!f || !c) { sh.drop(f); return null; }
  v.unoccupied = true;
  const tick = f.tick.bind(f);
  sh.sound('car_door_open', 0.7, v.position);
  f.tick = (dt) => {
    if (!c.update(dt)) return;
    f.tick = tick;
    c.end();
    f.yaw = v.yaw; f.place(); f.play('idle'); f.ch.update(0);
    sh.sound('car_door', 0.7, v.position);
    done(f);
  };
  return f;
}

export function driverIn(st: Scene, p: Person, v: Vehicle, seated: (climbed: boolean) => void): boolean {
  const d = p.ch && !p.hidden ? ownDoor(st.ctx, v, (q) => st.host.sites.blocked(q, 0.3)) : null;
  if (!d) return false;
  const door: XZ = [d.at.x, d.at.z], c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const side = (q: XZ) => (q[0] - v.position.x) * c - (q[1] - v.position.z) * s;
  const along = (q: XZ) => (q[0] - v.position.x) * s + (q[1] - v.position.z) * c;
  const at = (x: number, z: number): XZ => [v.position.x + x * c + z * s, v.position.z - x * s + z * c];
  const way: XZ[] = [];
  if (side(p.pos) * side(door) < 0) {
    const end = (v.size.z / 2 + 0.8) * (along(p.pos) < 0 ? -1 : 1);
    way.push(at(-side(door), end), at(side(door), end));
  }
  way.push(door);
  p.face = null; p.play('idle');
  const climb = () => {
    const k = st.alive(v) && p.ch ? d.climb(p.ch, false) : null;
    if (!k) { st.drop(p); seated(false); return; }
    p.update = () => {};
    const C = st.ctx.services.characters, worn = p.ch?.appearance;
    const look = worn && personLook(worn, { gender: genderOf(p.ch), role: worn.role ?? 'driver', name: p.name }, C);
    st.sound('car_door_open', door, 0.7);
    const handOver = () => { if (st.alive(v) && v.driver === 'none') { if (look) C?.setDriver?.(v, look); v.driver = 'ai'; v.control(0, 0, 1); } };
    let over = false;
    st.every((dt) => {
      if (over || (p.ch && !k.update(dt))) return;
      over = true;
      if (st.gone) return;
      k.end(); st.drop(p); handOver(); seated(true);
    });
  };
  const next = () => { const q = way.shift(); if (q === door && p.ch) nearDoor(v, p.position, v.cabin!.seats[0].at, 0, p.ch.object, d.at, 1.8); if (q) p.goTo(q, 1.8, next); else climb(); };
  next();
  return true;
}
