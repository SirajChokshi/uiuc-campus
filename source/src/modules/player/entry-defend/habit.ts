import type { Coming } from '../brawl/api.ts';
import { clamp, type Move } from '../melee/rules.ts';

export const big = (m: Move) => m.name === 'haymaker';

export class Habit {
  since = 9;
  rush = 0;
  same = 0;
  calm = 1; fresh = 0.5;
  private seen: string[] = [];
  private run = 0; private last = 0; private gap = 0; private wasBig = false; private any = false;

  tick(dt: number) {
    this.since += dt;
    if (this.since > 0.7) this.rush = Math.max(0, this.rush - dt * 0.6);
    this.same = Math.max(0, this.same - dt * 0.05);
  }

  saw(c: Coming) {
    const gap = this.since, heavy = big(c.m), opens = heavy || c.step <= 1 || gap > 0.75;
    this.since = 0;
    if (gap < 0.75) this.rush = Math.min(1, this.rush + (c.counter ? 0.1 : 0.3));
    this.calm = clamp((gap - 0.6) / 0.8, 0, 1);
    let fresh = 0.5;
    if (this.any) {
      const repeats = this.seen.filter((k) => k === c.m.clip).length;
      fresh = repeats === 0 ? 0.8 : repeats === 1 ? 0.45 : 0.1;
      if (heavy !== this.wasBig) fresh = 1;
      if (opens) {
        const rote = (this.last === this.run ? 0.5 : 0) + (this.gap && Math.abs(gap - this.gap) < 0.25 ? 0.5 : 0);
        if (this.gap) this.same = clamp(this.same + (rote - 0.45) * 0.7, 0, 1);
        this.last = this.run;
        this.gap = Math.min(gap, 4);
        fresh = clamp(fresh + (0.4 - this.same) * 0.6, 0, 1);
      }
    }
    this.run = opens ? 1 : this.run + 1;
    this.fresh = fresh; this.wasBig = heavy; this.any = true;
    this.seen.push(c.m.clip); if (this.seen.length > 4) this.seen.shift();
  }
}
