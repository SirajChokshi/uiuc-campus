import { clamp, hardness, mix } from '../packs/jobs/rules.ts';

export const STEP = 100;
export const CRAWL = 7;

export class Streak {
  run = 0; n = 0; best = 0;
  get share() { return clamp(this.run / STEP); }
  feed(d: number, lean: number, hurt: boolean) {
    if (hurt) { this.run = 0; this.n = 0; return 0; }
    if (lean < 0.85) this.run += Math.max(0, d);
    if (this.run < STEP) return 0;
    this.run -= STEP; this.n++; this.best = Math.max(this.best, this.n);
    return this.n;
  }
  bonus(d: number) { this.run += d; }
}

export const patchGap = (level: number) => mix(230, 170, hardness(level));
export const patchHarm = (speed: number, braced: boolean, level: number) => (speed <= CRAWL ? 0 : Math.min(0.04, 0.01 + (speed - CRAWL) * mix(0.003, 0.005, hardness(level))) * (braced ? 0 : 1));
