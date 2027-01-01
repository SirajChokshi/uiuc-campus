import type { FxKind } from '../../../../fx/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Variant } from '../contract.ts';
import type { DriveStyle } from '../routes.ts';
import { clamp, scoreFor, type How } from '../rules.ts';
import { blow, Grudge, ramp, type Grumbles } from '../temper.ts';

export type Way = 'takedown' | 'outwit';
export type Twist = 'fragile' | 'dash' | 'duet' | 'showoff';

export interface Prank extends Variant {
  title: string; twist: Twist; car: VehicleKind; color: string; style: DriveStyle;
  toughness: number; nerve: number; pace: number; tricks: number;
  favours: Way;
  bound?: RegExp;
  fx: FxKind; tint?: string; noise: string;
  gauge: string; tip: string;
  call: string; taunt: string; bolt: string; ouch: string[]; fret: string; taunts: string[];
  beaten: string; talked: string; bye: string; thanks: string;
}

const day = (h: number) => h >= 7 && h < 20;

export const PRANKS: Prank[] = [
  {
    id: 'jello', title: 'Jell-O Bandit', twist: 'fragile', car: 'hatchback', color: '#7ed321', style: 'twisty', toughness: 0.9, nerve: 16, pace: 0.95, tricks: 1, favours: 'outwit',
    fx: 'splash', tint: '#7ed321', noise: 'splash', gauge: 'Their nerve', tip: 'Tail them gently to save the Jell-O. Ramming spills it',
    call: 'Stop that car! It has the dining hall’s 40-gallon Jell-O! Don’t jostle it!', taunt: 'Forty gallons of lime Jell-O and you’ll never catch it!',
    bolt: 'Behold the wobble!', ouch: ['Careful! It’s still setting!', 'My lime masterpiece!', 'There goes a gallon!'], fret: 'Okay, okay, I’m getting the jitters!',
    taunts: ['Lime flavor. Nobody will miss it!', 'I brought a shovel for a spoon!', 'This Jell-O deserves to see the world!'],
    beaten: 'Well. Now it’s a Jell-O puddle.', talked: 'Fine, take it. It was judging me anyway.', bye: 'The wobble lives on!', thanks: 'Dessert is saved!',
  },
  {
    id: 'leaf', title: 'Leaf Blower Baron', twist: 'dash', car: 'pickup', color: '#e8641b', style: 'straight', toughness: 0.7, nerve: 24, pace: 1, tricks: 1, favours: 'takedown',
    bound: /^(academic|university|library|cultur)/, fits: (e) => day(e.hour) && !e.wet,
    fx: 'leaves', noise: 'whoosh_heavy', gauge: 'Their nerve', tip: 'This one’s stubborn. Ramming is quicker than tailing',
    call: 'That truck’s going to bury {at} in leaves! Stop it!', taunt: '{at} is about to get a leafy new look!',
    bolt: 'Autumn answers to me!', ouch: ['Hey! These leaves are vintage!', 'You’ll rake for that!'], fret: 'Why are you still back there?!',
    taunts: ['I have six more bags!', 'Rake this!', 'Every leaf hand-picked!'],
    beaten: 'I yield. I’ll rake. Slowly.', talked: 'You’re relentless. I respect it. I hate it.', bye: 'Every lawn is mine!', thanks: 'Not a leaf out of place!',
  },
  {
    id: 'kazoo', title: 'Kazoo Cruiser', twist: 'duet', car: 'sedan', color: '#c04dff', style: 'direct', toughness: 0.85, nerve: 30, pace: 0.95, tricks: 1, favours: 'outwit',
    fx: 'confetti', noise: 'horn_moped', gauge: 'Their nerve', tip: 'Stay close and honk back when they honk. Or ram them',
    call: 'That kazoo recital’s been circling for an hour! Honk them into silence!', taunt: 'Honk if you love kazoos! Actually, don’t!',
    bolt: 'Encore! Encore!', ouch: ['That was off key!', 'My embouchure!'], fret: 'You’re out-honking me?! Impossible!',
    taunts: ['Requests are closed!', 'This next one’s about you!', 'I only know one song!'],
    beaten: 'The tour is cancelled.', talked: 'You win the duet. I’ll practice somewhere soundproof.', bye: 'Bzzzt! Catch the late show!', thanks: 'Sweet, sweet silence!',
  },
  {
    id: 'showoff', title: 'Turbo Showboat', twist: 'showoff', car: 'sports', color: '#19c3ff', style: 'straight', toughness: 0.9, nerve: 22, pace: 1, tricks: 2, favours: 'outwit',
    bound: /^(dorm|stadium|arena|athlet|venue)/,
    fx: 'smoke', noise: 'backfire', gauge: 'Their ego', tip: 'Beat them to the finish to crush their ego. Or spin them out',
    call: 'That show-off’s racing to {at} to brag again. Somebody humble them!', taunt: 'First to {at}! Try to keep up!',
    bolt: 'Witness greatness!', ouch: ['My paint! My beautiful paint!', 'That was a custom spoiler!'], fret: 'How are you in FRONT?!',
    taunts: ['Enjoy the view of my bumper!', 'I named this car after myself!', 'Is your handbrake on?'],
    beaten: 'Fine! You win on a technicality called physics.', talked: 'Beaten fair and square. I need to lie down.', bye: 'Another flawless victory for me!', thanks: 'Finally, some peace and quiet!',
  },
];

export const fill = (text: string, at: string) => text.replace('{at}', at);

export const SPILL = 0.34;
export const cargoLeft = (blows: number, how?: How) => clamp(1 - blows * SPILL - (how === 'wreck' ? 0.25 : 0));

export const FRET: Grumbles = {
  easy: ['Easy! It wobbled, but it’s holding!', 'Did the Jell-O just jiggle? Gently!'],
  sore: ['Gently! That’s the good Jell-O!', 'There’s lime on the back window!'],
  cross: ['You’re turning dessert into soup!', 'The whole dining hall was counting on that Jell-O!'],
};
export class Wobble {
  readonly g: Grudge;
  spilled = 0;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 3, recover: 6 }); }
  hit(kind: string, speed: number, now: number) {
    const k = blow(kind, speed), f = this.g.note(ramp(k, 0.2, 1, 25, 60), now);
    this.spilled += ramp(k, 0.2, 1, 0.4, 1) * ramp(f.before, 0, 60, 0.8, 1);
    return f;
  }
}

export class Duet {
  answered = 0;
  private wait = 4;
  private open = 0;
  get calling() { return this.open > 0; }
  tick(dt: number, near: boolean) {
    if (this.open > 0) { this.open -= dt; if (this.open <= 0) this.wait = 3; return false; }
    if (!near) return false;
    if ((this.wait -= dt) > 0) return false;
    this.open = 2.5;
    return true;
  }
  answer() {
    if (this.open <= 0) return false;
    this.open = 0; this.wait = 3.5; this.answered++;
    return true;
  }
}

export const boundTime = (len: number, p: Prank) => Math.max(len / (p.twist === 'showoff' ? 14 : 13), p.twist === 'showoff' ? 40 : 55);

export function judge(p: Prank, how: How, seconds: number, blows: number): { way: Way; score: number; bonus: number; note?: string } {
  const way: Way = how === 'yield' ? 'outwit' : 'takedown';
  let score = scoreFor(how, seconds, way === 'outwit' ? 50 : 38);
  let bonus = 0, note: string | undefined;
  if (p.twist === 'fragile') {
    const left = cargoLeft(blows, how);
    score = clamp(score * 0.4 + left * 0.6);
    bonus = Math.round((left * 25) / 5) * 5;
    note = left >= 1 ? 'Jell-O intact' : left > 0 ? `${Math.round(left * 100)}% of the Jell-O saved` : 'Jell-O everywhere';
    return { way, score, bonus, note };
  }
  if (p.twist === 'showoff') score += way === 'outwit' ? 0.1 : 0.05;
  else score = way === p.favours ? score + 0.1 : Math.min(0.75, score - 0.1);
  score = clamp(score);
  if (score >= 0.8) bonus = 15;
  if (way === 'outwit') note = p.twist === 'showoff' ? 'Ego crushed' : p.twist === 'duet' ? 'Won the duet' : 'Outlasted them';
  return { way, score, bonus, note };
}
