import type { CaseKind, Reach, Setting } from '../api.ts';
import type { Persona } from '../contract.ts';
import { cap, type Scheme } from './cast.ts';

type Line = (who: string, what: string, at: string) => string;

const CALLS: Record<Exclude<CaseKind, 'finale'>, Line[]> = {
  speeder: [
    (w, d, a) => `${cap(w)} ${d}. Now they’re drag racing down ${a}.`,
    (w, d, a) => `Speed trap’s lit up on ${a}. ${cap(w)} ${d}.`,
    (w, d, a) => `${cap(w)} ${d} and thinks ${a} is a racetrack.`,
  ],
  dodger: [
    (w, d, a) => `${cap(w)} ${d}. Spotted skulking near ${a}.`,
    (w, d, a) => `Squirrely one near ${a}. ${cap(w)} ${d}.`,
    (w, d, a) => `${cap(w)} ${d}. Last seen tiptoeing past ${a}. In a car.`,
  ],
  getaway: [
    (w, d, a) => `${cap(w)} ${d}! They’re loading up at ${a}.`,
    (w, d, a) => `Getaway in progress at ${a}. ${cap(w)} ${d}.`,
    (w, d, a) => `${cap(w)} ${d}. Engine’s running at ${a}.`,
  ],
  split: [
    (w, d, a) => `${cap(w)} ${d}, and brought a friend. Both at ${a}.`,
    (w, d, a) => `Two-car circus at ${a}. ${cap(w)} ${d}.`,
    (w, d, a) => `${cap(w)} and a buddy are at ${a}. Somebody ${d}.`,
  ],
  stakeout: [
    (w, d, a) => `Quiet one. ${cap(w)} ${d}. Watch them at ${a}.`,
    (w, d, a) => `${cap(w)} ${d}. Sit on ${a} and look inconspicuous.`,
    (w, d, a) => `Lights off at ${a}. ${cap(w)} ${d}. See who they meet.`,
  ],
  sting: [
    (w, d, a) => `We’ve got a tip. ${cap(w)} ${d}. Set up at ${a}.`,
    (w, d, a) => `${cap(w)} ${d} and is headed for ${a}. Be the surprise.`,
    (w, d, a) => `Sting time at ${a}. ${cap(w)} ${d}.`,
  ],
};

const FAR = ['It’s a haul. Step on it.', 'Long drive. I believe in you. Mostly.', 'Clear across campus. Go.'];
const ASIDE: Partial<Record<Setting, string>> = { quad: 'Keep it off the grass.', lot: 'Try to park between the lines this time.', strip: 'Mind the lunch crowd.' };

export interface Mood { edge: number; escaped: string; left: number }

export function callFor(kind: CaseKind, who: Persona, at: string, setting: Setting, reach: Reach, n: number, m: Mood, boss?: Scheme): string {
  if (kind === 'finale') {
    const head = boss ? `${cap(who.name)} ${boss.plot} at ${at}.` : `${cap(who.name)} is at ${at}.`;
    const tail = m.edge >= 2 ? 'Your leads have them rattled.' : m.edge >= 1 ? 'Your lead gives us an edge.' : m.edge < 0 ? 'They know you’re coming.' : 'This is the big one.';
    return head.length + tail.length < 125 ? `${head} ${tail}` : head;
  }
  const lines = CALLS[kind], street = !/lot/i.test(at) && (setting === 'avenue' || setting === 'lanes' || / St\b| Ave\b/.test(at));
  const head = kind === 'speeder' && !street ? `${cap(who.name)} ${who.what}. They’re revving up near ${at}.` : lines[n % lines.length](who.name, who.what, at);
  const tail = m.left === 0 && m.escaped ? 'Last chance. Make it count.' : m.edge >= 1 ? 'Your lead puts us a step ahead.' : m.edge < 0 ? 'The crew’s been tipped off.' : reach === 'far' ? FAR[n % FAR.length] : n % 3 === 0 ? ASIDE[setting] ?? '' : '';
  return tail && head.length + tail.length < 120 ? `${head} ${tail}` : head;
}

export const PRAISE = ['Textbook. I’m putting that in a textbook.', 'Beautiful. I almost spilled my cocoa.', 'That’s going in the newsletter.', 'Clean work. Moss approves.'];
export const SCOLD = ['Well. That was a choice.', 'Bold. Wrong, but bold.', 'I’ll pretend the radio cut out.'];
export const SIGNOFF = ['Campus is quiet. Suspiciously quiet. Good work.', 'Shift’s over. Go get a sandwich.', 'Not bad. Don’t let it go to your head.'];
