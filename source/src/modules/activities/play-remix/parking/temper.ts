import { clamp } from '../../packs/roadtrips/routes.ts';

export type Blow = 'graze' | 'bump' | 'crunch';

export const severity = (speed: number) => clamp((Math.abs(speed) - 0.3) / 4.2, 0.08, 1);
export const blowOf = (k: number): Blow => (k < 0.3 ? 'graze' : k < 0.65 ? 'bump' : 'crunch');

export const cost = (sting: number, k: number) => Math.max(1, Math.round(sting * (0.3 + 1.3 * k)));

export const shuffle = (shifts: number, slack: number) => { const n = Math.max(0, shifts - slack * 0.5); return Math.min(30, 0.6 * n * n); };

export class Patience {
  left = 1;
  readonly mend: number;
  constructor(mend = 0.02) { this.mend = mend; }
  wear(k: number) { this.left = clamp(this.left - 0.45 * k); return this.left; }
  cheer(k: number) { this.left = clamp(this.left + k); }
  tick(dt: number) { this.left = clamp(this.left + this.mend * dt); }
  get mood(): 0 | 1 | 2 { return this.left > 0.65 ? 0 : this.left > 0.3 ? 1 : 2; }
}

export const MOST_LOST = 40;

export const alarmAt = (speed: number, gap: number) => clamp((Math.abs(speed) - 3.9) / 2) * clamp((7 - gap) / 2);
