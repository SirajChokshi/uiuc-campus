import { clamp, damp, ramp, Track } from './math.ts';

export class Level {
  x = 0;
  private track = new Track();
  private base = 0;
  private held = 0;

  set(y: number) { this.base = y; this.held = 0; return (this.x = this.track.set(y)); }

  update(y: number, air: number, hop: boolean, dt: number) {
    if (hop) {
      const off = y - this.base;
      this.base += off - clamp(off, -0.2, 1);
      this.held = (y - this.base) * 0.7;
    } else {
      this.held *= 1 - damp(8, dt);
      this.base = y - this.held;
    }
    const goal = y - this.held, err = Math.abs(goal - this.track.x);
    const time = (0.16 + air * 0.14) * (1 - 0.6 * ramp(0.3, 1, err));
    return (this.x = this.track.to(goal, time, dt, 0.6, 6, 40));
  }
}
