import { about } from './people.ts';
import type { Line } from '../packs/story/cast.ts';

export type Trouble = 'clock' | 'fragile' | 'tail' | 'cargo';

const MORE_TIME: Record<string, string> = {
  Junie: 'I talked them into waiting a bit longer. We’ve got this!',
  Arlo: 'I found some spare seconds in the budget. Don’t waste them.',
  Bea: about('Chip', 'Darling, I stalled {him}. Take the scenic route if you must.'),
  Sal: 'I hit snooze on the whole thing. More time for us.',
  Chip: 'I moved the deadline. Founders can do that.',
};
const GENTLER: Record<Exclude<Trouble, 'clock'>, Line> = {
  fragile: about('Sir Acorn', 'Arlo: I added a second coat of glue. {He} can take a few more knocks.'),
  tail: 'Bea: Chip promised to ease off and wait longer if we fall behind.',
  cargo: 'Sal: Mo’s slowing down. And honestly, we can lose a few more boxes.',
};
const PAST: Record<string, string> = {
  Junie: 'Shortcut! Nobody needs to know how we got here.',
  Arlo: 'I called in a favor. It cost us the medal, but we’re here.',
  Bea: 'A dramatic cut to the next scene. Very theatrical.',
  Sal: 'I napped and now we’re here. Best commute ever.',
  Chip: 'I leveraged my network. You’re welcome.',
};

export const known = (name: string) => name in MORE_TIME;
export const comfort = (t: Trouble, who: string): Line => (t === 'clock' ? `${who}: ${MORE_TIME[who] ?? MORE_TIME.Junie}` : GENTLER[t]);
export const relief = (who: string): Line => `${who}: ${PAST[who] ?? PAST.Junie}`;
