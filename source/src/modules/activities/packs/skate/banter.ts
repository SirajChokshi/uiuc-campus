import type { TrickKind } from '../../../skate/api.ts';
import type { Medal } from '../../api.ts';
import { MEDALS, shuffle, type Call } from './rules.ts';

type Rng = () => number;
const any = <T>(list: readonly T[], rng: Rng) => list[Math.floor(rng() * list.length)];

export class Deck {
  private cards: string[] = [];
  private all: readonly string[];
  private rng: Rng;
  private static last = new Map<readonly string[], string>();
  constructor(all: readonly string[], rng: Rng) { this.all = all; this.rng = rng; }
  draw() {
    if (!this.cards.length) {
      this.cards = shuffle([...this.all], this.rng);
      const i = this.cards.length - 1;
      if (i > 0 && this.cards[i] === Deck.last.get(this.all)) [this.cards[0], this.cards[i]] = [this.cards[i], this.cards[0]];
    }
    const c = this.cards.pop()!;
    Deck.last.set(this.all, c);
    return c;
  }
}

export interface Voice {
  hello: string; again: string[];
  cheers: string[]; ouch: string[]; swap: string[];
  medals: Partial<Record<Medal, string[]>> & { gold: string[] };
  lost: string[];
  bye: Record<Medal, string[]>;
  byeAgain: Record<Medal, string[]>;
  cleared?: string[]; rushed?: string[];
}


export const RORY: Voice = {
  hello: 'I yell tricks, you land them. That’s the whole syllabus.',
  again: [
    'My star pupil! I’ve mixed up the calls and snuck in new ones.',
    'Back again? I shuffled the lesson plan with my eyes closed.',
    'Office hours are open. Same plaza, remixed tricks.',
  ],
  cheers: [
    'Ten out of ten from the squirrels.',
    'That deserves its own varsity jacket.',
    'Somebody put that on the brochure.',
    'Honestly smoother than my last presentation.',
    'I’m telling everyone I taught you that.',
    'The concrete is impressed. I asked.',
    'Deans will hear about this. In a good way.',
    'Gorgeous. I got goosebumps on my kneepads.',
    'Full marks. Curve-wrecking stuff.',
  ],
  ouch: ['Gravity wins that round.', 'That one’s pass/fail. You passed.', 'Great landing. Unconventional, but great.', 'I didn’t see anything. Mostly.'],
  swap: ['That one was badly worded. Try this.', 'Let’s drop that question from the exam.', 'New plan. This one’s nicer to you.'],
  medals: {
    gold: ['Gold! The crowd wants an encore. Go show off.', 'Top marks! Stick around, I’ve got an encore.'],
  },
  lost: ['We’ll call that one a rehearsal.', 'Retakes are free. I insist.', 'Even my kneepads had a rough first week.'],
  bye: {
    bronze: ['A promising start. Even the pigeons looked up.', 'Bronze is a solid C-plus. The pigeons are thrilled.'],
    silver: ['Silver! I’d write you a recommendation letter.', 'Not bad at all. I’m bragging about you at lunch.'],
    gold: ['Gold! I’m putting you in the yearbook. Twice.', 'That’s gold. Congratulations, valedictorian of wheels.'],
  },
  byeAgain: {
    bronze: ['Keeping your powder dry? Fine, bronze still counts.', 'Keeping it casual today. I respect the pacing.'],
    silver: ['Silver suits you. Put it on your transcript.', 'Dependable skating. Solid, like a good stapler.'],
    gold: ['Gold again. People are going to think I rigged this.', 'More gold. Are you getting academic credit for this?'],
  },
  cleared: ['You cleared the list. Want to take over my office hours?', 'I’m out of calls. I only wrote that many.'],
  rushed: ['Done already? I hadn’t even opened my snacks.', 'That fast? Slow down, my notes can’t keep up.'],
};

export const TESS: Voice = {
  hello: 'Ledges are up and the clock is ticking. Chain some combos!',
  again: ['Same spot, looser rules. Go beat your best.', 'We dragged these ledges back out just for you.', 'The jam is back on. My hoodie says staff, so it’s official.'],
  cheers: [
    'That combo had a plot twist.',
    'I’m framing a photo of that.',
    'The group chat is going to lose it.',
    'Did you major in that?',
    'Somebody call the campus paper.',
    'My jaw just did an ollie.',
    'I’m giving that an honorary doctorate.',
  ],
  ouch: ['Shake it off. Style points for effort.', 'We can edit that out.', 'The ground came out of nowhere.'],
  swap: [],
  medals: {
    bronze: ['Bronze. The crowd’s warming up.', 'There’s your bronze. Keep stacking.'],
    silver: ['Silver! Now we’re cooking.', 'Silver already? Okay, legend.'],
    gold: ['Gold! Keep going, embarrass the scoreboard.', 'That’s gold! The sky’s the limit now.'],
  },
  lost: ['Shake it out. The ledges aren’t going anywhere.', 'Warm-up round. Everyone gets one.'],
  bye: {
    bronze: ['Nice start! Come back when you’ve had coffee.'],
    silver: ['Solid run. You’ve earned a spot on the crew.'],
    gold: ['That’s going in the group chat. Come back any time.'],
  },
  byeAgain: {
    bronze: ['Easy session today? I get it.'],
    silver: ['Always a pleasure. We’ll leave the good rail for you.'],
    gold: ['You’re making the rest of us look like furniture.'],
  },
};

export interface Result { medal: Medal; before?: Medal | null; cleared?: boolean; left?: number; seconds?: number }

export function farewell(v: Voice, r: Result, rng: Rng) {
  const again = !!r.before && MEDALS.indexOf(r.before) >= MEDALS.indexOf(r.medal);
  if (r.cleared && !again) {
    const list = v.rushed && (r.left ?? 0) >= (r.seconds ?? 0) * 0.4 ? v.rushed : v.cleared;
    if (list) return any(list, rng);
  }
  if (r.cleared && v.cleared && rng() < 0.4) return any(v.cleared, rng);
  return any((again ? v.byeAgain : v.bye)[r.medal], rng);
}

const HEADS: Partial<Record<TrickKind, string[]>> = {
  manual: ['Balanced!', 'Steady!', 'Two wheels!'], grind: ['Scraped it!', 'Shredded!', 'Locked in!'],
  grab: ['Caught it!', 'Hang time!'], spin: ['Whirled!', 'Turned it!'],
};
const PLAIN = ['Nailed it!', 'Clean!', 'Smooth!', 'Sweet!', 'Yes!'];
export const headline = (id: string, kind: TrickKind, rng: Rng) =>
  id === 'two' || id === 'three' || id === 'four' ? 'Chained!' : id === 'link' || id === 'into' || id === 'out' || id === 'reach' ? 'Linked up!' : any(HEADS[kind] ?? PLAIN, rng);

export class Patter {
  readonly voice: Voice;
  readonly cheers: Deck; readonly ouch: Deck; readonly swap: Deck;
  private heard = new Set<string>();
  private turn: number;
  private remarked = 0;
  private rng: Rng;
  private hush = -Infinity;
  constructor(v: Voice, rng: Rng) {
    this.voice = v; this.rng = rng; this.turn = Math.floor(rng() * 2);
    this.cheers = new Deck(v.cheers, rng); this.ouch = new Deck(v.ouch, rng); this.swap = new Deck(v.swap, rng);
  }
  free(t: number) { return t >= this.hush; }
  hold(t: number) { this.hush = t; }
  pick(list: readonly string[]) { return any(list, this.rng); }

  after(next: Call) {
    if (this.remarked++ % 3 !== 1 && next.quips.length && !this.heard.has(next.id)) {
      this.heard.add(next.id);
      return next.quips[this.turn % next.quips.length];
    }
    return this.cheers.draw();
  }
}
