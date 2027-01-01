import type { Spec } from '../specs.ts';
import { approach, clamp } from './drift.ts';
import type { Tune } from './profiles.ts';

export const footing = (u: Tune, surface: number) => (surface >= 1 ? surface : clamp(1 - (1 - surface) * u.rough, 0.4, 1));

export const pull = (u: Tune, f: number) => Math.max(0.85, 1 + u.torque * (1 - 2.5 * f));

export function ease(now: number, to: number, dt: number, speed: number, u: Tune, loose: boolean) {
  const fast = clamp((speed - 12) / 30, 0, 1);
  const turning = to * now < 0;
  const back = turning || Math.abs(to) < Math.abs(now);
  const rise = (loose ? 8 : 8 - 4 * fast) * u.agile;
  const soft = 1 - 0.4 * fast * Math.abs(now);
  const rate = back ? (11 - 3.5 * fast) * Math.sqrt(u.agile) : rise * soft;
  return approach(now, to, rate * dt);
}

const MOST = 1.12;

const reach = (g: number, v: number) => { v = Math.abs(v); return g * (MOST + 0.2 * clamp((v - 10) / 20, 0, 1) - 0.15 * clamp((v - 35) / 25, 0, 1)); };

const PACE = 0.92;
const BLEND = 9;

export function lock(s: Spec, wheelbase: number, v: number, g: number) {
  v = Math.max(1, Math.abs(v));
  const need = (wheelbase * reach(g, v)) / (v * v);
  return Math.min(s.steer, Math.atan(need / PACE));
}

export function bite(u: Tune, load: number, lift: number) {
  const fwd = Math.max(clamp(-load / 10, 0, 1), lift * 0.6), back = clamp(load / 7, 0, 1);
  return 1 + fwd * 0.12 - back * (u.balance < 0 ? -0.16 * u.balance : 0.02);
}

export const scrub = (use: number) => clamp(use - 0.6, 0, 0.7) * 3;

export function asked(steer: number, wheelbase: number, v: number, g: number) {
  const cap = reach(g, v) / Math.max(4, v);
  return clamp(((v * Math.tan(steer)) / wheelbase) * PACE, -cap, cap);
}

export function attitude(u: Tune, use: number, load: number, lift: number, speed: number, surface: number) {
  const work = clamp((Math.abs(use) - 0.55) / 0.7, 0, 1.1);
  const nose = Math.max(lift, clamp(-load / 6, 0, 1)), power = clamp(load / 6, 0, 1) * clamp(1.4 - speed / 25, 0, 1);
  const loose = clamp((1 - surface) * 4, 0, 1);
  const a = 0.045 + 0.08 * u.balance + Math.max(0, u.balance) * 0.1 * power + nose * 0.05 + loose * 0.07;
  return Math.sign(use) * Math.max(0, a) * work * clamp((speed - 5) / 8, 0, 1) * clamp(1.6 - speed / 40, 0.5, 1);
}
export class Corner {
  rate = 0;
  bend = 0; yaw = 0;
  private pose = 0; private held = 0;

  private on = false;

  owns(v: number, authority: number) { return (this.on = v > (this.on ? BLEND - 1 : BLEND + 1) && authority > 0.45); }

  sync(rate: number) { this.rate = this.bend = rate; this.pose = 0; this.held = 0; }

  step(dt: number, u: Tune, want: number, v: number, g: number, angle: number, load: number, lift: number, surface: number) {
    const use = (want * v) / g;
    this.held = Math.abs(use) > 0.6 ? Math.min(1, this.held + dt * 2.5) : Math.max(0, this.held - dt * 5);
    const pose = attitude(u, use, load, lift, v, surface) * this.held;
    this.pose += (pose - this.pose) * Math.min(1, dt * 5 * u.agile);
    const easing = Math.abs(want) < Math.abs(this.rate) || want * this.rate < 0, slick = clamp(surface, 0.5, 1);
    const quick = 1 + clamp(1 - (v - 9) / 9, 0, 1);
    this.rate += (want - this.rate) * Math.min(1, dt * (easing ? 40 : 18) * quick * u.agile * slick);
    const off = angle - this.pose, most = (reach(g, v) * 1.15) / v;
    const gather = easing || Math.abs(use) < 0.3 ? 1 : clamp((Math.abs(off) - 0.15) / 0.2, 0, 1) * 0.75;
    const fix = clamp(off * 12 * quick * slick, -3, 3);
    this.bend = clamp(this.rate + fix * (1 - gather), -most, most);
    this.yaw = this.bend - fix;
  }
}

export const shape = (input: number) => input * (0.85 + 0.15 * Math.abs(input));
