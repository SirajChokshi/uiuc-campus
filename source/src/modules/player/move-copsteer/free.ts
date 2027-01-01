
export const TOUCH = 0.5;
export const PRESS = 2.5;
const DROP = 4.5;

export class Bumper {
  pace = Infinity;

  reset() { this.pace = Infinity; }

  want(dt: number, speed: number, gap: number, brake: number, floor = 0) {
    if (gap > TOUCH * 3) this.pace = Infinity;
    if (this.pace === Infinity) {
      if (gap > TOUCH) return Math.max(0, speed - Math.min(DROP, 1 + gap));
      this.pace = speed;
    }
    this.pace = Math.max(Math.min(floor, speed), Math.min(this.pace, speed) - brake * dt, speed - PRESS);
    return Math.max(0, this.pace);
  }
}

export const LETGO = 0.3;

export function knockLeft(t: number) {
  const u = Math.min(1, Math.max(0, t / LETGO));
  return 1 - u * u * (3 - 2 * u);
}
