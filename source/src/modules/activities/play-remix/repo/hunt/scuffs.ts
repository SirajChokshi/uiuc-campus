import { Grudge, ramp, type Grumbles } from '../temper.ts';

export const WINCE: Grumbles = {
  easy: ['Just a kiss. Keep going!', 'Ooh, close one. You’ve got this.'],
  sore: ['My paint! My poor paint!', 'I can hear that from here and I hate it.'],
  cross: ['That’s my car, not a can opener!', 'I’m covering my eyes. Tell me when it’s over.'],
};

export class Scuffs {
  readonly g: Grudge;
  private owed = 0;
  private last = 0;
  constructor(rng?: () => number) { this.g = new Grudge(rng, { settle: 4, recover: 3 }); }
  private static cost(force: number) { return ramp(force, 0.8, 7, 18, 70); }
  private take(cost: number, now: number, seen: number) {
    const f = this.g.note(cost, now, seen);
    this.owed = Math.min(0.7, this.owed + ramp(f.cost, 12, 60, 0.06, 0.5) * ramp(f.before, 0, 50, 0.8, 1.2));
    return f;
  }
  hit(force: number, now: number, seen = 1) { this.last = Scuffs.cost(force); return this.take(this.last, now, 0.75 + 0.25 * seen); }
  harder(force: number, now: number) {
    const more = Scuffs.cost(force) - this.last;
    if (more < 8) return null;
    this.last += more;
    return this.take(more, now, 1);
  }
  get any() { return this.owed > 0; }
  get dock() { return this.owed; }
  get rough() { return this.owed > 0.3; }
}

export class Hollering {
  private g = new Grudge(undefined, { settle: 8, recover: 2 }, 100);
  honk(now: number, rough: boolean) { return this.g.note(rough ? 52 : 36, now).mood === 'done'; }
}
