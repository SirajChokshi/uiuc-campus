import { approach, ease, mix, ramp, steerToward } from '../drive/tune.ts';

export class Keys {
  private side = 0; private last = 0;
  private held = 0; private idle = 9;
  private row = 0;
  private on = 0;
  private swung = false;
  private light = 1;

  private get crisp() { return this.on * this.light * ramp(this.held, 0.1, 0.2) * (1 - ramp(this.held, 0.3, 0.6)); }

  wind(now: number, to: number, dt: number, v: number, sharp: number, again: number, free: boolean) {
    const side = Math.abs(to) > 0.7 ? Math.sign(to) : 0;
    if (side && side !== this.side) {
      this.row = side === this.last && this.idle < 0.3 && this.held < 0.4 ? Math.min(1, this.row + 0.5) : 0;
      this.swung = to * now < 0;
      this.held = 0; this.last = side;
    }
    this.side = side;
    if (side) { this.held += dt; this.idle = 0; } else this.idle += dt;
    this.light = ramp(sharp, 0.78, 0.98);
    this.on = free && (side || !to) ? ramp(v, 5, 9) : 0;
    if (!this.on || to * now < 0) return steerToward(now, to, dt, v, sharp, again);

    const fast = ramp(v, 6, 30);
    if (Math.abs(to) < Math.abs(now)) {
      const linger = this.on * (1 - ramp(this.held, 0.1, 0.2));
      return approach(now, to, dt * mix(16, 14, fast) * sharp * (1 - 0.15 * linger + 2 * this.crisp));
    }
    if (this.swung) return steerToward(now, to, dt, v, sharp, again);
    const early = sharp < 1 ? 1.1 - 0.1 * sharp : sharp, late = sharp < 1 ? sharp ** 2.2 : sharp;
    const a = Math.abs(now), highway = ramp(v, 26, 38), knee = 0.45;
    const rate = a < 0.1 ? mix(6.5, 5, fast) : a < knee ? mix(4.6, 3.6, fast) - 0.5 * highway : mix(8, 7, fast) - 2 * highway;
    const more = again + 0.4 * this.row * this.on * (1 - ramp(v, 18, 30));
    const pace = a < knee ? early * more * mix(1, 1.12, this.on) : late * mix(1, 0.9, this.on * this.light);
    return approach(now, to, dt * rate * pace);
  }

  even(bite: number, sharp: number) {
    const extra = 0.065 * bite;
    return (1 + extra * mix(1, 0.3, ramp(sharp, 0.75, 1))) / (1 + extra);
  }

  settle(Y: { x: number; v: number }, ask: number, w: number, dt: number, calm: number) {
    if (this.side || Math.abs(ask) > 0.2 || this.idle > 0.4) return Y.x;
    const k = 0.5 * this.crisp * (1 - calm);
    return k > 0 ? ease(Y, ask, w, dt * k) : Y.x;
  }
}
