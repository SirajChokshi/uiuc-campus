import { grade } from '../../../missions/career.ts';
import { Patience, ramp, type Mood } from '../../../play-patience/patience.ts';
import { clamp } from '../../../packs/story/rules.ts';

export const BUDGET = 28;
export const SPRINT = 5.8;
export const GRAB = 2.8;


export class Rascal {
  s: number;
  readonly start: number;
  end: number;
  v = 0;
  t = 0;
  puff = 1;
  halt = 0;
  burst = 0.9;
  waiting = false;
  slips = 0;
  readonly escapes: number;
  private readonly tire: number;
  private readonly top: number;
  private gloatAt: number;

  constructor(start: number, end: number, heat: number) {
    this.start = this.s = start; this.end = Math.max(end, start + 1);
    this.escapes = 1;
    this.tire = [0.36, 0.33, 0.3][heat];
    this.top = [8.6, 9, 9.4][heat];
    this.gloatAt = heat > 0 ? 0.62 : 2;
  }
  get share() { return clamp((this.s - this.start) / Math.max(1, this.end - this.start), 0, 1); }
  get cornered() { return this.s >= this.end - 0.01; }
  get tired() { return this.puff <= 0 || this.cornered; }

  tick(dt: number, me: number, pace: number) {
    this.t += dt;
    const gap = this.s - me;
    if (this.cornered) { this.v = this.halt = 0; this.waiting = false; return; }
    if (this.share >= this.gloatAt) { this.gloatAt = 2; this.halt = 0.9; }
    if (this.halt > 0) {
      this.halt -= dt; this.v = 0;
      if (gap < 4) this.halt = 0;
      return;
    }
    this.burst -= dt;
    this.waiting = this.burst <= 0 && (this.waiting ? gap > 9 : gap > 15);
    if (this.waiting) { this.v = 0; return; }
    const hard = pace > SPRINT && gap < 15;
    if (this.burst <= 0) this.puff = Math.max(0, this.puff - dt * (hard ? this.tire : gap < 16 && pace > 2 ? this.tire * 0.65 : 0));
    let want: number;
    if (this.burst > 0) want = gap > 9 ? 0 : 10;
    else if (this.puff <= 0) want = 2.4;
    else {
      const lead = hard ? 3.8 + 3.6 * this.puff : 7.5;
      want = clamp(pace + (lead - gap) * 1.2, 3.4, this.top);
      if (gap < 3.4) want = 10.5;
    }
    this.v += clamp(want - this.v, -18 * dt, 26 * dt);
    this.s = Math.min(this.end, this.s + this.v * dt);
  }

  reached(d: number) { return this.t > 1 && this.burst <= 0 && d < (this.cornered ? GRAB + 1 : GRAB) && (this.tired || d < 1.3); }
  get slippery() { return this.slips < this.escapes && !this.cornered && this.end - this.s > 14; }
  slip() { this.slips++; this.puff = 0.8; this.burst = 1; this.halt = 0; }
  pose(secs: number, cost: number) { this.halt = secs; this.puff = Math.max(0, this.puff - cost); }
  block(at: number) { this.end = Math.max(this.s + 0.5, Math.min(this.end, at)); }
}

export const receiptWorth = (n: number) => BUDGET / n;
export const chaseScore = (got: number, of: number, quick: boolean) => clamp(0.4 + 0.5 * Math.min(1, got / Math.max(1, of) / 0.75) + (quick ? 0.1 : 0), 0, 1);


export type Way = 'bold' | 'safe';

export class Glue {
  wobble = 0;
  wear = 0;
  readonly way: Way;
  readonly nerves = new Patience({ settle: 2, recover: 8 });
  private readonly shake: number;
  private readonly calm: number;
  private readonly soft: number;
  private grace = 0;
  private t = 0;

  constructor(way: Way, heat: number, cushion = 1, settle = 1) {
    this.way = way;
    this.shake = (way === 'bold' ? [0.34, 0.38, 0.42] : [0.5, 0.58, 0.66])[heat] * cushion;
    this.calm = [0.36, 0.32, 0.28][heat] * settle;
    this.soft = cushion;
  }
  get hurt() { return this.wear > 0; }
  get mood(): Mood { return this.nerves.mood(this.t); }

  tick(dt: number, pace: number): '' | 'crack' {
    this.t += dt; this.grace -= dt;
    if (pace > SPRINT) {
      const k = this.shake * ramp(pace, SPRINT, 8.5, 0.8, 1.1) * dt;
      this.wobble += k;
      if (this.wobble > 0.5) this.nerves.note(k * 30, this.t, 1, 60);
    } else this.wobble = Math.max(0, this.wobble - this.calm * (pace < 1 ? 1.8 : 1) * dt);
    return this.check(ramp(pace, SPRINT, 9, 0.7, 1.1));
  }
  jolt(k: number): '' | 'crack' {
    this.wobble += k * this.soft;
    if (k > 0.1) this.nerves.note(k * 40, this.t, 1, 60);
    return this.check(ramp(k, 0.2, 0.6, 0.7, 1.2));
  }
  private check(hard: number): '' | 'crack' {
    if (this.wobble < 1) return '';
    if (this.grace > 0) { this.wobble = 0.95; return ''; }
    this.grace = 1.2;
    this.wear += hard; this.wobble = 0.35;
    this.nerves.note(45 * hard, this.t);
    return 'crack';
  }
  score(late = false) {
    const top = this.way === 'bold' ? 1 : 0.86;
    return clamp(top - this.wear * 0.2 - (late ? 0.3 : 0), 0.2, 1);
  }
}

export const STEADIED = { cushion: 0.7, settle: 1.3 };

export class Hunch {
  private readonly p = new Patience({ settle: 6, recover: 6 });
  stops(waste: number, now: number) {
    if (this.p.strain(now) >= 40) return false;
    this.p.note(ramp(waste, 1, 10, 25, 60), now);
    return true;
  }
  keen(now: number) { return this.p.strain(now) < 40; }
  mood(now: number) { return this.p.mood(now); }
}

export const setTime = (metres: number, heat: number) => metres / [4.2, 4.4, 4.6][heat] + 2;


export const PRICES: readonly (readonly (readonly number[])[])[] = [
  [[5, 10, 13, 15, 17], [6, 7, 13, 15, 20], [6, 10, 12, 16, 20]],
  [[9, 11, 13, 15, 17], [10, 11, 13, 17, 18], [7, 8, 13, 15, 16]],
  [[6, 9, 13, 15, 17], [7, 9, 12, 16, 17], [5, 11, 12, 16, 19]],
];

export function exact(prices: readonly number[], left = BUDGET): number[][] {
  const out: number[][] = [];
  for (let m = 1; m < 1 << prices.length; m++) {
    const set = prices.map((_, i) => i).filter((i) => m & (1 << i));
    if (set.reduce((t, i) => t + prices[i], 0) === left) out.push(set);
  }
  return out;
}

export function fullest(prices: readonly number[], left: number): { spent: number; set: number[] } {
  let best = { spent: 0, set: [] as number[] };
  for (let m = 1; m < 1 << prices.length; m++) {
    const set = prices.map((_, i) => i).filter((i) => m & (1 << i)), spent = set.reduce((t, i) => t + prices[i], 0);
    if (spent <= left && (spent > best.spent || (spent === best.spent && set.length < best.set.length))) best = { spent, set };
  }
  return best;
}

export const strands = (prices: readonly number[], left: number, i: number) =>
  exact(prices, left).length > 0 && prices[i] < left && !exact(prices.filter((_, j) => j !== i), left - prices[i]).length;

export const wasteOf = (prices: readonly number[], left: number, i: number) => left - prices[i] - fullest(prices.filter((_, j) => j !== i), left - prices[i]).spent;

export const budgetScore = (spent: number) => (spent >= BUDGET ? 1 : clamp(grade(spent, 22, 30), 0.2, 0.78));
