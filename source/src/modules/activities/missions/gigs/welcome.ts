import type { Step } from '../../plan.ts';

const SWAPS: [RegExp, string][] = [
  [/^Over here! You must be new\. Come say hi\.$/, 'Over here! New face! Come say hi. I have a lanyard and everything.'],
  [/^Welcome to campus! Take an energy drink, on me\./, 'Welcome to campus! Have an energy drink. Orientation runs on these.'],
  [/^Good to see you again!/, 'Back for seconds? I love the commitment.'],
  [/There are (\d+) of them hidden around here\.$/, '$1 are hidden around here. Nobody knows who hides them.'],
  [/ Food patches you up and coffee keeps you running\.$/, ' Food heals, coffee fuels. Welcome to college.'],
  [/^Stretch your legs and head over to /, 'Stretch those travel legs and wander over to '],
];

export function welcome(steps: Step[]) {
  for (const s of steps) if (s.intro?.[0] === 'Casey') s.intro = ['Casey', SWAPS.reduce((t, [re, to]) => t.replace(re, to), s.intro[1])];
}

export const findWay = (where: string) => `Last lesson! My friend Theo is at ${where}, guarding snacks. Press M to find the way.`;
export const takeRide = (car: boolean) => (car ? 'That’s a hike. Take my car. I call it Biscuit.' : 'Take my bike, Waffles. It’s held together by hope and one zip tie.');
export const takeRideBlind = (what: string, where: string) => `Last lesson! Take my ${what} to my friend Theo at ${where}. Snacks are involved.`;
export const setOff = (car: boolean, par: string, prize: number) => `${car ? 'Go!' : 'Go! Hold Shift for speed.'} Tokens pay. Beat ${par} for $${prize} more!`;
export const firstGate = (gate: number, token: number) => `Smooth! $${gate} a gate, $${token} a token. Yes, we budgeted for this.`;
export const MIDWAY: [string, string] = ['Theo', 'Casey says you’re coming. I’m practicing my wave.'];
export const LAST = 'Last stretch! Theo’s doing the welcome dance.';
export const greeting = (quick: boolean, map: boolean, journal: boolean): [string, string] => ['Theo',
  (quick ? 'I’m Theo. You beat my time? Rude.' : 'I’m Theo! Took the scenic route? Respect.') + `${map ? ' M is the map.' : ''} Jobs, races${journal ? ' and your journal' : ' and tours'} are on your phone (P).`];
