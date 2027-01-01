import { Euler } from 'three/webgpu';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { clamp, FLAT, lieLift, smooth, tip } from '../twowheel/model.ts';
import type { Car } from '../vehicle.ts';
import type { Ground } from './ground.ts';
import type { MovedFrame } from './moved.ts';
import { carried, type KnockPlan } from './plan.ts';

const tilt = new Euler(0, 0, 0, 'YXZ');

export class Frame {
  readonly v: Car;
  side: number;
  over = 0;
  y: number;
  x: number; z: number; yaw: number;
  private ctx: Ctx;
  private ground: Ground;
  private plan: KnockPlan;
  private t = 0;
  private yaw0: number;
  private home: number;
  private liftYaw = 0;
  private roll0: number;
  private pitch0: number;
  private steer0: number;
  private wheel: number;
  private done = 0;
  private thudded = false;
  private stopped = false;
  private settled = false;
  private lift = -1;
  private liftFrom = 1;
  private liftSpan = 0.5;
  private steerLift = 0;
  private roll = 0;
  private pitch = 0;
  private steer = 0;
  private slope = 0;
  private grade = 0;
  private shoveX = 0;
  private shoveZ = 0;
  private settleOffset = 0;
  private again = false;
  private hull: RAPIER.Collider | null = null;
  private hullWas = 0;
  private wroteX = 0;
  private wroteY = 0;
  private wroteZ = 0;
  private raised = 0;
  private onThud: () => void;
  private standing: boolean;
  readonly mover: MovedFrame | null;
  private dx = 0;
  private dz = 0;
  private yawTo = 0;
  carrying = true;
  private shoved: Car | null = null;

  constructor(ctx: Ctx, v: Car, plan: KnockPlan, ground: Ground, roll: number, pitch: number, onThud: () => void, mover: MovedFrame | null = null) {
    this.mover = mover;
    this.ctx = ctx; this.v = v; this.plan = plan; this.ground = ground; this.side = plan.frameSide; this.onThud = onThud;
    this.x = v.position.x; this.z = v.position.z; this.yaw = this.yaw0 = this.yawTo = this.home = v.yaw;
    this.y = v.position.y; this.roll0 = this.roll = roll; this.pitch0 = this.pitch = pitch; this.steer0 = this.steer = v.steer;
    this.standing = v.model.anim === 'ride_stand';
    this.wheel = Math.max(1.5, Math.abs(v.speed));
    this.wroteX = this.x; this.wroteY = this.y; this.wroteZ = this.z;
    this.y = ground.floor(this.x, this.z, this.y);
    this.settleOffset = clamp(v.position.y - this.y, -0.3, 0.3);
    this.raised = this.settleOffset;
    this.fit();
  }

  get lying() { return this.over > 0.9 && this.lift < 0; }
  get upright() { return this.lift >= 1; }
  get moving() { return !this.settled; }
  get stray() { return Math.hypot(this.v.position.x - this.wroteX, this.v.position.z - this.wroteZ); }

  private fit() {
    const [fx, fz] = yawForward(this.yaw), h = Math.max(0.4, this.v.spec.l * 0.32), G = this.ground, y = this.y;
    const a = G.floor(this.x + fx * h, this.z + fz * h, y), b = G.floor(this.x - fx * h, this.z - fz * h, y);
    const s = G.floor(this.x - fz * this.side * 0.9, this.z + fx * this.side * 0.9, y), c = G.floor(this.x, this.z, y);
    this.grade = clamp(Math.atan2(a - b, 2 * h), -0.3, 0.3);
    this.slope = Math.abs(s - c) > 0.2 ? 0 : clamp(Math.atan2(s - c, 0.9), -0.15, 0.15);
  }

  raise(span: number) {
    if (this.lift >= 0) return;
    this.lift = 0; this.liftYaw = this.yawTo = this.yaw; this.dx = this.dz = 0; this.liftFrom = this.over; this.liftSpan = span; this.steerLift = this.steer;
    this.settled = true; this.shoveX = this.shoveZ = 0;
  }

  drop(clear?: { x: number; z: number }) {
    if (this.lift < 0) return;
    if (this.over < 0.3 && clear) {
      const [fx, fz] = yawForward(this.yaw), away = (clear.x - this.x) * -fz + (clear.z - this.z) * fx > 0 ? -1 : 1;
      const me = this.ctx.services.player.position;
      const open = (s: number) => this.ground.free(this.x, this.y, this.z, -fz * s, fx * s, 1.1) >= 1.05
        && Math.hypot(me.x - this.x + fz * s * 0.7, me.z - this.z - fx * s * 0.7) > 0.8;
      if (open(away)) this.side = away; else if (open(-away)) this.side = -away;
      this.fit();
    }
    this.lift = -1; this.roll0 = this.roll; this.pitch0 = this.pitch; this.steer0 = this.steer;
    this.t = 0; this.thudded = false; this.stopped = true; this.settled = false; this.again = true;
    this.yaw0 = this.yawTo = this.yaw; this.done = 1;
    this.wheel = 0.5;
  }

  step(dt: number) {
    const v = this.v, P = this.plan;
    this.t += dt;
    if (this.lift >= 0) {
      this.lift = Math.min(1, this.lift + dt / this.liftSpan);
      this.over = this.liftFrom * (1 - smooth(0, 1, this.lift));
      const wobble = Math.sin(this.lift * Math.PI * 2) * 0.04 * (1 - this.lift);
      this.roll = -this.side * (FLAT - this.slope) * this.over + wobble;
      this.steer = this.steerLift * (1 - smooth(0, 1, this.lift));
      const yaw = wrapAngle(this.liftYaw + wrapAngle(this.home - this.liftYaw) * smooth(0.2, 1, this.lift));
      if (this.mover) this.yawTo = yaw;
      else if (yaw !== this.yaw && this.fits(this.x, this.z, yaw)) { this.yaw = yaw; this.fit(); }
    } else {
      this.fall(dt);
      this.wheel *= Math.exp(-dt * 0.9);
      v.spin = (v.spin + (this.wheel * dt) / Math.max(0.08, v.model.wheelR || 0.3)) % (Math.PI * 2);
      if (!this.settled && this.stopped && Math.hypot(this.shoveX, this.shoveZ) < 0.05 && this.t > P.frameWait + P.frameTip + 0.25) this.settled = true;
    }
    if (this.mover) this.slide(dt);
    this.write();
  }

  private slide(dt: number) {
    const m = this.mover!, v = this.v, dx = this.dx, dz = this.dz, d = Math.hypot(dx, dz);
    this.dx = this.dz = 0;
    const air = this.ground.floor(this.x + dx, this.z + dz, this.y) + lieLift(this.roll) + this.settleOffset;
    const hit = m.move(dx, dz, this.yawTo, air, dt, this.carrying || this.lift >= 0, this.shoved);
    if (Math.hypot(this.shoveX, this.shoveZ) < 0.05) this.shoved = null;
    if (hit && d > 1e-5 && (hit.t < 0.5 || m.b.moved < d * 0.4)) { this.stopped = true; this.shoveX = this.shoveZ = 0; }
    this.x = v.position.x; this.z = v.position.z; this.yaw = this.yawTo = v.yaw;
    if (d > 1e-5 || this.lift >= 0) { this.y = this.ground.floor(this.x, this.z, this.y); this.fit(); }
  }

  private fall(dt: number) {
    const P = this.plan;
    const wait = this.again ? 0 : P.frameWait, span = this.again ? 0.4 : P.frameTip;
    const u = this.t - wait;
    this.over = u <= 0 ? 0 : u < span ? 0.35 * (u / span) + 0.65 * (u / span) ** 2 : tip(u, span);
    const wobble = this.standing && u < 0 ? Math.sin((this.t / wait) * Math.PI * 1.5) * 0.08 : 0;
    this.roll = -this.side * (FLAT - this.slope) * this.over + this.roll0 * (1 - this.over) + wobble;
    this.pitch = this.pitch0 * (1 - this.over);
    this.steer = this.steer0 + (this.side * 0.25 - this.steer0) * this.over;
    if (!this.thudded && u >= span) { this.thudded = true; this.onThud(); }

    let dx = 0, dz = 0;
    if (!this.stopped) {
      const k = carried(this.t, P.frameSlide, P.frameTravel > 1 ? 1 : 0.5);
      dx = P.frameDx * P.frameTravel * (k - this.done); dz = P.frameDz * P.frameTravel * (k - this.done);
      this.done = k;
      if (k >= 1) this.stopped = true;
      const yaw = wrapAngle(this.yaw0 + P.frameSpin * smooth(0.15, 1, k));
      if (this.mover) this.yawTo = yaw;
      else if (this.fits(this.x + dx, this.z + dz, yaw)) this.yaw = yaw;
    }
    dx += this.shoveX * dt; dz += this.shoveZ * dt;
    const fade = Math.exp(-dt * 5);
    this.shoveX *= fade; this.shoveZ *= fade;
    const d = Math.hypot(dx, dz);
    if (this.mover) { this.dx = dx; this.dz = dz; }
    else if (d > 1e-5) {
      if (this.fits(this.x + dx, this.z + dz, this.yaw)) { this.x += dx; this.z += dz; }
      else { this.stopped = true; this.shoveX = this.shoveZ = 0; }
      this.y = this.ground.floor(this.x, this.z, this.y);
      this.fit();
    }
    this.settleOffset *= Math.exp(-dt * 12);
  }

  private fits(x: number, z: number, yaw: number) {
    const [fx, fz] = yawForward(yaw), G = this.ground, h = this.v.spec.l * 0.45;
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d > 1e-5 && G.free(this.x, this.y, this.z, dx / d, dz / d, d + 0.3) < d + 0.25) return false;
    const me = this.ctx.services.player;
    if (me && !me.vehicle) {
      const now = Math.hypot(me.position.x - this.x, me.position.z - this.z), next = Math.hypot(me.position.x - x, me.position.z - z);
      if (next < 0.8 && next < now) return false;
    }
    if (!G.footing(x, this.y, z)) return false;
    const ahead = (fx * dx + fz * dz) >= 0 ? 1 : -1;
    if (d > 1e-5 && G.free(x, this.y, z, fx * ahead, fz * ahead, h) < h - 0.05) return false;
    const reach = 0.3 + 0.75 * this.over;
    return G.free(x, this.y, z, -fz * this.side, fx * this.side, reach) >= reach - 0.15;
  }

  shove(o: Car) {
    if (this.lift >= 0 || Math.abs(o.speed) < 0.5 || Math.abs(o.position.y - this.y) > 1.5) return;
    const [fx, fz] = yawForward(o.yaw), ex = this.x - o.position.x, ez = this.z - o.position.z;
    const along = ex * fx + ez * fz, across = ex * -fz + ez * fx;
    if (Math.abs(along) > o.spec.l / 2 + 0.8 + Math.abs(o.speed) * 0.05 || Math.abs(across) > o.spec.w / 2 + 0.6) return;
    const s = Math.sign(across) || 1, sp = Math.min(8, Math.abs(o.speed)), go = Math.sign(o.speed);
    this.shoveX = fx * go * sp * 0.8 - fz * s * sp * 0.5; this.shoveZ = fz * go * sp * 0.8 + fx * s * sp * 0.5;
    this.settled = false; this.stopped = true; this.shoved = o;
  }

  private loosen(on: boolean) {
    const b = this.v.body?.isValid() ? this.v.body : null;
    if (this.hull && (!on || !b || !this.hull.isValid() || b.collider(0).handle !== this.hull.handle)) {
      if (this.hull.isValid()) this.hull.setCollisionGroups(this.hullWas);
      this.hull = null;
    }
    if (!on || !b || this.hull || !b.numColliders()) return;
    this.hull = b.collider(0); this.hullWas = this.hull.collisionGroups();
    this.hull.setCollisionGroups((this.hullWas & ~GROUP.vehicle) >>> 0);
  }

  write() {
    const v = this.v;
    this.loosen(this.over > 0.6);
    const up = lieLift(this.roll) + this.settleOffset;
    if (!this.mover) v.place(this.x, this.y + up, this.z, this.yaw, 0);
    v.tilt = this.grade;
    v.object.quaternion.setFromEuler(tilt.set(this.grade, this.yaw, 0));
    v.moved = false;
    v.roll = this.roll; v.pitch = this.pitch; v.steer = this.steer; v.slip = 0;
    v.speed = 0; v.throttle = 0; v.braking = false;
    this.raised = this.mover ? v.position.y - this.y : up; this.wroteX = v.position.x; this.wroteY = v.position.y; this.wroteZ = v.position.z;
  }

   
  lifted(dt: number) {
    return this.over > 0.9 && Math.abs(this.v.roll) < Math.abs(this.roll) * Math.exp(-8 * dt) - 0.05;
  }

  letGo(upright: boolean, lost = false) {
    this.loosen(false);
    const v = this.v;
    if (this.mover) {
      const held = v.alive && v.kinematic && (!lost || this.stray < 0.5) && v.driver !== 'player';
      if (held) this.mover.move(0, 0, this.yaw, this.y, 1 / 60, true, null);
      this.mover.letGo();
      this.raised = 0;
    }
    if (!v.alive) return;
    if (v.chassis && v.body?.isValid()) {
      const extra = Math.min(this.raised, Math.max(0, v.cur.y - this.y - 0.03));
      if (extra > 0 && this.stray < 0.5) {
        v.position.y -= extra; v.cur.y -= extra; v.prev.y -= extra;
        v.body.setTranslation(v.cur, true);
      }
    } else if (!this.mover && v.position.y === this.wroteY) v.position.y -= this.raised;
    this.raised = 0;
    v.moved = true;
    if (upright) { v.roll = 0; v.pitch = 0; v.steer = 0; }
  }
}
