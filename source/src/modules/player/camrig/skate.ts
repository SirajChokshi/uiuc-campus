import { wrapAngle } from '../../../core/geo.ts';
import type {} from '../../skate/api.ts';
import { clamp, damp, ramp, Spring, Track } from './math.ts';

export interface SkateView { readonly riding?: boolean; readonly phase?: string; readonly speed?: number }

const FULL = 14;

export class SkateFrame {
  weight = 0;
  dist = 0;
  drop = 0;
  tilt = 0;
  fov = 0;
  turn = 0;
  grip = 0;
  private mix = new Spring();
  private pace = new Spring();
  private low = new Spring();
  private pull = new Spring();
  private sense = new Track();
  private goal = 0;
  private rate = 0;
  private on = 0;
  private tracking = false;

  reset() {
    this.weight = this.dist = this.drop = this.tilt = this.fov = this.turn = this.grip = this.rate = this.on = 0; this.tracking = false;
    this.mix.set(0); this.pace.set(0); this.low.set(0); this.pull.set(0);
  }

  update(dt: number, k: SkateView | undefined, yaw: number, heading: number, idle: number, free: boolean, snap: boolean) {
    const go = (s: Spring, x: number, t: number) => (snap ? s.set(x) : s.to(x, t, dt));
    const riding = !!k?.riding, phase = k?.phase ?? 'roll', speed = Math.abs(k?.speed ?? 0);
    const w = (this.weight = go(this.mix, riding ? 1 : 0, riding ? 0.35 : 0.45));
    this.turn = this.grip = 0;
    if (!riding && w < 2e-3) { this.reset(); return; }
    const pace = go(this.pace, riding ? ramp(2, FULL, speed) : this.pace.x, 0.6);
    const low = go(this.low, riding ? +(phase === 'bail') : this.low.x, 0.4);
    const pull = go(this.pull, riding ? +(phase === 'grind') : this.pull.x, 0.5);
    this.dist = w * (-0.6 + pace * 0.25 + pull * 0.2 + low * 0.8);
    this.drop = w * (0.42 + low * 0.3);
    this.tilt = w * 0.05;
    this.fov = w * (1.5 + pace * 5.5);

    if (!riding) { this.rate = 0; this.on = 0; this.tracking = false; return; }
    this.on += dt;
    if (!this.tracking) { this.goal = this.sense.set(heading); this.tracking = true; }
    else {
      const step = wrapAngle(heading - this.goal);
      this.goal += step;
      if (Math.abs(step) > 8 * dt + 0.2) this.sense.shiftLast(step);
      this.sense.to(this.goal, 0.3, dt, 0, 10, 3);
    }
    if (dt <= 0) return;
    if (!free || idle <= 0) { this.rate = 0; return; }
    const grip = (this.grip = phase === 'bail' ? 0 : ramp(0.7, 1.5, idle) * Math.max(ramp(0.3, 2.5, speed), this.on < 1.2 ? 0.8 : 0));
    const rolling = phase === 'roll' || phase === 'manual';
    const lead = rolling ? clamp(this.sense.rate * 0.14, -0.3, 0.3) : 0;
    const want = clamp(wrapAngle(heading + lead - yaw) * 4.5, -5, 5) * grip;
    this.rate += (want - this.rate) * damp(9, dt);
    this.turn = this.rate * dt;
  }
}
