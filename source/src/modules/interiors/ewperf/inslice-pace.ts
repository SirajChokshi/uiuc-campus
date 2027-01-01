
export type Steps<T = void> = Generator<void, T>;
export const ABANDONED = new Error('abandoned');

export const HURRY = 6;
const OWED = 1, IDLE = 250;

export class Slicer {
  budget: number;
  now = false;
  dropped = false;
  readonly stats = { ms: 0, worst: 0, slices: 0, over: 0 };
  private waiting: (() => void)[] = [];
  private spent = 0;
  private owed = 0;
  private from = 0;
  private open = false;
  private idle: ReturnType<typeof setTimeout> | undefined;

  private step = 0;

  constructor(budget = 3) { this.budget = budget; }

  tick() {
    if (this.idle !== undefined) { clearTimeout(this.idle); this.idle = undefined; }
    this.close();
    if (this.owed > 0 && !this.now) { this.owed -= this.budget; return; }
    this.spent = 0;
    const list = this.waiting;
    this.waiting = [];
    for (const w of list) w();
  }

  release() {
    this.owed = 0; this.spent = 0;
    const list = this.waiting;
    this.waiting = [];
    for (const w of list) w();
  }

  drop() { this.dropped = true; clearTimeout(this.idle); this.idle = undefined; this.release(); }

  get full() { return !this.now && this.spent + (this.open ? performance.now() - this.from : 0) >= this.budget; }

  private begin() { if (!this.open) { this.open = true; this.from = performance.now(); } }
  private close() {
    if (!this.open) return;
    const ms = performance.now() - this.from, S = this.stats;
    this.open = false; this.spent += ms;
    S.ms += ms; S.slices++; S.worst = Math.max(S.worst, ms);
    if (ms > this.budget * 2) S.over++;
    if (!this.now && this.spent > this.budget) this.owed = Math.min(OWED * this.budget, this.owed + this.spent - this.budget);
  }

  next(always = false): Promise<void> {
    this.close();
    if ((this.now && !always) || this.dropped) return Promise.resolve();
    this.idle ??= setTimeout(() => { this.idle = undefined; this.tick(); }, IDLE);
    return new Promise((ok) => { this.waiting.push(ok); });
  }

  async turn() {
    if (this.full) await this.next();
    if (this.dropped) throw ABANDONED;
  }

  run<T>(fn: () => T): T {
    this.begin();
    try { return fn(); } finally { this.close(); }
  }

  async all<T>(steps: Steps<T>, around: <R>(fn: () => R) => R = (fn) => fn()): Promise<T> {
    for (;;) {
      await this.turn();
      const s = this.run(() => around(() => {
        for (;;) {
          const t = performance.now(), r = steps.next(), e = performance.now();
          this.step = Math.max(e - t, this.step * 0.97);
          if (r.done || (!this.now && this.spent + e - this.from + Math.min(this.step, this.budget / 2) >= this.budget)) return r;
        }
      }));
      if (s.done) return s.value;
    }
  }
}
