export type Steps<T = void> = Generator<void, T, void>;

export function finish<T>(steps: Steps<T>): T {
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

export class Job<T> {
  private steps: Steps<T> | null;
  private value: T | undefined;
  constructor(steps: Steps<T>) { this.steps = steps; }
  get done() { return !this.steps; }
  failed = false;
  step() {
    if (!this.steps) return true;
    let r: IteratorResult<void, T>;
    try { r = this.steps.next(); } catch (e) { this.failed = true; throw e; }
    if (!r.done) return false;
    this.value = r.value; this.steps = null;
    return true;
  }
  get(): T {
    if (this.steps) {
      try { this.value = finish(this.steps); } catch (e) { this.failed = true; throw e; }
      this.steps = null;
    }
    return this.value!;
  }
}

export function spend(job: Job<unknown>, ms: number) {
  const end = performance.now() + ms;
  while (!job.step()) if (performance.now() >= end) return false;
  return true;
}

export function* chunks(n: number, size: number, fn: (from: number, to: number) => void): Steps {
  for (let i = 0; i < n; i += size) { fn(i, Math.min(n, i + size)); yield; }
}
