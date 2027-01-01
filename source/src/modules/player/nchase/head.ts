import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Chase, Drive } from '../camrig/chase.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';
import { RiderEye } from '../move-popin/rider.ts';
import { bonnetSpot, type Shell } from './bonnet.ts';

const DOWN = 0.06;
const INTO = 0.16, SLIDE = 0.3;
const BACK = 0.07, FORE = 0.07;
const OPEN = 2.5, BOOST = 4, RUSH = 4;
const TICK = 1 / 60;

const past = (a: number, dead: number) => Math.sign(a) * Math.max(0, Math.abs(a) - dead);

export class Head {
  turn = 0; nod = 0; fov = 0;
  fore = 0; side = 0;
  private was = 0; private way = 0; private since = 0; private surge = 0; private rate = 0; private calm = 0;
  private even = 0; private chop = 0; private pedal = 0; private held = 0; private bent = 0;
  private give = new Spring(); private look = new Spring(); private lean = new Spring();
  private boost = new Spring(); private rush = new Spring(); private open = new Spring();
  private q = new THREE.Quaternion();
  private live = false;
  private rider = new RiderEye();

  seat<T extends V3>(p: T, v: Vehicle, d: Drive, chase: Chase, aside: number, dt: number, back: boolean, cut: boolean): T {
    this.live = !back && chase.calmView;
    if (this.rider.seat(p, v, aside, dt, back, cut) || !this.live) return p;
    const spot = p.z > -v.size.z / 2 ? bonnetSpot((v as Vehicle & { model?: Shell }).model, v.size, v.seat, DOWN) : null;
    if (spot) { p.y = spot.y; p.z = spot.z; }
    this.update(dt, v, d, chase, aside, cut);
    p.z -= this.fore; p.x -= this.side;
    return p;
  }

  private update(dt: number, v: Vehicle, d: Drive, chase: Chase, aside: number, cut: boolean) {
    const ground = Math.hypot(d.vx, d.vz), way = ground > 2 ? yawFromDir(d.vx, d.vz) : d.yaw;
    const k = lerp(1, 0.6, ramp(5.5, 11, d.length));
    const pace = ramp(13, clamp((v.topSpeed || chase.frame.full) * 0.9, 28, 50), d.speed);
    if (cut) {
      this.was = d.speed; this.way = way; this.since = this.surge = this.rate = this.calm = this.even = this.chop = this.pedal = this.held = this.bent = 0;
      for (const s of [this.give, this.look, this.lean, this.boost, this.open]) s.set(0);
      this.rush.set(pace);
    }
    this.since += dt;
    if (this.since > TICK * 0.75 && (d.speed !== this.was || way !== this.way || this.since > TICK * 1.5)) {
      const acc = (d.speed - this.was) / this.since, r = ground > 2 && d.speed > 0 ? wrapAngle(way - this.way) / this.since : 0;
      if (Math.abs(acc) > 30) this.calm = 0.8;
      if (this.calm <= 0) { const a = clamp(acc, -14, 11); this.surge += (a - this.surge) * damp(5, this.since); this.even += (a - this.even) * damp(1.8, this.since); }
      this.rate += (clamp(r, -2.5, 2.5) - this.rate) * damp(8, this.since);
      this.was = d.speed; this.way = way; this.since = 0;
    }
    if (this.calm > 0) { this.calm -= dt; this.surge *= 1 - damp(5, dt); this.even *= 1 - damp(5, dt); }

    const gas = v.throttle === undefined ? 1 : ramp(0, 0.5, v.throttle);
    const stop = v.braking === undefined && v.throttle === undefined ? 1 : d.backing || v.braking || (v.throttle ?? 0) < -0.05 ? 1 : 0;
    this.held = Math.max(gas, this.held - dt * 2.5);
    const pedal = v.throttle ?? 1;
    if (pedal < this.pedal - 0.3) this.chop = Math.min(1.5, this.chop + 0.6);
    if (Math.abs(pedal - this.pedal) > 0.3) this.pedal = pedal;
    this.chop = Math.max(0, this.chop - dt * 0.4);
    const gain = lerp(this.surge, this.even, ramp(0.3, 1, this.chop)), down = 1 - chase.air;
    const pull = Math.tanh(past(Math.max(0, gain), 1.2) / lerp(5.5, 3.2, ramp(10, 35, d.speed))) * this.held * ramp(0, 1, d.speed) * down;
    const brake = Math.tanh(past(Math.max(0, -this.surge), 3) / 6) * stop * ramp(0.5, 6, d.speed) * down;
    const want = brake * FORE - pull * BACK, out = Math.abs(want) > Math.abs(this.give.x) || want * this.give.x < 0;
    const give = this.give.to(want, this.calm > 0 ? 1 : out ? 0.25 : 0.6, dt);
    const boost = this.boost.to(d.boosting && d.speed > 2 ? 1 : 0, d.boosting ? 0.25 : 0.7, dt);
    const rush = this.rush.to(pace, pace > this.rush.x ? 0.7 : brake > 0.05 ? 0.45 : 1.1, dt, this.calm > 0 ? 0.25 : 0.8);
    const open = this.open.to(pull * OPEN * lerp(1, 0.5, Math.max(rush, boost)), this.calm > 0 ? 1 : 0.4, dt, 5);

    const slip = ground > 5 && d.speed > 2 ? wrapAngle(way - d.yaw) : 0;
    const slide = Math.max(chase.slide, d.drift ?? 0, ramp(0.12, 0.3, Math.abs(slip))) * (1 - ramp(1.2, 1.8, Math.abs(slip))) * ramp(5, 10, ground);
    const free = 1 - ramp(0.1, 0.6, Math.abs(aside));
    this.bent = this.rate * this.bent < 0 && Math.abs(this.rate) > 0.15 ? 0 : this.bent * (1 - damp(0.8, dt)) + this.rate * dt;
    const bend = INTO * Math.tanh((past(this.rate, 0.12) * 0.24) / INTO) * ramp(0.03, 0.14, Math.abs(this.bent)) * ramp(3, 8, d.speed);
    const along = SLIDE * Math.tanh((slip * 0.7) / SLIDE);
    const goal = this.calm > 0 ? this.look.x * 0.5 : lerp(bend, along + bend * 0.4, slide) * k * free;
    const home = Math.abs(goal) < Math.abs(this.look.x) || goal * this.look.x < 0;
    const most = clamp(lerp(1.2 - Math.abs(this.rate), 0.6, slide), 0.15, home ? lerp(0.3, 0.5, slide) : 0.6);
    this.turn = this.look.to(goal, home ? 0.35 : 0.25, dt, most);
    const sway = this.lean.to(clamp((this.rate * d.speed) / 16, -1, 1) * free * ramp(0.03, 0.14, Math.abs(this.bent)), 0.35, dt);

    this.fore = (give - boost * 0.02) * k;
    this.side = -0.04 * sway * k;
    this.nod = -0.012 * clamp(give / FORE, -1, 1) * k;
    this.fov = (rush * RUSH + open + boost * BOOST * lerp(1, 0.6, rush)) * k;
  }

  finish(cam: THREE.Camera, fov: number) {
    if (this.rider.on) return this.rider.finish(cam, fov);
    if (!this.live) return fov;
    if (this.turn) cam.quaternion.premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.turn));
    if (this.nod) cam.rotateX(this.nod);
    return fov + this.fov;
  }
}
