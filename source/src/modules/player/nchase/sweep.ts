import { wrapAngle } from '../../../core/geo.ts';
import { clamp, ease } from '../camrig/math.ts';

const BRAKE = 10;

export class Sweep {
  out = 0;
  private v = 0;
  private t = -1;
  private span = 1;
  private from = 0;
  private carry = 0;

  get going() { return this.t >= 0; }
  stop() { this.t = -1; this.out = this.v = 0; }

  start(left: number, full: number) {
    const cut = this.going;
    this.out = cut ? wrapAngle(left + this.out) : left;
    this.carry = cut ? this.v / BRAKE : 0;
    if (this.carry * this.out < 0) this.carry = clamp(this.carry, -Math.abs(this.out), Math.abs(this.out));
    this.v = this.carry * BRAKE;
    this.from = this.out + this.carry;
    this.span = full * clamp(Math.abs(this.from) / Math.PI, 0.5, 1);
    this.t = 0;
  }

  step(dt: number) {
    this.t += dt;
    if (this.t >= this.span) { this.stop(); return; }
    const u = this.t / this.span, k = this.carry * Math.exp(-BRAKE * this.t);
    this.out = this.from * (1 - ease(u)) - k;
    this.v = (-this.from * 30 * u * u * (1 - u) ** 2) / this.span + k * BRAKE;
  }
}
