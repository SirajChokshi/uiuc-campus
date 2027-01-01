import { wakeAllows } from '../../../peaceful-story/wake.ts';
import type { Icon } from '../../../icons.ts';
import { grade } from '../../../missions/career.ts';
import { type Line, type Who } from '../../../packs/story/cast.ts';
import type { PropKind } from '../../../packs/story/props.ts';
import type { Perk, Roused } from '../contract.ts';
import { COLORS } from '../kit.ts';
import { extra } from '../../story-cast.ts';
import { ofMo } from '../mo.ts';

export type WayId = 'coffee' | 'burrito' | 'tuba' | 'jog' | 'lanyard';

export interface Way {
  id: WayId;
  perk: Perk;
  title: string;
  color: string;
  icon: Icon;
  places: [RegExp, string][];
  anywhere: string;
  near: number; far: number;
  helper: Who;
  stand: PropKind;
  hello: Line; brief: Line;
  great: Line; fine: Line;
  ride: Line;
  lines: Line[];
  tag: string;
  prop?: PropKind;
}

export const WAYS: Way[] = [
  {
    id: 'coffee', perk: 'reach', title: 'Coffee run', color: COLORS.warm, icon: 'coffee',
    places: [[/espresso royale/i, 'Espresso Royale'], [/starbucks|caf[eé]|coffee/i, '']], anywhere: 'the coffee cart',
    near: 34, far: 58, helper: extra('Priya', 5121, 'helper'), stand: 'bag',
    hello: 'Priya: Sal’s usual. Six shots. Get it to him before it cools!', brief: 'Priya: Six shots. Go!',
    great: 'Sal: Still hot. I can see sounds now.', fine: 'Sal: Lukewarm. Like my ambitions. It’ll do.',
    ride: 'Sal: Six shots in. I could grab a box from the next county.',
    lines: ['Junie: Sal, why are you vibrating?', 'Sal: That’s just my resting frequency now.'],
    tag: 'Caffeinated',
  },
  {
    id: 'burrito', perk: 'cheer', title: 'Burrito order', color: COLORS.good, icon: 'food',
    places: [[/burrito king/i, 'Burrito King'], [/burrito|taco|taqueria|chipotle|qdoba/i, '']], anywhere: 'the snack stand',
    near: 24, far: 50, helper: extra('Luis', 6310, 'helper'), stand: 'box',
    hello: 'Luis: Order up! Heads up, I throw everything. Catch it!', brief: 'Luis: Heads up! Catch!',
    great: 'Sal: Perfect order. I’m emotional. That’s the salsa.', fine: 'Sal: Close enough. A burrito is a burrito is a hug.',
    ride: 'Sal: Fed and happy. Every box we save feels like a raise.',
    lines: ['Junie: Is that salsa on the sign-up sheet?', 'Sal: It’s a signature.'],
    tag: 'Well fed', prop: 'bag',
  },
  {
    id: 'tuba', perk: 'chance', title: 'Tuba blast', color: COLORS.prize, icon: 'bolt',
    places: [[/bardeen/i, 'Bardeen Quad'], [/quad/i, '']], anywhere: 'the lawn',
    near: 30, far: 55, helper: extra('Dot', 7343, 'helper'), stand: 'tuba',
    hello: 'Dot: Borrow the band’s tuba. Hit each note on the beat!', brief: 'Dot: On the beat. Go!',
    great: 'Sal: I’m up! I’m up! Is the building still there?', fine: 'Sal: That woke me. Mostly out of pity.',
    ride: 'Sal: My ears are still ringing. Nothing can surprise me now.',
    lines: ['Junie: I heard a tuba from across campus.', 'Sal: So did my ancestors.'],
    tag: 'Startled awake',
  },
  {
    id: 'jog', perk: 'headstart', title: 'Warm-up jog', color: COLORS.cut, icon: 'dash',
    places: [[/^kenney gym/i, 'Kenney Gym'], [/gym|fitness|recreation/i, '']], anywhere: 'the track',
    near: 28, far: 45, helper: extra('Coach Ray', 8420, 'coach'), stand: 'pennant',
    hello: 'Text from Coach Ray: Sal chases shiny things. Wave a pennant and keep him close!', brief: 'Text from Coach Ray: Keep Sal close!',
    great: 'Sal: I jogged. Voluntarily. Write that down.', fine: 'Sal: That was cardio. I want a refund.',
    ride: 'Sal: Legs are warm. Let’s get ahead of Mo for once.',
    lines: ['Junie: Sal went jogging? On purpose?', 'Sal: I was lured. Legally distinct.'],
    tag: 'Warmed up', prop: 'pennant',
  },
  {
    id: 'lanyard', perk: 'cheer', title: 'Lanyard hunt', color: '#b48cff', icon: 'collectibles',
    places: [[/talbot/i, 'Talbot Lab'], [/digital computer lab/i, 'Digital Computer Lab'], [/lab/i, '']], anywhere: 'the bushes',
    near: 26, far: 48, helper: extra('Wen', 9150, 'helper', 'male'), stand: 'boxes',
    hello: 'Wen: Sal dropped his lucky lanyard out here. Listen for the jingle.', brief: 'Wen: Follow the jingle!',
    great: 'Sal: My lucky lanyard! Now if only it had keys on it.', fine: 'Sal: Took a while. That’s very on brand for us.',
    ride: 'Sal: Lucky lanyard’s on. Today everything pays off.',
    lines: ['Junie: You found your lucky lanyard!', 'Sal: It found me. We have an arrangement.'],
    tag: 'Feeling lucky',
  },
];

export function offer<T extends { way: Way }>(pool: readonly T[], rng: () => number, force?: string, clash: (a: T, b: T) => boolean = () => false): T[] {
  const left = pool.filter((q) => wakeAllows(q.way.id));
  for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  const n = rng() < 0.6 ? 3 : 2, out: T[] = [];
  const forced = left.find((q) => q.way.id === force);
  if (forced) out.push(forced);
  for (const strict of [true, false]) for (const q of left) {
    if (out.length >= (strict ? n : 2)) break;
    if (!out.some((o) => o.way.perk === q.way.perk || (strict && clash(o, q)))) out.push(q);
  }
  return out;
}

export const GREETINGS: Line[][] = [
  ['Sal: Mm. You must be the new one. I founded this. I think.', 'Sal: The club boxes are… somewhere. Wake my brain up first.'],
  ['Sal: I came here to pull an all-nighter. I lasted an hour.', 'Sal: Twelve boxes. Can’t think. Get me going somehow.'],
  ['Sal: Five more minutes. Or one good reason.'],
];
export const GREET_AGAIN: Line[] = ['Sal: Again? Get me going.'];
export const PREMISE: Line[] = ['Sal: Oh! My roommate Mo is hauling our boxes in the green pickup.', ofMo('Sal: {He}’s late for practice. Did either of us shut the tailgate?')];
export const PREMISE_AGAIN: Line[] = ['Sal: Right. Roommate Mo. Green pickup. Late for practice.'];

export const MENU = ['The burrito', 'Chips and guac', 'Extra salsa', 'A churro', 'Queso'];
export const THROWS = 3;
export const hangTime = (metres: number) => metres / 4 + 1.6;


export const cupLife = (metres: number) => metres / 4.8 + 6;
export const SUGAR = 0.15;
export const coffeeMark = (heat: number) => grade(heat, 0.1, 0.32);

export const orderMark = (caught: number) => grade(caught / THROWS, 0.5, 0.9);

export const BEAT = 1.4, NOTES = 4, ON_BEAT = 0.24, NEAR_BEAT = 0.4;
export const noteCredit = (off: number) => (Math.abs(off) <= ON_BEAT ? 1 : Math.abs(off) <= NEAR_BEAT ? 0.5 : 0);
export const tubaMark = (credit: number) => grade(credit / NOTES, 0.5, 0.75);

export const LURE = 18;
export const JOG_PACE = 6.8;
export const jogMark = (kept: number, total: number, par = total) => grade(kept / Math.max(0.1, total) - Math.max(0, total - par) * 0.025, 0.55, 0.8);

export const huntMark = (took: number, par: number) => grade(par / Math.max(0.1, took), 0.6, 1);
export const warmth = (d: number, range = 28) => Math.max(0, Math.min(1, 1 - d / range));

export function roused(w: Way, mark: number): Roused {
  return { id: w.id, perk: w.perk, mark, ride: w.ride, lines: [...w.lines], tag: w.tag, ...(w.prop ? { prop: w.prop } : {}) };
}
