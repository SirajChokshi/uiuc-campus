import type { FxKind } from '../../../../fx/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Variant } from '../contract.ts';
import type { DriveStyle } from '../routes.ts';
import { clamp, scoreFor, type How } from '../rules.ts';
import { blow, Grudge, ramp, type Grumbles } from '../temper.ts';

export type Way = 'chase' | 'cutoff';
export type Twist = 'spill' | 'fragile' | 'fast' | 'wary';

export interface Loot extends Variant {
  twist: Twist;
    thing: string;
  title: string;
  car: VehicleKind; color: string; style: DriveStyle;
  pace: number; toughness: number; ease: number; ram: number;
    race: number; slack: number;
    span: [number, number];
    haunts: RegExp; kinds: RegExp;
  fx: FxKind; tint?: string;
  call: string; plan: string; chaseTip: string; cutTip: string;
  onChase: string; onCut: string;
  bolt: string; ouch: string[]; taunts: string[]; beaten: string; blocked: string;
  thanks: string; meh: string; bye: string;
}

export const LOOT: Loot[] = [
  {
    id: 'thesis', twist: 'spill', thing: 'thesis', title: 'Runaway thesis',
    car: 'hatchback', color: '#2f6fed', style: 'twisty', pace: 0.92, toughness: 0.9, ease: 1.2, ram: 0.8, race: 14, slack: 5, span: [520, 820],
    haunts: /library|archives|university press|studies|irwin academic|lincoln hall|altgeld|english|harker|foellinger|davenport|henry administration|psychology|college of law|gregory|david kinley|observatory|history|astronomy|humanities|foreign|literat|smith memorial|architecture|buell|physics|museum|auditorium/i, kinds: /^library/, fx: 'confetti', tint: '#ffffff',
    call: 'Help! That car has my thesis! The only copy!',
    plan: 'Chapters are flying out the window! Chase them and grab the pages, or cut them off.',
    chaseTip: 'Chase: save the flying chapters', cutTip: 'Blue shortcut: quick, but pages are lost',
    onChase: 'Yes! Grab every chapter you can!', onCut: 'The shortcut? Bold. I can rewrite a few chapters.',
    bolt: 'Nobody reads theses anyway!', ouch: ['Mind the bibliography!', 'That dent needs peer review!'],
    taunts: ['Your footnotes are thrilling!', 'I’m skimming! At speed!'],
    beaten: 'Take it. Chapter nine lost me.', blocked: 'How did you get here first? Did you read ahead?',
    thanks: 'Every chapter! Even the one I’m proud of!', meh: 'Most of it’s here. The rest was padding. Mostly.', bye: 'Four years of work. Guess I’ll call it a pamphlet.',
  },
  {
    id: 'cake', twist: 'fragile', thing: 'birthday cake', title: 'Stolen birthday cake',
    car: 'sedan', color: '#ff7eb6', style: 'direct', pace: 0.88, toughness: 1, ease: 1.2, ram: 0.6, race: 14, slack: 5, span: [500, 800],
    haunts: /union|residence|dining|commons|main quad|south quad|ymca|krannert center|student|caf[eé]|pizza|bakery|coffee|tavern|grill|diner|apartments|fraternity|sorority|alumni center/i, kinds: /^(dorm|dining)/, fx: 'splash', tint: '#ffb3d9',
    call: 'Stop that car! It took my roommate’s birthday cake!',
    plan: 'It’s three tiers! Every bump ruins it. Cut them off, or tail them gently.',
    chaseTip: 'Chase gently: tail them, don’t ram', cutTip: 'Blue shortcut: keeps the cake whole',
    onChase: 'Easy! Stay close and don’t bump the frosting!', onCut: 'Good thinking. Not a sprinkle out of place.',
    bolt: 'Finders keepers, bakers weepers!', ouch: ['Whoa! The top tier!', 'Now it’s a two-tier cake!'],
    taunts: ['I’m just borrowing it. With a fork.', 'Whose birthday? Mine now!'],
    beaten: 'Here. It’s more of a sheet cake now.', blocked: 'Fine. I didn’t even lick it. Much.',
    thanks: 'Not one candle bent! You’re invited!', meh: 'It’s… leaning. We’ll call it modern art.', bye: 'Happy birthday to nobody, I guess.',
  },
  {
    id: 'robot', twist: 'fast', thing: 'competition robot', title: 'Kidnapped robot',
    car: 'sports', color: '#e8322b', style: 'straight', pace: 1.35, toughness: 2.2, ease: 0.7, ram: 0.5, race: 18, slack: 5, span: [620, 900],
    haunts: /engineering|siebel|grainger|beckman|everitt|talbot|electrical|coordinated|loomis|bardeen|transportation|mechanical|comput|laborator|\blab\b|noyes|roger adams|superconduct|materials|tech|sciences|robot|computer|institute|research center|enterpriseworks|fabrication/i, kinds: /^academic/, fx: 'sparks',
    call: 'They swiped my robot! The competition starts in ten minutes!',
    plan: 'That car’s way too fast. Cut them off, or wait for my robot to hack their brakes.',
    chaseTip: 'Chase: hard, pays extra', cutTip: 'Blue shortcut: the sure way',
    onChase: 'You’re racing THAT? Hang on, my robot will fight back!', onCut: 'Smart. Geometry beats horsepower.',
    bolt: 'This robot’s winning for MY team!', ouch: ['Hey, custom paint!', 'Do you know what this bumper cost?'],
    taunts: ['Is that your top speed? Cute!', 'Beep boop, loser!'],
    beaten: 'Beaten by a robot and a stranger. Rough day.', blocked: 'Ambushed! I demand a rematch. On foot. No, wait.',
    thanks: 'Bolt-o! You saved the whole team!', meh: 'A few loose screws. Bolt-o will live.', bye: 'Well. There’s always next year’s competition.',
  },
  {
    id: 'trophy', twist: 'wary', thing: 'intramural trophy', title: 'Trophy heist',
    car: 'van', color: '#f2a900', style: 'direct', pace: 0.95, toughness: 1.1, ease: 1.1, ram: 1, race: 15, slack: 3, span: [480, 760],
    haunts: /stadium|state farm|^armory$|huff|recreation|arena|kenney|freer|athletic|football|basketball|tennis|baseball|softball|gym|sport|fitness|\bpark\b|bowling|soccer|golf|illinois field|demirjian|arboretum|fanstore|intramural|marching illini|red grange/i, kinds: /^(stadium|arena)/, fx: 'confetti', tint: '#ffc23d',
    call: 'That van has our intramural trophy! We finally won something!',
    plan: 'The van’s slow, so run it down. Their lookout watches the shortcut, but a cutoff pays extra.',
    chaseTip: 'Chase: slow van, easy catch', cutTip: 'Blue shortcut: tight race, extra pay',
    onChase: 'Go get ’em! That van tops out at jogging!', onCut: 'Floor it! Their lookout is already texting!',
    bolt: 'The cup goes home with us!', ouch: ['Foul! That’s a foul!', 'Where’s the ref?!'],
    taunts: ['Defense! Defense!', 'We’re number one! Technically!'],
    beaten: 'Okay, okay. Good game. Terrible game.', blocked: 'What a play. I want to see the replay.',
    thanks: 'Champions! You’re getting carried on shoulders!', meh: 'Dented, but ours. Like the rest of the team.', bye: 'We’ll win it back next season. Probably not.',
  },
];

export const CHAPTERS = 6;
export const spillAt = (i: number, upto: number) => { const a = Math.min(80, upto * 0.2), b = Math.min(upto * 1.05, a + 520); return a + (i * (b - a)) / (CHAPTERS - 1); };
export const PER_CHAPTER = 5;

export function smudge(kind: string, damage: number) {
  if (kind === 'pit') return 0.3;
  if (kind === 'tbone' || kind === 'headon') return 0.3;
  return damage < 0.01 ? 0 : clamp(0.1 + damage, 0.12, 0.22);
}

export const BAKER: Grumbles = {
  easy: ['Ooh, easy! That’s a three-tier cake!', 'Just a wobble, right? Tell me it was a wobble.'],
  sore: ['The frosting!', 'Gently! It’s buttercream!', 'That was the good tier!'],
  cross: ['You’re turning my cake into a trifle!', 'I piped every one of those roses by hand!'],
};
export class Cake {
  readonly g: Grudge;
  left = 1;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 4, recover: 5 }); }
  hit(kind: string, damage: number, speed: number, now: number) {
    const k = blow(kind, speed), f = this.g.note(ramp(k, 0.2, 1, 22, 60), now);
    this.left = clamp(this.left - smudge(kind, damage) * ramp(k, 0.2, 1, 0.6, 1) * ramp(f.before, 0, 60, 0.85, 1), 0.1, 1);
    return f;
  }
}

export function racePace(l: Pick<Loot, 'race' | 'slack'>, togo: number, left: number) {
  return clamp(togo / (Math.max(0, left) / 18 + l.slack), l.race * 0.6, l.race * 1.4);
}

export function leadPace(l: Pick<Loot, 'race' | 'twist'>, gap: number, mine: number) {
  const fast = l.twist === 'fast', top = fast ? clamp(mine + 2, l.race, 28) : l.race;
  return gap < 70 ? top : clamp(top - (gap - 70) * 0.08, fast ? 13 : 10, top);
}

export const comeOn = (togo: number) => clamp(togo / 4, 16, 28);

export const HACK = { every: 12, first: 10, lasts: 4 };
export const hacking = (t: number) => t >= HACK.first && (t - HACK.first) % HACK.every < HACK.lasts;

export const FALLBACK = 480;

export interface Tally {
  how: How; seconds: number;
    missed: boolean;
    cake: number;
    saved: number;
}

export function judge(l: Loot, t: Tally): { score: number; bonus: number; good: boolean } {
  const cut = t.how === 'block';
  let score = scoreFor(t.how, t.seconds, t.missed ? 60 : cut ? 45 : 40), bonus = 0;
  switch (l.twist) {
    case 'spill': {
      const k = clamp(t.saved / CHAPTERS);
      score = cut || t.missed ? Math.min(score, 1) - 0.3 * (1 - k) : score * 0.6 + 0.4 * k;
      bonus = t.saved * PER_CHAPTER;
      break;
    }
    case 'fragile':
      score = 0.15 + 0.65 * clamp(t.cake) + 0.25 * scoreFor('block', t.seconds, t.missed ? 60 : 45);
      if (t.cake > 0.9) bonus = 15;
      break;
    case 'fast':
      if (!cut && !t.missed) { score += 0.15; bonus = 25; }
      break;
    case 'wary':
      if (cut) { score += 0.15; bonus = 25; }
      break;
    default: { const never: never = l.twist; return never; }
  }
  if (t.missed) score -= 0.15;
  score = clamp(score, 0.2, 1);
  return { score, bonus, good: score >= 0.7 };
}
