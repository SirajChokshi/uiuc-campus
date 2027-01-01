import type { Anim } from '../../characters/api.ts';
import type { SayKind } from '../../pedestrians/api.ts';
import type { RiderMood } from '../cabby-core/api.ts';
import type { RiderLines } from '../cabby-core/parts.ts';

export interface Manners {
  fidget: Anim;
  every: number;
  again: number;
  bye: Anim;
  pace: number;
  brisk: number;
}

const USUAL: Manners = { fidget: 'look_around', every: 11, again: 6, bye: 'wave', pace: 1.6, brisk: 1 };

export function manners(mood: RiderMood | undefined): Manners {
  switch (mood) {
    case 'hurry': return { ...USUAL, fidget: 'check_watch', every: 5, again: 3.5, bye: 'nod', pace: 3.4, brisk: 1 };
    case 'gentle': return { ...USUAL, every: 14, bye: 'nod', pace: 1.35, brisk: 0.9 };
    case 'errand': return { ...USUAL, fidget: 'check_watch', every: 9, pace: 1.9 };
    case 'thrill': return { ...USUAL, fidget: 'stretch', again: 4.5, bye: 'cheer_pump', pace: 1.8 };
    case 'vip': return { ...USUAL, fidget: 'check_watch', every: 12, again: 9, bye: 'nod', pace: 1.5 };
    case 'star': return { ...USUAL, fidget: 'look_around', every: 10, bye: 'wave', pace: 1.6 };
    case 'regular': case undefined: return USUAL;
    default: { const never: never = mood; void never; return USUAL; }
  }
}

export function parting(lines: RiderLines | undefined, text: string | undefined, stars?: number): 0 | 1 | 2 {
  const i = text && lines?.bye ? lines.bye.indexOf(text) : -1;
  if (i >= 0) return i as 0 | 1 | 2;
  if (stars === undefined || !Number.isFinite(stars)) return 1;
  const n = Math.round(stars);
  return n >= 5 ? 0 : n <= 2 ? 2 : 1;
}

export function farewell(m: Manners, mood: 0 | 1 | 2, k: number): Anim {
  if (mood === 2) return k ? 'shrug' : 'shake_head';
  if (k) return k % 2 ? 'nod' : 'wave';
  return mood === 0 && m.bye === 'nod' ? 'wave' : m.bye;
}

export function tone(lines: RiderLines | undefined, text: string): SayKind {
  if (!lines) return 'greet';
  const has = (l: string[] | undefined) => !!l?.includes(text);
  if (has(lines.ouch)) return 'pain';
  if (has(lines.late) || has(lines.slow) || has(lines.idle) || has(lines.lost) || has(lines.horn) || lines.bye?.[2] === text) return 'annoyed';
  return has(lines.chat) ? 'chatter' : 'greet';
}
