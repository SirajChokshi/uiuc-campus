import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { CameraRig } from '../camera.ts';
import { clamp, damp, ease, lerp, ramp, Spring } from '../camrig/math.ts';
import { Dodge, liftOver } from '../camrig/traffic.ts';
import type { WipeoutCause } from '../wipeout/api.ts';
import type { Leaving } from './view-exit.ts';
import type { AgileFrame } from './view-frame.ts';

const BALL = new RAPIER.Ball(0.22), CORE = new RAPIER.Ball(0.15), SOLID = GROUP.ground | GROUP.static | GROUP.vehicle;
const UP = { x: 0, y: 1, z: 0 };
const LEAST = 1.6, ENOUGH = 2.4;
const vec = (): V3 => ({ x: 0, y: 0, z: 0 });

export class Glide {
  x = 0; v = 0;
  pace = 0;
  private last = 0;
  set(x: number, v = 0, pace = v) { this.x = this.last = x; this.v = v; this.pace = pace; return x; }

  shift(goal: number) { this.last = goal; }

  to(goal: number, dt: number, w: number, sense: number, most: number, slack: number, ff = 0.9) {
    if (dt <= 0) return this.x;
    const from = this.last, raw = clamp((goal - from) / dt, -45, 45);
    this.last = goal;
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n, k = damp(sense, h);
    for (let i = 1; i <= n; i++) {
      this.pace += (raw - this.pace) * k;
      const g = from + ((goal - from) * i) / n, e = g - this.x, far = ramp(slack * 0.4, slack, Math.abs(e));
      const s = w * (1 + far), lim = most * (1 + 2.5 * far);
      const carry = this.pace * ff * (e * this.pace < 0 ? 1 - ramp(0, 0.2, Math.abs(e)) : 1);
      const a = s * s * e + 2 * s * (carry - this.v), top = a * this.v < 0 ? lim * 1.8 : lim;
      this.v += clamp(a, -top, top) * h;
      this.x += this.v * h;
      if (Math.abs(g - this.x) > slack * 1.6) this.x = g - Math.sign(g - this.x) * slack * 1.6;
    }
    return this.x;
  }
}

interface Style {
  back: number; pitch: number;
  turn: number; across: number;
  fov: number;
  blend: number;
}
const STYLES: Record<Exclude<WipeoutCause, 'eject'>, Style> = {
  struck: { back: 1.5, pitch: 0.3, turn: 0.35, across: 0.5, fov: 3, blend: 0.6 },
  bailout: { back: 1.5, pitch: 0.27, turn: 0.5, across: 0.45, fov: 4, blend: 0.7 },
  drop: { back: 1.6, pitch: 0.36, turn: 0.3, across: 0.4, fov: 3, blend: 0.5 },
  knockout: { back: 0.9, pitch: 0.32, turn: 0, across: 0, fov: 0, blend: 0.8 },
};

export interface Watch { dx: number; dz: number; side: number; strength: number; reach?: number }

const look = new THREE.Vector3();

export class FallView {
  private ctx: Ctx; private body: Body; private cam: CameraRig; private frame: AgileFrame;
  readonly pose = { from: vec(), at: vec(), fov: 56 };
  private read = () => this.pose;
  private gx = new Glide(); private gy = new Glide(); private gz = new Glide();
  private style: Style = STYLES.struck;
  private serial = -1;
  on = false;
  yaw = 0;
  private want = 0; private spin = 0;
  private len = new Spring(); private full = 4.5;
  private pitch = new Spring(); private slope = 0.3; private raise = 0;
  private fov = new Spring();
  private t = 0; private probe = 0; private soon = Infinity; private floor = 0;
  private dodge = new Dodge();
  private car: Vehicle | null = null;
  private cut = new Spring(); private arc = 0; private stuck = 0; private steered = false; private dir = vec(); private core = vec(); private mid = vec(); private root = vec(); private ahead = vec(); private eye = vec();
  private entry = 1; private span = 0.6;
  private e0 = { yaw: 0, pitch: 0, len: 3, fov: 56 }; private a0 = vec();

  constructor(ctx: Ctx, body: Body, cam: CameraRig, frame: AgileFrame) { this.ctx = ctx; this.body = body; this.cam = cam; this.frame = frame; }

  get mine() { return this.on && this.cam.director.active && this.cam.director.serial === this.serial; }

  private blocks = (c: RAPIER.Collider) => {
    const tag = this.ctx.physics.tagOf(c), kind = tag?.kind;
    if (kind === 'vehicle') { const o = tag?.ref as Vehicle | undefined; return !(o && Math.abs(o.speed) > 3 && o.size.z < 7) && !(o && o === this.car && this.t < 0.8); }
    if (kind === 'building' || kind === 'landmark' || kind === 'interior') return true;
    const t = c.shapeType(), S = RAPIER.ShapeType;
    if (t === S.Cylinder || t === S.Capsule) return c.radius() > 0.45;
    if (t === S.Ball) return c.radius() > 0.8;
    if (t === S.Cuboid || t === S.RoundCuboid) { const h = c.halfExtents(); if (h && Math.max(h.x, h.z) < 0.4) return false; }
    return true;
  };

  private room(from: V3, yaw: number, pitch: number, len: number) {
    const d = this.dir, c = Math.cos(pitch);
    d.x = Math.sin(yaw) * c; d.y = Math.sin(pitch); d.z = Math.cos(yaw) * c;
    return this.body.sweep(from, d, len, BALL, SOLID, undefined, this.blocks);
  }

  private hidden(p: V3, yaw: number) {
    const ex = Math.sin(yaw), ez = Math.cos(yaw);
    let worst = 0;
    for (const v of this.ctx.services.vehicles?.near(p.x, p.z, 14) ?? []) {
      if (v.size.x < 1.2 || Math.abs(v.position.y - p.y) > 3) continue;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), go = clamp(v.speed || 0, -20, 20) * 0.5;
      for (const k of [-0.35, 0, 0.35]) {
        const px = v.position.x + fx * (v.size.z * k + go) - p.x, pz = v.position.z + fz * (v.size.z * k + go) - p.z;
        const along = px * ex + pz * ez, off = Math.abs(px * ez - pz * ex);
        if (along > 0.3 && along < this.full + 1.5) worst = Math.max(worst, 1 - ramp(v.size.x / 2, v.size.x / 2 + 1.2, off));
      }
    }
    return worst;
  }

  private aimY(c: V3, ground: number) { return Math.max(c.y, ground + 0.25) + 0.3; }

  begin(cause: Exclude<WipeoutCause, 'eject'>, c: V3, ground: number, vel: V3, car?: Vehicle, watch?: Watch, how: Leaving = 'plain') {
    const D = this.cam.director, S = (this.style = STYLES[cause] ?? STYLES.struck);
    if (D.active || this.cam.focused || this.frame.indoors || this.frame.dead) return false;
    const E = this.ctx.camera;
    this.car = car ?? null; this.t = this.probe = this.raise = this.spin = 0; this.soon = Infinity; this.cut.set(0); this.arc = this.stuck = 0; this.steered = false; this.dodge.reset();
    this.floor = ground;
    const strength = clamp(watch?.strength ?? 0.5, 0, 1);
    this.full = clamp(this.frame.far, 3, 5.5) + S.back * (0.7 + 0.6 * strength);
    this.slope = clamp(Math.max(S.pitch, this.cam.pitch), 0.15, 1);

    const y = this.aimY(c, ground);
    const W = this.frame.was, ok = Math.hypot(W.x, W.y, W.z) < 60 ? 1 : 0;
    this.gx.set(c.x, W.x * ok, vel.x); this.gz.set(c.z, W.z * ok, vel.z); this.gy.set(y, W.y * ok, vel.y * 0.7);
    const R = this.root; R.x = c.x; R.y = Math.max(y, ground + 0.7); R.z = c.z;

    E.getWorldDirection(look);
    const now = yawFromDir(look.x, look.z), dist = Math.max(1, (c.x - E.position.x) * look.x + (y - E.position.y) * look.y + (c.z - E.position.z) * look.z);
    this.a0.x = E.position.x + look.x * dist - c.x; this.a0.y = E.position.y + look.y * dist - y; this.a0.z = E.position.z + look.z * dist - c.z;
    this.e0.yaw = now; this.e0.pitch = Math.asin(clamp(-look.y, -1, 1)); this.e0.len = dist; this.e0.fov = E.fov;

    let dx = watch?.dx ?? vel.x, dz = watch?.dz ?? vel.z;
    const dl = Math.hypot(dx, dz), sp = Math.hypot(vel.x, vel.z);
    if (dl > 1e-3) { dx /= dl; dz /= dl; } else dx = dz = 0;
    const travel = clamp(watch?.reach || sp * 0.7, 0, 12), base = yawFromDir(dx, dz), moving = sp > 2 && dl > 1e-3;
    const A = this.ahead; A.x = c.x + dx * travel; A.y = R.y; A.z = c.z + dz * travel;
    const M = this.mid, under = cause === 'drop' || vel.y < -4 ? this.body.floorAt(A.x, c.y, A.z, 80, GROUP.ground | GROUP.static)?.y ?? ground : ground;
    const deep = c.y - under > 3;
    if (deep) {
      A.y = under + 0.8;
      M.x = c.x + dx * travel * 0.5; M.y = (c.y + under) / 2; M.z = c.z + dz * travel * 0.5;
    } else if (travel > 0.5) {
      const l = this.body.sweep(R, { x: dx, y: 0, z: dz }, travel, BALL, GROUP.static | GROUP.vehicle, undefined, this.blocks);
      const go = l < travel ? Math.max(0, l - 0.6) : l;
      A.x = c.x + dx * go; A.z = c.z + dz * go;
    }
    const home = how === 'back' && car ? car.yaw : this.cam.yaw;
    let best = -Infinity, pick = home;
    for (const up of [0, 0.45]) {
      if (best > -Infinity) break;
      for (const off of [0, 0.25, -0.25, 0.5, -0.5, 0.9, -0.9, 1.4, -1.4]) {
        const yaw = home + off, slope = Math.min(1.2, this.slope + up), r1 = this.room(R, yaw, slope, this.full) / this.full;
        let r2 = this.room(A, yaw, slope, this.full) / this.full;
        if (deep) r2 = Math.min(r2, this.room(M, yaw, slope, this.full) / this.full);
        if (Math.min(r1, r2) * this.full < ENOUGH) continue;
        let score = r1 * 1.2 + r2 * (deep ? 2.4 : 1.6) - this.hidden(A, yaw) * 0.9 - Math.abs(off) * 0.25 - Math.max(0, Math.abs(off) - S.turn) * 1.2;
        if (moving) score -= Math.max(0, S.across - Math.abs(Math.sin(wrapAngle(yaw - base)))) * 0.8 - (watch && off * -watch.side > 0 ? 0.03 : 0);
        if (score > best) { best = score; pick = yaw; this.raise = up; }
      }
    }
    if (best === -Infinity) return false;
    const rush = vel.x * Math.sin(now) + vel.z * Math.cos(now);
    if (!deep && rush > 4 && this.room(R, now, Math.max(0.1, this.e0.pitch), dist + rush * 0.5) < dist + rush * 0.4) return false;
    this.want = this.yaw = wrapAngle(pick); this.spin = 0;
    this.len.set(Math.max(LEAST, this.room(R, this.yaw, this.slope + this.raise, this.full)));
    this.pitch.set(this.slope + this.raise);
    this.fov.set(this.frame.rest + S.fov);
    this.span = S.blend + clamp(Math.abs(wrapAngle(this.yaw - now)) - 0.4, 0, 2.7) * 0.4;
    const plain = how === 'plain' && !D.showing && dist > 1 && dist < 14 && Math.hypot(this.a0.x, this.a0.y, this.a0.z) < 3;
    this.entry = plain ? 0 : 1;
    const sweep = wrapAngle(this.yaw - now);
    if (plain && Math.abs(sweep) > 0.4) {
      const from = deep ? M : R, l = (dist + this.len.x) / 2;
      const clear = (up: number) => [0.3, 0.5, 0.7].every((k) => this.room(from, now + sweep * k, Math.min(1.3, lerp(this.e0.pitch, this.pitch.x, k) + up * Math.sin(k * Math.PI) ** 2), l) > l * 0.9);
      if (!clear(0)) { this.arc = [0.3, 0.55].find(clear) ?? (deep ? 0.55 : 0); this.span += this.arc * 0.5; }
    }
    this.place(0);
    this.cam.shot(this.read, { blend: plain || how !== 'plain' ? 0 : this.span, seconds: 12 });
    this.serial = D.serial; this.on = D.active;
    return this.on;
  }

  update(dt: number, c: V3, ground: number) {
    if (!this.mine) { this.on = false; return; }
    if (this.cam.focused) { this.end(0.5); return; }
    if (dt <= 0) return;
    this.t += dt;
    const L = this.ctx.services.player as { lookX?: number; lookY?: number } | undefined, turn = -(L?.lookX ?? 0), nod = L?.lookY ?? 0;
    if (Math.abs(turn) + Math.abs(nod) > 1e-4) {
      this.steered = true; this.spin = 0;
      this.yaw = this.want = wrapAngle(this.yaw + turn); this.e0.yaw += turn;
      this.slope = clamp(this.slope + nod, 0.08, 1.1); this.pitch.x = clamp(this.pitch.x + nod, 0.05, 1.2); this.e0.pitch += nod;
    }
    this.floor = ground;
    if (Math.hypot(c.x - this.gx.x, c.z - this.gz.x) > 12) { this.gx.set(c.x); this.gz.set(c.z); this.gy.set(this.aimY(c, ground)); }
    const C = this.core, d = this.dir, sp = Math.hypot(this.gx.v, this.gz.v);
    C.x = this.gx.x; C.y = Math.max(this.gy.x, ground + 0.6); C.z = this.gz.x;
    if (sp > 0.5) {
      d.x = this.gx.v / sp; d.y = 0; d.z = this.gz.v / sp;
      const reach = 0.4 + (sp * sp) / 200, m = this.body.sweep(C, d, reach, BALL, GROUP.static | GROUP.vehicle, undefined, this.blocks);
      if (m < reach) {
        const most = Math.sqrt(200 * Math.max(0, m - 0.2)), lose = Math.min(Math.max(0, sp - most), 220 * dt);
        this.gx.v -= d.x * lose; this.gz.v -= d.z * lose;
        const on = this.gx.pace * d.x + this.gz.pace * d.z - most;
        if (on > 0) { this.gx.pace -= d.x * on; this.gz.pace -= d.z * on; }
      }
    }
    this.gx.to(c.x, dt, 7, 6, 60, 1.6);
    this.gz.to(c.z, dt, 7, 6, 60, 1.6);
    const y = this.aimY(c, ground), plunge = Math.max(ramp(3, 9, -this.gy.pace), ramp(1.5, 4, c.y - ground));
    const brake = -Math.sqrt(2 * 80 * Math.max(0, this.gy.x - (ground + 0.55))) - 0.5;
    this.gy.to(y, dt, 5 + 5 * plunge, 4 + 8 * plunge, 25 + 60 * plunge, 1.1 + 0.6 * plunge, 0.6 + 0.4 * plunge);
    if (this.gy.pace < brake) this.gy.pace = brake;
    if (this.gy.v < brake) this.gy.v = Math.min(brake, this.gy.v + 160 * dt);
    C.x = c.x; C.y = Math.max(c.y, ground + 0.8); C.z = c.z;
    d.x = this.gx.x - C.x; d.y = this.gy.x - C.y; d.z = this.gz.x - C.z;
    const l = Math.hypot(d.x, d.y, d.z);
    if (l > 0.05) {
      d.x /= l; d.y /= l; d.z /= l;
      const m = this.body.sweep(C, d, l, CORE, GROUP.static | GROUP.vehicle, undefined, this.blocks);
      if (m < l) {
        const q = l - Math.min(l - m, (l - m) * damp(14, dt) + 2 * dt);
        this.gx.x = C.x + d.x * q; this.gy.x = C.y + d.y * q; this.gz.x = C.z + d.z * q;
        const out = this.gx.v * d.x + this.gy.v * d.y + this.gz.v * d.z;
        if (out > 0) { this.gx.v -= out * d.x; this.gy.v -= out * d.y; this.gz.v -= out * d.z; }
        const on = this.gx.pace * d.x + this.gz.pace * d.z;
        if (on > 0) { this.gx.pace -= on * d.x; this.gz.pace -= on * d.z; }
      }
    }
    this.entry = Math.min(1, this.entry + dt / this.span);
    this.place(dt);
    if (this.stuck > 0.4) this.end(0.6);
  }

  private place(dt: number) {
    const R = this.root, P = this.pose, S = this.style;
    R.x = this.gx.x; R.z = this.gz.x; R.y = Math.max(this.gy.x, this.floor + 0.9);
    const speed = Math.hypot(this.gx.pace, this.gz.pace), fall = ramp(5, 14, -this.gy.pace);
    if (dt > 0) {
      if ((this.probe -= dt) <= 0) {
        this.probe = 0.1;
        const slope = this.slope + this.raise, r = this.room(R, this.want, slope, this.full);
        const A = this.ahead, d = this.dir, lead = 0.4;
        d.x = this.gx.pace * lead; d.y = Math.max(this.floor + 0.7 - R.y, this.gy.pace * lead); d.z = this.gz.pace * lead;
        const l = Math.hypot(d.x, d.y, d.z);
        this.soon = Infinity; A.x = R.x; A.y = R.y; A.z = R.z;
        if (l > 0.2) {
          d.x /= l; d.y /= l; d.z /= l;
          const m = this.body.sweep(R, d, l, BALL, SOLID, undefined, this.blocks);
          A.x += d.x * m; A.y += d.y * m; A.z += d.z * m;
          this.soon = this.room(A, this.yaw, this.pitch.x, this.full);
        }
        const tight = Math.min(r, this.soon) / this.full;
        if (tight < 0.6) {
          let best = tight + 0.25;
          if (!this.steered && this.entry > 0.8 && Math.abs(wrapAngle(this.want - this.yaw)) < 0.3) for (const off of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
            const q = Math.min(this.room(R, this.yaw + off, slope, this.full), this.room(A, this.yaw + off, slope, this.full)) / this.full - Math.abs(off) * 0.2;
            if (q > best) { best = q; this.want = wrapAngle(this.yaw + off); }
          }
          if (tight < 0.6) this.raise = Math.min(0.6, this.raise + 0.1);
        } else if (tight > 0.95) this.raise = Math.max(0, this.raise - 0.02);
      }
      const hurry = 1 + (1 - ramp(1.6, 3, this.len.x)), err = wrapAngle(this.want - this.yaw), goal = clamp(err * 3, -1.6 * hurry, 1.6 * hurry);
      this.spin += clamp(goal - this.spin, -6 * hurry * dt, 6 * hurry * dt);
      this.yaw = wrapAngle(this.yaw + this.spin * dt);
      const tilt = Math.min(1.2, this.slope + this.raise + fall * 0.2);
      this.pitch.to(tilt, tilt > this.pitch.x ? 0.35 : 0.6, dt);
      this.fov.to(this.frame.rest + S.fov * ramp(1, 12, speed + Math.max(0, -this.gy.pace)), 0.6, dt);
      const free = this.room(R, this.yaw, this.pitch.x, this.full);
      this.stuck = free < 1 && !this.steered ? this.stuck + dt : 0;
      const hard = Math.max(LEAST, free), to = Math.min(hard, Math.max(LEAST, this.soon + 0.3));
      if (this.len.x > hard + 0.3) { this.len.v = Math.max(-8, Math.min(this.len.v, 0) - 60 * dt); this.len.x = Math.max(hard, this.len.x + this.len.v * dt); }
      else this.len.to(to, to < this.len.x ? 0.22 : 0.7, dt);
    }
    const e = ease(this.entry), e0 = this.e0;
    const yaw = e0.yaw + wrapAngle(this.yaw - e0.yaw) * e, pitch = Math.min(1.35, lerp(e0.pitch, this.pitch.x, e) + this.arc * Math.sin(e * Math.PI) ** 2), len = lerp(e0.len, this.len.x, e);
    const at = P.at, k = 1 - e;
    at.x = this.gx.x + this.a0.x * k; at.y = this.gy.x + this.a0.y * k; at.z = this.gz.x + this.a0.z * k;
    const cp = Math.cos(pitch), o = this.eye;
    o.x = at.x + Math.sin(yaw) * cp * len; o.y = at.y + Math.sin(pitch) * len; o.z = at.z + Math.cos(yaw) * cp * len;
    if (dt > 0 && (e < 1 || this.cut.x > 0)) {
      const d = this.dir; d.x = o.x - R.x; d.y = o.y - R.y; d.z = o.z - R.z;
      const l = Math.hypot(d.x, d.y, d.z);
      if (l > 0.5) {
        d.x /= l; d.y /= l; d.z /= l;
        let need = 0;
        if (e < 1) {
          const m = this.body.sweep(R, d, l + 0.1, BALL, GROUP.ground | GROUP.static, undefined, this.blocks);
          need = Math.max(0, l - Math.max(m, LEAST));
          const closing = this.gx.v * d.x + this.gz.v * d.z;
          if (closing > 1) {
            const far = this.body.sweep(R, d, l + closing * 0.3, BALL, GROUP.static, undefined, this.blocks);
            need = Math.max(need, l - Math.max(far - closing * 0.3, LEAST));
          }
        }
        let q = this.cut.to(need, need > this.cut.x ? 0.12 : 0.5, dt);
        if (!need && q < 0.005) q = this.cut.set(0);
        q = clamp(q, 0, l - 0.5);
        o.x -= d.x * q; o.y -= d.y * q; o.z -= d.z * q;
      }
    }
    if (dt > 0) {
      let up = 0;
      const all = this.ctx.services.vehicles?.all;
      if (all) for (let i = 0; i < all.length; i++) {
        const v = all[i];
        if (v.size.x < 1.2 || Math.abs(v.position.x - o.x) > 20 || Math.abs(v.position.z - o.z) > 20) continue;
        if (Math.abs(v.speed) > 3 || (v === this.car && this.t < 0.8)) up = Math.max(up, liftOver(v, o, this.gx.v, this.gz.v));
      }
      up = this.dodge.update(up, dt, false);
      if (up > 0) o.y += this.body.sweep(o, UP, up, BALL, GROUP.static, undefined, this.blocks);
    }
    if (!this.body.underground) o.y = Math.max(o.y, this.ctx.geo.height(o.x, o.z) + 0.3);
    P.from.x = o.x; P.from.y = o.y; P.from.z = o.z;
    P.fov = lerp(e0.fov, this.fov.x, e);
  }

  end(seconds: number) {
    if (this.mine) { this.cam.yaw = wrapAngle(this.e0.yaw + wrapAngle(this.yaw - this.e0.yaw) * ease(this.entry)); this.cam.shot(null, { blend: seconds }); this.frame.leave(this.serial); }
    this.on = false;
  }
}
