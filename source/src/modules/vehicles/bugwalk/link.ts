import type { DriftOut } from '../drive/drift.ts';
import { clamp, mix, ramp } from '../drive/tune.ts';

const WAIT = 0.4;
const SPAN = 1.2;

export class Link {
  private since = 9;
  private age = 9;
  private dir = 0;
  private body = 0; private close = 0; private share = 0.4;
  private deep = 0; private was = 0;
  private v = 0; private gas = 0; private hand = false;
  private chain = 0; private from = 0; private chained = false;

  may(dt: number, sustain: boolean, dir: number, side: number, fresh: boolean, handbrake: boolean, grown: number, leaving: boolean, v: number, gas: number) {
    this.v = v; this.gas = gas; this.hand = handbrake;
    if (!dir || !sustain) { this.since = this.age = 9; this.dir = this.deep = 0; this.chained = false; return false; }
    this.since = fresh && grown > 0.6 && !leaving ? 0 : this.since + dt;
    return side === -dir && this.since < (handbrake ? WAIT + 0.3 : WAIT);
  }

  ease(w: number, dir: number, age: number, dt: number) {
    if (age < dt * 1.5) {
      if (this.dir && dir !== this.dir) { this.age = 0; this.since = 9; this.was = this.deep; this.deep = 0; this.chained = true; }
      else { this.chain = this.v; this.chained = false; this.age = 9; }
      this.from = this.v;
    }
    this.dir = dir;
    this.age += dt;
    return this.age > SPAN ? w : w * mix(0.6, 1, ramp(this.age, 0.15, 0.6));
  }

  private aim(angle: number, leaving: boolean, trim: number) {
    if (!leaving) this.deep = Math.max(this.deep, Math.abs(angle));
    if (leaving || this.age > SPAN) return angle;
    const thrown = this.was * 0.85 * (0.35 + 0.65 * clamp(trim, 0, 1)) * (1 - ramp(this.age, 0.6, SPAN));
    return this.dir * Math.max(angle * this.dir, thrown);
  }

  shape(o: DriftOut, dt: number, actual: number, top: number, leaving: boolean, trim: number) {
    const goal = this.aim(o.angle, leaving, trim);
    if (this.chained && !leaving && this.gas > 0.12) {
      const v = this.v, back = (from: number) => Math.min(2.4, Math.max(0, Math.min(15.8, from) - v) * 1.3);
      const scrub = (1 - ramp(this.age, 0.6, 1.3)) * ramp(v, 10.5, 16) * (this.hand ? 4 : 4.5) * (0.4 + 0.6 * trim);
      o.push += scrub * 0.5 * (1 - ramp(v, 18, 26)) + Math.max(0, back(Math.min(15.8, this.chain) - 1) - back(this.from) * ramp(this.age, 1.2, 1.8)) * ramp(this.age, 0.3, 0.9) * this.gas;
    }
    if (this.age > SPAN) { this.close = o.close; this.share = o.share; this.body = o.rate + o.close * (1 - o.share); return; }
    const d = this.dir, fade = ramp(this.age, SPAN - 0.4, SPAN);
    const lim = mix(1.5, 1.1, ramp(actual * d, -0.05, 0.15));
    const want = clamp((goal - actual) * 10, -lim, lim);
    this.close += clamp(want - this.close, -8 * dt, 8 * dt);
    this.share += clamp(0.35 - this.share, -2 * dt, 2 * dt);
    const close = mix(this.close, o.close, fade), share = mix(this.share, o.share, fade);
    const cap = Math.max(top * 1.08, Math.abs(o.rate) + 0.1), step = 11 * dt;
    const body = (this.body = clamp(clamp(o.rate + close * (1 - share), -cap, cap), this.body - step, this.body + step));
    const path = body - close;
    o.close = close;
    o.share = Math.abs(close) > 1e-5 ? (o.rate - path) / close : 0;
  }

  get active() { return this.age <= SPAN; }
}
