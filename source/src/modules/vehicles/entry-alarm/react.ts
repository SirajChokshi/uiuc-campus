import type { SayKind } from '../../pedestrians/api.ts';
import type { Plan, Temper } from '../carin/api.ts';

export type Gesture = 'hands' | 'hold' | 'fist' | 'honk' | 'watch';

export interface Reaction {
  temper: Temper;
  gesture: Gesture;
  horn: 'horn' | 'horn_double' | 'horn_long' | null;
  shouts: boolean;
  tone: SayKind;
}

const LINES: Record<Temper, readonly string[]> = {
  timid: ['Whoa! Okay, okay!', 'Please don\'t!', 'Oh no, oh no!', 'I\'m just a student!', 'Easy, easy, easy!', 'Not my dad\'s car!'],
  wary: ['Hey, what are you doing?', 'Can I help you?', 'Whoa, hold on!', 'This one\'s taken!', 'Uh, excuse me?'],
  bold: ['Get away from my car!', 'Don\'t even think about it!', 'Back off!', 'Try it, I dare you!', 'Hands off my car!', 'Not today!'],
};

const MIX: Record<Temper, readonly [Gesture, number][]> = {
  timid: [['hands', 0.7], ['honk', 0.15], ['watch', 0.15]],
  wary: [['hold', 0.5], ['honk', 0.25], ['watch', 0.25]],
  bold: [['fist', 0.45], ['honk', 0.4], ['watch', 0.15]],
};
const HORN: Record<Temper, NonNullable<Reaction['horn']>> = { timid: 'horn', wary: 'horn_double', bold: 'horn_long' };

export const linesOf = (t: Temper) => LINES[t] ?? LINES.wary;

export function reactionTo(plan: Plan, roll: number, more: number): Reaction {
  const temper: Temper = plan.temper in MIX ? plan.temper : plan.angry ? 'bold' : 'timid';
  let gesture: Gesture = 'watch', left = roll;
  for (const [g, share] of MIX[temper]) { gesture = g; if ((left -= share) < 0) break; }
  if (temper === 'timid' && plan.style === 'yield') gesture = 'hands';
  const honks = gesture === 'honk';
  return { temper, gesture, horn: honks ? HORN[temper] : null, shouts: !honks || more < 0.4, tone: temper === 'timid' ? 'panic' : 'annoyed' };
}
