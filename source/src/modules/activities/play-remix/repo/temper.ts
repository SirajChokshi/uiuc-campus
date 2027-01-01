import { LIMIT, Patience, ramp, Voice, type Felt, type Mood, type Temper } from '../../play-patience/patience.ts';
import { clamp } from './rules.ts';

export { ramp };
export type Grumbles = { easy: readonly string[]; sore: readonly string[]; cross: readonly string[]; done?: readonly string[] };

export class Grudge {
  private p: Patience;
  private voice: Voice;
  private most: number;
  worst = 0;
  constructor(rng?: () => number, t: Temper = {}, most = 95) { this.p = new Patience(t); this.voice = new Voice(rng); this.most = most; }

  note(cost: number, now: number, seen = 1, cap = this.most): Felt {
    const f = this.p.note(cost, now, seen, cap);
    this.worst = Math.max(this.worst, f.strain);
    return f;
  }
  strain(now: number) { return this.p.strain(now); }
  mood(now: number) { return this.p.mood(now); }
  soothe(points: number, now: number) { this.p.soothe(points, now); }
  clear() { this.p.clear(); }
  say(lines: Grumbles, mood: Mood) { return this.voice.say(lines[mood] ?? lines.cross); }
  dock(most: number, from = 40) { return ramp(this.worst, from, LIMIT, 0, most); }
}

export const blow = (kind: string, speed: number) => clamp(ramp(speed, 2, 14, 0.3, 1) * (kind === 'tbone' || kind === 'headon' ? 1.3 : kind === 'pit' ? 1.1 : kind === 'side' ? 0.85 : 0.75));
