import { TUNES, tuneOf, type Tune } from '../handling/profiles.ts';
import type { Spec } from '../specs.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);
export const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
export const follow = (v: number, t: number, rate: number, dt: number) => v + (t - v) * (1 - Math.exp(-rate * dt));
export function ease(s: { x: number; v: number }, t: number, w: number, dt: number) {
  const d = s.x - t, e = Math.exp(-w * dt), j = (s.v + w * d) * dt;
  s.v = (s.v - w * j) * e; s.x = t + (d + j) * e;
  return s.x;
}
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface DriveTune {
  base: Tune;
  accel: number;
  brake: number;
  grip: number;
  wheelbase: number;
  lock: number;
  sharp: number;
  spin: number;
  lead: number;
  assist: number;
  cornerPace: number;
  reverse: number;
  reversePull: number;
  drift: number;
  sustain: boolean;
  bendy: boolean;
  haul?: number;
}

export const slideDepth = (u: Tune) => (u.angle > 0 ? (u.thrust > 0 ? 0.18 + 0.34 * u.angle : 0.85 * u.angle) : 0);

const CLASS = new Map<Tune, { accel?: number; grip?: number }>([
  [TUNES.hatchback, { accel: 0.99 }],
  [TUNES.sedan, { accel: 1.1 }],
  [TUNES.suv, { accel: 1.06 }],
  [TUNES.pickup, { accel: 1.08 }],
  [TUNES.taxi, { accel: 1.04 }],
]);

export function driveTune(s: Spec): DriveTune {
  const base = tuneOf(s), k = CLASS.get(base) ?? {};
  const wheelbase = s.axles[s.axles.length - 1] - s.axles[0];
  const heavy = ramp(s.mass, 3000, 10000), slow = s.top <= 20;
  const bendy = s.joint !== undefined;
  return {
    base, bendy,
    accel: k.accel ?? 1,
    brake: 1.17,
    grip: (k.grip ?? 1) * 1.2,
    wheelbase,
    lock: Math.min(0.78, s.steer * 1.05),
    sharp: clamp((base.agile < 1 ? 1 + 1.3 * (base.agile - 1) : 1 + 0.6 * (base.agile - 1)) * mix(1, 0.94, heavy), 0.62, 1.25),
    spin: mix(2.05, 1.25, heavy) * (0.8 + 0.2 * base.agile),
    lead: bendy ? 0 : 0.015 + 0.02 * Math.max(0, base.balance),
    assist: slow ? 0 : mix(1, 0.6, heavy),
    cornerPace: 12 * Math.sqrt(s.grip / 1.25) * mix(1, 0.85, heavy),
    reverse: Math.min(slow ? s.top * 0.5 : 10, s.top * 0.5) * mix(1, 0.8, heavy),
    reversePull: Math.max(slow ? 2.5 : mix(5, 3.2, heavy), Math.min(5.5, s.accel * 0.75)),
    drift: bendy ? 0 : slideDepth(base),
    sustain: base.thrust > 0,
  };
}

export function cornerGrip(t: DriveTune, grip: number, v: number) {
  return 9.81 * grip * t.grip * (1 + 0.05 * ramp(v, 12, 26) - 0.08 * ramp(v, 28, 50) + 0.04 * ramp(v, 45, 70) * Math.min(1, t.base.aero));
}

export const briskGrip = (t: DriveTune, v: number) => 1 + 0.07 * ramp(v, 26, 36) + 0.08 * ramp(v, 28, 50) + 0.05 * ramp(v, 40, 70) * Math.min(1, t.base.aero);

export function maxTurn(t: DriveTune, v: number, a: number) {
  v = Math.abs(v);
  const geo = (v * Math.tan(t.lock)) / t.wheelbase, grip = a / Math.max(v, 1);
  const m = Math.min(geo, grip, t.spin), soft = 1 / Math.cbrt(1 / (geo ** 3 + 1e-12) + 1 / grip ** 3 + 1 / t.spin ** 3);
  return Math.min(m, soft * 1.04) * (t.haul ?? 1);
}

export function torque(f: number, bias: number) {
  if (f >= 1) return 0;
  f = Math.max(0, f);
  return (0.96 + 0.24 * (1 - ramp(f, 0, 0.3))) * Math.pow(1 - f ** 2.4, 0.75) * (1 + 0.6 * bias * (1 - 2.5 * f));
}

export function steerToward(now: number, to: number, dt: number, v: number, sharp: number, again = 1) {
  const fast = ramp(v, 6, 30);
  const early = sharp < 1 ? 1.1 - 0.1 * sharp : sharp, late = sharp < 1 ? sharp ** 2.2 : sharp;
  if (to * now < 0) return approach(now, 0, dt * mix(12, 12, fast) * (sharp < 1 ? sharp ** 1.6 : sharp));
  if (Math.abs(to) < Math.abs(now)) return approach(now, to, dt * mix(16, 14, fast) * sharp);
  const a = Math.abs(now), highway = ramp(v, 26, 38), knee = 0.45;
  const rate = a < 0.1 ? mix(6.5, 5, fast) : a < knee ? mix(4.6, 3.6, fast) - 0.5 * highway : mix(8, 7, fast) - 2 * highway;
  return approach(now, to, dt * rate * (a < knee ? early * again : late));
}

export function keyCurve(x: number, v: number) {
  const a = Math.abs(x), soft = mix(0.4, 0.45, ramp(v, 10, 30)) + 0.15 * ramp(v, 26, 38);
  return x * (1 - soft * (1 - a));
}

export function stickCurve(x: number, v: number) {
  const raw = (Math.sqrt(0.45 * 0.45 + 2.2 * Math.min(1, Math.abs(x))) - 0.45) / 1.1;
  return Math.sign(x) * Math.pow(raw, mix(1.3, 1.85, ramp(v, 8, 40)));
}

export function triggerCurve(x: number) {
  const f = ramp(Math.abs(x), 0.04, 0.95);
  return Math.sign(x) * f * (0.7 + 0.3 * f);
}

export function stickToward(now: number, to: number, dt: number, v: number, sharp: number, swing: number) {
  const rate = mix(30, 17, ramp(v, 8, 40)) * sharp * (1 - 0.55 * swing);
  return follow(now, to, rate, dt);
}
