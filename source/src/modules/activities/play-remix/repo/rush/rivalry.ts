import { Grudge, ramp, type Grumbles } from '../temper.ts';

export const RIVAL: Grumbles = {
  easy: ['Hey, watch the paint!', 'Is that your idea of passing?'],
  sore: ['Hey! Dez is hearing about this!', 'That’s a racing line, not a bumper car!'],
  cross: ['I’m telling Dez exactly what you did!', 'Win it with the pedals, you maniac!'],
};

export class Rivalry {
  readonly g: Grudge;
  private owed = 0;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 6, recover: 1.5 }); }
  hit(force: number, now: number, aimed = true) {
    const f = this.g.note(ramp(force, 6, 16, 25, 60), now, aimed ? 1 : 0.5);
    this.owed = Math.min(0.4, this.owed + ramp(f.strain, 30, 95, 0.02, 0.1) * (aimed ? 1 : 0.5));
    return f;
  }
  get dock() { return this.owed; }
  get word() { return this.owed < 0.08 ? 'A little rubbing' : this.owed < 0.2 ? 'Rough' : 'Dirty'; }
}
