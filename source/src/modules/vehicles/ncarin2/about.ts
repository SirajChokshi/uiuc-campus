import { approach, clamp, mix, ramp, type DriveTune } from '../drive/tune.ts';

const SLOW = 6.5;

export class About {
  more = 1;
  private on = 0;
  private hold = 0;
  private side = 0;
  private swept = 0;
  private off = 0;
  private share = 0;
  private cap = 0;

  reset() { this.on = this.hold = this.side = this.swept = this.off = this.share = this.cap = 0; this.more = 1; }

  step(dt: number, age: number, t: DriveTune, help: number, steer: number, v: number, rate: number, grip: number, free: boolean) {
    if (age <= dt) this.reset();
    if (!this.side && !this.on && (v >= SLOW || help <= 0.3)) return false;
    const ok = free && t.assist > 0 && !t.bendy, side = help > 0.3 ? Math.sign(steer) : 0;
    if (this.side) {
      if (!ok || side === -this.side) this.side = 0;
      else if (side !== this.side) { if ((this.off += dt) > 0.25) this.side = 0; }
      else this.off = 0;
    }
    if (!this.side && side && ok && v < SLOW) {
      const radius = t.wheelbase / Math.tan(t.lock), entry = ramp(v, 4, SLOW);
      this.side = side; this.swept = this.off = 0;
      this.cap = clamp(Math.min(radius * t.spin * 0.85, Math.sqrt(grip * radius * 0.9)), 5, 12) + 5 * entry;
      this.share = 1 - entry * entry;
    }
    if (this.side) this.swept += Math.max(0, rate * this.side) * this.more * dt;
    const want = this.side && side === this.side ? this.share * ramp(help, 0.3, 0.9) * ramp(this.swept, 1.2, 1.7) * (1 - ramp(this.swept, 3.2, 4.2)) : 0;
    this.on = approach(this.on, want, dt * (want > this.on ? 8 : 10));
    this.hold = this.on * (1 - ramp(this.swept, 2.4, 3.1));
    const room = Math.max(0, (grip * 1.1) / Math.max(0.1, Math.abs(rate) * v) - 1);
    this.more = 1 + Math.min(room, 0.2 * this.on * t.assist * ramp(v, 3, 5));
    return this.on > 0;
  }

  pull(a: number, v: number) { return a > 0 ? mix(a, a * (1 - ramp(v, this.cap - 1, this.cap)), this.hold) : a; }

  drag(v: number) { return this.hold * clamp((v - this.cap) * 2, 0, 4.5); }
}
