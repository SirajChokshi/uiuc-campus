import { wrapAngle } from '../../../../core/geo.ts';
import { haltBrake, reachPast } from '../../nrace/runout.ts';
import { approach, clamp, fade, type Spot, type Track } from './track.ts';
import { Bypass } from '../../nrace/bypass.ts';
import type { Getaway } from '../../play-speed/getaway.ts';

export interface Ride {
  readonly position: { x: number; y: number; z: number };
  readonly yaw: number;
  readonly speed: number;
  readonly size: { x: number; y: number; z: number };
  readonly kinematic?: boolean;
  readonly topSpeed?: number;
  control(throttle: number, steer: number, brake: number): void;
  place(x: number, y: number, z: number, yaw: number, speed: number): void;
  setKinematic(on: boolean): void;
}

export interface Body {
  s: number; o: number;
  v: number; vo: number;
  halfW: number; halfL: number;
  player?: boolean;
  owner?: unknown;
  tag?: object;
}

export interface Field {
  bodies: readonly Body[];
  px: number; pz: number;
  ground(x: number, z: number, y: number): number;
  clear?(x: number, y: number, z: number, yaw: number, self: Ride): boolean;
  feel?(self: Ride, len: number): number;
  push?(self: Ride, dv: number): void;
  near: number;
}

const tmp: Spot = { x: 0, z: 0, dx: 0, dz: -1 };

export class Driver {
  readonly ride: Ride;
  readonly t: Track;
  profile: Float32Array;
  s: number;
  o: number;
  v = 0;
  vo = 0;
  want: number;
  pace = 1;
  lane = 0;
  wander = 0;
  halfW: number; halfL: number;
  rails = false;
  rescue = 0;
  recoveries = 0;
  accel: number;
  extra = 0;
  quick: Float32Array | null = null;
  quickAccel = 0;
  mix = 0;
  fair = false;
  queued = false;
  private round = new Bypass();
  getaway: Getaway | null = null;
  done = false;
  runout = 0;

  private pr = { s: 0, o: 0, d: 0 };
  private think = 0;
  private hold = 0;
  private steer = 0;
  private gain = 1;
  private asked = 0;
  private lastYaw: number;
  private yawRate = 0;
  private slow = 0;
  private reverse = 0;
  private tries = 0;
  private mark: number;
  private markT = 0;
  private lost = 0;
  private wall = Infinity;
  private feelT = 0;
  private launch = 2;
  private was = 0; private gave = 0; private boost = 0; private engine = 1; private held = 0;
  private astray = 0;
  private freed = -1e9; private again = false;
  private aim = 0;
  private cruise = 0;
  private free = false;
  private bx = 0; private bz = 0; private byaw = 0;

  constructor(ride: Ride, t: Track, profile: Float32Array, s: number, o: number) {
    this.ride = ride; this.t = t; this.profile = profile; this.accel = t.ch.accel * 0.75;
    this.s = this.mark = s; this.o = this.want = this.aim = o; this.lane = clamp((o - t.line[t.i(s)]) * 1.4, -2.6, 2.6);
    this.lastYaw = ride.yaw;
    this.halfW = clamp(ride.size.x / 2, t.ch.halfW * 0.7, t.ch.halfW * 1.4);
    this.halfL = clamp(ride.size.z / 2, t.ch.halfL * 0.7, t.ch.halfL * 1.5);
    this.rails = !!ride.kinematic;
    this.hold = 1.5;
  }

  body(b: Body): Body { b.s = this.s; b.o = this.o; b.v = this.v; b.vo = this.vo; b.halfW = this.halfW; b.halfL = this.halfL; b.owner = this; return b; }

  private power() {
    const pull = this.getaway?.pull ?? 0;
    return pull > 0 ? Math.max(pull, this.own()) : this.own();
  }
  private own() {
    if (this.quick) return (this.accel + (this.quickAccel - this.accel) * this.mix) * fade(this.t.ch, this.v);
    return this.accel * fade(this.t.ch, this.v) * (1 + clamp((this.pace - 1) * (this.pace > 1 ? 4 : 2), -0.3, 1)); }

  park() { if (!this.rails) this.ride.control(0, 0, 1); }

  private target() {
    const { t, quick } = this, i = t.i(this.s), j = t.i(this.s + Math.max(0, this.v) * (quick ? 0.15 : 0.35));
    let v = Math.min(this.profile[i], this.profile[j]);
    if (quick) v += (Math.min(quick[i], quick[j]) - v) * this.mix;
    const fast = clamp((v - (t.ch.bike ? 4 : 10)) / (t.ch.bike ? 3 : 12), 0.35, 1);
    v *= 1 + (this.pace - 1) * fast;
    if (this.done) return this.s < t.length + this.runout ? Math.min(v, t.ch.bike ? 7 : 16) : 0;
    return v;
  }

  update(dt: number, f: Field) {
    if (dt <= 0) return;
    const r = this.ride;
    this.launch -= dt;
    const far = Math.hypot(r.position.x - f.px, r.position.z - f.pz);
    if (this.rescue > 0) {
      this.rescue -= dt;
      if (this.rescue <= 0 && far >= f.near) { this.rescue = 0; this.free = false; }
      else if (this.rescue <= 0) {
        if (far < (this.t.ch.bike ? 5 : 12) || (f.clear && !f.clear(r.position.x, r.position.y, r.position.z, r.yaw, r))) this.rescue = 0.4;
        else this.toPhysics(f);
      }
    } else if (!this.rails && far > f.near + 50) this.toRails();
    else if (this.rails && far < f.near) {
      if (far > (this.t.ch.bike ? 12 : 25) && (!f.clear || f.clear(r.position.x, r.position.y, r.position.z, r.yaw, r))) this.toPhysics(f);
    }

    if (!this.rails) this.sense(dt);
    let goal = this.target();
    if (this.getaway && !this.done) goal = this.getaway.pace(this, f, goal, this.own(), dt);
    this.cruise = goal;
    if (this.rails) this.aim = this.o;
    if ((this.think -= dt) <= 0) { this.think = 0.15; this.choose(f, 0.15); }
    goal = Math.min(goal, this.limit(f));
    this.queued = goal < this.cruise - 1;
    if (this.s > this.t.length + 60) goal = 0;
    if (!this.rails && !this.done) {
      const was = this.round.on;
      if (this.round.drive(this, f, dt, this.cruise)) { this.reverse = this.slow = this.markT = this.tries = 0; this.mark = this.s; this.aim = this.o; this.was = this.v; this.held = this.boost = 0; return; }
      if (was) this.want = this.aim = this.o;
    }
    if (this.rails) this.glide(dt, goal, f); else this.drive(dt, goal, f);
  }

  private sense(dt: number) {
    const r = this.ride, p = this.t.project(r.position.x, r.position.z, this.s, 20, reachPast(this.t, this.s), this.pr);
    const o = p.o;
    this.vo += (clamp((o - this.o) / dt, -6, 6) - this.vo) * Math.min(1, dt * 5);
    this.s = p.s; this.o = o; this.v = r.speed;
    const w = wrapAngle(r.yaw - this.lastYaw) / dt;
    this.yawRate += (w - this.yawRate) * Math.min(1, dt * 12);
    this.lastYaw = r.yaw;
  }

  private choose(f: Field, dt: number) {
    const { t } = this, ch = t.ch, reach = ch.bike ? 14 : 30 + this.v * 1.6;
    const look = Math.min(reach * 0.5, ch.bike ? 6 : 8 + this.v * 0.6);
    let lo = -Infinity, hi = Infinity;
    for (let d = 0; d <= look; d += 4) { const i = t.i(this.s + d); lo = Math.max(lo, t.lo[i]); hi = Math.min(hi, t.hi[i]); }
    const i0 = t.i(this.s + look * 0.6);
    if (lo > hi) { lo = t.lo[i0]; hi = t.hi[i0]; }
    let pref = clamp(t.line[i0] + this.lane * 0.7 + (this.wander ? Math.sin(this.s / (ch.bike ? 14 : 45)) * (hi - lo) * 0.25 * this.wander : 0), lo, hi);
    if (this.fair) for (const q of f.bodies) {
      const sep = (q.halfW + this.halfW) * 1.5;
      if (!q.player || q.s < this.s - (ch.bike ? 25 : 70) || q.s > this.s + 15 || hi - lo < q.halfW + this.halfW + 0.8) continue;
      const left = q.o - this.o > 0.5 || (Math.abs(q.o - this.o) <= 0.5 && q.o - lo > hi - q.o);
      const side = clamp(q.o + (left ? -sep : sep), lo, hi);
      pref = Math.abs(side - q.o) < sep * 0.8 ? clamp(q.o + (left ? sep : -sep), lo, hi) : side;
    }
    const [a0, b0] = this.sideRange(f);
    this.hold -= dt;
    if (this.launch > 0) { this.want = clamp(this.want, lo, hi); return; }
    let best = clamp(this.want, lo, hi);
    if (!(this.hold > 0 && this.room(f, best, reach) >= reach * 0.9) && !(a0 > b0)) {
      let score = -Infinity;
      const cur = best, step = Math.max(0.25, (hi - lo) / 12);
      for (let c = -2; lo + c * step <= hi + 1e-3; c++) {
        const o = c === -2 ? pref : c === -1 ? cur : lo + c * step;
        let q = this.room(f, o, reach) - Math.abs(o - cur) * 1.5 - Math.abs(o - pref) * 0.6;
        if ((o < a0 - 0.05 && o < this.o) || (o > b0 + 0.05 && o > this.o)) continue;
        if (this.wall < 12 && Math.abs(o - this.o) < 1) q -= 10;
        if (q > score) { score = q; best = o; }
      }
      if (Math.abs(best - this.want) > 0.5) this.hold = 1;
    }
    if (a0 > b0) best = (a0 + b0) / 2;
    else best = clamp(best, Math.min(a0, Math.max(hi, this.o) + 0.4), Math.max(b0, Math.min(lo, this.o) - 0.4));
    this.want = best;
  }

  private span: [number, number] = [0, 0];
  private sideRange(f: Field) {
    let a = -Infinity, b = Infinity;
    const gap = this.t.ch.bike ? 0.45 : 0.7;
    for (const q of f.bodies) {
      if (q.owner === this) continue;
      const ds = q.s - this.s, len = q.halfL + this.halfL;
      const closing = Math.max(0, q.v - this.v);
      if (ds > len + 1 || ds < -(len + 1.5 + Math.min(closing * (q.player ? 2 : 1), q.player ? 35 : 15))) continue;
      if (Math.abs(q.o - this.o) > 8) continue;
      const w = q.halfW + this.halfW + gap;
      if (Math.abs(q.o - this.o) < w * 0.75 && Math.abs(ds) > len * 0.8) {
        if (!(q.player && ds < 0 && ds > -(len + 4 + closing * 1.2) && closing > 2.5)) continue;
        const i = this.t.i(this.s), goLeft = q.o - this.t.lo[i] > this.t.hi[i] - q.o;
        if (goLeft) b = Math.min(b, q.o - w); else a = Math.max(a, q.o + w);
        continue;
      }
      if (q.o < this.o) a = Math.max(a, q.o + w); else b = Math.min(b, q.o - w);
    }
    this.span[0] = a; this.span[1] = b;
    return this.span;
  }

  private room(f: Field, o: number, reach: number) {
    let free = reach;
    for (const q of f.bodies) {
      if (q.owner === this) continue;
      const ds = q.s - this.s;
      if (ds <= 0 || ds > free + 10) continue;
      const tau = clamp(ds / Math.max(4, this.v), 0, 1.2);
      const w = q.halfW + this.halfW + (this.t.ch.bike ? 0.35 : 0.6);
      if (Math.abs(q.o + q.vo * tau * 0.5 - o) > w && Math.abs(q.o - o) > w) continue;
      const slower = Math.max(this.cruise, this.v) - q.v;
      if (slower < 1.5 && q.owner && ds > 10) continue;
      const cost = ds - q.halfL - this.halfL + Math.max(0, 6 - slower) * (this.t.ch.bike ? 1.5 : 4);
      if (cost < free) free = Math.max(0, cost);
    }
    return free;
  }

  private limit(f: Field) {
    let cap = Infinity;
    const b = this.t.ch.brake * 0.55, keep = this.t.ch.bike ? 1 : 2.5;
    if (this.ghosting) return cap;
    for (const q of f.bodies) {
      if (q.owner === this) continue;
      const ds = q.s - this.s;
      if (ds <= 0 || ds > 80) continue;
      if (q.owner instanceof Driver && q.owner.done && !this.done && this.t.length - this.s < 40) continue;
      const len = q.halfL + this.halfL, gap = ds - len - keep;
      const w = q.halfW + this.halfW + 0.15;
      const near = Math.max(0, ds - len), mix = clamp(near / (10 + this.v * 0.7), 0, 1);
      const mine = this.o + (this.want - this.o) * mix;
      const inside = Math.abs(q.o - mine) < w || (Math.abs(q.o - this.o) < w && gap < 6);
      if (!inside) continue;
      const lead = Math.max(0, q.v);
      if ((this.launch > 0 || this.getaway?.on) && q.owner instanceof Driver && gap > (this.getaway?.on ? 0.3 : 1) && q.owner.cruise > 3 && q.v > this.v - 3) continue;
      let c = Math.sqrt(lead * lead + 2 * b * Math.max(0, gap));
      if (gap < 0) c = Math.max(0, lead + gap);
      if (ds < len && Math.abs(q.o - this.o) > w * 0.8) c = Math.max(c, lead);
      cap = Math.min(cap, c);
    }
    return cap;
  }

  private drive(dt: number, goal: number, f: Field) {
    const { ride: r, t } = this, ch = t.ch, v = this.v;

    if ((this.feelT -= dt) <= 0 && f.feel) {
      this.feelT = 0.2;
      this.wall = v > 2 && goal > 2 ? f.feel(r, this.halfL + Math.min(ch.bike ? 5 : 12, 4 + v * 0.5)) - this.halfL : Infinity;
    }

    const wants = this.target() > 2 && this.s < t.length;
    this.slow = wants && goal > 2 && Math.abs(v) < 1.2 ? this.slow + dt : 0;
    this.markT += dt;
    if (this.markT > 4) {
      if (wants && this.s - this.mark < (ch.bike ? 3 : 6) && this.reverse <= 0) { if (this.unstuck(f, goal < 2)) return; }
      else this.tries = 0;
      this.mark = this.s; this.markT = 0;
    }
    this.lost = !this.done && this.s < t.length && this.pr.d > (ch.bike ? 8 : 16) ? this.lost + dt : 0;
    if (this.lost > 1.5) { this.respawn(f); return; }
    this.astray = wants && Math.abs(wrapAngle(r.yaw - t.yaw(this.s))) > 1.9 ? this.astray + dt : 0;
    if (this.astray > 1.5) { this.astray = 0; this.respawn(f); return; }
    if (this.slow > 1.3 && this.reverse <= 0) { if (this.unstuck(f, false)) return; }
    if (this.reverse > 0) {
      this.reverse -= dt;
      const i = t.i(this.s + 6), err = wrapAngle(Math.atan2(-t.dx[i], -t.dz[i]) - r.yaw);
      const turn = Math.abs(err) > 0.15 ? -Math.sign(err) : this.o > this.want ? -1 : 1;
      r.control(-0.8, this.reverse > 0.2 ? turn : 0, 0);
      this.slow = 0;
      return;
    }

    const here = t.i(this.s + 4 + v * 0.5);
    const bend = Math.abs(t.k[here]);
    let L = ch.bike ? 2.5 + v * 0.55 : 4.5 + Math.max(0, v) * 0.55;
    L = clamp(Math.min(L, 0.9 / Math.max(bend, 0.02) + 3), ch.bike ? 2.5 : 5, 36);
    this.aim = approach(this.aim, this.want, dt * (ch.bike ? 2 : 3.2));
    const j = t.i(this.s + L);
    const aim = t.at(this.s + L, clamp(this.aim, t.lo[j] - 0.6, t.hi[j] + 0.6), tmp);
    const ex = aim.x - r.position.x, ez = aim.z - r.position.z, dist = Math.max(1, Math.hypot(ex, ez));
    const err = wrapAngle(Math.atan2(-ex, -ez) - r.yaw);
    let curv = (2 * Math.sin(err)) / dist;
    if (Math.abs(err) > 1.4) curv = Math.sign(err) * 0.3;
    const sp = Math.max(0, v);

    if (sp > 5 && Math.abs(err) < 0.5) {
      const got = this.yawRate / sp;
      if (Math.abs(this.asked) > 0.01 && Math.sign(got) === Math.sign(this.asked) && Math.abs(this.steer) < 0.95 && Math.abs(this.steer) > 0.08)
        this.gain = clamp(this.gain + clamp(1 - got / this.asked, -1, 1) * dt * 0.8, 0.5, 2.2);
    }
    this.asked += (curv - this.asked) * Math.min(1, dt * 6);
    const lead = curv + clamp((curv * sp - this.yawRate) * 0.12, -0.4, 0.4) / Math.max(sp, 4);
    const angle = Math.atan(lead * ch.wheelbase);
    const lock = Math.min(ch.steer, Math.atan((ch.wheelbase * ch.grip * 1.15) / Math.max(1, sp * sp)) + 0.02);
    this.steer = approach(this.steer, clamp((angle / lock) * this.gain, -1, 1), dt * (sp > 20 ? 4 : 7));

    let want = goal;
    if (Math.abs(err) > 0.3) want = Math.min(want, Math.max(ch.bike ? 2.5 : 6, (1 - Math.abs(err) * 0.9) * 40 + 4));
    if (Math.abs(err) > 0.6) want = Math.min(want, ch.bike ? 3 : 7);
    if (this.wall < 4 + v * 0.4) want = Math.min(want, Math.max(5, this.wall * 1.2));

    const dv = want - v;
    let thr = 0, brk = 0;
    if (this.extra > 0) [thr, brk] = this.govern(dt, v, want, err, f);
    else if (dv > 0) thr = this.launch > 0 ? 1 : clamp(dv * 0.5 + 0.15 + sp / 80, 0, 1);
    else if (want < 0.5) brk = 1;
    else if (dv < -0.6) brk = clamp((-dv - 0.3) * 0.3 + 0.1, 0, 1);
    else thr = clamp(0.2 + dv * 0.4 + sp / 100, 0, 1);
    if (this.done && want === 0) { thr = 0; brk = haltBrake(v, ch.bike); }
    if (v < -0.5 && want > 0.5) { thr = 1; brk = 0; }
    r.control(thr, Math.abs(v) < 0.3 && brk ? 0 : this.steer, brk);
  }

  private pedals: [number, number] = [0, 0];
  private govern(dt: number, v: number, want: number, err: number, f: Field) {
    const ch = this.t.ch, top = this.ride.topSpeed ?? (ch.bike ? 10 : 65), out = this.pedals;
    const full = ch.accel * (1 - Math.min(1, (v / top) ** 2));
    const got = (v - this.was) / dt - this.boost;
    if (this.held > 0.3 && this.gave > 1 && Math.abs(got - this.gave) < 6) this.engine = clamp(this.engine + clamp(got / this.gave - 1, -1, 1) * dt * 1.5, 0.5, 1.8);
    this.was = v;
    const dv = want - v, have = full * this.engine;
    let thr = 0, brk = 0;
    this.boost = this.gave = 0;
    if (dv > -0.25 && want > 0.5 && v > -0.5) {
      const need = Math.max(0, Math.min(this.power(), dv * 3));
      thr = have > 0.05 ? clamp(need / have, 0.03, 1) : 1;
      this.gave = thr * have;
      if (f.push && v > 1 && Math.abs(err) < 0.3) {
        this.boost = clamp(need - this.gave, 0, this.extra);
        if (this.boost > 0) f.push(this.ride, this.boost * dt);
      }
      if (v <= 1) thr = Math.max(thr, 0.8);
    } else if (want <= 0.5) brk = 1;
    else if (dv < -0.5) brk = clamp((-dv - 0.2) * 0.3 + 0.1, 0, 1);
    this.held = this.gave > 0 ? this.held + dt : 0;
    out[0] = thr; out[1] = brk;
    return out;
  }

  private unstuck(f: Field, queued: boolean) {
    this.slow = 0;
    this.tries++;
    const r = this.ride;
    const bike = this.t.ch.bike, again = Math.abs(this.s - this.freed) < (bike ? 25 : 45);
    const room = !f.bodies.some((q) => q.owner !== this && q.s < this.s && this.s - q.s < q.halfL + this.halfL + 4 && Math.abs(q.o - this.o) < 2.5);
    if (!queued && !again && this.tries === 1 && room && Math.abs(r.speed) < 1.5) { this.reverse = bike ? 0.8 : 1.1; return false; }
    if (queued && this.tries === 1) {
      const front = f.bodies.find((q) => q.owner !== this && q.s > this.s && q.s - this.s < 15);
      if (front && (front.player || front.owner)) return false;
    }
    const behindPlayer = f.bodies.some((q) => q.player && q.s > this.s - 2 && q.s - this.s < 15);
    this.recoveries++;
    if (!behindPlayer || this.tries > 3) {
      if (behindPlayer) this.respawn(f);
      else {
        this.toRails();
        this.again = again; this.rescue = again ? 6 : 2.5; this.free = true; this.freed = this.s;
      }
      this.tries = 0;
      return true;
    }
    return false;
  }

  respawn(f: Field) {
    const { t } = this;
    let s = Math.max(this.s - (t.ch.bike ? 2 : 6), 0), o = t.line[t.i(s)];
    const u = t.ch.bike ? 0.45 : 1;
    search: for (let k = 0; k < 12; k++) {
      const c = k < 7 ? this.s - (4 + k * 6) * u : this.s + (8 + (k - 7) * 8) * u;
      for (const d of [0, -1, 1]) {
        const i = t.i(c), q = d === 0 ? t.line[i] : d < 0 ? t.lo[i] : t.hi[i];
        if (f.bodies.some((b) => b.owner !== this && Math.abs(b.s - c) < b.halfL + this.halfL + (b.player ? 14 : 4) * u && Math.abs(b.o - q) < b.halfW + this.halfW + 0.6)) continue;
        const p = t.at(c, q, tmp);
        if (Math.hypot(p.x - f.px, p.z - f.pz) < 10 * u) continue;
        s = c; o = q; break search;
      }
    }
    this.recoveries++;
    this.toRails();
    this.bx = this.bz = this.byaw = 0;
    const p = t.at(s, o, tmp), y = f.ground(p.x, p.z, this.ride.position.y);
    this.ride.place(p.x, y, p.z, t.yaw(s), 0);
    this.s = this.mark = s; this.o = this.want = this.aim = o; this.v = this.vo = 0; this.markT = this.lost = this.slow = this.reverse = 0;
    this.rescue = 2; this.free = false;
    this.pr.d = 0;
  }

  get ghosting() { return this.free && this.rails; }

  toRails() {
    if (this.rails) return;
    this.round.drop();
    this.ride.control(0, 0, 0);
    this.ride.setKinematic(true);
    this.rails = true; this.reverse = 0; this.wall = Infinity;
    this.v = Math.max(0, this.v); this.vo = 0;
    const { ride: r } = this, a = this.t.at(this.s, this.o, tmp);
    this.bx = r.position.x - a.x; this.bz = r.position.z - a.z;
    this.byaw = wrapAngle(r.yaw - Math.atan2(-a.dx, -a.dz));
  }
  private toPhysics(f: Field) {
    const r = this.ride;
    if (!this.rails) return;
    r.place(r.position.x, f.ground(r.position.x, r.position.z, r.position.y) + 0.1, r.position.z, r.yaw, this.v);
    r.setKinematic(false);
    this.was = this.v; this.gave = this.held = this.boost = 0; this.rails = false; this.rescue = 0; this.free = false; this.steer = 0; this.yawRate = 0; this.asked = 0; this.lastYaw = r.yaw;
    this.mark = this.s; this.markT = 0; this.slow = 0; this.lost = 0;
  }

  private glide(dt: number, goal: number, f: Field) {
    const { ride: r, t } = this, ch = t.ch;
    if (this.free) {
      goal = Math.min(goal, (ch.bike ? 5 : 10) + (this.again ? (ch.bike ? 3 : 6) : 0));
      const p = f.bodies.find((q) => q.player);
      if (p && p.s > this.s && p.s - this.s < p.halfL + this.halfL + 5 && Math.abs(p.o - this.o) < p.halfW + this.halfW + 0.5) goal = Math.max(0, p.v);
    }
    this.v = approach(this.v, goal, (goal > this.v ? this.power() : this.done ? 7 : ch.brake * 1.3) * dt);
    this.s += this.v * dt;
    const lat = clamp((this.want - this.o) * 1.5, -Math.min(3.5, this.v * 0.25 + 0.3), Math.min(3.5, this.v * 0.25 + 0.3));
    this.vo = this.v < 0.2 ? 0 : approach(this.vo, lat, 6 * dt);
    this.o += this.vo * dt;
    if (this.v > 0.2) { const e = Math.exp(-dt * 3); this.bx *= e; this.bz *= e; this.byaw *= e; }
    const a = t.at(this.s, this.o, tmp), x = a.x + this.bx, z = a.z + this.bz, rx = a.x, rz = a.z;
    const b = t.at(this.s + ch.wheelbase + 1, this.o + this.vo * 0.3, tmp);
    const yaw = Math.atan2(-(b.x - rx), -(b.z - rz)) + this.byaw;
    r.place(x, f.ground(x, z, r.position.y), z, yaw, this.v);
    this.pr.d = Math.abs(this.o);
  }
}
