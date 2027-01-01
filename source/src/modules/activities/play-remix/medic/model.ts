import { clamp, hardness, mix } from '../../packs/jobs/rules.ts';

export const legTime = (d: number) => d / 12 + 5;
export const allowance = (work: number, level: number) => Math.ceil(work * mix(1.4, 1.15, hardness(level)) + mix(16, 10, hardness(level)));

export const SEATS = 3;
export const kitsAt = (level: number) => (level >= 6 ? 3 : 2);
export const KIT = 0.35;
export const strikesAt = (level: number) => (level <= 3 ? 2 : 3);

export function wavesAt(level: number): number[] {
  if (level <= 1) return [1];
  if (level <= 3) return [1, 1];
  return [1, 2];
}
export const callsAt = (level: number) => wavesAt(level).reduce((a, b) => a + b, 0) + 1;

export const FULL = 0.65;
export const patientScore = (comfort: number, worth: number, bonus = 0, hurt = 0) => clamp(worth * (0.5 + 0.5 * clamp(comfort / FULL)) + bonus - Math.min(0.35, Math.max(0, hurt - 0.04) * 1.2));
export const paceKeep = (secs: number, par: number) => 1 - 0.25 * clamp((secs - par) / Math.max(20, par * 0.8));
export const LOST = 0.15;
export const shiftScore = (mean: number) => clamp((mean - 0.25) / 0.74);
export const payShare = (score: number) => 0.8 + 0.3 * clamp(score);

export const strainCost = (strain: number, fragile: number, level: number) => Math.max(0, strain - 1) * mix(0.025, 0.04, hardness(level)) * fragile;
export const crashCost = (force: number, fragile: number, level: number) => Math.min(9, Math.max(0, force - 3)) * mix(0.014, 0.02, hardness(level)) * Math.min(fragile, 2);

export class RideFeel {
  speed = 0; brake = 0; turn = 0; rough = 0; strain = 0;
  private calm = 0.6;
  hush(t = 0.5) { this.calm = Math.max(this.calm, t); this.brake = this.turn = this.strain = 0; }
  tick(dt: number, speed: number, accel: number, lateral: number, offRoad: boolean) {
    if (dt <= 0) return;
    this.speed = Math.abs(speed);
    if ((this.calm -= dt) > 0 || this.speed < 2) { accel = 0; lateral = 0; }
    const k = 1 - Math.exp(-dt * 6);
    this.brake += (clamp(-accel, 0, 16) - this.brake) * k;
    this.turn += (clamp(Math.abs(lateral), 0, 16) - this.turn) * k;
    this.rough = offRoad ? this.speed : 0;
    const want = Math.max(Math.hypot(this.brake / 7.5, this.turn / 8), this.rough / 7);
    this.strain += (Math.min(2.5, want) - this.strain) * (1 - Math.exp(-dt * 5));
  }
}

export function destValue(comfort: number, perSec: number, secs: number, worth: number, bonus = 0, extra = 0) {
  const left = comfort - perSec * secs;
  if (left <= 0.03) return -1 - secs / 1000;
  return patientScore(left, worth, bonus) + extra - secs * 0.005;
}
