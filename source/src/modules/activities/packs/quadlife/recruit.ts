import { RUSH } from '../../nwater/duel.ts';
import { clamp, type Ladder } from './score.ts';

export const FAIR: Ladder & { seconds: number; reach: number; call: number; cool: number; heard: number } = {
  bronze: 1200, silver: 3200, gold: 5500, seconds: 70, reach: 2.2, call: 6, cool: 4, heard: 5,
};

export type Wish = 0 | 1 | 2;

export const CLUBS = [
  { name: 'Acorn Appreciation Society', short: 'ACORN SOCIETY', color: '#2a8a60', pitch: 'We meet Tuesdays to admire acorns.' },
  { name: 'Paper Rocket Guild', short: 'PAPER ROCKETS', color: '#6d55d9', pitch: 'Fold it, launch it, chase it.' },
  { name: 'Midnight Pancake Crew', short: 'MIDNIGHT PANCAKES', color: '#c96d12', pitch: 'Pancakes every Friday at midnight.' },
  { name: 'Cloud Spotters Union', short: 'CLOUD SPOTTERS', color: '#2b7fc0', pitch: 'That one looks like a bike.' },
];

export type Mood = 'keen' | 'busy' | 'nope' | 'star';
const OPENING: Mood[] = ['keen', 'keen', 'nope', 'keen', 'busy', 'keen', 'nope', 'keen', 'busy', 'keen'];

export class Dealer {
  n = 0;
  private sinceStar = 0;
  private last: Mood = 'keen';
  next(progress: number, r: number): Mood {
    let m: Mood;
    if (this.n < OPENING.length) m = OPENING[this.n];
    else if (this.sinceStar >= 11) { m = 'star'; this.sinceStar = 0; }
    else {
      const p = clamp(progress, 0, 1), nope = 0.22 + 0.12 * p, busy = 0.24 + 0.14 * p;
      m = r < nope ? 'nope' : r < nope + busy ? 'busy' : 'keen';
      if (m === 'nope' && this.last === 'nope') m = 'keen';
    }
    if (m !== 'star') this.sinceStar++;
    this.n++;
    return (this.last = m);
  }
}
export const interval = (progress: number, open: number) => (1.3 - 0.4 * clamp(progress, 0, 1)) * (open < 3 ? 0.5 : open >= 5 ? 6 : 1);
export const pace = (mood: Mood, progress: number) => ({ keen: 1.4, busy: 1.6, nope: 1.6, star: 3.2 })[mood] * (1 + 0.2 * clamp(progress, 0, 1));

export type Outcome = { kind: 'signed' | 'wrong' | 'deaf' | 'other'; points: number };
const BASE: Record<Mood, number> = { keen: 100, busy: 150, nope: 0, star: 250 };
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export const chimeFor = (streak: number) => 523.25 * 2 ** (SCALE[clamp(streak - 1, 0, SCALE.length - 1)] / 12);

export class Sheet {
  score = 0; streak = 0; signed = 0; best = 0; cool = 0; stun = 0;
  gap = 0;
  rush = false;
  wants: Wish[];
  private rng: () => number;
  constructor(rng: () => number = () => 0.4) { this.rng = rng; this.wants = [0]; this.queue(); this.queue(); }
  private queue() { const last = this.wants[this.wants.length - 1]; this.wants.push(((last + 1 + (this.rng() < 0.5 ? 0 : 1)) % 3) as Wish); }
  fits(mood: Mood, wish: Wish) { return mood === 'star' || this.rush || wish === this.wants[0]; }
  skip() { this.wants.shift(); this.queue(); }
  get mult() { return Math.min(2, 1 + Math.floor(this.streak / 5) * 0.5); }
  tick(dt: number) { this.gap = Math.max(0, this.gap - dt); this.cool = Math.max(0, this.cool - dt); this.stun = Math.max(0, this.stun - dt); }
  pitch(mood: Mood, woken = false, wish: Wish = this.wants[0]): Outcome {
    if (mood === 'nope') { this.streak = 0; this.stun = this.gap = 0.8; return { kind: 'wrong', points: 0 }; }
    if (mood === 'busy') return { kind: 'deaf', points: 0 };
    if (!this.fits(mood, wish)) return { kind: 'other', points: 0 };
    if (mood !== 'star') { this.wants.shift(); this.queue(); }
    const points = Math.round((this.rush && mood !== 'star' ? RUSH.base : BASE[woken ? 'busy' : mood]) * this.mult);
    this.gap = this.rush ? RUSH.gap : 0.7;
    this.score += points; this.streak++; this.signed += mood === 'star' ? 3 : 1; this.best = Math.max(this.best, this.streak);
    return { kind: 'signed', points };
  }
  ring() { if (this.cool > 0) return false; this.cool = FAIR.cool; return true; }
}
