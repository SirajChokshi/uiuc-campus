import type { Chassis } from '../chassis.ts';
import { characterOf } from '../drive/balance.ts';
import { clamp, follow, mix, ramp, torque } from '../drive/tune.ts';
import type { Springs } from '../drive3c/springs.ts';
import { TUNES, tuneOf, type Tune } from '../handling/profiles.ts';
import { geared } from '../nheavy/gears.ts';

const CARS = new Set<Tune>([TUNES.sedan, TUNES.hatchback, TUNES.suv, TUNES.sports, TUNES.taxi, TUNES.police]);

const out = { roll: 0, pitch: 0, heave: 0 };
interface Burn { on: boolean; spin: number; driven: string | null }

class Weight {
  private squat = 0; private gas = 0; private slow = 0; private surge = 0; private lit = 0; private burn = 0;
  private slide = 0; private scrub = 0; private swing = 0; private angle = 0;
  private readonly arm: number; private readonly drive: string;

  constructor(c: Chassis) {
    this.arm = Math.max(1, ...c.spec.axles.map(Math.abs));
    this.drive = characterOf(c.tune).drive;
  }

  step(dt: number, c: Chassis, k: Springs, roll: number, pitch: number, heave: number, base: number, lift: number) {
    const A = c.arcade!, H = c.state, s = c.spec, D = A.slide, B = (A as { burnout?: Burn }).burnout, v = c.speed;
    const ground = c.grounded > 0, drive = B?.driven ?? this.drive, burning = !!B?.on;
    const rear = drive === 'rear' ? 1 : drive === 'all' ? 0.5 : 0;
    const sliding = ground && D.dir !== 0 && v > 4;
    const braking = c.braking && !burning && !sliding;

    const gas = ground && !braking && !burning && v > -0.5 ? clamp(c.power, 0, 1) : 0;
    const pull = (gas * torque(v / s.top, c.tune.torque) * (A.gearless || H.boosting ? 1 : geared(c.tune, v, s.top))) / 1.2;
    const calm = ramp(v, 8, 18);
    this.gas = follow(this.gas, gas, 12, dt);
    this.slow = follow(this.slow, this.gas, 2.5, dt);
    const shove = clamp(this.gas - this.slow, 0, 1) * mix(0.3, 0.1, calm);
    const want = pull * mix(1.1, 0.68, ramp(v, 4, 22)) + shove;
    this.squat = follow(this.squat, want, want > this.squat ? mix(30, 6, calm) : 14, dt);

    this.surge = follow(this.surge, ground && H.boosting ? 1 : 0, H.boosting ? 10 : 4, dt);
    this.lit = follow(this.lit, this.surge, 1.5, dt);
    const boost = 0.55 * this.surge + 0.55 * Math.max(0, this.surge - this.lit);
    this.burn = follow(this.burn, ground && B?.on ? B.spin : 0, 10, dt);
    const spin = ground && !burning ? H.wheelspin * 0.12 : 0;
    const up = k.squat * k.aim * Math.min(1.6, (0.95 + 0.1 * rear) * (this.squat + boost + spin + this.burn * (0.6 + 0.6 * rear)));

    this.slide = follow(this.slide, sliding ? D.amount : 0, sliding ? 14 : 6, dt);
    if (sliding) this.scrub = follow(this.scrub, clamp(D.out.push, -12, 8), 14, dt);
    const turning = ground && this.slide > 0.02 ? clamp((H.driftAngle - this.angle) / Math.max(dt, 1 / 240), -1.5, 1.5) : 0;
    this.angle = H.driftAngle;
    this.swing = follow(this.swing, turning, 10, dt);

    let p = pitch, r = roll;
    if (ground && v > -0.5) {
      const rest = pitch - base;
      const free = rest + (braking ? Math.min(0, base) : 0) + up;
      const lost = clamp(-this.scrub / (s.brake * 1.18), 0, 1);
      const held = rest - lift + -k.dive * Math.min(0.6, lost * 1.2) + k.squat * (0.4 + 0.4 * rear) * this.gas * (1 - ramp(lost, 0.05, 0.3));
      p = mix(free, held, this.slide);
      r -= k.roll * (this.swing * H.driftAngle > 0 ? 0.45 : 0.2) * this.swing * this.slide;

      const a = Math.abs(r) / k.roll, b = Math.max(0, -p) / k.dive, both = Math.hypot(a, b);
      if (both > 0.9 && a > 0 && b > 0) {
        const f = Math.min(1, Math.max(a, b, 0.9 + (both - 0.9) * 0.5) / both);
        r *= f; p *= f;
      }
    }
    const sunk = ground && H.sinceLanding > 0.8 ? Math.min(k.maxSink * 0.2, Math.abs(p) * this.arm * (p > 0 ? 0.3 : 0.1)) : 0;
    out.roll = r; out.pitch = p; out.heave = heave - sunk;
    return out;
  }
}

const all = new WeakMap<Chassis, Weight | null>();

export function shift(c: Chassis, k: Springs, roll: number, pitch: number, heave: number, base: number, lift: number, dt: number) {
  let W = all.get(c);
  if (W === undefined) all.set(c, (W = CARS.has(tuneOf(c.spec)) ? new Weight(c) : null));
  if (W) return W.step(dt, c, k, roll, pitch, heave, base, lift);
  out.roll = roll; out.pitch = pitch; out.heave = heave;
  return out;
}
