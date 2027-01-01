import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Spec } from '../specs.ts';
import type { Car } from '../vehicle.ts';
import { clamp, exchange, type Exchange, type Meeting, type Moving, type Slab } from './boxes.ts';

const LIGHT = 400;
const STILL = 0.6, STILL_TURN = 0.4;

export const isLight = (s: Pick<Spec, 'two' | 'mass'>) => !!s.two || s.mass < LIGHT;

export function give(striker: number, struck: number) {
  const slight = clamp((870 - striker) / 170, 0, 1) * clamp((1.25 - striker / struck) / 0.5, 0, 1);
  return 1 - 0.2 * slight;
}

export function share(a: Moving, b: Moving, at: Meeting, e: Exchange = exchange(a, b, at)): Exchange {
  const into = -(a.vx * at.nx + a.vz * at.nz), back = b.vx * at.nx + b.vz * at.nz;
  const first = into >= back, s = first ? a : b, t = first ? b : a;
  const g = Math.hypot(t.vx, t.vz) < 2 ? give(s.mass, t.mass) : 1;
  if (g >= 1) return e;
  const firm = { ...t, mass: t.mass / g };
  return first ? exchange(a, firm, at) : exchange(firm, b, at);
}

export function stands(car: Car) {
  if (car.driver === 'player' || isLight(car.spec)) return false;
  const c = car.chassis, b = car.body;
  if (!c) return car.driver === 'none' && !car.kinematic;
  if (!b || (car.driver === 'ai' && Math.abs(car.ctl.throttle) > 0.05) || c.water) return false;
  const l = b.linvel(), w = b.angvel(), q = b.rotation();
  return l.x * l.x + l.z * l.z < STILL * STILL && Math.abs(l.y) < 2 && Math.abs(w.y) < STILL_TURN && 1 - 2 * (q.x * q.x + q.z * q.z) > 0.85;
}

export const unshaken = (by: Car, car: Car) => isLight(by.spec) && !isLight(car.spec) && car.driver !== 'player' && (!car.chassis && car.kinematic ? Math.abs(car.speed) <= STILL : stands(car));

interface Box extends Slab { b: RAPIER.RigidBody; y: number; go: number; r: number; held: boolean }

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fx * az - s.fz * ax);
const apart = (a: Box, b: Box, ax: number, az: number, pad: number) => Math.abs((a.x - b.x) * ax + (a.z - b.z) * az) > reach(a, ax, az) + reach(b, ax, az) + pad;
function near(a: Box, b: Box) {
  const pad = 0.25 + a.go + b.go, dx = a.x - b.x, dz = a.z - b.z, r = a.r + b.r + pad;
  if (dx * dx + dz * dz > r * r || Math.abs(a.y - b.y) > 4) return false;
  return !apart(a, b, a.fx, a.fz, pad) && !apart(a, b, -a.fz, a.fx, pad) && !apart(a, b, b.fx, b.fz, pad) && !apart(a, b, -b.fz, b.fx, pad);
}

const ZERO = { x: 0, y: 0, z: 0 };

export class Anchor {
  private p: Physics;
  private stepped: Car[] = [];
  private loose = new Set<Car>();
  private bodies: Box[] = [];
  private free: Box[] = [];
  private held = new Set<RAPIER.RigidBody>();
  private next = new Set<RAPIER.RigidBody>();
  private spared: { v: Car; o: Car; x: number; y: number; z: number }[] = [];
  private lead = 0;

  constructor(p: Physics) { this.p = p; p.beforeStep.add(this.before); p.afterStep.add(this.after); }

  watch(v: Car, sliding: boolean) {
    if (isLight(v.spec)) return;
    this.stepped.push(v);
    if (sliding) this.loose.add(v);
  }

  shields(by: Car, car: Car, halted: boolean) {
    if (!isLight(by.spec) || isLight(car.spec) || !by.body) return false;
    if (car.chassis) return !!car.body && this.held.has(car.body);
    if (!car.kinematic) return stands(car);
    if (!halted || Math.abs(car.speed) > STILL) return false;
    const l = by.body.linvel();
    this.spared.push({ v: by, o: car, x: l.x, y: l.y, z: l.z });
    return true;
  }

  private add(b: RAPIER.RigidBody, s: Spec | null, held: boolean) {
    const t = b.translation(), l = b.linvel(), go = Math.hypot(l.x, l.z) * this.lead;
    let fx = 0, fz = -1, hw = 1.5, hl = 1.5;
    if (s) {
      const q = b.rotation();
      fx = -2 * (q.x * q.z + q.w * q.y); fz = 2 * (q.x * q.x + q.y * q.y) - 1;
      const n = Math.hypot(fx, fz);
      hw = s.w / 2; hl = s.l / 2;
      if (n > 0.3) { fx /= n; fz /= n; } else { fx = 0; fz = -1; hw = Math.max(hw, hl); hl = hw; }
    }
    const box = { b, x: t.x, y: t.y, z: t.z, fx, fz, hw, hl, go, r: Math.hypot(hw, hl), held };
    this.bodies.push(box);
    if (!held) this.free.push(box);
  }

  private other = (b: RAPIER.RigidBody) => {
    if (b.numColliders() === 0 || b.mass() < LIGHT || !b.isDynamic()) return;
    const col = b.collider(0);
    if ((col.collisionGroups() & GROUP.vehicle) && this.p.tagOf(col)?.kind !== 'vehicle') this.add(b, null, false);
  };

  private still = (v: Car) => !this.loose.has(v) && stands(v);

  private before = (dt: number) => {
    const cars = this.stepped;
    if (!cars.length && !this.held.size) return;
    this.lead = dt * 3;
    if (cars.some(this.still)) {
      for (const v of cars) if (v.chassis) this.add(v.chassis.body, v.spec, this.still(v));
      this.p.world.forEachActiveRigidBody(this.other);
      for (let f = this.free.pop(); f; f = this.free.pop()) for (const q of this.bodies) if (q.held && near(f, q)) { q.held = false; this.free.push(q); }
      for (const q of this.bodies) if (q.held) { if (!this.held.has(q.b)) q.b.setDominanceGroup(1); this.next.add(q.b); }
      this.bodies.length = this.free.length = 0;
    }
    cars.length = 0; this.loose.clear();
    for (const b of this.held) if (!this.next.has(b) && b.isValid()) b.setDominanceGroup(0);
    const was = this.held;
    this.held = this.next; this.next = was; was.clear();
  };

  private after = () => {
    if (!this.spared.length) return;
    for (const { v, o, x, y, z } of this.spared) {
      if (!o.alive || !o.chassis || !o.body) continue;
      o.body.setLinvel(ZERO, true); o.body.setAngvel(ZERO, true); o.chassis.preVel.set(0, 0, 0);
      if (v.chassis && v.body?.isValid()) v.body.setLinvel({ x, y, z }, true);
    }
    this.spared.length = 0;
  };
}
