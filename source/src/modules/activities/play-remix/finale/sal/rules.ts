import { grade } from '../../../missions/career.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Drowse {
  awake: number;
  private sink: number;
  private lift: number;
  constructor(heat: number, start = 0) { this.awake = start; this.sink = 0.1 + heat * 0.04; this.lift = 0.34 - heat * 0.05; }
  toot() { this.awake = clamp(this.awake + this.lift, 0, 1); }
  tick(dt: number) { this.awake = clamp(this.awake - this.sink * dt, 0, 1); }
  get up() { return this.awake >= 0.999; }
}

export function rollSpeed(gap: number, t: number, heat: number, drag = 1) {
  const top = (6.4 + heat * 0.5) * drag * clamp(1.15 - t / 18, 0.35, 1.15);
  return gap > 22 ? top * 0.3 : gap > 12 ? top * 0.65 : top;
}

export const rollMark = (t: number, par: number) => grade(par / Math.max(1, t), 0.55, 1);
export const haulMark = (got: number, of: number) => grade(got / Math.max(1, of), 0.6, 1);
