const PACE = 600;
interface Layouts<C, S> { has(c: C): boolean; set(c: C, spots: S[]): unknown }

export class CurbsAhead<C, S> {
  private queue: C[] = [];
  private job: { c: C; steps: Generator<void, S[]> } | null = null;
  private after: Generator<void> | null = null;
  private credit = 0;
  private done: Layouts<C, S>;
  private lay: (c: C) => Generator<void, S[]>;
  private reach: number;
  private then: (x: number, z: number, r: number) => Generator<void>;
  constructor(done: Layouts<C, S>, lay: (c: C) => Generator<void, S[]>, reach = 0, then: (x: number, z: number, r: number) => Generator<void> = function* () {}) {
    this.done = done; this.lay = lay; this.reach = reach; this.then = then;
  }

  now(c: C): S[] {
    const steps = this.job?.c === c ? this.job.steps : this.lay(c);
    if (this.job?.c === c) this.job = null;
    for (;;) { const r = steps.next(); if (r.done) return r.value; }
  }

  expect(x: number, z: number, fromX: number, fromZ: number, r: number, around: (x: number, z: number, r: number) => C[]) {
    this.queue = []; this.after = null;
    const d = Math.hypot(x - fromX, z - fromZ);
    if (!(d > 0) || d > r / 2) { this.job = null; return; }
    const k = Math.min(r / 2, Math.max(80, d * 3)) / d, cx = x + (x - fromX) * k, cz = z + (z - fromZ) * k;
    this.queue = around(cx, cz, r + this.reach).filter((c) => !this.done.has(c) && c !== this.job?.c).reverse();
    this.after = this.then(cx, cz, r);
  }

  step(dt: number) {
    if ((!this.job && !this.queue.length && !this.after) || !(dt > 0)) return;
    this.credit += PACE * Math.min(dt, 0.1);
    while (this.credit >= 1) {
      if (this.job) {
        this.credit--;
        const r = this.job.steps.next();
        if (r.done) { this.done.set(this.job.c, r.value); this.job = null; }
        continue;
      }
      const c = this.queue.pop();
      if (c !== undefined) { if (!this.done.has(c)) this.job = { c, steps: this.lay(c) }; continue; }
      if (!this.after) break;
      this.credit--;
      if (this.after.next().done) this.after = null;
    }
    if (!this.job && !this.after) this.credit = 0;
  }
}
