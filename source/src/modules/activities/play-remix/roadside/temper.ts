import { LIMIT, Patience, ramp, Voice, type Felt, type Mood, type Temper } from '../../play-patience/patience.ts';
import { clamp } from './rules.ts';

export { ramp };
export type Grumbles = { easy: readonly string[]; sore: readonly string[]; cross: readonly string[]; done?: readonly string[] };

export class Grudge {
  private p: Patience;
  private voice: Voice;
  private most: number;
  constructor(rng?: () => number, t: Temper = {}, most = 95) { this.p = new Patience(t); this.voice = new Voice(rng); this.most = most; }
  note(cost: number, now: number, seen = 1, cap = this.most): Felt { return this.p.note(cost, now, seen, cap); }
  strain(now: number) { return this.p.strain(now); }
  left(now: number) { return 1 - this.p.strain(now) / LIMIT; }
  say(lines: Grumbles, mood: Mood) { return this.voice.say(lines[mood] ?? lines.cross); }
}

export const blow = (kind: string, speed: number) => clamp(ramp(speed, 2, 14, 0.3, 1) * (kind === 'tbone' || kind === 'headon' ? 1.3 : kind === 'pit' ? 1.15 : kind === 'side' ? 0.9 : 0.8));
