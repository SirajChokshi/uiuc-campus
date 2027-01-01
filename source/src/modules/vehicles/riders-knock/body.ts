import { Quaternion, Vector3 } from 'three/webgpu';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { climbOn, followAfoot, unfollow } from '../../characters/animseat/climbon.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { leanFrame } from '../../characters/move-popin/lean.ts';
import { restFeet, throttled } from '../climb/research/throttle.ts';
import type { RiderMover } from '../riders-shared/mover.ts';
import { clamp, smooth } from '../twowheel/model.ts';
import type { Car } from '../vehicle.ts';
import type { Frame } from './frame.ts';
import type { Ground } from './ground.ts';
import { MovedRider } from './moved.ts';
import { carried, type KnockPlan } from './plan.ts';

const UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q = new Quaternion(), seat = new Vector3(), scale = new Vector3();
const SWING = 0.45;
const TURNS = [0.6, 1.1, 1.6, 2.1];

export class Body {
  readonly who: Character;
  readonly pos = new Vector3();
  yaw: number;
  private ctx: Ctx;
  private v: Car;
  private plan: KnockPlan;
  private ground: Ground;
  private from = new Vector3();
  private turn0 = new Quaternion();
  private yaw0: number;
  private x0: number;
  private z0: number;
  private g0: number;
  private t = 0;
  private done = 0;
  private loose = false;
  private landed = false;
  private stopped = false;
  private travel: number;
  private fall: Anim;
  private up: Anim;
  private fallLen: number;
  private rate = 1;
  private riseLen = 1;
  private edge = 0;
  private via: { x: number; z: number } | null = null;
  private shown = new Vector3();
  private shownYaw = 0;
  private kept = new Vector3();
  private keptYaw = 0;
  private order: Character['object']['rotation']['order'];
  private standing: boolean;
  readonly mover: MovedRider | null = null;
  private dx: number;
  private dz: number;
  private speed = 0;
  private onThud: () => void;

  constructor(ctx: Ctx, v: Car, who: Character, seen: Character | null, plan: KnockPlan, ground: Ground, onThud: () => void, mover: RiderMover | null = null, id = '') {
    this.travel = plan.travel; this.dx = plan.dx; this.dz = plan.dz;
    this.ctx = ctx; this.v = v; this.who = who; this.plan = plan; this.ground = ground; this.onThud = onThud;
    const o = who.object;
    this.standing = v.model.anim === 'ride_stand';
    if (seen) {
      seen.object.updateWorldMatrix(true, false);
      seen.object.matrixWorld.decompose(this.from, this.turn0, scale);
    } else {
      seatOf(ctx, v, this.from, this.turn0);
    }
    this.order = o.rotation.order;
    if (seen) {
      const hidden = !seen.object.visible;
      seen.object.visible = true;
      throwFrom(o, seen.object);
      if (hidden && seen !== who) seen.object.visible = false;
    }
    o.removeFromParent();
    o.position.copy(this.from); o.quaternion.copy(this.turn0);
    o.rotation.order = 'YXZ';
    o.visible = true;
    ctx.scene.add(o);
    o.updateMatrixWorld(true);
    who.lookAt?.(null);
    who.steerRide?.(0);
    who.oneShot?.(null);
    followAfoot(o);
    this.yaw = this.yaw0 = v.yaw;
    this.x0 = this.from.x; this.z0 = this.from.z;
    this.g0 = ground.floor(this.x0, this.z0, v.position.y);
    this.pos.set(this.x0, this.g0, this.z0);
    this.mark();
    if (mover) this.mover = new MovedRider(mover, id, v, this.pos, who);

    const C = ctx.services.characters, down: Anim = plan.hard ? `tumble_${plan.way}_hard` : `tumble_${plan.way}`;
    const rise: Anim = plan.hard ? `tumble_${plan.way}_hard_up` : `tumble_${plan.way}_up`;
    const info = C.clipInfo?.(down);
    if (info && C.clipInfo?.(rise)) {
      this.fall = down; this.up = rise; this.fallLen = info.duration;
      this.rate = clamp((info.impact ?? 0.47) / plan.land, 0.7, 1.4);
    } else {
      this.fall = 'down'; this.up = 'get_up'; this.fallLen = 0.8;
    }
    if (who !== seen) { if (v.model.fit) who.fitRide?.(v.model.fit); who.play(v.model.anim, 0); who.update(1.2); if (seen) who.followRide?.(seen, 'off'); }
    else who.play(v.model.anim, 0);
  }

  get restX() { return this.dx * (1 - this.done) * this.travel + this.pos.x; }
  get restZ() { return this.dz * (1 - this.done) * this.travel + this.pos.z; }
  get rested() { return this.landed && this.t >= this.plan.hold + Math.max(this.plan.slide, this.fallLen / this.rate) + this.plan.lie; }
  risen = false;

  descend(dt: number, frame: Frame | null) {
    const P = this.plan, o = this.who.object;
    this.t += dt;
    const t = this.t - P.hold;
    if (t < 0 && frame) {
      seatOf(this.ctx, this.v, seat, q);
      o.position.copy(seat); o.quaternion.copy(q);
      this.travel = Math.max(0, this.travel - Math.max(0, (seat.x - this.x0) * P.dx + (seat.z - this.z0) * P.dz));
      this.x0 = seat.x; this.z0 = seat.z;
      this.from.copy(seat); this.turn0.copy(q);
      if (this.mover) this.mover.fall(seat.x - this.pos.x, seat.z - this.pos.z, dt, this.g0);
      else this.pos.set(seat.x, this.g0, seat.z);
      this.who.update(dt);
      return;
    }
    if (!this.loose) {
      this.loose = true;
      o.updateWorldMatrix(true, false);
      throwFrom(o, o);
      this.who.play(this.fall);
      this.t = Math.max(this.t, P.hold);
    }
    const s = Math.max(0, this.t - P.hold);
    const k = carried(s, P.slide, P.keep);
    const d = (k - this.done) * this.travel;
    this.done = k;
    const u = clamp(s / P.land, 0, 1);
    const lift = (this.from.y - this.g0) * (1 - u * u) + P.hop * 4 * u * (1 - u);
    if (this.mover) {
      const go = this.stopped ? 0 : d, g = this.ground.floor(this.pos.x, this.pos.z, this.pos.y);
      const hit = this.mover.fall(this.dx * go, this.dz * go, dt, u < 1 ? g + lift : undefined);
      if (hit) this.glance(hit.nx, hit.nz);
      if (frame && this.mover.b.boarding === null) frame.carrying = false;
      o.position.copy(this.pos);
    } else {
      if (!this.stopped && d > 0 && !this.slide(P.dx, P.dz, d)) this.stopped = true;
      const g = this.ground.floor(this.pos.x, this.pos.z, this.pos.y);
      this.pos.y += (g - this.pos.y) * Math.min(1, dt * 14);
      o.position.set(this.pos.x, this.pos.y + lift, this.pos.z);
    }
    this.yaw = wrapAngle(this.yaw0 + wrapAngle(P.yaw - this.yaw0) * smooth(0, P.land, s));
    q.setFromAxisAngle(UP, this.yaw);
    o.quaternion.slerpQuaternions(this.turn0, q, smooth(0, 0.6, u));
    if (!this.landed && u >= 1) { this.landed = true; this.mover?.lie(); this.who.fitRide?.(null); this.onThud(); }
    this.who.update(dt * this.rate);
    this.mark();
  }

  private glance(nx: number, nz: number) {
    const into = this.dx * nx + this.dz * nz;
    if (into >= 0) return;
    const x = this.dx - nx * into, z = this.dz - nz * into, l = Math.hypot(x, z);
    if (l < 0.5) { this.stopped = true; return; }
    this.dx = x / l; this.dz = z / l;
    this.travel *= 0.8;
  }

  room(dt: number) { return !this.mover || this.mover.room(dt); }

  private slide(dx: number, dz: number, d: number) {
    const p = this.pos, me = this.ctx.services.player;
    if (!this.ground.open(p, dx, dz, d, 0.7)) return false;
    if (me && !me.vehicle) {
      const now = Math.hypot(me.position.x - p.x, me.position.z - p.z), next = Math.hypot(me.position.x - p.x - dx * d, me.position.z - p.z - dz * d);
      if (next < 0.8 && next < now) return false;
    }
    p.x += dx * d; p.z += dz * d;
    return true;
  }

  rise() {
    this.t = 0; this.riseLen = this.plan.rise; this.risen = false;
    if (this.up === 'get_up') {
      this.rate = 1;
      this.who.oneShot?.('get_up', { seconds: this.riseLen });
      this.who.play('idle');
    } else {
      this.rate = (this.ctx.services.characters.clipInfo?.(this.up)?.duration ?? 1) / this.riseLen;
      this.who.play(this.up);
    }
    this.show();
  }

  ascend(dt: number) {
    this.t += dt;
    if (this.mover) this.mover.hold(dt, this.yaw);
    else this.pos.y += (this.ground.floor(this.pos.x, this.pos.z, this.pos.y) - this.pos.y) * Math.min(1, dt * 14);
    this.show();
    this.who.update(dt * this.rate);
    if (this.t >= this.riseLen) {
      this.risen = true;
      this.mover?.up();
      this.who.object.updateWorldMatrix(true, false);
      throwFrom(this.who.object, this.who.object);
      this.who.oneShot?.(null);
      this.who.play('idle');
      this.t = 0; this.rate = 1;
    }
  }

  wait(dt: number) {
    this.adopt();
    if (this.mover) this.mover.hold(dt, this.yaw);
    this.show();
    this.who.update(dt);
  }

  adopt() {
    const o = this.who.object;
    if (this.mover) {
      if (Math.abs(wrapAngle(this.yaw - this.keptYaw)) < 1e-6 && Math.abs(wrapAngle(o.rotation.y - this.shownYaw)) > 1e-5) this.yaw = wrapAngle(o.rotation.y);
      return;
    }
    if (this.pos.distanceToSquared(this.kept) < 1e-10 && o.position.distanceToSquared(this.shown) > 1e-8) this.pos.copy(o.position);
    if (Math.abs(wrapAngle(this.yaw - this.keptYaw)) < 1e-6 && Math.abs(wrapAngle(o.rotation.y - this.shownYaw)) > 1e-5) this.yaw = wrapAngle(o.rotation.y);
  }

  mark() {
    this.shown.copy(this.who.object.position); this.shownYaw = this.who.object.rotation.y;
    this.kept.copy(this.pos); this.keptYaw = this.yaw;
  }
  show() {
    const o = this.who.object;
    o.position.copy(this.pos); o.rotation.set(0, this.yaw, 0);
    this.mark();
  }

  face(yaw: number, dt: number, rate = 9) {
    this.yaw = wrapAngle(this.yaw + wrapAngle(yaw - this.yaw) * Math.min(1, dt * rate));
  }

  walk(x: number, z: number, dt: number, top = 2.2) {
    const p = this.pos, left = Math.hypot(x - p.x, z - p.z);
    if (this.mover) return this.follow(x, z, dt, top, left);
    if (this.via && Math.hypot(this.via.x - p.x, this.via.z - p.z) < 0.2) this.via = null;
    const tx = this.via?.x ?? x, tz = this.via?.z ?? z, d = Math.hypot(tx - p.x, tz - p.z);
    if (left < 0.08 || d < 1e-4) { this.who.play('idle'); this.show(); this.who.update(dt); return left; }
    const pace = clamp(left * 2.5, 1.1, top), step = Math.min(d, pace * dt), mx = (tx - p.x) / d, mz = (tz - p.z) / d;
    let hx = mx, hz = mz;
    if (this.step(mx, mz, step)) this.edge = 0;
    else {
      let ok = false;
      for (const a of TURNS) {
        for (const e of this.edge ? [this.edge, -this.edge] : [1, -1]) {
          const c = Math.cos(a * e), s = Math.sin(a * e);
          hx = mx * c - mz * s; hz = mx * s + mz * c;
          if (this.step(hx, hz, step)) { ok = true; this.edge = e; break; }
        }
        if (ok) break;
      }
      if (!ok) { this.who.play('idle'); this.show(); this.who.update(dt); return left; }
    }
    p.y += (this.ground.floor(p.x, p.z, p.y) - p.y) * Math.min(1, dt * 12);
    this.face(yawFromDir(hx, hz), dt);
    this.who.play(pace < 2.6 ? 'walk' : 'run', pace);
    this.show();
    this.who.update(dt);
    return Math.hypot(x - p.x, z - p.z);
  }

  private follow(x: number, z: number, dt: number, top: number, left: number) {
    const p = this.pos, m = this.mover!, x0 = p.x, z0 = p.z;
    if (left < 0.08) { m.hold(dt, this.yaw); this.who.play('idle'); this.show(); this.who.update(dt); return Math.hypot(x - p.x, z - p.z); }
    const pace = clamp(left * 2.5, 1.1, top);
    m.walk(x, this.ground.floor(x, z, p.y), z, pace, dt);
    const dx = p.x - x0, dz = p.z - z0, d = Math.hypot(dx, dz);
    this.speed += (d / Math.max(dt, 1e-3) - this.speed) * Math.min(1, dt * 10);
    if (d > 0.005) this.face(yawFromDir(dx, dz), dt);
    m.b.yaw = this.yaw;
    if (this.speed < 0.2) this.who.play('idle');
    else this.who.play(this.speed < 2.6 ? 'walk' : 'run', Math.max(0.8, this.speed));
    this.show();
    this.who.update(dt);
    return Math.hypot(x - p.x, z - p.z);
  }

  private step(dx: number, dz: number, d: number) {
    const p = this.pos, me = this.ctx.services.player;
    if (!this.ground.open(p, dx, dz, d, 0.25)) return false;
    if (me && !me.vehicle) {
      const now = Math.hypot(me.position.x - p.x, me.position.z - p.z), next = Math.hypot(me.position.x - p.x - dx * d, me.position.z - p.z - dz * d);
      if (next < 0.6 && next < now) return false;
    }
    p.x += dx * d; p.z += dz * d;
    return true;
  }

  around(f: Frame, x: number, z: number) {
    const [fx, fz] = yawForward(f.yaw), p = this.pos;
    const a = (p.x - f.x) * -fz + (p.z - f.z) * fx, b = (x - f.x) * -fz + (z - f.z) * fx;
    this.via = null;
    if (this.mover || a * b >= 0) return;
    const end = (p.x - f.x) * fx + (p.z - f.z) * fz >= 0 ? 1 : -1, l = this.v.spec.l / 2 + 0.45;
    for (const e of [end, -end]) {
      const vx = f.x + fx * e * l, vz = f.z + fz * e * l;
      if (this.ground.footing(vx, f.y, vz) && this.ground.free(f.x, f.y, f.z, fx * e, fz * e, l + 0.2) >= l) { this.via = { x: vx, z: vz }; return; }
    }
  }

  bend(span: number) { this.who.play('idle'); this.who.oneShot?.('pick_up', { seconds: span }); }

  hold(yaw: number, dt: number) {
    this.face(yaw, dt, 10);
    this.mover?.hold(dt, this.yaw);
    this.show();
    this.who.update(dt);
  }

  beginSwing() {
    this.mover?.boarding();
    this.t = 0;
    this.from.copy(this.pos); this.yaw0 = this.yaw;
    this.who.object.updateWorldMatrix(true, false);
    throwFrom(this.who.object, this.who.object);
    this.who.oneShot?.(null);
    this.who.lookAt?.(null);
    if (this.v.model.fit) this.who.fitRide?.(this.v.model.fit);
    this.who.play(this.v.model.anim, 0);
  }

  swing(dt: number) {
    this.t += dt;
    const u = clamp(this.t / SWING, 0, 1), k = smooth(0, 1, u), o = this.who.object;
    seatOf(this.ctx, this.v, seat, q);
    o.position.lerpVectors(this.from, seat, k);
    o.position.y += Math.sin(Math.PI * u) * (this.standing ? 0.08 : 0.14);
    this.yaw = wrapAngle(this.yaw0 + wrapAngle(this.v.yaw - this.yaw0) * smooth(0, 0.7, u));
    o.quaternion.setFromAxisAngle(UP, this.yaw).slerp(q, k);
    if (this.mover) {
      this.mover.swing(o.position.x, o.position.z, dt);
      o.position.x = this.pos.x; o.position.z = this.pos.z;
    } else this.pos.copy(o.position);
    this.who.update(dt);
    this.mark();
    return u >= 1;
  }

  trail(x: number, z: number, dt: number) {
    if (this.mover) { this.mover.swing(x, z, dt); return; }
    this.pos.x = x; this.pos.z = z;
  }

  calm() {
    this.via = null; this.edge = 0;
    this.who.oneShot?.(null);
    this.who.play('idle');
    this.show();
  }

  stepOff(x: number, z: number) {
    const o = this.who.object;
    o.updateWorldMatrix(true, false);
    throwFrom(o, o);
    this.who.fitRide?.(null);
    if (this.mover) this.mover.stepOff(x, z);
    else this.pos.set(x, this.ground.floor(x, z, this.pos.y), z);
    this.calm();
  }

  sit() {
    const v = this.v, o = this.who.object;
    this.mover?.remove();
    climbOn(v.object, o);
    unfollow(o);
    o.rotation.order = this.order;
    o.rotation.set(0, 0, v.roll);
    const off = this.ctx.services.characters.seatOffset?.(v.model.anim), [sx, sy, sz] = v.model.surface;
    const x = sx - (off?.x ?? 0), y = sy - (off?.y ?? 0);
    o.position.set(x * Math.cos(v.roll) - y * Math.sin(v.roll), x * Math.sin(v.roll) + y * Math.cos(v.roll), sz - (off?.z ?? 0));
    leanFrame(o, v.pitch, v.roll);
    if (v.model.fit) this.who.fitRide?.(v.model.fit);
    if (throttled(v.model)) restFeet(this.who, v.model);
    o.visible = true;
    v.object.add(o);
    v.rider = this.who; v.riderMine = false;
    o.updateMatrixWorld(true);
  }

  handTo(next: Character | null | undefined) {
    if (!next || next === this.who) return;
    this.who.object.updateWorldMatrix(true, false);
    throwFrom(next.object, this.who.object);
  }

  dispose() {
    this.mover?.remove();
    unfollow(this.who.object);
    this.who.object.removeFromParent();
    this.who.dispose();
  }
}

export function seatOf(ctx: Ctx, v: Car, at: Vector3, turn: Quaternion) {
  const off = ctx.services.characters.seatOffset?.(v.model.anim), [sx, sy, sz] = v.model.surface;
  const x = sx - (off?.x ?? 0), y = sy - (off?.y ?? 0), c = Math.cos(v.roll), s = Math.sin(v.roll);
  at.set(x * c - y * s, x * s + y * c, sz - (off?.z ?? 0)).applyQuaternion(v.object.quaternion).add(v.position);
  turn.setFromAxisAngle(Z, v.roll).premultiply(v.object.quaternion);
}
