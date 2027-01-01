import type { Act, Use } from '../scheme.ts';

export const MOVING: readonly Act[] = ['forward', 'back', 'left', 'right', 'sprint', 'walk'];
export const carries = (a: Act) => MOVING.includes(a);

const SAME: Record<string, string> = { vehicleFire: 'attack', activities: 'radio', leave: 'radio' };
const one = (a: string | undefined) => (a && SAME[a]) || a;

export function sameMeaning(was: Use, act: Act | '' | undefined, now: Use | undefined) {
  if (!now) return false;
  if (now === was) return true;
  if (was.does === 'tuner' || now.does === 'tuner') return was.does === now.does;
  if (was.does === 'more' && now.does === 'more') return one(was.idle) === one(now.idle);
  return !!act && one(now.does === 'more' ? now.idle : now.does) === one(act);
}
