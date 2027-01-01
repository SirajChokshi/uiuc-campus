import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import type { CamInput } from '../camera.ts';
import type { Focus } from '../camrig/focus.ts';
import { clamp, damp, ease, ramp, Spring } from '../camrig/math.ts';
import { comfort } from '../nsave/calm.ts';
import type { HeadBob } from './bob.ts';
import { LensRoom } from './foot-clear.ts';
import { AFLOAT, Carriage, crossing, fovFor, GROUNDED, lookGain, LOW, Ride, RUSH, SEATED, WIDE, type Posture } from './foot-motion.ts';

export const EYE = 1.6, LEVEL = 0.078, FOV = WIDE;
export const UPMOST = -1.1, DOWNMOST = 1.4 + LEVEL;
const INTO = 0.3, OUT = 0.45;
const WIDE_FOCUS = 6;
const NECK = 1.9;

export interface Held { yaw: number; pitch: number; reach: number; close: boolean }
interface Outer extends Held {
  focus?: Focus; blend?: number; comeAround?: { reset(): void };
  outdoorView?: { step?: { reset(): void } };
}
interface Cross { kind: 'vault' | 'mantle'; from: V3; top: number; dx: number; dz: number }
interface Inner {
  cam?: Outer; sliding?: boolean; floored?: boolean; knocked?: number; carryOn?: number; stagger?: boolean; bail?: unknown; mount?: unknown;
  lent?: { driver?: unknown } | null;
  climber?: { move: Cross | null; k: number };
  wading?: { sink: number; line?: number; depth: number; swimming: boolean };
  agility?: { parts?: { motion?: { rate: number }; look?: { steer?: { lean: number } } }[] };
}
interface Bench { seated?: boolean; seat?: (V3 & { yaw?: number }) | null }

export class FootEyes {
  private ctx: Ctx;
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private live = false;
  private ride = new Ride();
  private carry = new Carriage();
  private want: Posture = { up: 0, fwd: 0, nod: 0, roll: 0 };
  private room: LensRoom;
  private head: HeadBob | null = null;
  private rush = new Spring();
  private tmp = new THREE.Vector3();
  private last = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private fov = FOV;
  private outer = { reach: 3, close: false, kept: false };
  private rig: Outer | null = null;
  private focus: Focus | null = null;
  private aimYaw = 0; private aimPitch = 0;
  private mix = 0;
  private seatX = 0; private seatZ = 0; private seatK = 0; private face = 0; private facing = false;
  seated = false;
  private wasSeated = false;

  constructor(ctx: Ctx, body: Body) { this.ctx = ctx; this.room = new LensRoom(body, (c) => ctx.physics.tagOf(c)?.kind ?? ''); }

  private get who() { return (this.ctx.services.player ?? {}) as Inner; }

  attach(h: HeadBob) { this.head = h; }

  get hides() { return this.mix > 0.8; }
  get settled() { return this.live && this.mix >= 1; }

  before(rig: Held) {
    const r = (this.rig = rig);
    if (this.outer.kept) { r.reach = this.outer.reach; r.close = this.outer.close; this.outer.kept = false; }
  }

  allows(s: CamInput, focus: Focus) {
    this.focus = focus;
    if (!this.free(s, focus)) return false;
    const g = lookGain(!!s.drift);
    s.lookX *= g; s.lookY *= g;
    this.aimYaw = this.rig?.yaw ?? 0; this.aimPitch = this.rig?.pitch ?? 0;
    return true;
  }

  free(s: CamInput, focus: Focus) {
    const S = this.ctx.services, P = S.player, W = this.who;
    if (s.dead || s.vehicle || S.skate?.riding || W.lent?.driver || P?.wipingOut || P?.boarding || W.mount) return false;
    if (W.bail || (W.knocked ?? 0) > 0 || ((W.carryOn ?? 0) > 0 && !W.stagger) || P?.performing === 'down') return false;
    if (focus.distance >= WIDE_FOCUS && (focus.active || focus.weight > 0.3)) return false;
    return true;
  }

  drop() { this.live = false; this.mix = 0; this.seated = this.wasSeated = false; this.seatK = 0; }

  leave(dt: number, s: CamInput, fov: number, snap: boolean) {
    if (this.rig) this.before(this.rig);
    if (this.live) { this.live = false; this.seated = this.wasSeated = false; this.seatK = 0; }
    if (this.mix <= 0) return fov;
    const at = s.target;
    if (snap || s.indoors || s.vehicle || this.last.distanceToSquared(at) > 25) { this.mix = 0; return fov; }
    this.eye.add(this.tmp.subVectors(at, this.last)); this.last.copy(at);
    this.mix = Math.max(0, this.mix - dt / OUT);
    if (this.mix <= 0) return fov;
    return this.blend(fov);
  }

  private blend(fov: number) {
    const cam = this.ctx.camera, e = ease(this.mix);
    this.tmp.lerpVectors(cam.position, this.eye, e);
    const k = this.room.share(this.eye, this.tmp);
    cam.position.lerpVectors(this.eye, this.tmp, k);
    cam.quaternion.slerp(this.turn, e);
    return fov + (this.fov - fov) * e;
  }

  frame(dt: number, s: CamInput, rig: Held, snap: boolean, fov?: number) {
    const cam = this.ctx.camera, at = s.target, r = rig as Outer, P = this.ctx.services.player, W = this.who;
    const alight = snap && (r.blend ?? 1) < 1;
    const cut = snap || (!this.live && fov === undefined) || (this.live && this.last.distanceToSquared(at) > 9);
    const fresh = cut || !this.live;
    const run = fresh ? 0 : Math.hypot(at.x - this.last.x, at.z - this.last.z);
    this.outer.reach = r.reach; this.outer.close = r.close; this.outer.kept = true;
    r.outdoorView?.step?.reset(); r.comeAround?.reset();
    if (fresh) { this.ride.set(at.y); this.rush.set(0); this.seatK = 0; this.wasSeated = this.facing = false; }
    this.live = true; this.last.copy(at);
    const calm = comfort.shake ? 1 : 0.3;

    const F = this.focus;
    if (F?.active && !fresh) {
      const dx = F.at.x - at.x, dz = F.at.z - at.z, far = Math.hypot(dx, dz);
      if (far > 0.8) {
        const k = damp(5, dt), most = 3.5 * dt;
        r.yaw = wrapAngle(this.aimYaw + clamp(wrapAngle(yawFromDir(dx, dz) - this.aimYaw) * k, -most, most));
        const goal = clamp(Math.atan2(this.eye.y - F.at.y, far), -0.6, 0.8) + LEVEL;
        r.pitch = this.aimPitch + clamp((goal - this.aimPitch) * k, -most, most);
      }
    }

    const m = W.climber?.move ?? null, w = this.want, v = P?.velocity;
    w.up = w.fwd = w.nod = w.roll = 0;
    let time = 0.25, low = 0.9;
    if (!fresh) this.ride.update(at.y, run, s.grounded && !m, dt);

    const B = (this.ctx.services as { benches?: Bench }).benches, act = P?.performing ?? '';
    const seat = B?.seated && B.seat ? B.seat : null;
    const sat = !!seat || /^sit/.test(act);
    if (sat && !this.wasSeated) { this.face = seat?.yaw ?? s.yaw; this.facing = true; }
    this.wasSeated = this.seated = sat;
    if (seat) { this.seatX = seat.x - at.x; this.seatZ = seat.z - at.z; } else if (sat) this.seatX = this.seatZ = 0;
    this.seatK = cut ? +sat : clamp(this.seatK + (sat ? dt / 0.6 : -dt / 0.4), 0, 1);
    if (sat) {
      const ground = /ground|floor/.test(act);
      w.up = (ground ? GROUNDED : SEATED + (seat ? clamp(seat.y - at.y, -0.3, 0.5) : 0)) - EYE; w.fwd = 0.08; time = 0.35;
      if (this.facing) {
        const d = wrapAngle(this.face - r.yaw);
        if (Math.abs(s.lookX) > 0.01 || Math.abs(d) < 0.02) this.facing = false;
        else r.yaw = wrapAngle(r.yaw + (cut ? d : d * damp(6, dt)));
      } else {
        const d = wrapAngle(r.yaw - this.face);
        if (Math.abs(d) > NECK) r.yaw = wrapAngle(this.face + Math.sign(d) * NECK);
      }
    } else this.facing = false;

    const wa = W.wading;
    if (wa && (wa.sink > 0.01 || wa.swimming)) {
      const over = (wa.line ?? at.y) + AFLOAT - at.y;
      w.up = wa.swimming ? clamp(over, 0, EYE) - EYE : -Math.min(wa.sink, Math.max(0, EYE - over));
      time = 0.4; low = 0.2;
      if (wa.swimming && r.pitch > 0.9) r.pitch += (0.9 - r.pitch) * damp(8, dt);
    }

    if (m) {
      crossing(m.kind, W.climber!.k, m.top - m.from.y, w); time = 0.12; low = 0.6;
      const d = wrapAngle(yawFromDir(m.dx, m.dz) - r.yaw);
      if (Math.abs(d) > 0.5 && Math.abs(d) < 2) r.yaw = wrapAngle(r.yaw + (d - Math.sign(d) * 0.5) * damp(5, dt));
    } else if (W.sliding) {
      const part = W.agility?.parts?.[0], lean = part?.look?.steer?.lean ?? clamp((part?.motion?.rate ?? 0) / 1.25, -1, 1);
      w.up = LOW - EYE; w.nod = -0.04; w.roll = -lean * 0.07; time = 0.16; low = 0.45;
    } else if (/kneel|crouch|cower|squat/.test(act)) { w.up = -0.55; time = 0.3; }
    else if (!sat && s.grounded && !wa?.swimming) {
      w.nod = -clamp(this.ride.grade, -0.5, 0.5) * 0.12 * ramp(1, 4, s.speed);
      w.up = -0.03 * ramp(5, 7.5, s.speed);
    }
    w.nod *= calm; w.roll *= calm;
    const C = this.carry;
    C.to(w, time, dt, fresh);

    const c = Math.cos(r.yaw), n = Math.sin(r.yaw), sk = ease(this.seatK);
    const fwd = C.fwd + 0.12 * ramp(0.6, 1.4, r.pitch);
    const H = this.head, B0 = H?.now;
    const base = this.ride.y + EYE + C.up;
    const lift = Math.max(0, B0?.y ?? 0) + 0.03;
    this.eye.set(at.x + this.seatX * sk - n * fwd, base + lift, at.z + this.seatZ * sk - c * fwd);
    this.room.keep(at, Math.min(low, Math.max(0.2, base - at.y - 0.3)), this.eye);
    this.eye.y -= lift;

    const nod = C.nod + (H?.nod ?? 0), roll = C.roll + (H?.roll ?? 0);
    this.turn.setFromEuler(this.euler.set(LEVEL - r.pitch - nod, r.yaw, -roll));

    const pace = v ? Math.hypot(v.x, v.z) : s.speed;
    const rush = this.rush.to((s.sprinting || W.sliding ? ramp(4.5, 7.5, pace) : 0) * (comfort.shake ? 1 : 0), 0.5, dt);
    this.fov = fovFor(cam.aspect) + RUSH * rush + (F?.showing ? F.zoom(at) * 0.6 : 0);

    r.reach = 0; r.close = true;
    if ((cut && !alight) || fov === undefined) this.mix = 1;
    else this.mix = Math.min(1, this.mix + dt / INTO);
    if (this.mix < 1) return this.blend(fov!);
    cam.position.copy(this.eye); cam.quaternion.copy(this.turn);
    return this.fov;
  }
}
