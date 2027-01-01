import type { Profile } from './profile.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const G = 9.81;

export function cornering(p: Profile, v: number, surface: number, dig = 0) {
  const rise = 0.92 + 0.38 * smooth(5, 16, v) + 0.15 * dig * smooth(5, 10, v);
  return G * p.grip * rise * (0.5 + 0.5 * Math.min(1.1, surface));
}

export function maxYaw(p: Profile, v: number, surface: number, dig = 0) {
  const sp = Math.abs(v);
  const lock = Math.min(p.turn, 0.9 + sp * 0.75);
  return Math.min(lock, cornering(p, sp, surface, dig) / Math.max(sp, 1));
}

export class Follower {
  x = 0; v = 0;
  step(to: number, time: number, dt: number) {
    const w = 2 / time;
    const n = Math.ceil((dt * w) / 0.5), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((to - this.x) * w * w - 2 * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x = 0) { this.x = x; this.v = 0; }
}

export function driveAccel(p: Profile, v: number, effort: number, throttle: number, rough: number, health: number, draft = 0) {
  const drag = rough * p.rough;
  const fit = 0.8 + 0.2 * health;
  const top = (p.top + (p.sprintTop - p.top) * effort) * (1 - 0.18 * Math.min(1.5, drag)) * fit + 0.4 * draft;
  const goal = throttle >= 0.95 ? top : top * clamp(0.3 + 0.75 * throttle, 0, 1);
  if (v >= goal) return -Math.min(v > top ? 1.6 : 2.2, 0.35 + (v - goal) * (v > top ? 0.5 : 1));
  const f = clamp(v / top, 0, 1);
  const peak = (p.accel + (p.sprintAccel - p.accel) * effort) * (0.6 + 0.4 * health) * (1 + 0.15 * draft);
  const launch = 0.35 * (1 - smooth(0, 5, v)) * (p.motor ? 0.7 : 1);
  const curve = launch + (p.motor ? (f < 0.75 ? 1 - 0.2 * f : 0.85 * Math.pow((1 - f) / 0.25, 0.7)) : 1 - 0.8 * f * f * f);
  const ease = throttle >= 0.95 ? 1 : (0.55 + 0.45 * throttle) * Math.min(1, (goal - v) / 1.2);
  return ease * Math.max(0.3, peak * curve) * (1 - 0.2 * Math.min(1, drag));
}

export const coastDecel = (p: Profile, v: number, rough: number) =>
  Math.abs(v) < 1.5 ? 4 : p.coast + 0.0022 * v * v + rough * p.rough * 0.6;

export class Wind {
  effort = 0;
  winded = false;
  rest = 0;
  step(p: Profile, want: boolean, stamina: number, dt: number, draft = 0) {
    if (p.drain <= 0) { this.winded = false; this.effort = approach(this.effort, want ? 1 : 0, dt * 5); this.rest += dt; return this.regen(stamina, dt); }
    if (stamina <= 0.5) this.winded = true;
    else if (this.winded && stamina >= 30) this.winded = false;
    const on = want && !this.winded;
    this.effort = approach(this.effort, on ? 1 : want ? 0.25 : 0, dt * (on ? 6 : 1.8));
    if (on) { this.rest = 0; return -Math.min(stamina, p.drain * (1 - 0.6 * draft) * dt); }
    this.rest += dt;
    return Math.min(100 - stamina, this.regen(stamina, dt) + 5 * draft * dt);
  }
  private regen(stamina: number, dt: number) { return this.rest > 1 ? Math.min(100 - stamina, 9 * dt) : 0; }
}

export function cadence(p: Profile, v: number, pedalling: boolean, effort: number) {
  if (!p.pedals) return 0;
  if (p.fixed) return Math.min(1.75, Math.max(0, v) / 7.5);
  if (!pedalling) return 0;
  const gears = [3.2, 4.4, 5.6, 7, 8.6];
  let dev = gears[gears.length - 1];
  for (const g of gears) if (v / g < 1.45) { dev = g; break; }
  return clamp((v / dev) * (1 + 0.12 * effort), 0.7, 1.75);
}

export const squareLimit = (cruise = 10) => clamp(cruise * 0.6, 7, 9);

export function throws(impact: number, byCar: boolean, skidding: boolean, cruise = 10, square = false) {
  if (byCar) return impact >= 5.5;
  const limit = clamp(cruise * 0.92, 9, 12) - (skidding ? 1.5 : 0);
  return impact >= (square ? Math.min(limit, squareLimit(cruise)) : limit);
}

export const daze = (speed: number) => clamp((speed - 9.5) * 0.24, -0.35, 1);

export function fallDamage(speed: number, struck = false) {
  const v = Math.max(0, speed);
  return struck ? clamp(0.19 * Math.pow(v, 1.77), 4, 32) : clamp(0.1 * Math.pow(v, 1.9), 2.5, 22);
}

export const FLAT = 1.3;
export const lieLift = (roll: number) => 0.22 * clamp((Math.abs(roll) - 0.4) / (FLAT - 0.4), 0, 1);

export function fallHurt(impact: number, taken: number, health: number, struck = false) {
  const owed = fallDamage(impact, struck) - taken;
  if (owed <= 0 || health <= 1) return 0;
  const room = health > 10 ? Math.max(health - 10, Math.min(owed, 1.5)) : Math.min(1.5, (health - 1) * 0.3);
  return Math.min(owed, room);
}

export const thrownBy = (force: number, byCar: boolean) => force >= (byCar ? 3 : 4.5);

export const topples = (force: number) => force >= 1.5;

export function tip(t: number, span = 0.45) {
  if (t <= 0) return 0;
  if (t < span) { const u = t / span; return u * u; }
  const u = (t - span) / 0.22;
  return u < 1 ? 1 - 0.06 * Math.sin(Math.PI * u) : 1;
}

export function slipstream(gap: number, left: number, halfW: number, reach: number, align: number, speed: number) {
  if (gap < -0.5 || gap > reach || align < 0.8) return 0;
  return (1 - smooth(reach * 0.35, reach, gap)) * (1 - smooth(halfW * 0.6, halfW + 0.7, Math.abs(left))) * smooth(0.8, 0.95, align) * smooth(4, 6.5, speed);
}

export function ownStamina(before: number, after: number, dt: number, rate = 18) {
  const gain = after - before, refill = Math.min(rate * dt, 100 - before);
  return gain > 0 && refill > 0 && gain >= refill - 1e-6 ? after - refill : after;
}
