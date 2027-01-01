import { coastScrub, type Character } from '../drive/balance.ts';
import type { DriftOut } from '../drive/drift.ts';
import { approach, briskGrip, clamp, maxTurn, mix, ramp, type DriveTune } from '../drive/tune.ts';

const GRACE = 0.3;
const ENTRY = 1.25, LIFT = 0.6;

export class Momentum {
  private on = false;
  private allow = GRACE; private off = 0;
  private coast = 0; private entered = 0;
  private late = 0;
  private braked = false;
  private swept = 0; private v = 0;

  private age = 0; private tune?: DriveTune;

  start(t: DriveTune) { this.on = t.sustain; this.braked = false; this.allow = GRACE; this.off = this.coast = this.entered = this.late = this.swept = 0; }

  step(dt: number, gas: number, into: number, trim: number, age: number, v: number, t: DriveTune) {
    this.off = gas > 0.12 ? 0 : this.off + dt;
    if (!this.on) return this.off;
    this.v = v; this.age = age; this.tune = t;
    if (gas > 0.12) {
      this.coast = approach(this.coast, 0, dt * 1.5);
      return 0;
    }
    if (this.off <= dt) this.allow = Math.max(LIFT, ENTRY - age + dt);
    if (this.braked || into < -0.2 || (into <= 0.1 && trim <= 0.15)) return this.off;
    if (age < 0.3) this.entered = approach(this.entered, 1, dt * 8);
    this.coast = approach(this.coast, 1, dt * 8);
    if (age < 1.2) this.late = Math.min(0.6, this.late + dt * this.entered);
    return Math.max(0, this.off - (this.allow - GRACE));
  }

  private get shape() { return this.coast * this.entered; }

  depth(grown: number, gas: number) {
    if (this.coast === 0) return grown;
    const has = 0.5 + 0.5 * gas, full = Math.max(has, mix(has, mix(0.78, 0.9, ramp(this.v, 10, 16)), this.entered));
    const want = mix(Math.min(full, 0.72), full, ramp(this.allow - this.off, 0, 0.35));
    return grown * mix(1, want / has, this.coast);
  }

  arc(turn: number, t: DriveTune, k: Character, v: number, grip: number, trim: number, top: number) {
    const s = this.shape;
    if (s === 0 || turn <= 0) return turn;
    const help = 1 + 0.1 * t.assist * ramp(v, 7, 11) * (1 - ramp(v, 13, 17));
    const plain = maxTurn(t, v, grip * briskGrip(t, v) * help) * (1 + k.lift * ramp(v, 7, 12));
    const margin = mix(1.18, 1.1, ramp(v, 16, 28)) + 0.08 * ramp(grip, 15, 19) * (1 - ramp(v, 18, 26));
    const want = Math.min(top * 1.08, plain * margin) * clamp(trim, 0, 1);
    return mix(turn, want, s);
  }

  private push(push: number, dt: number, t: DriveTune, v: number, gas: number, handbrake: boolean, k: number, engine: number, rate: number, leaving: boolean) {
    const age = this.age;
    this.swept += Math.abs(rate) * dt;
    if (gas > 0.12) {
      if (leaving || this.late === 0 || age > 2) return push;
      const scrub = (a: number) => (1 - ramp(a, 0.6, 1.3)) * ramp(v, 10.5, 16) * (handbrake ? 4 : 4.5) * (0.4 + 0.6 * k);
      return push - (scrub(age - this.late) - scrub(age));
    }
    if (this.coast === 0 || this.braked) return push;
    const rolling = 1 + v * 0.022;
    const scrubbing = t.assist * k * ramp(v, t.cornerPace - 2, t.cornerPace + 5) * (1 - ramp(v, 26, 42));
    const plain = rolling + coastScrub(scrubbing, scrubbing * (1 - ramp(this.swept, 1.3, 2.2)), engine, rolling, v);
    const entry = 1.4 * (1 - ramp(age, 0.6, 1.3)) * ramp(v, 9, 16) * (1 - 0.6 * ramp(v, 20, 28)) * (0.4 + 0.6 * k) * this.entered;
    const slide = Math.max(2.4, plain + 0.4 * this.entered) + entry + (handbrake ? 0.5 + v * 0.03 : 0);
    return mix(push, Math.min(push, -Math.min(slide, 7.5)), this.coast);
  }

  finish(o: DriftOut, slide: { trim: number; leaving: boolean }, dt: number, v: number, engine: number, gas: number, handbrake: boolean, actual: number, brake: number) {
    if (!this.on || !this.tune) return o.share;
    this.braked = brake > 0.2;
    if (this.braked) this.coast = 0;
    o.push = this.push(o.push, dt, this.tune, v, gas, handbrake, clamp(slide.trim, 0, 1), engine, o.rate, slide.leaving);
    const s = this.shape;
    if (s === 0) return o.share;
    const open = s * ramp(o.close * Math.sign(o.rate || actual), 0, 0.2);
    const lim = mix(0.55, 0.9, ramp(this.v, 11, 20));
    o.close = mix(o.close, clamp(o.close, -lim, lim), open);
    if (o.close * actual < 0 && Math.abs(o.close) > 0.75) o.close = mix(o.close, Math.sign(o.close) * 0.75, s * ramp(Math.abs(actual), 0.06, 0.15));
    return mix(o.share, 0.1, open);
  }
}
