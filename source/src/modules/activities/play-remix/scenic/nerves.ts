import type { Mood as Spirits } from '../../packs/roadtrips/rules.ts';
import type { Cue, Guest } from '../../packs/roadtrips/voices.ts';
import { Patience, ramp, Voice, type Felt, type Mood, type Temper } from '../../play-patience/patience.ts';

type L = readonly string[];
type Graded = Record<Exclude<Mood, 'easy'>, L>;

export const CAP = 90;
const STUNT_CAP = 60;

const TEMPERS: Record<string, Temper> = {
  Imogen: { fuse: 0.8, settle: 4, recover: 2.2 },
  'Uncle Walt': { fuse: 1, settle: 6, recover: 1.6 },
  Rosalind: { fuse: 1.15, settle: 6, recover: 1.8 },
  Bram: { fuse: 0.75, settle: 4, recover: 2.4 },
};

export const RATTLED: Record<string, Graded> = {
  Imogen: {
    sore: ['Okay, my vision board is getting shaky.', 'I’m gripping this seat like it’s my last elective.'],
    cross: ['I would like to drop this class. The class is this car.', 'This is way more extracurricular than I signed up for.'],
    done: ['I’m withdrawing. Effective immediately. Pull over.'],
  },
  'Uncle Walt': {
    sore: ['Easy now. My fillings are older than you.', 'I’ve spilled coffee in places coffee shouldn’t go.'],
    cross: ['Forty years in insurance and this is how it ends?', 'I’m holding the door handle for moral support.'],
    done: ['That’s it. I’m walking. I have excellent sandals.'],
  },
  Rosalind: {
    sore: ['My scarf has lost its composure.', 'Darling, the road is a canvas. Stop stabbing it.'],
    cross: ['This is vehicular vandalism of my inner peace.', 'I am composing a very long letter to your editor.'],
    done: ['Stop the car. I shall walk in dignified silence.'],
  },
  Bram: {
    sore: ['Chat, the footage is getting a little shaky.', 'Bro, my stabilization only goes so far.'],
    cross: ['Okay, even my comment section thinks this is too much.', 'I’m carsick in 4K, dude.'],
    done: ['Stream’s over. I’m getting out. Love you, bye.'],
  },
};

export const STARTLED: Record<string, Record<'easy' | 'sore' | 'cross', L>> = {
  Imogen: { easy: ['Whoa, that person did a little hop.'], sore: ['Those could be my future classmates!'], cross: ['Everyone on the sidewalk is filming us now.'] },
  'Uncle Walt': { easy: ['Mind the folks on foot, friend.'], sore: ['You gave that poor soul a fright.'], cross: ['People are diving for the hedges out there!'] },
  Rosalind: { easy: ['Do mind the pedestrians, darling.'], sore: ['Pedestrians are part of the streetscape!'], cross: ['You’ve scattered half the populace. Ghastly.'] },
  Bram: { easy: ['Careful, potential subscribers on foot.'], sore: ['Dude, you’re jump-scaring my audience.'], cross: ['This is turning into a villain origin video.'] },
};

export const joltCost = (force: number, mine = true) => (force < 3 ? 0 : ramp(force, 3, 16, 8, 50) * (mine ? 1 : 0.4));
export const frightCost = (speed: number, hit: boolean, panic = false) => (hit ? ramp(speed, 3, 18, 25, 55) : ramp(speed, 6, 20, 5, 14) * (panic ? 1.4 : 1));

export interface Felt2 extends Felt {   hurt: number; line: string }

export class Nerves {
  readonly p: Patience;
  private guest: Guest;
  private mood: Spirits;
  private voice: Voice;
  private spoke = -99;
  constructor(guest: Guest, mood: Spirits, dice: () => number = Math.random) {
    this.guest = guest; this.mood = mood; this.voice = new Voice(dice);
    this.p = new Patience(TEMPERS[guest.name]);
  }
  private lose(f: Felt, base: number) {
    const hurt = base * ramp(f.before, 0, 80, 0.7, 1.25);
    this.mood.add(-hurt);
    return hurt;
  }
  private graded(m: Mood, easy: L) { return this.voice.say(m === 'easy' ? easy : RATTLED[this.guest.name][m]); }

  crash(force: number, mine: boolean, now: number): Felt2 | null {
    const thrill = this.guest.thrill, floor = thrill ? 7 : 3.5;
    if (force < floor) return null;
    const f = this.p.note(joltCost(force, mine), now, 1, CAP);
    const hurt = this.lose(f, ramp(force, floor, 14, thrill ? 0.04 : 0.04, 0.18) * (mine ? 1 : 0.4));
    return { ...f, hurt, line: this.graded(f.mood, this.guest.cues[force > 8 ? 'crash' : 'bump']) };
  }

  stunt(c: Cue, size: number, now: number): Felt2 {
    if (this.guest.thrill) { this.mood.stunt(size); return { cost: 0, before: 0, strain: 0, mood: 'easy', hurt: 0, line: this.voice.say(this.guest.cues[c]) }; }
    const f = this.p.note(9 * size, now, 1, STUNT_CAP);
    return { ...f, hurt: this.lose(f, 0.025 * size), line: this.graded(f.mood, this.guest.cues[c]) };
  }

  fright(speed: number, hit: boolean, panic: boolean, seen: number, now: number): Felt2 | null {
    if (seen <= 0.05 || (!hit && now - this.spoke < 8)) return null;
    this.spoke = now;
    const f = this.p.note(frightCost(speed, hit, panic), now, seen, CAP);
    const hurt = this.lose(f, (hit ? ramp(speed, 3, 18, 0.04, 0.1) : ramp(speed, 6, 20, 0.008, 0.02)) * seen);
    const m = f.mood === 'done' ? 'cross' : f.mood;
    return { ...f, hurt, line: this.voice.say(STARTLED[this.guest.name][m]) };
  }

  settle(now: number) { this.p.soothe(15, now); }
}
