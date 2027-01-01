import type { Recurring } from '../../characters/api.ts';
import type { EngageOptions } from '../../player/api.ts';

export const STOP = 30;

export interface Boxer { who: Recurring; terms: EngageOptions; hello: string; beaten: string; wins: string }
export interface Bout { id: string; name: string; about: string; seconds: number; rate: number; boxers: Boxer[];   brief: string }

const boxer = (name: string, sex: Recurring['sex'], shirt: string, terms: EngageOptions, hello: string, beaten: string, wins: string): Boxer =>
  ({ who: { name, id: `sparring:${name}`, sex, outfit: 'athlete', backpack: false, shirt }, terms: { crime: false, leash: 40, downFor: 1, spare: 0, boxer: true, ...terms }, hello, beaten, wins });

export const COACH: Recurring = { name: 'Coach Brandt', id: 'sparring:coach', sex: 'female', age: 'adult', outfit: 'athlete', backpack: false, shirt: '#13294b' };

export const BOUTS: Bout[] = [
  { id: 'sparring-tryout', name: 'Tryout', seconds: 30, rate: 1,
    about: 'Spar with a club regular who hits back. Dodge or block, then counter. Mashing punches will cost you.',
    brief: 'Gloves up! Wait for the swing, slip it, then hit back.',
    boxers: [boxer('Marisol', 'female', '#e8641b', { difficulty: 'normal', health: 140, damage: 12 },
      'New blood! Let’s see your footwork.', 'Okay, okay. You’re in!', 'Keep your hands up next time.')] },
  { id: 'sparring-gauntlet', name: 'Gauntlet', seconds: 50, rate: 1.1,
    about: 'Beat two club fighters back to back with only a short breather between them.',
    brief: 'Two rounds, one short breather. Save some gas.',
    boxers: [boxer('Yusuf', 'male', '#2f9e6e', { difficulty: 'normal', health: 140, damage: 12 },
      'I’m just the warm-up. A very good warm-up.', 'Fine. Good luck with Keiko.', 'Didn’t even need Keiko for that.'),
    boxer('Keiko', 'female', '#7d3cff', { difficulty: 'hard', health: 150, damage: 10 },
      'Yusuf goes easy. I don’t.', 'Huh. Respect.', 'Told you I don’t go easy.')] },
  { id: 'sparring-title', name: 'Title bout', seconds: 45, rate: 1.5,
    about: 'Take on the club champion, who guards well, mixes up the timing and throws combinations.',
    brief: 'This is for the belt. Don’t bite on the fakes.',
    boxers: [boxer('Malik', 'male', '#d4a017', { difficulty: 'hard', health: 200, damage: 11 },
      'Three years unbeaten. Make it interesting.', 'The belt’s yours. Wear it well.', 'Make that three years and a day.')] },
];

export const left = (health: number) => Math.min(1, Math.max(0, (health - STOP) / (100 - STOP)));

export function grade(health: number, defended: number, thrown: number) {
  const guard = thrown ? Math.min(1, defended / thrown) : 0.5;
  return Math.min(1, left(health) * 0.75 + guard * 0.35);
}
