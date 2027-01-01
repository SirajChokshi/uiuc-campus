import type { XZ } from '../../../../core/data.ts';
import { covered } from '../../../../core/warmup.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { carDoor, type CarDoor, type DoorClimb } from '../../nfollow/doorclimb.ts';
import type { PackHost } from '../../packs.ts';
import { local, type Person } from '../../packs/encounters/stage.ts';
import { inView, SIGHT, type Eye } from './approach.ts';

export function eyeOf(host: PackHost): Eye {
  const cam = host.ctx.camera, me = host.here, car = host.car;
  cam.updateMatrixWorld?.();
  const e = cam.matrixWorld?.elements;
  let lx = e ? -e[8] : 0, lz = e ? -e[10] : -1;
  const l = Math.hypot(lx, lz);
  if (l > 1e-3) { lx /= l; lz /= l; } else { lx = 0; lz = -1; }
  const k = cam.projectionMatrix?.elements[0];
  return { at: [cam.position.x, cam.position.z], look: [lx, lz], wide: k ? 1 / k : 1, me: [me[0], me[1]], yaw: car ? car.yaw : Math.atan2(-lx, -lz), speed: car ? Math.max(0, car.speed) : 0 };
}

export function noticed(host: PackHost, p: XZ, what: 'car' | 'person') {
  if (host.indoors || covered() || !host.ctx.camera) return false;
  return inView(host.sites, eyeOf(host), p, what === 'car' ? 3 : 1, SIGHT[what]);
}

export const lives = (host: PackHost, v: Vehicle) => !!host.ctx.services.vehicles?.all.includes(v);

export interface Climb { tick(dt: number): boolean; end(): void }

const free = (host: PackHost, v: Vehicle, q: XZ) => !host.sites.blocked(q, 0.3) && !host.ctx.services.vehicles.near(q[0], q[1], 1.6).some((o) => o !== v);

export function doorOf(host: PackHost, v: Vehicle, driver: boolean): CarDoor | null {
  if (Math.abs(v.speed) > 1.5) return null;
  const seat = driver ? undefined : v.cabin?.seats.find((s) => s.index > 0 && !s.rear) ?? v.cabin?.seats[1];
  if (!driver && !seat) return null;
  const d = carDoor(host.ctx, v, seat);
  return d && free(host, v, [d.at.x, d.at.z]) ? d : null;
}

export function besideCar(host: PackHost, v: Vehicle, side = 1): XZ {
  const W = v.size.x / 2 + 0.7, L = v.size.z / 2 + 0.9;
  const all = [local(v, side * W, 0.3), local(v, -side * W, 0.3), local(v, 0, -L), local(v, 0, L)];
  return all.find((q) => free(host, v, q)) ?? all[0];
}

function through(p: Person, v: Vehicle, k: DoorClimb, leaving: boolean): Climb {
  let over = false;
  p.update = () => {};
  const end = () => {
    if (over) return;
    over = true; k.end();
    delete (p as Partial<Person>).update;
    if (leaving && p.ch) { p.place([p.pos[0], p.pos[1]], v.yaw); p.ch.play('idle', 0); p.ch.update(0); }
  };
  return { end, tick(dt) { if (!over && p.ch && !k.update(dt)) return false; end(); return true; } };
}

export function stepOut(host: PackHost, p: Person, v: Vehicle): Climb | null {
  const d = p.ch && dist(host.here, [v.position.x, v.position.z]) < 90 ? doorOf(host, v, false) : null;
  const at: XZ = d ? [d.at.x, d.at.z] : besideCar(host, v, 1);
  p.stop(); p.place(at, v.yaw); p.show(true);
  const k = d && p.ch ? d.climb(p.ch, true) : null;
  if (k) return through(p, v, k, true);
  v.doors?.use({ world: at }, { entering: false });
  return null;
}

export function getIn(host: PackHost, p: Person, v: Vehicle, seated: (ok: boolean) => void): Climb {
  const d = p.ch ? doorOf(host, v, true) : null;
  const door: XZ = d ? [d.at.x, d.at.z] : besideCar(host, v, -1);
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const side = (q: XZ) => (q[0] - v.position.x) * c - (q[1] - v.position.z) * s;
  const along = (q: XZ) => (q[0] - v.position.x) * s + (q[1] - v.position.z) * c;
  const at = (x: number, z: number): XZ => [v.position.x + x * c + z * s, v.position.z - x * s + z * c];
  const way: XZ[] = [];
  if (side(p.pos) * side(door) < 0) {
    const end = (v.size.z / 2 + 0.9) * (along(p.pos) < 0 ? -1 : 1);
    way.push(at(-side(door), end), at(side(door), end));
  }
  way.push(door);
  p.face = null; p.play('idle');
  let climb: Climb | null = null, over = false, t = 0, there = false;
  const pace = dist(p.pos, door) > 8 ? 3.6 : 2;
  const next = () => { const q = way.shift(); if (q) p.goTo(q, pace, next); else there = true; };
  next();
  const done = (ok = true) => { if (over) return; over = true; climb?.end(); seated(ok); };
  return {
    end() { if (over) return; over = true; climb?.end(); p.stop(); },
    tick(dt) {
      if (over) return true;
      t += dt;
      if (climb) { if (climb.tick(dt)) done(); return over; }
      if (!there && t < 10) return false;
      if (!there) { p.stop(); there = true; if (dist(p.pos, door) > 2.5) { done(false); return true; } }
      const k = d && p.ch && dist(p.pos, door) < 2 ? d.climb(p.ch, false) : null;
      if (k) { climb = through(p, v, k, false); return false; }
      v.doors?.use({ world: door }, { entering: true });
      done();
      return true;
    },
  };
}
