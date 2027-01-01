
export type Steps<T = void> = Generator<void, T>;

export const LEAST = 2, OWED = 4;

export class Pace {
  readonly stats = { ms: 0, worst: 0, turns: 0 };
  budget = LEAST;
  private waiting: (() => void)[] = [];
  private owed = 0;

  turn(): Promise<void> { return new Promise((ok) => { this.waiting.push(ok); }); }

  tick() {
    if (!this.waiting.length) return;
    if (this.owed > 0) { this.owed -= this.budget; return; }
    this.waiting.shift()!();
  }

  spent(ms: number) {
    const S = this.stats;
    S.ms += ms; S.turns++; S.worst = Math.max(S.worst, ms);
    this.owed = Math.min(OWED * this.budget, this.owed + Math.max(0, ms - this.budget));
  }
}
