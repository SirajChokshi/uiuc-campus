import { blow, Grudge, ramp, type Grumbles } from '../temper.ts';

export const OWNER: Grumbles = {
  easy: ['Ooh. Was that my car or yours?', 'My tracker just wobbled. Gently does it.'],
  sore: ['Hey! That’s my car you’re hitting!', 'I want it back with the same number of doors!'],
  cross: ['Stop it with the car, not through the car!', 'Whose side are you on?! I just had that washed!'],
};

export class Battering {
  readonly g: Grudge;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 6, recover: 2 }); }
  hit(kind: string, speed: number, now: number) {
    const k = blow(kind, speed);
    return this.g.note(ramp(k, 0.2, 1, 10, 34), now, ramp(k, 0.2, 0.7, 0.7, 1));
  }
  get dock() { return this.g.dock(0.2, 40); }
  get word() { const d = this.dock; return d <= 0 ? 'Unmarked' : d < 0.08 ? 'A few scuffs' : d < 0.16 ? 'Dented' : 'Battered'; }
}
