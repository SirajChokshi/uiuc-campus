import type { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { knockLeft } from '../../player/move-copsteer/free.ts';
import type { Vehicle } from '../api.ts';
import { clamp, gapBetween, live, type Body } from './core.ts';
import { clearShare, dyingPace, Slowing } from './hard-td-pit/disabled.ts';
import { axles, drive, massOf, plant, pose, ramp, rig, room, steerOf, toward, upright, wrap, yawOf } from './pit-body.ts';

export interface Plan {
  dir: number;
  angle: number;
  rate: number;
  span: number;
  rest: number;
  shove: number; carry: number;
}

export function planSpin(t: Body, side: number, q: number, grip: number, ease: number, final: boolean): Plan {
  const sp = t.speed, heavy = clamp(Math.sqrt(massOf(t.v) / 1600), 0.85, 2.2), g = Math.min(1, grip);
  let angle = (1.3 + 0.55 * q + 0.35 * ramp(sp, 12, 30)) * (0.45 + 0.55 * ramp(g, 0.35, 0.9)) * clamp(ease, 0.4, 1.2);
  if (final && g > 0.6) angle = clamp(angle + 0.3, 1.8, 2.5);
  const rate = ((2.5 + 0.8 * q + 0.4 * ramp(sp, 10, 30)) / heavy) * (0.7 + 0.3 * g);
  const span = clamp(Math.max((angle / rate) * 1.5, 1.3 + sp * 0.035), 1.4, 2.6);
  return { dir: -side, angle, rate, span, rest: final ? 0 : 1.2, shove: ((1.2 + 1.0 * q) * g) / heavy, carry: 1.0 * g };
}

export function planSlide(t: Body, side: number, q: number, grip: number, ease: number): Plan {
  const k = clamp(ease, 0.2, 1.2), heavy = clamp(Math.sqrt(massOf(t.v) / 1600), 0.9, 1.8);
  const angle = clamp(((0.5 + 0.65 * k) * (0.8 + 0.3 * q) * Math.min(1, grip + 0.2)) / heavy, 0.3, 1.0);
  return { dir: -side, angle, rate: angle / 0.4, span: 1.0, rest: t.speed * (0.8 - 0.15 * k), shove: 0.8 * k, carry: 0 };
}

const A = {} as Body, T = {} as Body;

export class Spin {
  t = 0;
  turned = 0;
  done = false;
  blocked = false;
  private dying: Slowing | null = null;
  readonly ctx: Ctx; readonly v: Vehicle; readonly by: Vehicle; readonly plan: Plan; readonly mine: boolean;
  readonly fx: number; readonly fz: number;
  private vx: number; private vz: number; private w = 0;
  private yaw: number; private line: number;
  private drag: number; private look = 0; private calm = 0;
  private pivot: number;
  private angle: number;
  private ax = 0; private az = 0; private aw = 0; private kept = false; private floor: number;
  private px = 0; private pz = 0; private pw = 0;
  private caught = 0; private lx = 0; private lz = 0;
  private verge = 6; private ox: number; private oz: number;
  private ex = 0; private ez = 0;

  constructor(ctx: Ctx, t: Body, a: Body, plan: Plan) {
    this.ctx = ctx; this.v = t.v; this.by = a.v; this.plan = plan; this.mine = t.v.driver === 'player';
    this.angle = plan.angle;
    const sp = Math.max(t.speed, 0.1);
    this.fx = t.vx / sp; this.fz = t.vz / sp;
    this.yaw = yawOf(t.fx, t.fz); this.line = yawOf(this.fx, this.fz);
    const rx = -this.fz * plan.dir, rz = this.fx * plan.dir;
    let shove = plan.shove;
    const ahead = room(ctx, this.v, t.x, t.z, this.fx, this.fz, 40, this.by);
    const beside = room(ctx, this.v, t.x, t.z, rx, rz, 8, this.by);
    shove *= ramp(beside - t.hw, 1, 5);
    const road = ctx.geo?.nearestRoad?.(t.x, t.z, 12);
    if (road && Math.abs(road.dx * this.fx + road.dz * this.fz) > 0.8) {
      const edge = road.road.width / 2 - ((t.x - road.x) * rx + (t.z - road.z) * rz);
      this.verge = Math.max(0.5, edge - t.hl * 0.6);
      shove *= 0.3 + 0.7 * ramp(this.verge, 0.5, 4);
    }
    this.ox = t.x; this.oz = t.z;
    if (this.mine) {
      const d = 0.5 * plan.dir, c = Math.cos(d), s = Math.sin(d);
      const free = room(ctx, this.v, t.x, t.z, this.fx * c + this.fz * s, this.fz * c - this.fx * s, 30, this.by);
      this.angle *= 0.35 + 0.65 * ramp(Math.min(free, ahead), 8, 24);
    }
    this.vx = t.vx + rx * shove + this.fx * plan.carry; this.vz = t.vz + rz * shove + this.fz * plan.carry;
    const now = Math.hypot(this.vx, this.vz);
    this.drag = Math.max(0, now - plan.rest) / (this.mine ? 0.5 : plan.span * 0.85);
    if (!this.mine) this.drag = Math.max(this.drag, Math.min(22, (now * now) / (2 * Math.max(4, ahead - t.hl - 1))));
    this.pivot = axles(this.v).front * (0.45 + 0.35 * ramp(this.verge, 0.5, 4));
    this.w = plan.dir * plan.rate * 0.45;
    this.floor = a.speed * 0.7;
    const rb = live(this.v);
    if (rb) { this.px = this.vx; this.pz = this.vz; this.pw = this.w; drive(this.v, rb, this.vx, this.vz, this.w); }
    const r = rig(this.v);
    if (r.rollV !== undefined) r.rollV += plan.dir * 0.5;
  }

  disable() {
    const rb = live(this.v);
    if (this.mine && rb && !this.done) this.dying ??= new Slowing(this.ctx.physics, rb);
  }

  step(dt: number) {
    this.advance(dt);
    if (this.done) this.dying?.stop();
  }

  private advance(dt: number) {
    if (this.done) return;
    const rb = live(this.v);
    if (!rb || (this.mine ? this.v.driver !== 'player' : this.v.driver === 'player')) { this.done = true; return; }
    this.t += dt;
    pose(this.v, T);
    if (this.t > dt && Math.hypot(T.x - this.lx, T.z - this.lz) > 4) { this.done = true; return; }
    this.lx = T.x; this.lz = T.z;
    const yaw = yawOf(T.fx, T.fz);
    this.turned += wrap(yaw - this.yaw) * this.plan.dir; this.yaw = yaw;
    const c = rig(this.v).chassis;
    if (upright(rb) < 0.6) { this.done = true; return; }
    const a = live(this.by) || this.by.body?.isValid() ? pose(this.by, A) : null;
    const g = a ? gapBetween(a, T) : null, near = !!g && g.gap < 0.5;
    if (this.mine) this.slide(rb, dt, T.vx, T.vz, near);
    else this.spin(rb, dt, near, c?.grounded ?? 4);
    if (a && g && !this.done) this.part(rb, a, g, dt);
    this.seen = false;
    plant(this.v, rb, T, dt);
    if (c) {
      const side = Math.abs(this.vz * T.fx - this.vx * T.fz) + Math.abs(this.w) * 1.4;
      c.slip = Math.max(c.slip, side);
      if (!this.mine) c.steer = toward(c.steer, -this.plan.dir * 0.45 * (1 - ramp(this.t, 0.5, 1.2)), dt * 3);
    }
  }

  private sx = 0; private sz = 0; private sw = 0; private bx = 0; private bz = 0; private bw = 0; private seen = false;
  sense() {
    const rb = live(this.v);
    if (!rb) return;
    const l = rb.linvel(); this.sx = l.x; this.sz = l.z; this.sw = rb.angvel().y; this.seen = true;
    this.dying?.leave();
    const ab = live(this.by);
    if (ab) { const m = ab.linvel(); this.bx = m.x; this.bz = m.z; this.bw = ab.angvel().y; }
  }

  private spin(rb: RAPIER.RigidBody, dt: number, near: boolean, wheels: number) {
    const P = this.plan, dx = this.sx - this.px, dz = this.sz - this.pz, jolt = Math.hypot(dx, dz);
    if (this.seen && jolt > 0.4) {
      if (!near) {
        this.vx = this.sx; this.vz = this.sz;
        if (jolt > 2.5) { this.blocked = true; this.w = this.sw * 0.6; this.angle = Math.min(this.angle, this.turned + 0.5); }
      } else { this.vx += dx * 0.3; this.vz += dz * 0.3; }
    }
    if ((this.look -= dt) <= 0) {
      this.look = 0.15;
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > 3) {
        const free = room(this.ctx, this.v, T.x, T.z, this.vx / sp, this.vz / sp, (sp * sp) / 16 + 4, this.by) - T.hl;
        this.drag = Math.max(this.drag, Math.min(20, (sp * sp) / (2 * Math.max(2, free))));
      }
    }
    let sp = Math.hypot(this.vx, this.vz);
    const left = this.angle - this.turned, remain = Math.max(0.3, (sp - P.rest) / Math.max(this.drag, 4));
    const pace = clamp(Math.max((left / remain) * 1.7, left * 2.2), 0, P.rate);
    const want = left > 0.01 ? P.dir * Math.max(pace, Math.min(0.3, left * 4)) : 0;
    this.w = toward(this.w, want, (Math.abs(want) > Math.abs(this.w) ? 14 : 8) * dt);

    if (sp > 0.01 && (wheels > 0 || this.t < 0.2)) {
      const bite = 0.5 + 0.65 * Math.abs(Math.sin(Math.min(this.turned, 1.57)));
      const next = Math.max(Math.min(sp, P.rest * 0.5), sp - this.drag * bite * dt);
      this.vx *= next / sp; this.vz *= next / sp; sp = next;
      const bend = P.dir * 0.25 * (1 - ramp(this.turned, 0.2, 0.9)) * dt, cs = Math.cos(bend), sn = Math.sin(bend), x = this.vx;
      this.vx = x * cs + this.vz * sn; this.vz = this.vz * cs - x * sn;
      const side = this.vz * this.fx - this.vx * this.fz, gone = ((T.z - this.oz) * this.fx - (T.x - this.ox) * this.fz) * P.dir;
      const lim = (side * P.dir > 0 && gone > this.verge ? 9 : 3) * dt, cut = clamp(side, -lim, lim) * ramp(this.t, 0.2, 0.6);
      this.vx += this.fz * cut; this.vz -= this.fx * cut;
    }
    const arm = this.pivot * (1 - ramp(this.turned, 0.3, 1.2)) * this.w, fade = Math.exp(-dt * 6);
    this.ex *= fade; this.ez *= fade;
    this.px = this.vx - T.fz * arm + this.ex; this.pz = this.vz + T.fx * arm + this.ez; this.pw = this.w;
    drive(this.v, rb, this.px, this.pz, this.w);
    this.calm = Math.abs(this.w) < 0.5 && sp < P.rest + 1.5 ? this.calm + dt : 0;
    if ((this.calm > 0.25 && this.t > 0.8) || this.t > P.span + 1.2) this.done = true;
  }

  private slide(rb: RAPIER.RigidBody, dt: number, cx: number, cz: number, near: boolean) {
    const P = this.plan, steer = (steerOf(this.v) ?? 0) * -P.dir;
    if (steer > 0.2) this.caught = Math.min(1, this.caught + dt * 8);
    const dx = this.sx - this.px, dz = this.sz - this.pz;
    if (this.seen && Math.hypot(dx, dz) > 3 && !near) { this.done = true; return; }
    const out = 0.55, goal = this.angle * (1 - 0.6 * this.caught);
    let sp = Math.hypot(this.vx, this.vz);
    const fade = Math.exp(-dt * 6), taken = this.dying?.take() ?? 0;
    this.ex *= fade; this.ez *= fade;
    if (this.t < out) {
      const want = P.dir * clamp((goal - this.turned) * 6, -1.8, P.rate);
      this.w = toward(this.w, want, 30 * dt);
      const next = Math.max(Math.min(sp, P.rest), sp - this.drag * dt);
      sp = this.dying ? dyingPace(sp, sp - next, taken) : next;
      const head = yawOf(this.vx, this.vz), turn = wrap(this.yaw - head) * Math.min(1, dt * 1.3);
      const h = head + turn;
      this.vx = -Math.sin(h) * sp; this.vz = -Math.cos(h) * sp;
      this.px = this.vx + this.ex; this.pz = this.vz + this.ez; this.pw = this.w;
      drive(this.v, rb, this.px, this.pz, this.w);
      return;
    }
    const k = this.dying ? 1 - ramp(this.t, out + 0.25, P.span + 0.4) : knockLeft(this.t - out);
    if (k <= 0 || rig(this.v).ctl?.handbrake) { this.done = true; return; }
    const own = rb.angvel().y, ask = steerOf(this.v) ?? 0;
    const back = this.dying ? clamp(wrap(this.line - this.yaw) * 4, -2.4, 2.4) + ask * 0.8 : own;
    const w = own + (back - own) * k;
    const cs = Math.hypot(cx, cz) || 1, pace = this.dying ? dyingPace(sp, 0, taken) : Math.max(0, sp + clamp(cs - Math.hypot(this.sx, this.sz), -15 * dt, 10 * dt));
    const head = yawOf(this.vx, this.vz), h = head + wrap(this.yaw - head) * Math.min(1, dt * 5);
    let mx = -Math.sin(h) * pace, mz = -Math.cos(h) * pace;
    this.vx = mx; this.vz = mz; this.w = w;
    mx += this.ex; mz += this.ez;
    mx = cx + (mx - cx) * k; mz = cz + (mz - cz) * k;
    this.px = mx; this.pz = mz; this.pw = w;
    drive(this.v, rb, mx, mz, w);
  }

  private part(rb: RAPIER.RigidBody, a: Body, g: { gap: number; nx: number; nz: number }, dt: number) {
    const ab = live(this.by);
    let ax = a.vx, az = a.vz, aw = ab ? ab.angvel().y : 0, touched = false;
    const early = this.t < 1.3;
    if (ab && this.kept && this.seen && !this.mine && early && g.gap < 0.6) {
      const ex = this.bx - this.ax, ez = this.bz - this.az, e = Math.hypot(ex, ez);
      if (e > 0.2 && e < 15) { ax += ex * -0.8; az += ez * -0.8; touched = true; }
      if (Math.abs(this.bw - this.aw) > 0.15) { aw = this.aw; touched = true; }
    }
    if (ab && !this.mine && this.t < 0.7) {
      const fade = 1 - ramp(this.t, 0.35, 0.7), ask = steerOf(this.by) ?? 0;
      const off = wrap(this.line - yawOf(a.fx, a.fz));
      const into = ask * this.plan.dir < -0.2 || Math.abs(ask) < 0.2;
      if (into && Math.abs(off) < 0.9) { aw += (clamp(off * 5, -1.8, 1.8) - aw) * fade; touched = true; }
      const sp = Math.hypot(ax, az);
      if (sp > 2) {
        const next = Math.max(Math.min(sp, this.floor), sp - 3.5 * fade * dt);
        const h = yawOf(ax, az), nh = into ? h + clamp(wrap(this.line - h), -1, 1) * Math.min(1, dt * 5) * fade : h;
        ax = -Math.sin(nh) * next; az = -Math.cos(nh) * next; touched = true;
      }
    }
    if (g.gap < 0.6 && (early || this.mine)) {
      const mx = (a.x + T.x) / 2 - T.x, mz = (a.z + T.z) / 2 - T.z;
      const tx = this.px + this.pw * mz, tz = this.pz - this.pw * mx;
      const closing = (ax - tx) * g.nx + (az - tz) * g.nz, need = closing + Math.max(0, 0.25 - g.gap) * 6;
      if (need > 0 && g.gap < 0.3 + Math.max(0, closing) * dt * 2) {
        const share = !ab ? 0 : this.mine ? 0.6 : 0.25, give = Math.min(need, 14);
        const gx = g.nx * give * (1 - share), gz = g.nz * give * (1 - share);
        if (this.dying) {
          const f = clearShare(this.ex, this.ez, gx, gz);
          this.ex += gx * f; this.ez += gz * f; this.px += gx * (f - 1); this.pz += gz * (f - 1);
        } else if (this.mine) { this.vx += gx; this.vz += gz; }
        else {
          this.ex += gx; this.ez += gz;
          const rx = -this.fz, rz = this.fx, way = (T.x - a.x) * rx + (T.z - a.z) * rz >= 0 ? 1 : -1, out = Math.min(give, 6) * 0.3 * way;
          this.ex += rx * out; this.ez += rz * out; this.px += rx * out; this.pz += rz * out;
        }
        this.px += gx; this.pz += gz;
        drive(this.v, rb, this.px, this.pz, this.pw);
        if (share) {
          let cut = give * share;
          if (!this.mine) cut = Math.min(cut, Math.max(0, Math.hypot(ax, az) - this.floor * 0.8) + 0.5);
          ax -= g.nx * cut; az -= g.nz * cut; touched = true;
        }
      }
    }
    if (ab && touched) drive(this.by, ab, ax, az, aw);
    this.ax = ax; this.az = az; this.aw = aw; this.kept = !!ab;
  }
}
