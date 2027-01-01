import { LIMIT, Patience, Voice, ramp, type Mood } from '../../play-patience/patience.ts';
import type { Offence } from '../api.ts';
import { weigh } from '../justice/rules.ts';

const LINES: Record<Mood, readonly string[]> = {
  easy: ['Whoa, watch the elbows!', 'Hey! Personal space, even at speed!', 'Oof! Was that your warm-up?'],
  sore: ['Hey! It’s a race, not a brawl!', 'Foul! That’s a foul!', 'Race with your legs!'],
  cross: ['I’m about to call this whole thing off!', 'Keep your hands off me!', 'This stopped being friendly!'],
  done: ['That’s it. Race is off!', 'Nope. I’m not racing a linebacker.'],
};
export const BOOS = ['Boo! Play fair!', 'Hey, I saw that!', 'Did they just hit them?!'];

export class Fouls {
  private temper = new Patience({ settle: 3, recover: 3 });
  private voice: Voice;
  readonly pick: () => number;
  constructor(pick: () => number = Math.random) { this.pick = pick; this.voice = new Voice(pick); }

  take(o: Offence, now: number, behind = false, crowd = false) {
    const w = weigh(o), force = Number.isFinite(o.force) ? o.force : 0.5;
    const out = !!o.down || !!o.ko || w !== 'light';
    const cost = out ? LIMIT : ramp(force, 0.3, 0.6, 38, 68) + (behind ? 8 : 0) + (crowd ? 6 : 0);
    const f = this.temper.note(cost, now);
    return { out: f.mood === 'done', mood: f.mood, line: this.voice.say(LINES[f.mood]) };
  }
}
