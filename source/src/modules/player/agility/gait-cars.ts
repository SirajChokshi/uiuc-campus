import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Brush } from '../feel/brush.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const SOLID = groups(GROUP.player, GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting);
const FLOOR = groups(GROUP.player, GROUP.ground | GROUP.static);
const FROM = 2.6;
export const WIDEST = 0.7;
const SPARE = 0.06;
const BEYOND = 1.2;
const STEEP = 0.9, EASE = 7;
const MID = 0.95;

interface Car { position: V3; speed: number; size: { x: number; z: number }; driver?: string }
interface Cars { near(x: number, z: number, r: number): readonly Car[] }

export class CarSlip {
  on = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private cars: () => Cars | undefined;
  private shape = new RAPIER.Capsule(0.3, 0.29);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private o: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };
  private bend = 0;
  private goal = 0;
  private wait = 0;
  private side = 1;
  private spent = 0;
  private idle = 0;

  constructor(physics: Physics, self: RAPIER.Collider, cars: () => Cars | undefined) { this.physics = physics; this.self = self; this.cars = cars; }

  reset() { this.bend = this.goal = this.wait = this.spent = this.idle = 0; }

  join(brush: Pick<Brush, 'step' | 'reset'> | undefined) {
    if (!brush) return;
    const step = brush.step.bind(brush), reset = brush.reset.bind(brush);
    brush.step = (f, dx, dz, dt, on) => {
      const own = step(f, dx, dz, dt, on), mine = this.step(f, dx, dz, dt, on && this.on && !own);
      return own || mine;
    };
    brush.reset = () => { reset(); this.reset(); };
  }

  step(f: V3, dx: number, dz: number, dt: number, on: boolean) {
    const len = Math.hypot(dx, dz), speed = dt > 0 ? len / dt : 0;
    if (!on) { this.reset(); return 0; }
    if (speed < FROM) { this.goal = 0; this.wait = 0; }
    else if ((this.wait -= dt) <= 0) { this.wait = 0.05; this.goal = this.look(f, dx / len, dz / len, Math.min(2, 0.5 + speed * 0.22)); }
    this.bend += Math.max(-EASE * dt, Math.min(EASE * dt, this.goal - this.bend));
    if (this.bend) { this.spent += (Math.abs(this.bend) * len) / Math.sqrt(1 + this.bend * this.bend); this.idle = 0; }
    else if ((this.idle += dt) > 0.4) this.spent = 0;
    return this.bend;
  }

  private sweep(x: number, y: number, z: number, dx: number, dz: number, max: number) {
    const o = this.o, d = this.d;
    o.x = x; o.y = y; o.z = z; d.x = dx; d.z = dz;
    return this.physics.world.castShape(o, ID, d, this.shape, 0, max, true, NO_SENSORS, SOLID, this.self);
  }

  private standing(f: V3) {
    const near = this.cars()?.near(f.x, f.z, 7);
    if (!near) return false;
    for (let i = 0; i < near.length; i++) if (Math.abs(near[i].speed) < 1 && near[i].size.x > 1.2) return true;
    return false;
  }

  private look(f: V3, ux: number, uz: number, reach: number) {
    if (!this.standing(f)) return 0;
    const y = f.y + MID, hit = this.sweep(f.x, y, f.z, ux, uz, reach);
    if (!hit) return 0;
    const c = hit.collider, body = c.parent();
    if ((c.collisionGroups() >>> 16) !== GROUP.vehicle || !body) return 0;
    const car = this.physics.tagOf(c)?.ref as Car | undefined;
    if (car?.size && (car.size.x < 1.2 || car.size.z > 8 || Math.abs(car.speed) >= 1)) return 0;
    if (body.isDynamic()) { const l = body.linvel(); if (Math.hypot(l.x, l.z) >= 1) return 0; }
    const ahead = hit.time_of_impact, most = WIDEST + 0.1 - this.spent;
    if (most <= 0.05) return 0;
    const lx = -uz, lz = ux, far = ahead + BEYOND;
    let s = this.side, off = this.open(f, ux, uz, s, most, far);
    if (!this.goal) {
      const other = this.open(f, ux, uz, -s, off || most, far);
      if (other && (!off || other < off)) { s = -s; off = other; }
    }
    if (!off) return 0;
    const way = off + SPARE, ex = f.x + lx * s * way + ux * (ahead + 0.5), ez = f.z + lz * s * way + uz * (ahead + 0.5);
    this.ray.origin.x = ex; this.ray.origin.y = f.y + 0.5; this.ray.origin.z = ez;
    if (!this.physics.world.castRay(this.ray, 1, true, NO_SENSORS, FLOOR, this.self)) return 0;
    this.side = s;
    return s * Math.min(STEEP, Math.max(0.25, way / Math.max(0.3, ahead)));
  }

  private open(f: V3, ux: number, uz: number, s: number, most: number, far: number) {
    const y = f.y + MID, lx = -uz * s, lz = ux * s;
    const clear = (k: number) => !this.sweep(f.x + lx * k, y, f.z + lz * k, ux, uz, far);
    const wall = this.sweep(f.x, y, f.z, lx, lz, most + SPARE), top = wall ? wall.time_of_impact - SPARE : most;
    if (top < 0.05 || !clear(top)) return 0;
    let lo = 0, hi = top;
    for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (clear(m)) hi = m; else lo = m; }
    return hi;
  }
}
