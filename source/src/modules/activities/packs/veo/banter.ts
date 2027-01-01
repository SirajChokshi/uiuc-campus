import type { Cargo } from '../../njobs/veocargo.ts';

export interface Errand { item: Cargo; start: string; midway: string; fast: string; late: string }

export const ERRANDS: readonly Errand[] = [
  { item: 'laptop', start: 'My demo’s starting! My laptop’s on your rack!', midway: 'Easy! My whole semester’s on there. What’s a backup?',
    fast: 'Made it! And now it wants to install updates.', late: 'We missed the intro. Nobody applauds an intro anyway.' },
  { item: 'pencil', start: 'Forgot my lucky exam pencil. It’s on your rack!', midway: 'That pencil got me through chemistry. I mostly held it.',
    fast: 'Pencil in hand, and early! I may actually study.', late: 'Got it. I’ll tell my professor the pencil was commuting.' },
  { item: 'cake', start: 'My club’s cake is on your rack. Don’t look at it!', midway: 'Smells incredible, right? Hands off. Eyes front.',
    fast: 'Cake’s here and I beat the hungry ones. Hero stuff.', late: 'You’re late, but you have cake. That’s basically early.' },
  { item: 'keys', start: 'I’m locked out and my keys are on your rack. Quick!', midway: 'These are the spare keys. I lost the spare spares.',
    fast: 'Record time! Wait. These are my roommate’s keys.', late: 'Thanks! I’ve named every brick by this door.' },
];

const nth = <T>(l: readonly T[], n: number) => l[Math.max(0, Math.floor(n) || 0) % l.length];
export const errandFor = (n: number) => nth(ERRANDS, n);
const WOBBLE = ['Are you okay? Blink twice. Now check the rack.', 'Bold route. Very ground-level. You all right?'];
export const wobbleFor = (n: number) => nth(WOBBLE, n);
