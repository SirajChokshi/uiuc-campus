import { approach, ramp, type DriveTune } from '../drive/tune.ts';
import type { Spec } from '../specs.ts';

const SCRUB = 0.35, BITE = 0.12;
const DELAY = 0.2;

export class Haul {
  heft = -1;
  on = 0;
  private from = 0;
  private held: DriveTune | null = null;
  private age = 0;

  reset() { this.on = this.from = 0; if (this.held) this.held.haul = 1; }

  dig(dt: number, s: Spec, t: DriveTune, age: number, commit: number, dwell: number, swept: number, v: number) {
    const plain = commit * t.assist;
    if (this.heft < 0) this.heft = s.joint !== undefined || s.top <= 20 ? 0 : ramp(s.mass, 4500, 10000);
    if (this.heft <= 0) return plain;
    if (age < this.age) this.reset();
    this.age = age;
    if (commit <= 0) { this.reset(); return plain; }
    this.held = t;
    this.from = Math.max(this.from, v);
    const want = dwell > DELAY ? commit : 0;
    this.on = approach(this.on, want, dt * (want > this.on ? 3.5 : 5));
    const k = this.on * this.heft * (1 - ramp(this.from, 18.5, 23));
    t.haul = 1 + BITE * k * ramp(this.from, 8, 12) * ramp(v, 4, 8) * (1 - ramp(swept, 1.8, 3.3));
    return plain + SCRUB * k * ramp(v, 10, 13.5);
  }
}
