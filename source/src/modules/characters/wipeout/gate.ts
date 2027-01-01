import type { Vehicle } from '../../vehicles/api.ts';
import type { RagdollGate } from './api.ts';
import { owedGain, repay } from './gain.ts';
import { ANKLE, HEAD, KNEE, N, OWNER, PARTS, PELVIS, SHIN, THIGH, UPPER, surround, type Doll } from './doll.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Tumble {
  ahead: number; right: number; carry: number;
  lift: number; roll: number;
  k: number;
  sill: number; half: number;
  shed: number;
  seed: number;
  link?: Link;
}
interface Link {
  free: boolean;
  open: boolean;
  hold(dt: number): void;
  knock(x: number, y: number, z: number, wx: number, wy: number, wz: number): void;
}

function carVel(v: Vehicle, out: { x: number; z: number }) {
  const b = v.body?.isValid() && v.body.isDynamic() ? v.body.linvel() : null;
  out.x = b ? b.x : -Math.sin(v.yaw) * v.speed; out.z = b ? b.z : -Math.cos(v.yaw) * v.speed;
  return out;
}

function dice(seed: number) {
  let s = Math.imul(Math.floor(seed * 1e9), 0x9e3779b1) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type P = [number, number, number];

export class Passage {
  readonly o: RagdollGate;
  private T: Tumble;
  private link: Link;
  private t = 0;
  private S = surround();
  private u = { x: 0, z: 0 };
  private hx: number; private hz: number; private cx: number; private cz: number;
  private fx = 0; private fz = -1;
  private nose: number; private wide: number; private lip: number; private slope: number;
  private f0: number; private y0: number;
  private pose: { head: P; elbow: P; hand: P; knee: P; ankle: P; spread: number };
  private snag: number; private snagK: number; private strike: number; private lead: number; private tilt: number; private twist: number; private cost: number; private kick: number;
  private struck = -1;
  private lent = 0;

  constructor(o: RagdollGate, d: Doll) {
    this.o = o;
    this.frame();
    const c = o.car, given = (o as RagdollGate & { tumble?: Tumble }).tumble;
    const T = (this.T = given ?? { ahead: o.pace, right: 0, carry: 0, lift: o.vel.y, roll: 7, k: 0.5, sill: o.fore + 0.3, half: 0.75, shed: 1, seed: 0.5 });
    const R = dice(T.seed), j = (a: number) => (R() * 2 - 1) * a, either = () => (R() < 0.5 ? -1 : 1);
    this.nose = (c.size?.z ?? 4.4) / 2 - 0.05; this.wide = (c.size?.x ?? 1.8) / 2 - 0.08;
    this.f0 = Math.min(this.fore(d.c[0], d.c[2]), o.fore - 0.3); this.y0 = d.c[1] - c.position.y;
    const hipF = this.fore(d.x[0], d.x[2]), hipY = d.x[1] - c.position.y;
    this.lip = Math.max(hipF + 0.3, o.fore);
    this.slope = clamp((o.deck + 0.12 - hipY) / (this.lip - hipF), 0.3, 1.5);
    this.snag = R() < 0.5 ? 0 : 1; this.snagK = 0.3 + 0.7 * R();
    this.strike = o.fore + Math.min(0.2 + 0.5 * R(), Math.max(0.2, this.nose - o.fore - 0.3));
    this.lead = 1.15 + 0.35 * R();
    this.tilt = either() * (0.1 + 0.3 * R()) + clamp(T.right / 10, -0.4, 0.4);
    this.twist = (this.snag ? -1 : 1) * (0.1 + 0.35 * R());
    this.cost = 0.1 + 0.1 * R();
    this.kick = j(0.8 + T.k);
    this.pose = {
      head: [0, 0.25, -0.03 - 0.1 * R()],
      elbow: [0.14 + 0.1 * R(), -0.16 + 0.2 * R(), -0.12], hand: [0.16 + 0.16 * R(), -0.12 + 0.3 * R(), -0.3],
      knee: [0.08 + 0.1 * R(), -0.2 - 0.12 * R(), -0.34 + 0.14 * R()], ankle: [0.12 + 0.1 * R(), -0.58 - 0.1 * R(), -0.1 + 0.22 * R()],
      spread: 0.14 + 0.14 * R(),
    };

    this.hx = this.fx; this.hz = this.fz; this.cx = this.fx * T.carry; this.cz = this.fz * T.carry;
    const vx = this.cx + this.fx * T.ahead - this.fz * T.right, vz = this.cz + this.fz * T.ahead + this.fx * T.right;
    if (T.carry > 0) { this.lent = owedGain(T.carry + T.ahead, this.rolling()); this.cx += this.fx * this.lent; this.cz += this.fz * this.lent; }
    const wx = vx + this.fx * this.lent, wz = vz + this.fz * this.lent;
    d.fling(wx, 0.5, wz, 0, 0, 0);
    const hold = Math.min(5, T.ahead * 0.4);
    for (let i = 0; i < PARTS; i++) {
      const lower = i === PELVIS ? 0.6 : i >= THIGH ? 0.8 + ((i - THIGH) % 2 === this.snag ? 0.4 * this.snagK : 0) : -0.6;
      const loose = i >= UPPER ? 1 + 1.5 * T.k : 0;
      d.kick(i, -this.fx * hold * lower + j(loose), j(loose), -this.fz * hold * lower + j(loose));
    }
    d.balance(wx, 0.5, wz);
    d.carry(0, 0, 0); d.roll(0, 0, 0, 0); d.lean(this.pose, 8);
    T.link = this.link = {
      free: false, open: !given,
      hold: (dt) => this.hold(d, dt),
      knock: (x, y, z, wx, wy, wz) => { d.push(x, y, z); if (wx || wy || wz) d.twist(wx, wy, wz); },
    };
  }

  private frame() {
    const c = this.o.car;
    this.fx = -Math.sin(c.yaw); this.fz = -Math.cos(c.yaw);
    carVel(c, this.u);
  }
  private fore(x: number, z: number) { const p = this.o.car.position; return (x - p.x) * this.fx + (z - p.z) * this.fz; }
  private side(x: number, z: number) { const p = this.o.car.position; return -(x - p.x) * this.fz + (z - p.z) * this.fx; }
  private rolling() { return this.u.x * this.hx + this.u.z * this.hz; }
  private lend(d: Doll, by: number) { this.lent += by; this.cx += this.hx * by; this.cz += this.hz * by; d.push(this.hx * by, 0, this.hz * by); }
  private rel(d: Doll) { return (d.vel[0] - this.cx) * this.hx + (d.vel[2] - this.cz) * this.hz; }
  private drift(d: Doll) { return -(d.vel[0] - this.u.x) * this.fz + (d.vel[2] - this.u.z) * this.fx; }
  private shove(d: Doll, ahead: number, up: number, right: number) { d.push(this.fx * ahead - this.fz * right, up, this.fz * ahead + this.fx * right); }

  private spinTo(d: Doll, roll: number, twist: number, tip: number, k: number) {
    d.roll(this.fz * roll + this.fx * tip, twist, -this.fx * roll + this.fz * tip, k);
  }

  private floor(f: number) {
    const o = this.o;
    return f < this.lip ? o.deck - (this.lip - f) * this.slope : o.deck - 0.04 - 0.07 * Math.max(0, f - this.T.sill);
  }

  step(d: Doll, dt: number) {
    const o = this.o, T = this.T, c = o.car, L = this.link;
    this.frame();
    const f = this.fore(d.c[0], d.c[2]), s = this.side(d.c[0], d.c[2]), y = d.c[1] - c.position.y, v = this.rel(d);
    const done = this.t > 0.5 || (f > o.fore - 0.1 && !L.open) || (this.struck >= 0 && (f > this.nose || Math.abs(s) > this.wide || this.t - this.struck > 0.15));
    if (done) {
      d.roll(0, 0, 0, 0); d.slacken();
      if (this.struck < 0) this.rebound(d, 0.5);
      L.free = true;
      return false;
    }
    this.t += dt;
    if (this.struck >= 0) {
      d.step(dt, this.S);
      return true;
    }
    const left = o.fore - f, pace = Math.max(5, v);
    if (left > -0.1) {
      const mid = clamp(o.y, o.deck + 0.16, Math.max(o.deck + 0.16, o.roof - 0.18)), run = o.fore - this.f0;
      const k = clamp(((f - this.f0) / run) * 1.3, 0, 1), want = this.y0 + (mid - this.y0) * k;
      this.shove(d, 0, clamp((want - y) * 16 + (k < 1 ? ((mid - this.y0) * 1.3 * pace) / run : 0), -2, 8) - d.vel[1], 0);
      const H = d.high, over = Math.atan2(H[3] * this.fx + H[5] * this.fz, H[4]);
      this.spinTo(d, clamp(((this.lead - over) * pace) / Math.max(0.2, left + 0.35), 4, 14), this.twist * 4, this.tilt * 3, 60);
      const lim = Math.max(0.05, T.half - 0.32), dr = this.drift(d), next = s + (dr * Math.max(0, left)) / pace;
      if (Math.abs(next) > lim) this.shove(d, 0, 0, (clamp(((clamp(next, -lim, lim) - s) * pace) / Math.max(0.2, left), -6, 6) - dr) * 0.5);
    } else {
      this.spinTo(d, T.roll, this.twist * T.roll, this.tilt * T.roll, 20);
      if (f >= this.strike || y < this.floor(f) + 0.24) this.rebound(d, 1);
      else if (d.vel[1] > -2) this.shove(d, 0, Math.max(-2 - d.vel[1], -50 * dt), 0);
    }
    if (this.struck < 0) {
      const least = T.ahead * 0.9, now = this.rel(d);
      if (now < least) { const add = Math.min(least - now, 120 * dt); d.push(this.hx * add, 0, this.hz * add); }
      if (T.carry > 0) { const more = owedGain(d.vel[0] * this.hx + d.vel[2] * this.hz, this.rolling()); if (more > 0) this.lend(d, Math.min(more, 60 * dt)); }
    }
    d.step(dt, this.S);
    if (this.struck < 0) this.limbs(d, dt);
    return true;
  }

  private rebound(d: Doll, share: number) {
    const T = this.T, fx = this.hx, fz = this.hz;
    this.struck = this.t;
    const v = Math.max(this.rel(d), T.ahead * 0.9) * (1 - this.cost * share), aside = (T.right + this.kick) * share;
    d.push(this.cx + fx * v - fz * aside - d.vel[0], T.lift * (0.4 + 0.6 * share) - d.vel[1], this.cz + fz * v + fx * aside - d.vel[2]);
    const W = T.roll, tip = this.tilt * W, wx = fz * W + fx * tip, wy = this.twist * W, wz = -fx * W + fz * tip;
    const cap = Math.min(1, 13.5 / (Math.hypot(wx, wy, wz) || 1));
    d.measure();
    d.twist(wx * cap - d.spin[0], wy * cap - d.spin[1], wz * cap - d.spin[2]);
    d.roll(0, 0, 0, 0);
    d.slacken();
  }

  private sunk(d: Doll) {
    let most = 0;
    for (let i = 0; i <= HEAD; i++) {
      if (i === 4 || i === 5) continue;
      const n = i * 3, f = this.fore(d.x[n], d.x[n + 2]);
      if (f > this.nose || f < this.o.fore - 0.6 || Math.abs(this.side(d.x[n], d.x[n + 2])) > this.wide) continue;
      most = Math.max(most, this.floor(f) + d.radius(i) - (d.x[n + 1] - this.o.car.position.y));
    }
    return most;
  }

  private limbs(d: Doll, dt: number) {
    const o = this.o, X = d.x, V = d.v, base = o.car.position.y, cf = this.fore(d.c[0], d.c[2]);
    const out = Math.max(0, cf - o.fore + 0.2) * 2.5;
    let moved = false;
    for (let i = HEAD; i < N; i++) {
      const r = d.radius(i), n = i * 3, f = this.fore(X[n], X[n + 2]);
      if (f > this.nose || Math.abs(this.side(X[n], X[n + 2])) > this.wide) continue;
      const y = X[n + 1] - base, leg = i >= KNEE;
      const fl = leg ? Math.min(this.floor(f), this.floor(cf + out - (i >= ANKLE ? 0.45 : 0.2))) : this.floor(f);
      let dy = 0;
      if (f < o.top && y > o.roof - r) dy = o.roof - r - y;
      if (y + dy < fl + r) dy = fl + r - y;
      if (!dy) continue;
      X[n + 1] += clamp(dy, -6 * dt, 8 * dt);
      moved = true;
      if ((dy > 0 && V[n + 1] < d.vel[1]) || (dy < 0 && V[n + 1] > d.vel[1])) d.kick(OWNER[i], 0, (d.vel[1] - V[n + 1]) * 0.5, 0);
    }
    if (moved) { d.frames(); d.refresh(); }
    if (this.struck < 0 && cf < o.fore + 0.4) {
      const k = Math.min(0.3, (2 + 6 * this.snagK) * dt) * this.rel(d);
      d.kick(SHIN + this.snag, -this.hx * k, 0, -this.hz * k);
    }
  }

  over(d: Doll, dt: number) { if (!(this.o as RagdollGate & { tumble?: Tumble }).tumble) this.hold(d, dt); }

  private hold(d: Doll, dt: number) {
    this.frame();
    if (this.lent > 0) this.lend(d, -repay(this.lent, d.vel[0] * this.hx + d.vel[2] * this.hz, this.rolling(), dt));
    const o = this.o, cf = this.fore(d.c[0], d.c[2]), cs = this.side(d.c[0], d.c[2]);
    if (cf < o.fore - 0.6 || cf > this.nose + 0.3 || Math.abs(cs) > this.wide + 0.2) return;
    const dy = this.sunk(d);
    if (dy <= 0 || dy > 1) return;
    d.shift(0, Math.min(dy, 6 * dt), 0);
    if (d.vel[1] < 0) d.push(0, -d.vel[1], 0);
    if (this.rel(d) < 6) {
      const sg = this.T.shed, has = this.drift(d) * sg;
      if (has < 3.5) this.shove(d, 0, 0, Math.min(3.5 - has, 16 * dt) * sg);
    }
  }
}
