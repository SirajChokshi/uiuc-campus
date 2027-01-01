import { Patience, ramp, type Felt, type Mood } from '../../play-patience/patience.ts';
import type { Mood as Day } from './cast.ts';

export class Ears {
  readonly patience: Patience;
  private last = -Infinity;
  constructor(m: Pick<Day, 'price'>) { this.patience = new Patience({ fuse: m.price.horn ?? 1, settle: 6, recover: 2.5 }); }

  honk(now: number, why = 0, price = 2): Felt & { points: number } {
    const cost = ramp(now - this.last, 1, 8, 34, 22);
    this.last = now;
    const f = this.patience.note(cost, now, 1 - 0.85 * why);
    const points = f.strain < 45 ? 0 : Math.max(1, Math.round(price * ramp(f.strain, 45, 100, 0.5, 1.5)));
    return { ...f, points };
  }
  calm(now: number) { this.patience.soothe(30, now); }
}

export const HONKS: Record<Mood, readonly string[]> = {
  easy: ['Was that honk for me?', 'The horn is for emergencies. Not greetings.', 'Oh! That startled my pencil.'],
  sore: ['Must we serenade the whole street?', 'My ears were enjoying the quiet.', 'That horn has said quite enough.'],
  cross: ['Excessive honking. Noted in ink.', 'I can hear my own fillings ringing!', 'Take your hand off that poor horn.'],
  done: ['My clipboard is vibrating. So am I.', 'Enough honking! The pigeons have filed a complaint.'],
};

export const EDGE = ['My pencil is down to a nub. Steady now.', 'You are on thin, thin asphalt.'];
export const UNTESTED = ['I suppose the horn remains a mystery. *sigh*', 'No honk. I’ll assume it works. Grudgingly.'];
export const STRAYED = ['Lost, are we? Let’s pretend that detour was scenic.', 'Back on the route. My nerves will follow shortly.'];
