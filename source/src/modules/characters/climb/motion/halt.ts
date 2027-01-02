import { clamp, damp, ease } from '../../motionfx/pose.ts';
import { Mass } from './spring.ts';

export class Halt {
  k = 0;
  swing = 0;
  lean = 0;
  private t = 9; private from = 0; private was = false; private held = 0; private lean0 = 0;
  private trunk = new Mass(); private arm = new Mass();

  reset() {
    this.trunk.clear(); this.arm.clear();
    this.k = this.swing = this.lean = this.from = this.held = this.lean0 = 0; this.t = 9; this.was = false;
  }

  update(want: number, speed: number, peak: number, dt: number) {
    if (dt <= 0) return;
    const on = want > 0.5;
    if (!on && this.was) {
      this.from = ease(2.2, 6.5, Math.max(speed, peak)) * ease(0.2, 0.6, this.held);
      this.t = 0;
    }
    if (on) this.from -= this.from * damp(12, dt);
    this.held = on ? this.held + dt : 0;
    this.was = on;
    this.t += dt;
    this.k = this.from * (1 - ease(0.7, 1.2, this.t));
    this.swing = clamp(this.arm.step(0.16 * this.from * ease(0.1, 0.35, this.t) * (1 - ease(0.4, 0.75, this.t)), 10, 0.4, dt), -0.1, 0.3);
  }

  carry(shown: number, dt: number) {
    if (dt <= 0) return this.lean;
    if (this.k < 0.01) { this.lean0 = shown; this.trunk.clear(shown); return (this.lean = 0); }
    const goal = shown + Math.max(0, this.lean0 * 0.8 - shown) * (1 - ease(0.15, 0.8, this.t));
    this.trunk.step(goal, 8, 0.55, dt);
    return (this.lean = clamp(this.trunk.x - shown, -0.08, 0.25) * this.k);
  }
}
