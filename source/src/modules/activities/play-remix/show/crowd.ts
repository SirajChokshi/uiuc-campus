import { notice, Patience, ramp, Voice, type Felt, type Mood } from '../../play-patience/patience.ts';
import type { Rule } from './briefs.ts';

export interface Bump { speed: number; force?: number; down?: boolean;   seen?: number;   head?: boolean }

export function bumpCost(b: Bump) {
  const hit = Math.max(ramp(b.speed, 1.5, 14, 12, 70), ramp(b.force ?? 0, 0, 1, 10, 60));
  return hit * (b.down ? 1.3 : 1) * (b.head ? 1.15 : 0.85);
}

export function witnessed(at: { x: number; z: number }, crowd: readonly { position: { x: number; z: number }; yaw: number }[], speed: number) {
  if (!crowd.length) return 1;
  let sum = 0;
  for (const f of crowd) sum += notice(f.position, f.yaw, at, ramp(speed, 2, 12, 0.5, 1), 40);
  return 0.6 + 0.4 * (sum / crowd.length);
}

const FUSE: Partial<Record<Rule, number>> = { clean: 1.15, thrift: 1.1, hype: 0.9, encore: 0.9 };

export class Crowd {
  readonly patience: Patience;
  private last = -Infinity;
  private voice: Voice;
  constructor(rule: Rule, rng: () => number = Math.random) {
    this.patience = new Patience({ fuse: FUSE[rule] ?? 1, settle: 6, recover: 2 });
    this.voice = new Voice(rng);
  }
  bump(b: Bump, now: number): (Felt & { share: number }) | null {
    if (now - this.last < 1.5) return null;
    this.last = now;
    const f = this.patience.note(bumpCost(b), now, b.seen ?? 1);
    return { ...f, share: ramp(f.strain, 15, 90, 0.15, 1) };
  }
  cheer(now: number) { this.patience.soothe(15, now); }
  line(mood: Mood) { return this.voice.say(GASPS[mood]); }
}

export const CALLOUT: Record<Mood, string> = { easy: 'Ooh, close one', sore: 'The crowd winces', cross: 'Boos from the crowd', done: 'The crowd is rattled' };

export const GASPS: Record<Mood, readonly string[]> = {
  easy: ['Whoa! Personal space, superstar!', 'Hey, I just washed these shoes!', 'Easy there, champ!'],
  sore: ['I’m a fan, not a traffic cone!', 'That was way too close!', 'My popcorn! All over the sidewalk!'],
  cross: ['Booo! We came to watch, not dodge!', 'Get this maniac off our curb!', 'I want my ticket money back!'],
  done: ['That’s it, I’m watching from behind a tree!', 'Worst. Front row. Ever.'],
};
