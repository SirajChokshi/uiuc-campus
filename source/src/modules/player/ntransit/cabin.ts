import { playerGender } from '../voice/gender.ts';
import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';
import type { Part } from '../../vehicles/model.ts';
import type { Car } from '../../vehicles/vehicle.ts';
import { clamp } from '../camrig/math.ts';
import { seated } from '../entry-seats/boarding.ts';
import { AIM, vantage } from './vantage.ts';

export type CabinView = 'seat' | 'aisle';

const EYE = 0.78;
const PIVOT = 0.4;
const NEAR: Record<Quality, number> = { low: 22, medium: 32, high: 45, ultra: 65 };

export function riderSeat(seats: readonly CabinSeat[], taken: readonly { x: number; z: number }[], end = Infinity): CabinSeat | null {
  const ahead = seats.filter((s) => s.index > 0 && Math.abs(s.yaw) < 0.3 && s.at.z < end - 1 && Math.abs(s.at.x) > 0.3);
  if (!ahead.length) return null;
  const front = Math.min(...ahead.map((s) => s.at.z));
  let best: CabinSeat | null = null, low = Infinity;
  for (const s of ahead) {
    const side = Math.sign(s.at.x);
    let cost = (s.at.z - front) + (1.1 - Math.abs(s.at.x)) * 3 + (side > 0 ? 0.3 : 0);
    for (const o of taken) {
      const dz = o.z - s.at.z;
      if (Math.sign(o.x) === side && Math.abs(dz) < 0.4) cost += Math.abs(o.x - s.at.x) < 0.2 ? 200 : 100;
      else if (Math.sign(o.x) === side && dz < 0 && dz > -2) cost += 6;
    }
    if (cost < low) { low = cost; best = s; }
  }
  return best;
}

const panes = new WeakMap<Part[], boolean>();
function clear(parts: Part[]) {
  let c = panes.get(parts);
  if (c === undefined) panes.set(parts, (c = parts.some((q) => q.glass)));
  return c;
}

function cabinBus(ctx: Ctx, v: Vehicle | null | undefined): Car | null {
  const car = v as Car | null | undefined;
  if (!car || car.kind !== 'bus' || !car.model || car.alive === false || ctx.services.transit?.riding?.vehicle !== v) return null;
  const m = car.model, coming = !!m.stream && m.lods[0] === m.lods[1];
  if (coming ? !m.glazed || m.stream!.state === 'failed' : !clear(m.lods[0])) return null;
  return (car.cabin?.seats.length ?? 0) > 1 ? car : null;
}

export const hasCabin = (ctx: Ctx, v: Vehicle | null | undefined) => !!cabinBus(ctx, v);

export class CabinRide {
  private ctx: Ctx;
  private car: Car | null = null;
  private of: readonly CabinSeat[] | null = null;
  private seat: CabinSeat | null = null;
  private body: Character | null = null;
  private kids = 0;
  private others: { x: number; z: number }[] = [];
  private stand: readonly number[] | null = null;
  private shown = false;
  view: CabinView | null = null;
  left = false;
  heading = 0;
  private yaw = 0;
  private pitch = 0;
  private m = new THREE.Matrix4();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private at = new THREE.Vector3();
  private to = new THREE.Vector3();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  cycle(zoom: number) {
    if (!this.car || !this.seat) { this.view = null; return (zoom + 1) % 3; }
    this.yaw = this.pitch = 0;
    if (this.view === 'seat') { this.view = 'aisle'; this.stand = null; return 0; }
    if (this.view === 'aisle') { this.view = null; return 1; }
    if (zoom === 0) { this.view = 'seat'; return 0; }
    return (zoom + 1) % 3;
  }

  follow(v: Vehicle | null, dt: number) {
    const now = this.seatIn(v, dt);
    this.left = this.shown && !now; this.shown = now;
    return now;
  }

  private seatIn(v: Vehicle | null, dt: number) {
    const car = cabinBus(this.ctx, v);
    if (car !== this.car) { this.leave(); this.car = car; this.yaw = this.pitch = 0; }
    if (!car) return false;
    const cabin = car.cabin!, kids = car.object.children;
    if (this.of !== cabin.seats || kids.length !== this.kids) {
      const taken: { x: number; z: number }[] = (this.others = []);
      for (const o of kids) if (o.userData.actor && o !== this.body?.object) taken.push({ x: o.position.x, z: o.position.z });
      const was = this.of === cabin.seats ? this.seat : null;
      const crowded = !!was && taken.some((o) => Math.sign(o.x) === Math.sign(was.at.x) && Math.abs(o.z - was.at.z) < 0.4);
      if (!was || crowded) {
        this.of = cabin.seats;
        this.seat = riderSeat(cabin.seats, taken, car.trailer?.joint.z); this.stand = null;
        const C = this.ctx.services.characters;
        if (this.seat && C && !this.body) {
          this.body = C.create({ outfit: 'player', seed: this.ctx.config.seed, backpack: false, gender: playerGender(this.ctx.services) });
          this.body.play('drive', 0); this.body.update(1.5);
        }
        if (this.body) { if (this.seat) cabin.sit(this.body.object, this.seat); else this.body.object.removeFromParent(); }
      }
      this.kids = kids.length;
    }
    const m = car.model, fine = !(m.stream && m.lods[0] === m.lods[1]), inside = !!this.seat && !!this.view && fine;
    if (this.body) {
      const reach = Math.min(30, (NEAR[this.ctx.config.quality] ?? 22) * (car.size.z > 7 ? 1.5 : 1) * (m.detail ?? 1));
      this.body.object.visible = seated(car, inside) && (inside ? this.view === 'aisle' : fine && car.object.position.distanceTo(this.ctx.camera.position) < reach);
      if (this.body.object.visible) this.body.update(dt || 0.01);
    }
    return inside;
  }

  private leave() {
    this.body?.object.removeFromParent(); this.body?.dispose();
    this.body = null; this.car = null; this.of = null; this.seat = null; this.stand = null;
  }

  frame(cam: THREE.PerspectiveCamera, lookX: number, lookY: number) {
    const car = this.car!, s = this.seat!, side = Math.sign(s.at.x) || 1, { x, y, z } = s.at;
    let yaw: number, pitch: number, fov: number;
    if (this.view === 'seat') {
      this.yaw = clamp(this.yaw - lookX, -2.2, 2.2); this.pitch = clamp(this.pitch + lookY, -0.7, 0.8);
      this.at.set(x - side * 0.05, y + EYE, z - 0.05);
      yaw = side * 0.22 + this.yaw; pitch = 0.06 + this.pitch; fov = 70;
    } else {
      this.yaw = clamp(this.yaw - lookX, -1.2, 1.2); this.pitch = clamp(this.pitch + lookY, -0.4, 0.4);
      this.at.fromArray((this.stand ??= vantage(car.model.key, car.model.lods[0], x, y, z, this.others)));
      const dx = x - this.at.x, dz = z - this.at.z;
      yaw = Math.atan2(-dx, -dz) + this.yaw; pitch = Math.atan2(this.at.y - (y + AIM), Math.hypot(dx, dz)) + this.pitch; fov = 66;
    }
    const o = car.object;
    o.updateWorldMatrix(true, false);
    this.m.makeRotationFromEuler(this.e.set(car.pitch || 0, 0, car.roll || 0, 'YXZ'));
    this.m.elements[13] = (car.heave || 0) + PIVOT * (1 - this.m.elements[5]);
    this.m.premultiply(o.matrixWorld);
    const c = Math.cos(pitch);
    this.to.set(this.at.x - Math.sin(yaw) * c, this.at.y - Math.sin(pitch), this.at.z - Math.cos(yaw) * c).applyMatrix4(this.m);
    cam.position.copy(this.at.applyMatrix4(this.m));
    cam.lookAt(this.to);
    this.heading = wrapAngle(car.yaw + yaw);
    return fov;
  }
}
