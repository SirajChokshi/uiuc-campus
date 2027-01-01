import { framed } from '../agility/view-frame.ts';
import { SwimFrame } from '../nwater/frame.ts';
import { clamp, damp, ramp, Spring } from './math.ts';

const VIEWS = [
  { dist: 3.25, pivot: 1.48, shoulder: 0.45, fov: 56 },
  { dist: 5.1, pivot: 1.42, shoulder: 0.4, fov: 56 },
  { dist: 2.2, pivot: 1.56, shoulder: 0.55, fov: 54 },
];

export interface Walk {
  zoom: number;
  vy: number;
  sprinting: boolean;
  grounded: boolean;
  dead: boolean;
}

export class FootRig {
  dist = 3.25;
  pivot = 1.48;
  shoulder = 0.45;
  fov = 56;
  tilt = 0;

  readonly swim: SwimFrame;
  private run = new Spring();
  private fight = new Spring();
  private drop = new Spring();
  private brawl = 0;
  private falling = 0;
  private fresh = true;
  private ctx: object | null;

  constructor(ctx: object | null = null) { this.ctx = ctx; this.swim = new SwimFrame(ctx); }
  reset() { this.fresh = true; this.brawl = this.falling = 0; }
  brawling() { this.brawl = 3; }

  update(dt: number, w: Walk) {
    const snap = this.fresh, view = VIEWS[w.zoom] ?? VIEWS[0], fit = w.dead ? 0 : 1, near = w.zoom === 2 ? 0.6 : 1;
    this.fresh = false;
    const go = (s: Spring, x: number, t: number) => (snap ? s.set(x) : s.to(x, t, dt));
    this.brawl = Math.max(0, this.brawl - dt);
    this.falling = !w.grounded && w.vy < -11 ? this.falling + dt : w.grounded ? 0 : this.falling;
    const long = this.falling > 0.2;
    const A = framed(this.ctx);
    if (A && snap) A.reset();
    const sprinting = A ? A.sprinting(w.sprinting, dt) : w.sprinting;
    const run = go(this.run, sprinting ? 1 : 0, 0.5);
    const fight = go(this.fight, this.brawl > 0 && !sprinting && !w.dead ? 1 : 0, this.brawl > 0 ? 0.4 : 1);
    const drop = go(this.drop, long ? 1 : 0, long ? 0.6 : 0.5);
    this.dist = view.dist + (run * 0.3 + drop * 1.2 - fight * 0.3) * near * fit + (w.dead ? 1.5 : 0);
    this.pivot = w.dead ? 0.7 : view.pivot;
    this.shoulder = w.dead ? 0 : view.shoulder;
    this.fov = view.fov + ((sprinting ? 62 - view.fov : 0) + (long ? 4 : 0)) * fit;
    this.tilt = drop * 0.25 * fit;
    this.swim.apply(this, dt, snap, w.dead);
    if (A) { A.rest = view.fov; A.far = view.dist; A.apply(this, dt, snap, w.dead, near); }
    Lift.next = A?.shift ?? 0;
  }
}

const SHARE = 0.36, UP = 1.5, DOWN = 0.3;

export class Lift {
  x = 0;
  v = 0;
  private base = 0;
  private last = 0;
  private speed = 0;
  private trend = 0;
  private air = 0;
  private carry = 0;
  private soft = 0;
  private fell = 0;
  private loose = false;
  close = 0;
  static next = 0;
  private shifted = 0;

  set(y: number) {
    this.x = this.base = this.soft = this.last = y;
    this.v = this.speed = this.trend = this.air = this.carry = this.fell = 0;
    this.loose = false;
    this.take();
    return y + this.shifted;
  }

  update(goal: number, grounded: boolean, dt: number, floor = -Infinity) {
    this.take();
    if (dt <= 0) return this.x + this.shifted;
    if (Math.abs(goal - this.last) > 4) return this.set(goal);
    const from = this.last, raw = (goal - from) / dt;
    this.last = goal;
    const n = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / n;
    for (let i = 1; i <= n; i++) this.step(from + ((goal - from) * i) / n, raw, grounded, Math.min(floor, goal), h);
    return this.x + this.shifted;
  }

  private take() { this.shifted = Lift.next; Lift.next = 0; }

  private step(y: number, raw: number, grounded: boolean, floor: number, h: number) {
    this.speed += (clamp(raw, -150, 150) - this.speed) * damp(16, h);
    this.air += ((grounded ? 0 : 1) - this.air) * damp(grounded ? 7 : 14, h);
    let aim = y, out = 0;
    if (grounded) {
      this.base = y; floor = Math.min(y, this.last); this.loose = false;
      this.fell = Math.max(0, this.fell - 2 * h);
    } else {
      const off = y - this.base, over = off - clamp(off, -DOWN, UP);
      this.base += over;
      if (over !== 0) this.loose = true;
      aim = this.base + (y - this.base) * (SHARE + 0.34 * this.close);
      if (off * this.speed > 0) out = this.loose ? 1 : off < 0 ? ramp(0.1, DOWN + 0.3, -off - this.speed * 0.04) : 0;
      if (this.loose && off < 0) this.fell = 1;
    }
    this.carry += (out - this.carry) * damp(out > this.carry ? 10 : 8, h);
    this.soft += (aim - this.soft) * damp(20 + 40 * Math.max(this.air, this.fell), h);
    this.trend += ((grounded ? raw : 0) - this.trend) * damp(5, h);
    const err = this.soft - this.x;
    const w = 9 - 4.5 * this.air * (1 - this.carry) + 6 * this.carry + 14 * ramp(0.3, 0.8, Math.abs(err));
    const lead = this.fell > 0 ? 0 : clamp(this.trend, -5, 5) * 0.45 * (1 - this.air);
    const feed = grounded ? lead : this.speed * this.carry;
    const most = 25 + Math.abs(this.v) * 10 + 250 * ramp(0.3, 1, Math.abs(err));
    this.v += clamp(w * w * err - 2 * w * (this.v - feed), -most, most) * h;
    if (this.fell > 0 && this.v < 0) this.v = Math.max(this.v, -Math.max(0, this.x - floor + 0.02) * 14);
    this.x += this.v * h;
  }
}
