import { approach, clamp, smooth } from '../model.ts';
import type { Profile } from '../profile.ts';

export class Steering {
  x = 0;
  held = 0;

  set(x = 0) { this.x = x; this.held = 0; }

  step(to: number, quick: number, analog: boolean, speed: number, dt: number) {
    const x = this.x;
    let next: number;
    if (analog) {
      const goal = Math.sign(to) * Math.pow(Math.abs(to), 1 + 0.35 * smooth(5, 14, speed));
      const d = goal - x, rate = Math.abs(goal) < Math.abs(x) || goal * x < 0 ? 8 : 5;
      next = approach(x, goal, Math.max(rate * quick * dt, Math.abs(d) * (1 - Math.exp(-14 * dt))));
    } else if (to !== 0 && (to * x >= 0) && Math.abs(to) >= Math.abs(x)) {
      const a = Math.abs(x), calm = 1.2 - 0.32 * smooth(4, 15, speed);
      const rate = (3.6 + 3.2 * smooth(0.05, 0.45, a) - 2 * smooth(0.75, 1, a)) * calm * quick;
      next = approach(x, to, rate * dt);
    } else {
      const through = to * x < 0, calm = 1.1 - 0.25 * smooth(6, 16, speed);
      next = approach(x, through ? 0 : to, (through ? 11 : 6.6) * calm * quick * dt);
      if (through && next === 0) next = approach(0, to, 5 * calm * quick * dt);
    }
    this.x = next;
    this.held = Math.abs(to) > 0.75 ? Math.min(2, this.held + dt) : Math.max(0, this.held - dt * 3);
    return this.x;
  }

  get dig() { return smooth(0.15, 0.75, this.held); }
}

export const scrub = (steer: number, dig: number, v: number) => 2.2 * dig * smooth(0.6, 1, Math.abs(steer)) * smooth(7, 14, v);
