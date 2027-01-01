import { contain } from '../../core/recovery.ts';

export function report(what: string, err: unknown) { contain(`[buildings] ${what}`, err); }

const resting = new Map<string, number>();
export function guard(what: string, f: () => void) {
  if (resting.size) {
    const until = resting.get(what);
    if (until !== undefined) { if (performance.now() < until) return; resting.delete(what); }
  }
  try { f(); } catch (err) { report(what, err); resting.set(what, performance.now() + 1000); }
}

const WAITS = [2000, 10000, 30000, 120000];

export class Retry {
  tries = 0;
  at = 0;
  fail(now = performance.now()) { this.at = now + (WAITS[this.tries++] ?? Infinity); return this.at; }
  due(now = performance.now()) { return now >= this.at; }
}
