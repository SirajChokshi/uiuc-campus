import { approach, clamp, follow, ramp } from '../../drive/tune.ts';
import { powerLeft, topLeft } from './rules.ts';

export interface Wear { power: number; grip: number; pull: number }

const PULL = 0.62, BRAKE_PULL = 0.55;
const REAR = 0.6;

export class Feel implements Wear {
  power = 1; grip = 1; pull = 0; top = 1; brake = 1; drag = 0;
  lean = 0;
  ill = 0;
  coughs = 0; cough = 0;

  private steady = 0; private under = 0; private sway = 0; private roll = 0;
  private p0 = 1; private t0 = 1; private g0 = 1; private b0 = 1;
  private readonly now = new Float64Array([0, 0, 0, 0, 1, 1, 1, 1, 0]);
  private gliding = false; private idle = false;
  private on = 0; private pedal = 0; private phase = 0; private wait = 1.5; private left = 0; private seed: number;

  constructor(id: number) { this.seed = (Math.abs(id) * 2654435761) >>> 0 || 1; }

  private rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  set(wheels: ArrayLike<number>, tyres: ArrayLike<number>, engine: number, ill: number, k = 1) {
    let lean = 0, under = 0, bent = 0, flat = 0, worst = 0, brakes = 0;
    for (let i = 0; i < 4; i++) {
      const b = wheels[i] * k, t = tyres[i] * k, front = i < 2, side = i & 1 ? -1 : 1, w = front ? 1 : REAR;
      const both = Math.min(1.25, b + 0.9 * t);
      lean += side * w * both;
      under += side * w * Math.min(1.2, 0.8 * b + t);
      bent += b; flat += t; worst = Math.max(worst, front ? b : 0.5 * b, 0.6 * t);
      brakes += (front ? 1 : 0.6) * (0.1 * b + 0.08 * t);
    }
    this.steady = PULL * clamp(lean, -1.3, 1.3);
    this.under = BRAKE_PULL * clamp(under, -1.3, 1.3);
    this.sway = 0.3 * ramp(worst, 0.35, 1);
    this.roll = 0.8 * Math.min(flat, 2.2) + 0.12 * Math.min(bent, 2);
    this.g0 = 1 - Math.min(0.16, 0.06 * bent + 0.07 * flat);
    this.b0 = 1 - Math.min(0.22, brakes);
    const f = Math.min(flat, 2.5);
    this.p0 = Math.max(0.5, powerLeft(engine) * (1 - 0.04 * f));
    this.t0 = Math.max(0.55, topLeft(engine) * (1 - 0.14 * f));
    this.ill = ill;
    return bent + flat + engine > 0.001;
  }

  pace(top: number, power: number) {
    this.t0 = top; this.p0 = power; this.roll *= 0.3;
    return top < 0.999 || power < 0.999;
  }

  worse(o: Feel) {
    const pick = (a: number, b: number) => (Math.abs(b) > Math.abs(a) ? b : a);
    this.steady = pick(this.steady, o.steady); this.under = pick(this.under, o.under);
    this.sway = Math.max(this.sway, o.sway); this.roll = Math.max(this.roll, o.roll);
    this.p0 = Math.min(this.p0, o.p0); this.t0 = Math.min(this.t0, o.t0);
    this.g0 = Math.min(this.g0, o.g0); this.b0 = Math.min(this.b0, o.b0);
    this.ill = Math.max(this.ill, o.ill);
  }

  glide(held = false) {
    if (!this.gliding) { this.gliding = true; if (this.on === 0) { this.on = 1; this.rest(); } }
    this.idle = held;
  }
  get fading() {
    if (!this.gliding) return false;
    const n = this.now;
    return Math.abs(n[0]) + Math.abs(n[1]) + n[2] + n[3] + (4 - n[4] - n[5] - n[6] - n[7]) > 0.002;
  }
  rest() { this.lean = this.pull = 0; const n = this.now; n.fill(0, 0, 4); n.fill(1, 4, 8); n[8] = 0; }
  settle(now = false) { if (this.gliding && (now || this.ease(0) < 0.002)) { this.gliding = this.idle = false; } }

  private ease(dt: number) {
    const n = this.now, h = this.idle;
    const k = h ? 3 : 1;
    let off = this.to(0, h ? 0 : this.steady, 0.6 * k * dt) + this.to(1, h ? 0 : this.under, 0.6 * k * dt);
    off += this.to(2, h ? 0 : this.sway, 0.4 * k * dt) + this.to(3, h ? 0 : this.roll, 1.2 * k * dt);
    off += this.to(4, h ? 1 : this.p0, 0.3 * k * dt) + this.to(5, h ? 1 : this.t0, 0.2 * k * dt);
    off += this.to(6, h ? 1 : this.g0, 0.2 * k * dt) + this.to(7, h ? 1 : this.b0, 0.25 * k * dt);
    n[8] = h ? 0 : this.ill;
    return off;
  }
  private to(i: number, goal: number, d: number) {
    const n = this.now;
    n[i] = approach(n[i], goal, d);
    return Math.abs(goal - n[i]);
  }

  step(dt: number, v: number, gas: number, braking: number, most: number) {
    const n = this.now;
    if (this.gliding) this.ease(dt);
    else { n[0] = this.steady; n[1] = this.under; n[2] = this.sway; n[3] = this.roll; n[4] = this.p0; n[5] = this.t0; n[6] = this.g0; n[7] = this.b0; n[8] = this.ill; }
    this.on = approach(this.on, 1, dt * 1.5);
    this.pedal = follow(this.pedal, braking, 8, dt);
    this.phase = (this.phase + dt * (5 + 0.12 * Math.min(40, Math.max(0, v)))) % (Math.PI * 200);
    const sway = n[2] * ramp(v, 12, 28) * (Math.sin(this.phase) * 0.75 + Math.sin(this.phase * 0.43) * 0.25);
    this.lean = (n[0] + n[1] * this.pedal + sway) * this.on;
    this.pull = this.lean / Math.max(4, most) / 0.12;
    const sp = Math.abs(v);
    this.drag = n[3] * (0.3 + Math.min(sp, 40) * 0.045) * this.on;
    this.grip = 1 + (n[6] - 1) * this.on; this.brake = 1 + (n[7] - 1) * this.on;
    this.stumble(dt, v, gas);
    this.power = n[4] * (1 - 0.7 * this.cough); this.top = n[5];
  }

  private stumble(dt: number, v: number, gas: number) {
    const ill = this.now[8];
    if (ill > 0 && gas > 0.5 && v > 3 && (this.wait -= dt) <= 0) {
      this.wait = 4.5 - 2.5 * ill + this.rand() * 1.5;
      this.left = 0.14 + 0.2 * ill;
      this.coughs++;
    }
    this.left -= dt;
    this.cough = approach(this.cough, this.left > 0 && ill > 0 ? 0.6 + 0.4 * ill : 0, dt * (this.left > 0 ? 10 : 3.5));
  }
}
