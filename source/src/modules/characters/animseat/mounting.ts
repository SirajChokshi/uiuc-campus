import type { Animator } from '../motion.ts';

const riding = new WeakMap<object, boolean>();

export function remounting(who: object, a: Animator, bars: boolean) {
  const on = bars && a.cur.clip.name.startsWith('ride'), was = riding.get(who);
  if (on !== was) riding.set(who, on);
  return on && !was;
}
