import { ramp, type Mood } from '../../play-patience/patience.ts';

export interface Clip {
    speed: number;
    force?: number;
    down?: boolean;
    nudge?: boolean;
    again?: boolean;
    staff?: boolean;
}

export function clipCost(c: Clip) {
  const v = Math.abs(c.speed);
  if (c.nudge) return ramp(v, 1, 4.5, 3, 10);
  return ramp(v, 4.5, 16, 38, 80) + (c.down ? 6 : 0) + ramp(c.force ?? 0.5, 0.3, 1, 0, 6) + (c.again ? 12 : 0);
}
export const clipHurt = (cost: number) => ({ comfort: ramp(cost, 0, 90, 0.02, 0.2), score: ramp(cost, 30, 90, 0, 0.14) });
export const joltCost = (force: number) => ramp(force, 4, 14, 15, 45);
export const JOLT_CAP = 90, NUDGE_CAP = 60;

type Cross = Exclude<Mood, 'done'>;
export const CLIPPED: Record<Cross, string[]> = {
  easy: ['Whoa, personal space! I’m fine. Mostly.', 'Just a love tap. An unrequested love tap.', 'Hey! I bruise like a peach.'],
  sore: ['Ow! You’re supposed to stop before me!', 'I was already having a day, you know.', 'Do the brakes come with the ambulance?'],
  cross: ['Is this a rescue or a demolition derby?!', 'I’m starting to think walking was safer!', 'My knees have filed a formal complaint!'],
};
export const NURSE: Record<Cross, string[]> = {
  easy: ['Easy on the pedal, hon. People are squishy.', 'Little close there. Let’s admire them from further off.'],
  sore: ['We pick them up. We do not knock them down!', 'Dispatch is getting calls about you now.'],
  cross: ['My clipboard is shaking. Slow that thing down!', 'I’m running out of excuses for you, driver.'],
};
export const JOLTED: Record<'sore' | 'cross', string[]> = {
  sore: ['My stomach would like a word with you.', 'I think my eyebrows came loose back here.', 'Could we try driving on the road part?'],
  cross: ['I’ve been tenderized. I’m a schnitzel now!', 'Pull over! I want to hug a stationary object!', 'This ride has given me a whole new set of owies!'],
};
export const GAVE_UP_NOTE = ['Nurse Odessa is sighing into the radio', 'Nurse Odessa has gone very quiet'];
