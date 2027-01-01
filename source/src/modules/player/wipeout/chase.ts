import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import * as THREE from 'three/webgpu';
import { crosses, leaving, Swoop, type Leaving } from '../agility/view-exit.ts';
import { FallView, Glide } from '../agility/view-fall.ts';
import { frameOf, type AgileFrame } from '../agility/view-frame.ts';
import type { Body } from '../body.ts';
import type { CameraRig } from '../camera.ts';
import { Spring } from '../camrig/math.ts';
import type { WipeoutCause } from './api.ts';

const BALL = new RAPIER.Ball(0.22), SOLID = GROUP.ground | GROUP.static | GROUP.vehicle;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const k = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const WALLS = GROUP.ground | GROUP.static, look = new THREE.Vector3();

export class Chase {
  private ctx: Ctx; private body: Body; private cam: CameraRig;
  private pose = { from: { x: 0, y: 0, z: 0 }, at: { x: 0, y: 0, z: 0 }, fov: 60 };
  private aim = { x: 0, y: 0, z: 0 };
  private dir = { x: 0, y: 0, z: 0 };
  private read = () => this.pose;
  private yaw = 0; private want = 0; private reach = 6; private far = 6; private high = 2; private serial = -1; private fov = 60; private t = 0;
  private skip?: RAPIER.RigidBody;
  private wide = false; private lift = 0; private swing = 0; private full = 6; private probe = 0;
  on = false;
  private frame: AgileFrame;
  private steady: FallView;
  private cause: WipeoutCause = 'eject';
  private car?: Vehicle;
  private due = false;
  private gx = new Glide(); private gy = new Glide(); private gz = new Glide();
  private turn = new Spring(); private up = new Spring(); private lens = new Spring(); private back = new Spring();

  constructor(ctx: Ctx, body: Body, cam: CameraRig) {
    this.ctx = ctx; this.body = body; this.cam = cam;
    this.frame = frameOf(ctx); this.steady = new FallView(ctx, body, cam, this.frame);
    ctx.events.on('player:wipeout', (e) => {
      if (e.phase === 'start') { this.cause = e.cause; this.car = e.vehicle; this.due = e.cause !== 'eject'; this.how = leaving(cam, e.vehicle); this.frame.fell(e.cause === 'struck' || e.cause === 'drop' || e.cause === 'knockout'); }
      else { this.due = false; this.car = undefined; if (e.phase === 'rise') this.frame.rise(this.left || 1); else this.frame.over(e.phase === 'end'); }
      this.left = 0;
    });
    for (let i = 0; i < 2; i++) this.open(body.feet, 0, -1, 1, 0.5, 8, undefined, true);
  }

  private left = 0; private lift2 = 0; private near = false;
  private how: Leaving = 'plain'; private swoop = new Swoop(); private crest = new Spring(); private over = 0; private eye = { x: 0, y: 0, z: 0 }; private out = { x: 0, y: 0, z: 0 }; private seen = { x: 0, y: 0, z: 0 }; private swung = -1;
  private tall = (c: RAPIER.Collider) => { const o = this.ctx.physics.tagOf(c)?.ref as Vehicle | undefined; return !o?.size || o.size.y > 2.6; };

  private room(from: V3, yaw: number, far: number, high: number, cars = true) {
    const l = Math.hypot(far, high), d = this.dir;
    d.x = (Math.sin(yaw) * far) / l; d.y = high / l; d.z = (Math.cos(yaw) * far) / l;
    if (cars) return (this.body.sweep(from, d, l, BALL, SOLID, this.skip) / l);
    const w = this.body.sweep(from, d, l, BALL, WALLS);
    return this.body.sweep(from, d, w, BALL, GROUP.vehicle, this.skip, this.tall) / l;
  }

  private above(c: V3, yaw: number, high: number, most = 3) {
    const all = this.ctx.services.vehicles?.near(c.x, c.z, 12);
    if (!all?.length) return 0;
    const E = this.eye, O = this.out, sx = Math.sin(yaw) * this.far, sz = Math.cos(yaw) * this.far;
    for (let up = 0; up <= most; up += 0.5) {
      E.x = c.x + sx; E.y = c.y + high + up; E.z = c.z + sz;
      O.x = c.x + sx * 0.06; O.y = c.y + (high + up) * 0.06; O.z = c.z + sz * 0.06;
      let hit = false;
      for (const v of all) if (v.size.x > 1.2 && v.size.y <= 2.6 && Math.abs(v.position.y - c.y) < 4 && crosses(v, O, E, 0.15)) { hit = true; break; }
      if (!hit) return up;
    }
    return most + 0.5;
  }

  private clearCars(c: V3) {
    const v = this.frame.doll?.velocity, high = this.high + this.lift, B = this.seen;
    B.x = c.x; B.y = Math.min(c.y, this.aim.y); B.z = c.z;
    let up = this.above(B, this.want, high);
    if (v) { B.x += clamp(v.x, -10, 10) * 0.3; B.z += clamp(v.z, -10, 10) * 0.3; up = Math.max(up, this.above(B, this.want, high)); }
    if (up >= 1 && this.t - this.swung > 0.6) {
      for (const off of [0.5, -0.5, 0.9, -0.9, 1.3, -1.3]) {
        const yaw = this.want + off;
        if (this.above(c, yaw, high, 0) === 0 && this.above(B, yaw, high, 0) === 0 && this.room(this.aim, yaw, this.far, high, false) > 0.9) {
          this.want = yaw; this.swung = this.t; break;
        }
      }
    }
    this.over = Math.min(3, this.above(c, this.yaw, high) > 0 ? Math.max(up, this.above(c, this.yaw, high)) + 0.4 : up && up + 0.4);
  }

  begin(c: V3, dx: number, dz: number, side: number, strength: number, skip?: RAPIER.RigidBody, reach = 0, own?: Vehicle) {
    this.due = false;
    if (this.cause !== 'eject') {
      const d = this.frame.doll;
      this.steady.begin(this.cause, c, d?.ground ?? c.y - 1, d?.velocity ?? { x: dx * 5, y: 0, z: dz * 5 }, own ?? this.car, { dx, dz, side, strength, reach }, this.how);
      return;
    }
    this.wide = reach > 0; this.lift = 0; this.probe = 0; this.swing = 1;
    if (this.wide) { this.open(c, dx, dz, side, strength, reach, own); return; }
    if (this.cam.director.active || this.cam.focused) return;
    const E = this.ctx.camera.position, base = yawFromDir(dx, dz);
    Object.assign(this.aim, { x: c.x, y: c.y + 0.5, z: c.z });
    this.skip = skip; this.t = 0; this.far = 4.2 + strength * 0.8; this.high = 1.2 + strength * 0.3; this.fov = this.frame.rest + clamp((this.ctx.camera.fov || 60) - 6 - this.frame.rest, -6, 4);
    let best = -Infinity;
    const car = skip?.isValid() ? skip.translation() : null, cl = car ? Math.hypot(car.x - c.x, car.z - c.z) || 1 : 1;
    for (const off of [1.0 * -side, 1.0 * side, 0.6 * -side, 0.6 * side, 1.3 * -side, 1.3 * side, 0.3, 1.7 * -side, 1.7 * side, 2.1 * -side, 2.1 * side, 0]) {
      const yaw = base + off, r = this.room(this.aim, yaw, this.far + 1, this.high);
      const ahead = { x: c.x + dx * 4, y: c.y + 0.6, z: c.z + dz * 4 }, r2 = this.room(ahead, yaw, this.far, this.high);
      const across = car ? Math.max(0, ((car.x - c.x) * Math.sin(yaw) + (car.z - c.z) * Math.cos(yaw)) / cl) : 0;
      const now = yawFromDir(c.x - E.x, c.z - E.z), score = r + r2 * 0.8 - across * 0.6 - Math.abs(Math.abs(off) - 1) * 0.35 - Math.abs(wrapAngle(yaw - now)) * 0.15 + (off * -side > 0 ? 0.05 : 0);
      if (score > best) { best = score; this.want = yaw; }
    }
    this.yaw = this.want; this.reach = 1;
    this.settle(c, this.fov);
    this.place(0);
    this.cam.shot(this.read, { blend: 0.55, seconds: 8, releaseOnLook: true });
    this.serial = this.cam.director.serial; this.on = this.cam.director.active;
  }

  private crowd(c: V3, yaw: number) {
    const ex = Math.sin(yaw), ez = Math.cos(yaw);
    let sum = 0;
    for (const v of this.ctx.services.vehicles?.near(c.x, c.z, 16) ?? []) {
      if (v.size.x < 1.2) continue;
      const [fx, fz] = yawForward(v.yaw), half = v.size.z / 2;
      for (const k of v.size.z > 7 ? [-0.8, -0.4, 0, 0.4, 0.8] : [-0.6, 0, 0.6]) {
        const px = v.position.x + fx * half * k - c.x, pz = v.position.z + fz * half * k - c.z, along = px * ex + pz * ez, off = Math.abs(px * ez - pz * ex);
        const w = v.size.x / 2 + 1;
        const span = w + Math.max(0, along) * 0.5;
        if (along > 0 && along < this.far + 2 && off < span) sum += (v.size.y > 2.4 ? 0.7 : 0.55) * (0.3 + 0.7 * (1 - off / span));
      }
    }
    return sum;
  }

  private open(c: V3, dx: number, dz: number, side: number, strength: number, reach: number, own?: Vehicle, trial = false) {
    if (!trial && (this.cam.director.active || this.cam.focused)) return;
    const E = this.ctx.camera.position, base = yawFromDir(dx, dz), now = yawFromDir(c.x - E.x, c.z - E.z), long = Math.min(reach, 30);
    Object.assign(this.aim, { x: c.x, y: c.y + 0.5, z: c.z });
    this.t = 0; this.far = this.full = 4.8 + strength * 0.6; this.high = 1.9 + strength * 0.3; this.fov = this.frame.rest + clamp((this.ctx.camera.fov || 60) - 2 - this.frame.rest, -2, 6);
    const skip = (this.skip = own?.body ?? undefined);
    const spots = [Math.min(2, long * 0.3), long * 0.6, long + 3].map((d, i) => ({ x: c.x + dx * d, y: c.y + (i === 1 ? 1 : i === 2 ? -0.4 : 0.4), z: c.z + dz * d }));
    let best = -Infinity, flat = -Infinity;
    for (const off of [0.8 * -side, 0.8 * side, 0.5 * -side, 0.5 * side, 1.15 * -side, 1.15 * side, 0.25 * -side, 0.25 * side, 1.5 * -side, 1.5 * side, 1.9 * -side, 1.9 * side, 0]) {
      const yaw = base + off;
      let score = 0;
      for (const [i, p] of spots.entries()) {
        this.skip = skip;
        const r = this.room(p, yaw, this.far + 1, this.high);
        score += r * 0.5 - (r < 0.5 ? 0.4 : 0) - (long > 12 && i ? 0 : this.crowd(p, yaw) * (i ? 1 : 0.8));
      }
      const view = score;
      score += -Math.abs(Math.abs(off) - 0.8) * 0.5 - Math.abs(wrapAngle(yaw - now)) * 0.35 + (off * -side > 0 ? 0.1 : 0);
      if (score > best) { best = score; flat = view; this.want = yaw; }
    }
    if (trial) return;
    if (flat < 0.9) this.high += 1.5;
    this.yaw = this.want; this.reach = 1; this.skip = skip;
    this.settle(c, this.fov + 2);
    const span = 0.4 + Math.min(0.3, Math.abs(wrapAngle(this.want - now)) * 0.25), V = this.ctx.camera;
    this.place(0);
    let blend = this.how === 'plain' ? span : 0;
    if (blend && own && this.swoop.begin(E, V.getWorldDirection(look), V.fov || 60, this.aim, span + 0.1, 1.6)) { blend = 0; this.place(0); }
    this.cam.shot(this.read, { blend, seconds: 8, releaseOnLook: true });
    this.serial = this.cam.director.serial; this.on = this.cam.director.active;
  }

  private settle(c: V3, fov: number) {
    this.gx.set(this.aim.x); this.gy.set(this.aim.y); this.gz.set(this.aim.z);
    this.gy.shift(c.y + 0.25);
    this.turn.set(this.yaw); this.up.set(0); this.lift2 = 0; this.near = false; this.back.set(this.far);
    this.pose.fov = this.lens.set(fov); this.swoop.t = 1; this.crest.set(0); this.over = 0; this.swung = -1;
  }

  private drift(dt: number, speed: number, c: V3) {
    const A = this.aim;
    if (this.t > 1.5 && speed < 2) this.near = true;
    this.far = this.back.to(this.near ? this.full * 0.85 : this.full, 0.8, dt);
    if (this.t > 0.6 && this.skip) this.skip = undefined;
    if ((this.probe -= dt) <= 0) {
      this.probe = 0.12;
      if (this.t > 0.3) this.clearCars(c);
      const r = this.room(A, this.want, this.far, this.high + this.lift, false);
      if (r < 0.6) {
        let best = r + 0.25;
        for (const off of [0.35 * this.swing, -0.35 * this.swing, 0.7 * this.swing, -0.7 * this.swing, 1.1, -1.1]) {
          const q = this.room(A, this.yaw + off, this.far, this.high + this.lift, false) - Math.abs(off) * 0.15;
          if (q > best) { best = q; this.want = this.yaw + off; this.swing = Math.sign(off); }
        }
        if (r < 0.45) this.lift = Math.min(1.5, this.lift + 0.3);
      } else if (r > 0.9) this.lift = Math.max(0, this.lift - 0.06);
    }
    this.yaw = this.turn.to(this.turn.x + wrapAngle(this.want - this.turn.x), this.swung >= 0 ? 0.35 : 0.5, dt, this.swung >= 0 ? 2.6 : 1.8);
    this.lift2 = this.up.to(this.lift, 0.5, dt);
    this.crest.to(this.over, this.over > this.crest.x ? 0.15 : 0.8, dt);
    this.pose.fov = this.lens.to(this.fov - 2 + clamp(speed, 0, 20) * 0.25, 0.6, dt);
  }

  private place(dt: number) {
    const high = this.high + (this.wide ? this.lift2 + this.crest.x : this.lift);
    const r = this.room(this.aim, this.yaw, this.far, high, !this.wide), d = this.dir, l = Math.hypot(this.far, high);
    if (!dt) this.reach = r;
    else if (r < this.reach) this.reach = this.wide ? Math.max(r, this.reach - Math.max(3 * dt / l, (this.reach - r) * k(16, dt))) : r;
    else this.reach += (r - this.reach) * k(3, dt);
    const A = this.aim, P = this.pose, m = this.reach * l;
    P.at.x = A.x; P.at.y = A.y; P.at.z = A.z;
    P.from.x = A.x + d.x * m; P.from.y = Math.max(A.y + d.y * m, this.ctx.geo.height(A.x + d.x * m, A.z + d.z * m) + 0.5); P.from.z = A.z + d.z * m;
    if (this.swoop.t < 1) {
      P.fov = this.swoop.apply(dt, P.from, P.at, this.lens.x);
      d.x = P.from.x - A.x; d.y = P.from.y - A.y; d.z = P.from.z - A.z;
      const n = Math.hypot(d.x, d.y, d.z);
      if (dt > 0 && n > 1) {
        d.x /= n; d.y /= n; d.z /= n;
        const w = this.body.sweep(A, d, n, BALL, GROUP.static);
        if (w < n) { const q = Math.max(w, Math.min(n, 2)); P.from.x = A.x + d.x * q; P.from.y = A.y + d.y * q; P.from.z = A.z + d.z * q; }
      }
    }
  }

  update(dt: number, c: V3, ground: number, speed: number) {
    if (this.cause !== 'eject') {
      if (this.due) { this.due = false; this.steady.begin(this.cause, c, ground, this.frame.doll?.velocity ?? this.dir, this.car, undefined, this.how); }
      this.steady.update(dt, c, ground);
      return;
    }
    if (!this.on) return;
    if (!this.mine) { this.on = false; return; }
    this.t += dt;
    if (this.t > 0.35 && !this.wide) this.skip = undefined;
    const A = this.aim;
    A.x = this.gx.to(c.x, dt, 10, 9, 90, 1.2, 0.85); A.z = this.gz.to(c.z, dt, 10, 9, 90, 1.2, 0.85);
    A.y = this.gy.to(Math.max(c.y, ground + 0.2) + 0.25, dt, this.wide ? 7 : 5, 6, 40, 1.2, 0.6);
    if (this.wide) { this.drift(dt, speed, c); this.place(dt); return; }
    if (this.reach < 0.45) this.high = Math.min(4.5, this.high + dt * 2);
    this.yaw = this.want;
    this.pose.fov = this.lens.to(this.fov - 3 + clamp(speed, 0, 14) * 0.4, 0.6, dt);
    this.place(dt);
  }

  private get mine() { return this.cam.director.active && this.cam.director.serial === this.serial; }

  end(seconds = 0.8) {
    this.left = seconds; this.due = false;
    this.steady.end(seconds);
    if (this.on && this.mine) { this.cam.yaw = this.yaw; this.cam.shot(null, { blend: seconds }); this.frame.leave(this.serial); }
    this.on = false;
  }
}
