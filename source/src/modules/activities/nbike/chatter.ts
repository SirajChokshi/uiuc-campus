import { namesFor } from '../persona.ts';
import { decideGender, personaOf, type Gender } from '../../characters/api.ts';
import type { CallKind } from './dispatch.ts';

export const RIDERS = ['Riley', 'Sam', 'Alex', 'Jamie', 'Quinn', 'Avery', 'Jordan', 'Morgan', 'Taylor', 'Kai', 'Noor', 'Sage', 'Emery', 'Rowan', 'Jules', 'Ari', 'Charlie', 'Drew', 'Frankie', 'Reese', 'Sky', 'Remy'];

export const OPENERS = [
  'Half the fleet is flat and everyone’s late. You’re on battery duty!',
  'Calls are piling up. Grab the spare batteries and go!',
  'Stranded riders all over campus. Ready to play hero?',
  'Dispatch is swamped. Every rider you rescue buys us time.',
];

export const CALLS: Record<CallKind, string[]> = {
  swap: ['{who} is stuck by {at}. Dead battery.', 'Another flat one. {who}, over by {at}.', '{who} needs a fresh battery near {at}.', '{who} is waiting for you at {at}.'],
  rush: ['{who} has an exam in five. Hurry to {at}!', 'Rush call! {who} is late for an interview. {at}, go!', '{who}’s bus leaves any minute. Get to {at} fast!', '{who} is giving a toast in ten. Sprint to {at}!'],
  rolling: ['{who} won’t stop for this. Catch up near {at} and swap on the move!', '{who} is limping along past {at}. Pull alongside!', 'Rolling swap! {who} is crawling away from {at}.'],
};

export const THANKS: Record<CallKind, string[]> = {
  swap: ['You saved my legs!', 'Full bars! Beautiful.', 'I was about to carry it.', 'Lifesaver. Thank you!', 'Back in business!', 'My hero on two wheels!'],
  rush: ['I’ll make it! Just!', 'You’re a miracle!', 'I owe you one. Gotta run!', 'Tell nobody I was late!'],
  rolling: ['Nice hands!', 'Like a pit crew!', 'Didn’t even slow down!', 'Smooth! Thanks!'],
};
export const LATE = ['Well, I’m officially late. Thanks anyway.', 'I’ll say it was a dramatic entrance.', 'Fashionably late. Very fashionably.'];

export const CHEERS: Record<number, string> = {
  3: 'Three down. That’s a proper shift already!',
  5: 'Five rescues! The board’s turning green.',
  7: 'Seven! You’re the best tech we’ve got.',
  9: 'One more and the whole board is clear!',
};
export const WOBBLES = ['You okay? The batteries are tougher than you.', 'Easy there. We fix bikes, not riders.'];
export const FINALES = { low: 'Good hustle. The fleet thanks you.', high: 'What a run. Coffee’s on dispatch!', all: 'The whole board is clear. I may cry.' };

export const fill = (line: string, who: string, at: string) => line.replace('{who}', who).replace('{at}', at);

export class Deck<T> {
  private all: readonly T[]; private left: T[] = []; private rng: () => number;
  constructor(all: readonly T[], rng: () => number) { this.all = all; this.rng = rng; }
  draw(): T {
    if (!this.left.length) this.left = [...this.all];
    return this.left.splice(Math.floor(this.rng() * this.left.length), 1)[0];
  }
}

export interface Rider { name: string; gender: Gender; role: string }

export class RiderDeck {
  private left = [...RIDERS]; private rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }
  draw(): Rider {
    const seed = Math.floor(this.rng() * 1e6), role = 'veo rider', gender = decideGender({ role, seed });
    if (!namesFor(gender, this.left).length) this.left = [...RIDERS];
    const { name } = personaOf({ gender, role, seed, names: namesFor(gender, this.left) });
    this.left = this.left.filter((n) => n !== name);
    return { name, gender, role };
  }
}
