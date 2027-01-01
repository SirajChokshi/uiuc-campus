import type { Character } from '../drive/balance.ts';
import { clamp, follow, ramp, torque } from '../drive/tune.ts';

const PACE = 15.8;

const OPEN: Record<Character['drive'], number> = { rear: 0.4, front: 0.36, all: 0.3 };

const recover = (pace: number, v: number, most = 2.4) => Math.min(most, Math.max(0, pace - v) * 1.3);

export class Pedal {
  private eased = 0;
  private strong = 0;
  private gain = 0;

  arc(most: number, dt: number, k: Character, sustain: boolean, age: number, v: number, pull: number, gas: number, top: number) {
    if (!sustain) return most;
    const ratio = pull / (5.94 * torque(clamp(v, 8, 36) / 48, 0)) - 1;
    const strong = ratio > 0 ? ramp(ratio, 0.06, 0.55) : -ramp(-ratio, 0.1, 0.4);
    if (age < dt * 1.5) { this.eased = this.gain = 0; this.strong = strong; }
    this.strong = follow(this.strong, strong, 3, dt);
    if (gas > 0.12) {
      const want = 1 - ramp(gas, 0.15, 0.9);
      this.eased = follow(this.eased, want, 8, dt);
      if (want === 0 && this.eased < 1e-3) this.eased = 0;
    }
    if (this.eased === 0 && this.gain <= 0) return most;
    const open = OPEN[k.drive] * (1 + 0.12 * this.strong) * this.eased * ramp(age, 0.5, 1.0);
    const keep = 1 + (0.5 * Math.max(0, this.gain)) / Math.max(8, v);
    return Math.min(Math.max(most, top), most * keep) * (1 - open);
  }

  push(push: number, dt: number, sustain: boolean, age: number, v: number, gas: number, held: number, from: number) {
    const s = this.strong, on = ramp(age, 1.4, 2.6);
    if (!sustain || gas <= 0.12 || on === 0 || Math.abs(s) < 1e-3) return push;
    const plain = Math.min(PACE, from);
    let add: number;
    if (s > 0) {
      const lift = 2.4 * s, pace = Math.min(PACE + lift, from + 1.5 * lift);
      const more = recover(pace, v, 2.4 + 0.6 * s) - recover(plain, v) * ramp(age, 1.2, 1.8);
      const less = Math.max(0, v - 22) * 0.08 - Math.max(0, v - 22 - 2 * lift) * 0.08;
      add = (more + less) * ramp(held, 0.5, 0.95);
    } else {
      const pace = Math.min(PACE + 2 * s, from + s);
      add = (recover(pace, v) - recover(plain, v)) * ramp(age, 1.2, 1.8) * held + 0.5 * s * ramp(v, 10, 14);
    }
    add *= on;
    this.gain = clamp(this.gain + add * dt, 0, 3);
    return push + add;
  }
}
