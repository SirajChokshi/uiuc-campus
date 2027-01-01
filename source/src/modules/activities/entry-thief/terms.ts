import type { EngageOptions, Fighter } from '../../player/api.ts';

export const TERMS: EngageOptions = { style: 'thief', difficulty: 'normal', crime: false, leash: 35, downFor: 4, spare: 15 };
export const TOUGH: EngageOptions = { ...TERMS, difficulty: 'hard' };

export const PANIC = 0.65, SPENT = 0.35, WORN = 0.45;
export const DRAGS = 30, LONG = 45, LONGEST = 75;

export function termsFor(caught: number, rng: () => number, retried = false): EngageOptions {
  return caught >= 2 && !retried && rng() < 0.35 ? { ...TOUGH } : { ...TERMS };
}

export const share = (f: Pick<Fighter, 'health' | 'maxHealth'>) => (f.maxHealth > 0 ? f.health / f.maxHealth : 0);
export const bluffable = (f: Pick<Fighter, 'health' | 'maxHealth'>, t = 0) => share(f) <= WORN || (t > DRAGS && share(f) < 0.8);
export const tires = (f: Pick<Fighter, 'health' | 'maxHealth'>, t: number) => (t > LONG && share(f) <= 0.6) || t > LONGEST;

export const TOUGH_BRAGS = ['Word on campus is you’re tough. Let’s see!', 'I heard about you. I’ve been training!', 'The other thieves warned me about you.'];
export const MAKE_ROOM = ['Not here! I need room for my moves!', 'Hang on, let me find my good side!', 'Over here! Better lighting!'];
export const BOLTS = ['Strategic retreat!', 'Nope! Plan B is cardio!', 'Time out! I’m calling a time out!'];
export const PUFFED = ['Okay... cardio was a mistake.', 'My legs have filed a complaint.', 'Fine! No more running!'];
export const CORNERED = ['Fine! One last stand!', 'Okay, okay! Round two!', 'You’ve got me cornered. Bad idea!'];
export const SLIPPED = ['Too slow!', 'Missed me!', 'I saw that coming in lecture!'];
