import { springsOf } from '../drive3c/springs.ts';
import type { Car } from '../vehicle.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const LEAN = 0.042;
const MOST = 0.04;
const SINK = 0.012;

export class Rock {
  private v: Car | null = null;
  private w = 10.5;
  private give = 1;
  private lean = 0;

  begin(v: Car) {
    this.v = v.spec.two || v.spec.mass >= 6000 ? null : v;
    if (!this.v) return;
    this.w = v.chassis?.arcade?.active ? springsOf(v.spec).w : 10.5;
    this.give = clamp(1500 / Math.max(1, v.spec.mass), 0.5, 1.15);
  }

  end() { this.v = null; }

  shove(side: number, k: number, sink = 0) {
    const v = this.v;
    if (!v) return;

    const dir = -Math.sign(side), want = Math.min(MOST, LEAN * k * this.give), left = Math.max(0, want - Math.max(0, v.roll * dir)) * 2.4 * this.w;
    if (v.rollV * dir < left) v.rollV = dir * left;
    if (sink) v.heaveV = clamp(v.heaveV - SINK * 2.2 * this.w * sink * this.give, -0.8, 0.8);
  }

  update(dt: number, side: number, pull: number, hard: number) {
    const v = this.v;
    if (!v || !(dt > 0)) return;
    const h = Math.min(dt, 0.05), goal = -side * LEAN * this.give * clamp(pull, -1, 1) * clamp(hard, 0, 1);
    this.lean += (goal - this.lean) * (1 - Math.exp(-30 * h));
    if (Math.abs(this.lean) < 1e-4) { this.lean = 0; return; }
    const load = this.w * this.w * h;
    v.rollV += this.lean * load;
    v.heaveV -= Math.abs(this.lean) * (SINK / LEAN) * load;
  }
}
