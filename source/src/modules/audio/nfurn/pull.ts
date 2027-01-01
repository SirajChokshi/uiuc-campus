
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Tune } from '../engineaudio/classes.ts';

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));

export function pedalOf(i: { held(a: 'forward' | 'back'): boolean; value?(a: 'forward' | 'back'): number }, speed: number) {
  const a = speed >= -0.5 ? 'forward' : 'back';
  return i.value ? clamp(i.value(a)) : i.held(a) ? 1 : 0;
}

export const STEPS = [1, 0.66, 0.69, 0.72, 0.74, 0.76];

export const breakAt = (u: number) => smoothstep(-0.08, 0.08, u) * (1 - smoothstep(0.55, 0.9, u));

export class Pull {
  along = 0.5;
  gain = 1;
  tone = 1;
  blip = 0;
  feather = 0;
  private readonly T: Tune;
  private duty = 0; private down = false; private on = 9; private off = 9; private was = 9;
  private bite = 0; private surge = 0; private kick = 0; private kickT = 9; private sinceUp = 9; private sinceDown = 9;
  private slow = 0; private upTo = 0; private took = 0; private from = 0; private lift = 0;

  constructor(t: Tune) { this.T = t; }

  pedal(dt: number, gas: number, v: number, first: boolean, boost: boolean, braking: boolean) {
    if (first) { this.duty = gas; this.down = gas > 0.5; return gas; }
    this.on += dt; this.off += dt;
    this.duty = ease(this.duty, gas, 1.8, dt);
    if (!this.down && gas > 0.6) {
      this.down = true;
      if (this.off < 0.7 && this.was < 0.6 && v > 6) this.feather = Math.min(1, this.feather + 0.6);
      else if (this.off > 0.5) this.bite = 1 - this.feather;
      this.on = 0;
    } else if (this.down && gas < 0.4) { this.down = false; this.was = this.on; this.off = 0; }
    const steady = this.down ? this.on > 0.8 : this.off > 0.7;
    if (steady || boost || braking || v < 4) this.feather = Math.max(0, this.feather - dt * (braking ? 8 : 3));
    return lerp(gas, clamp(this.duty), this.feather * 0.8);
  }

  gear(g: number, x: number, braking: boolean) {
    const dip = g > 0 && g === this.upTo - 1 && x <= g && g - x < 0.08 && !braking;
    if (dip) return this.upTo;
    if (g !== this.upTo) this.upTo = g;
    return g;
  }

  demandRate(rising: boolean) { return lerp(rising ? 8 : 2.6, 2, this.feather); }

  overrun(flat: number, f: number, k: number) {
    const R = this.T.range;
    if (k < 2) return flat;
    const geared = R.roll * lerp(0.93, lerp(1.16, 1.24, this.T.sport), f) * lerp(0.97, 1.06, this.slow);
    return lerp(flat, geared, 0.8);
  }

  shifted(up: boolean, gear: number, rpm: number, gas: number, v: number) {
    this.from = rpm;
    if (up) { this.sinceUp = 0; this.took = gear; this.surge = 0; this.kickT = 9; return; }
    if ((this.sinceUp < 1 && gear === this.took - 1) || this.sinceDown < 0.35 || v < 4 || gas > 0.4) return;
    this.sinceDown = 0; this.kickT = 0;
    this.kick = lerp(0.6, 1, this.T.sport) * lerp(0.55, 1, this.slow);
  }

  travel(target: number, u: number) { return lerp(this.from, target, smoothstep(0, lerp(0.75, 0.6, this.T.sport), u)); }

  get flare() { return this.blip * 0.12; }

  step(dt: number, load: number, accel: number, braking: boolean, ended: boolean) {
    const S = this.T.sport;
    this.sinceUp += dt; this.sinceDown += dt; this.kickT += dt;
    const hard = braking ? 1 : smoothstep(3, 8, -accel);
    this.slow = ease(this.slow, hard, hard > this.slow ? 10 : 3, dt);
    this.bite *= Math.exp(-dt * 3);
    if (ended) this.surge = 1;
    this.surge *= Math.exp(-dt * lerp(4, 6, S));
    const len = lerp(0.3, 0.2, S), u = this.kickT / len;
    this.blip = u < 1 ? this.kick * 0.6 * smoothstep(0, 0.2, u) * (1 - smoothstep(0.4, 1, u)) : 0;

    const work = smoothstep(0.15, 0.8, load);
    this.lift = ease(this.lift, this.along, 12, dt);
    const swell = lerp(-0.2, 0.2, this.lift) * work;
    const push = (0.12 * this.bite + lerp(0.04, 0.08, S) * this.surge) * work;
    this.gain = 1 + swell + push + 0.25 * this.blip;
    this.tone = 1 + (lerp(-0.3, 0.35, this.lift) + 0.3 * this.bite) * work;
  }
}
