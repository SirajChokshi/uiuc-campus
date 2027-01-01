import { borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import { borrowNear, borrowPlaying } from '../../../core/peaceful-keys/borrow.ts';
import { borrowBlame } from '../../../core/peaceful-theft/borrow.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Sim } from '../sim.ts';

const SUSPECT = /^(?:report|intervene|confront|shove|fight)$|susp|witness|report|owner|chase|accus|thief|theft/i;
const guarded = new WeakSet<object>();

export const borrowSuspects = (kind: string) => borrowing() && SUSPECT.test(kind);
export const borrowBlames = (text: string) => !borrowPlaying() && borrowBlame(text, borrowNear());

export function guardBorrow(sim: Sim, crowd: Crowd) {
  if (guarded.has(sim)) return;
  guarded.add(sim);
  const alarm = sim.alarm.bind(sim), say = sim.say.bind(sim), start = crowd.start.bind(crowd);
  sim.alarm = (x, z, r, topic) => { if (borrowing() && borrowNear() && !borrowPlaying()) return; alarm(x, z, r, topic); };
  sim.say = (a, text, kind) => { if (!borrowBlames(text)) say(a, text, kind); };
  crowd.start = (a, kind, len, pose, o) => (borrowSuspects(kind) ? null : start(a, kind, len, pose, o));
  const bark = crowd.say.bind(crowd);
  const outs = new WeakSet<object>();
  crowd.say = (a, what, kind, force) => {
    if (borrowBlames(what)) return false;
    const o = crowd.out, shout = o?.shout;
    if (shout && !outs.has(o)) { outs.add(o); o.shout = (b, text, k) => { if (!borrowBlames(text)) shout.call(o, b, text, k); }; }
    return bark(a, what, kind, force);
  };
}
