import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { hearJolts } from '../../vehicles/ncam/jolt.ts';
import type { Chase, Drive } from '../camrig/chase.ts';
import { pulse, type Accents } from '../camrig/direct.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';

const FROM = 5, FULL = 34;
const SAME = 0.9;
const HANG = 1.1;
const ROUND = 0.8, DRIVEN = 1.32;

export const heft = (j: number) => (j > FROM ? Math.pow(Math.min(1, (j - FROM) / (FULL - FROM)), 0.6) : 0);

export function lurch(t: number, rise: number, fall: number) {
  if (t <= 0) return 0;
  if (t < rise) { const u = t / rise; return 1 - (1 - u) * (1 - u) * (1 + 2 * u); }
  const u = (t - rise) / fall;
  if (u >= 1) return 0;
  return Math.cos(u * Math.PI * 0.8) * (1 - u) * (1 - u) * (1 + 1.2 * u);
}

const left = (want: number, had: number) => (want * had > 0 ? Math.sign(want) * Math.max(0, Math.abs(want) - Math.abs(had)) : had ? 0 : want);

const KEYS = ['p', 's', 'u', 'n', 'f'] as const;

interface Lens { translateX(d: number): unknown; translateY(d: number): unknown; translateZ(d: number): unknown; rotateX(a: number): unknown }

export class CrashView {
  live = false;
  push = 0; side = 0; up = 0; nod = 0; fov = 0;
  lag = 0;

  private of: Vehicle | null = null;
  private pending = 0; private nx = 0; private nz = 0;
  private t = 0; private k = 0;
  private peak = { p: 0, s: 0, u: 0, n: 0, f: 0 };
  private roomy = new Spring();
  private rise = 0.1; private fall = 0.6; private matched = 0;
  private carry = { p: 0, s: 0, u: 0, n: 0, f: 0 };
  private view = 0; private rate = 0; private was = 0; private top = 0; private home = 0; private seen = 0; private fresh = 0;
  private hold = 0; private grip = 0; private on = 0; private turning = false; private taken = false;

  constructor(ctx: Ctx) {
    hearJolts(ctx.events, (e) => this.hit(e.vehicle, e.jolt, e.nx, e.nz));
  }

  hit(v: Vehicle, jolt: number, nx: number, nz: number) {
    if (!(jolt > FROM) || !Number.isFinite(nx + nz)) return;
    if (this.live && v === this.of && this.t < SAME && heft(jolt) < this.k * 1.3) return;
    if (v !== this.of) this.clear();
    if (!this.live) this.roomy.set(-1);
    this.of = v; this.pending = jolt; this.nx = nx; this.nz = nz; this.live = true;
  }

  clear() {
    this.live = this.turning = this.taken = false; this.fresh = 0; this.of = null;
    this.pending = this.k = this.lag = this.hold = this.rate = this.on = this.t = 0;
    this.push = this.side = this.up = this.nod = this.fov = 0;
  }

  private begin(yaw: number, A: Accents | null, scale: number) {
    const k = heft(this.pending), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const along = -(this.nx * fx + this.nz * fz), across = this.nx * fz - this.nz * fx;
    const back = along < -0.3, had = A?.fresh ?? null, P = this.peak, C = this.carry;
    const e0 = this.k ? this.swing() : 0, r0 = this.k ? Math.max(0, 1 - this.t / 0.15) : 0;
    for (const q of KEYS) C[q] = P[q] * e0 + C[q] * r0;
    P.p = left(along * Math.min(0.55, 0.8 * k) * (back ? 0.5 : 1) * scale, had?.p ?? 0);
    P.s = left(across * 0.75 * k * scale, had?.s ?? 0);
    P.u = left(-0.22 * k, had?.u ?? 0);
    P.n = left(-0.05 * k * (0.5 + 0.5 * Math.abs(along)) * (back ? -0.6 : 1), had?.n ?? 0);
    P.f = left(-4.5 * k * (back ? -0.5 : 1), had?.f ?? 0);
    this.matched = had ? had.len : 0;
    this.rise = 0.08 + 0.05 * k; this.fall = 0.5 + 0.5 * k;
    this.pending = 0; this.t = 0; this.k = k;
    this.home = 0; this.hold = 0.35 + 0.45 * k; this.grip = ramp(0.05, 0.35, k); this.on = 0;
    if (!this.turning) { this.turning = true; this.fresh = 2; this.lag = this.rate = 0; }
  }

  private swing() { return this.matched ? pulse(this.t / this.matched) : lurch(this.t, this.rise, this.fall); }

  steer(dt: number, heading: number, v: Vehicle, d: Drive, c: Chase, aside: number, A: Accents | null, cut: boolean, taken = false) {
    if (cut || v !== this.of || !c.calmView || (taken && !this.k)) { this.clear(); return heading; }
    if (taken) { this.pending = 0; this.taken = true; }
    if (this.pending) this.begin(wrapAngle(heading + this.lag + aside), A, clamp(c.dist / 6.2, 0.8, 1.5));
    if (!this.turning || dt <= 0) return wrapAngle(heading + this.lag);
    if (this.fresh === 2) { this.fresh = 1; this.seen = heading; this.view = heading; return heading; }
    const moved = wrapAngle(heading - this.seen), cv = moved / dt;
    this.seen = heading;
    const first = this.fresh > 0;
    if (first) { this.fresh = 0; this.rate = this.was = clamp(cv, -2, 2); this.top = 0; }

    const ground = Math.hypot(d.vx, d.vz), gas = (v.throttle ?? 0) > 0.2 ? 1 : 0;
    const away = this.taken || c.reversing || (d.backing && d.speed < -0.8) ? 1 : 0;
    const slip = ground > 2 ? Math.abs(wrapAngle(d.yaw - yawFromDir(d.vx, d.vz))) : 0;
    const rolling = ramp(4, 12, d.speed) * (1 - 0.6 * ramp(0.25, 0.6, slip));
    const going = Math.max(away, rolling, gas * ramp(3, 10, ground) * ramp(0.15, 0.5, this.t));
    this.on = first ? going : this.on + (going - this.on) * damp(going > this.on ? 10 : 4, dt);
    const held = this.grip * (1 - ramp(this.hold * 0.6, this.hold + 0.5, this.t)) * (1 - 0.8 * this.on);
    const done = Math.max(away, ramp(2.5, 3.5, this.t), ramp(HANG * 0.45, HANG * 0.9, Math.abs(this.lag)));
    this.was *= 1 - damp(gas && (v.steer ?? 0) * this.was > 0 ? 0.5 : 4, dt);
    const kept = this.was * cv > 0 ? Math.sign(cv) * Math.min(Math.abs(cv), Math.abs(this.was)) : 0;
    this.top = Math.max(this.top, Math.abs(cv));
    const free = Math.max(this.on, done);
    const most = Math.max(Math.abs(kept), lerp(lerp(ROUND, DRIVEN, this.on), Math.max(DRIVEN, this.top), done));
    const push = lerp(2.5, 6, free), gain = lerp(lerp(2.6, 4.5, this.on), 6, done) * (1 - 0.85 * held);
    const pace = kept + (cv - kept) * (1 - 0.8 * held) * lerp(0.6, 1, Math.max(free, 1 - this.grip));
    const n = Math.ceil(dt / 0.0085), h = dt / n;
    for (let i = 1; i <= n; i++) {
      const err = wrapAngle(heading - cv * (dt - h * i) - this.view), a = Math.abs(err);
      const close = Math.min(a * gain, Math.sqrt(1.3 * push * a));
      const want = clamp(pace + Math.sign(err) * close, -most, most);
      this.rate += clamp((want - this.rate) * damp(14, h), -push * h, push * h);
      this.view = wrapAngle(this.view + this.rate * h);
    }
    this.lag = wrapAngle(this.view - heading);
    if (Math.abs(this.lag) > HANG) { this.lag = Math.sign(this.lag) * HANG; this.rate = cv; }
    if (!this.home && this.t > this.hold && held < 0.05 && (Math.abs(this.lag) < 0.05 || this.t > 3.5)) this.home = 1e-6;
    if (this.home) {
      this.home = Math.min(1, this.home + dt / 0.5);
      this.lag *= 1 - damp(10 * this.home, dt);
      if (this.home >= 1 && Math.abs(this.lag) < 2e-4) { this.turning = false; this.lag = 0; }
    }
    this.view = wrapAngle(heading + this.lag);
    return wrapAngle(heading + this.lag);
  }

  apply(cam: Lens, dt: number, v: Vehicle | null, inside: boolean, room: number) {
    if (v !== this.of) { this.clear(); return 0; }
    this.t += dt;
    const P = this.peak, C = this.carry, len = this.matched || this.rise + this.fall, e = this.swing();
    if (this.taken) room = 0;
    room = this.roomy.x < 0 ? this.roomy.set(room) : this.roomy.to(room, 0.2, dt);
    const rest = Math.max(0, 1 - this.t / 0.15), m = inside ? 0.15 : room;
    this.push = (P.p * e + C.p * rest) * m; this.side = (P.s * e + C.s * rest) * m; this.up = (P.u * e + C.u * rest) * m;
    this.nod = (P.n * e + C.n * rest) * (inside ? 0.6 : room); this.fov = (P.f * e + C.f * rest) * (inside ? 0.6 : room);
    if (this.push) cam.translateZ(-this.push);
    if (this.side) cam.translateX(this.side);
    if (this.up) cam.translateY(this.up);
    if (this.nod) cam.rotateX(this.nod);
    if (this.t >= len && !this.turning) this.clear();
    return this.fov;
  }
}
