import { clamp, hardness, MAX_LEVEL, mix } from '../../packs/jobs/rules.ts';

export interface Tuning {
  length: number; floats: number; incidents: number; crowds: number;
    speed: number;
    zone: number;
    drain: number;
    duty: number;
    pairs: number;
  window: number;
    raids: number;
    ammo: number; bite: number; losses: number;
}

export function tuning(level: number): Tuning {
  const k = hardness(level), n = clamp(Math.round(level), 1, MAX_LEVEL);
  return {
    length: mix(950, 1400, k), floats: n < 3 ? 3 : n < 7 ? 4 : 5, incidents: [3, 3, 3, 3, 4, 4, 4, 4, 5, 5][n - 1], crowds: Math.round(mix(5, 7, k)),
    speed: mix(7.5, 9, k), zone: mix(60, 45, k), drain: mix(0.03, 0.04, k), duty: mix(0.16, 0.22, k), pairs: n < 2 ? 0 : mix(0.35, 0.8, k), window: mix(24, 16, k),
    raids: [3, 3, 3, 4, 4, 4, 4, 5, 5, 5][n - 1], ammo: Math.round(mix(12, 10, k)), bite: mix(1.15, 1.35, k), losses: n < 7 ? 2 : 3,
  };
}

export class Mood {
  value = 0.55; sum = 0; total = 0; held = 0;
    sour = 0;
  t: Tuning;
  constructor(t: Tuning) { this.t = t; }
  tick(dt: number, off: number, duty: 0 | 1 | 2) {
    this.total += dt; this.sum += this.value * dt;
    if (off <= 0 || duty === 2) { this.held += dt; const rest = 0.5 - this.sour * 1.6; if (off <= 0 && this.value < rest) this.value = Math.min(rest, this.value + 0.01 * dt); return; }
    const rate = this.t.drain * clamp(0.7 + off / 80, 0.7, 1.4) * (duty ? this.t.duty : 1);
    this.add(-rate * dt);
  }
    letDown() { this.sour = Math.min(0.3, this.sour + 0.1); }
  add(v: number) { this.value = clamp(this.value + v); }
  crash(force: number) { const loss = Math.min(12, Math.max(0, force - 4)) * 0.008; this.add(-loss); return loss; }
  get average() { return this.total ? this.sum / this.total : this.value; }
}

export const FAILED = 0.35;
export const neglect = (score: number, done: number) => Math.max(0, 0.6 * (1 - clamp(score / FAILED) * 0.6) - done);
export const beaten = (lost: number, t: Tuning, fleet: number) => lost >= t.losses || fleet < 0.3;
export function score(handled: number, spirit: number, finale: number, pace = 1, floats = 1) {
  const h = clamp((handled - 0.15) / 0.75);
  const rest = 0.2 * clamp((spirit - 0.25) / 0.4) + 0.18 * clamp(finale / 0.9) + 0.1 * clamp(pace);
  return Math.min(finale < 0.5 ? 0.75 : 1, clamp(0.55 * h + rest * (0.35 + 0.65 * h) + 0.03 - 0.3 * clamp((0.8 - floats) / 0.6)));
}
export const keeping = (took: number, par: number) => clamp(1 - (took - par) / (par * 0.35));

export const awaits = (off: number, far: number) => off > 15 && far > 90;

export const GATHER = 20;
export const gathering = (off: number, waited: number) => off > 0 && waited < GATHER;

export const payShare = (s: number) => 0.65 + 0.45 * clamp(s);
