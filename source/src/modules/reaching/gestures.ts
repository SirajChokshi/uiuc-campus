import type { Anim } from '../characters/api.ts';

export type Clip = Anim | 'reach' | 'pick_up_table';
export interface ClipInfo { duration: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export type Gesture = 'touch' | 'take' | 'accept' | 'stoop' | 'give';

const RULES: [RegExp, Gesture | null][] = [
  [/^(grab a bite|take (a|over|the scenic|me|photo|their photo|.* their)|take .* (up|down) to|leave (the |this )?(group|race|game|activity|mission|job|conversation|shift|run|chat)|open (your|the map|map|menu|phone)|get (care|in|into|to|out|on|off|ready|back|.* back)|change outfit|switch (to|camera)|use (the )?stairs|gather the|stop)\b/i, null],
  [/^(collect|grab|pick up) .*\b(order|coffees?|tea|dessert|sodas|food|lunch|drinks?)\b/i, 'take'],
  [/^(pick up|pickup|gather|retrieve|rummage)\b/i, 'stoop'],
  [/^(take|buy|get|grab|collect|fetch)\b/i, 'take'],
  [/^(accept|receive)\b/i, 'accept'],
  [/^(hand|give|deliver|return|put|place|set down|drop|pass|offer)\b/i, 'give'],
  [/^hit .*\bbutton\b/i, 'touch'],
  [/^(enter|leave|exit|go (in|out|inside|outside|straight|through)|open|close|shut|knock|ring|press|push|pull|use|unlock|lock|toggle|turn|switch|flip|rub|touch|pat|pet|play music|change (channel|music)|cook|make|insert|scan|check in|tape|post|hang|fix|repair|plug|sign|fill|load|unload|water)\b/i, 'touch'],
];

export function gestureFor(label: string, rise = 0): Gesture | null {
  const text = label.trim();
  if (/^take (the )?(elevator|lift|escalator)\b/i.test(text)) return /escalator/i.test(text) ? null : 'touch';
  if (/^grab a snack\b/i.test(text)) return 'take';
  if (/^back to\b/i.test(text)) return 'touch';
  let g: Gesture | null = null;
  for (const [re, kind] of RULES) if (re.test(text)) { g = kind; break; }
  return g === 'stoop' && rise > 0.5 ? 'take' : g;
}

export const throughDoor = (label: string) => /^(enter|leave|exit|back to|go (in|out|inside|outside|straight|through))\b/i.test(label.trim());

export interface Move { clip: Clip; seconds: number; upper: boolean }

export function moveFor(g: Gesture, info: (c: Clip) => ClipInfo | null, still: boolean, hasty = false): Move {
  const old: Move = { clip: 'interact', seconds: 1, upper: true };
  const fit = (clip: Clip, most = 0.8): Move | null => { const i = info(clip); return i ? { clip, seconds: clamp(i.duration, 0.4, most), upper: true } : null; };
  switch (g) {
    case 'touch': return (hasty ? fit('reach', 0.4) : fit('reach')) ?? old;
    case 'stoop':
      if (still && info('pick_up')) return { clip: 'pick_up', seconds: 1, upper: false };
      return fit('pick_up_table') ?? fit('receive', 0.75) ?? old;
    case 'take': return fit('pick_up_table') ?? fit('receive', 0.75) ?? old;
    case 'accept': return fit('receive', 0.75) ?? old;
    case 'give': return fit('handoff', 0.75) ?? old;
    default: { const never: never = g; return never; }
  }
}
