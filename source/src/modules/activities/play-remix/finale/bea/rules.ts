import { friendly } from '../../../peaceful-story/words.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { Patience, ramp } from '../../../play-patience/patience.ts';
import { clamp } from '../../../packs/story/rules.ts';
import type { CrewId } from '../contract.ts';

export type Pick = 'bold' | 'safe';
const at = <T>(heat: number, l: readonly [T, T, T]) => l[clamp(Math.round(heat), 0, 2)];


export interface Tune { need: number; width: number; sweep: number; start: number; spare: number }

export function tuneFor(heat: number, ally?: CrewId, ease = 1): Tune {
  return {
    need: at(heat, [6, 7, 8]),
    width: at(heat, [0.36, 0.33, 0.3]) * (ally === 'arlo' ? 1.35 : 1) / ease,
    sweep: at(heat, [0.6, 0.68, 0.75]) * ease,
    start: ally === 'sal' ? 2 : 0,
    spare: 5,
  };
}
export const encoreFor = (t: Tune): Tune => ({ need: 3, width: t.width * 0.9, sweep: t.sweep * 1.1, start: 0, spare: 2 });

export class Overture {
  readonly tune: Tune;
  hits = 0; misses = 0;
  cue = 0.6;
  private phase = 0;
  private rest = 0.8;
  private rng: () => number;
  constructor(tune: Tune, rng: () => number) { this.tune = tune; this.rng = rng; this.move(0); }

  get needle() { const k = this.phase % 2; return k < 1 ? k : 2 - k; }
  get ready() { return this.rest <= 0; }
  get fill() { return clamp((this.tune.start + this.hits) / this.tune.need, 0, 1); }
  get won() { return this.tune.start + this.hits >= this.tune.need; }
  get over() { return this.won || this.misses >= this.tune.spare; }
  get off() { return Math.abs(this.needle - this.cue) / (this.tune.width / 2); }

  tick(dt: number) { this.rest -= dt; this.phase += dt * this.tune.sweep; }
  honk(): 'perfect' | 'good' | 'miss' | null {
    if (!this.ready || this.over) return null;
    const off = this.off;
    if (off > 1) { this.misses++; this.rest = 0.6; return 'miss'; }
    this.hits++; this.rest = 0.9; this.move(this.needle);
    return off < 0.45 ? 'perfect' : 'good';
  }
  private move(from: number) {
    const h = this.tune.width / 2 + 0.04;
    let c = h + this.rng() * (1 - 2 * h);
    if (Math.abs(c - from) < 0.3) c = from < 0.5 ? Math.min(1 - h, from + 0.45) : Math.max(h, from - 0.45);
    this.cue = c;
  }
  static par(t: Tune) { return 3 + (t.need - t.start) * 1.8; }
}

export function overtureScore(main: Overture, encore?: Overture): { score: number; choice?: Pick; note: string } {
  const base = 1 - main.misses * 0.1;
  if (!main.won) return { score: Math.max(0.25, 0.2 + main.fill * 0.4), note: 'Gerald honked off-key' };
  if (!encore) return { score: clamp(base * 0.85, 0.5, 0.85), choice: 'safe', note: 'A tidy horn overture' };
  if (encore.won) return { score: clamp(base + 0.05 - encore.misses * 0.05, 0.75, 1), choice: 'bold', note: 'Gerald’s legendary encore' };
  return { score: clamp(base * 0.7, 0.4, 0.7), choice: 'bold', note: 'An encore too far' };
}


export const crowdSize = (heat: number) => at(heat, [4, 5, 5]);
export const marksFor = (heat: number) => at(heat, [4, 5, 5]);
export const markTime = (metres: number, heat: number, ally?: CrewId, ease = 1) => (metres / 4.2 + at(heat, [2.2, 1.8, 1.5]) + (ally === 'arlo' ? 1.2 : 0)) / ease;

export class Vamp {
  private readonly p = new Patience({ settle: 4, recover: 5 });
  stall(metres: number, now: number) {
    const room = 100 - this.p.strain(now);
    if (room < 30) return 0;
    const secs = Math.min(ramp(metres, 3, 20, 1.5, 4), room / 20);
    this.p.note(secs * 20, now);
    return secs;
  }
  breathe(now: number) { this.p.soothe(25, now); }
  mood(now: number) { return this.p.mood(now); }
}

export function sceneScore(hits: number, of: number): { score: number; note: string } {
  const k = of ? hits / of : 1;
  return { score: clamp(0.3 + 0.7 * k, 0, 1), note: k >= 1 ? 'A flawless two-hander' : k >= 0.6 ? 'Bea shared the spotlight' : 'Mostly improvised' };
}
export const lureScore = (seconds: number, par: number) => ({ score: clamp(0.85 - Math.max(0, seconds - par) * 0.02, 0.6, 0.85), note: friendly('Fans bribed with muffins') });


export const flyerCount = (heat: number) => at(heat, [6, 7, 8]);
export const raiderCount = (heat: number) => at(heat, [2, 2, 3]);
export const raiderPace = (heat: number, ease = 1) => at(heat, [2.2, 2.5, 2.8]) * ease;

export function flyerScore(saved: number, of: number, golden: boolean) {
  const k = (saved + (golden ? 1 : 0)) / Math.max(1, of);
  return { score: clamp((k - 0.15) / 0.6, 0.25, 1), note: saved === of ? 'Every flyer rescued' : golden ? 'The golden playbill saved' : `${saved} of ${of} flyers saved` };
}

export function tourLength(from: XZ, pts: readonly XZ[]) {
  const left = [...pts];
  let p = from, sum = 0;
  while (left.length) {
    left.sort((a, b) => dist(a, p) - dist(b, p));
    const q = left.shift()!;
    sum += dist(p, q); p = q;
  }
  return sum;
}
