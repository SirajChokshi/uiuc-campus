import { clamp, ease } from './arc.ts';

export class HopView {
  x = 0;
  private base = NaN;

  update(y: number, grounded: boolean, dt: number, reset: boolean) {
    if (reset || !(Math.abs(y - this.base) < 3)) { this.base = y; return (this.x = 0); }
    if (dt <= 0) return this.x;
    const off = y - this.base;
    if (grounded) this.base += off * (1 - Math.exp(-12 * dt));
    else if (off < 0) this.base = y;
    const goal = grounded ? 0 : clamp(off, 0, 2) * 0.3 * (1 - ease(0.9, 1.6, off));
    this.x += (goal - this.x) * (1 - Math.exp(-(goal > this.x ? 14 : 7) * dt));
    return this.x;
  }
}
