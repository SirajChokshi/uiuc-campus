
import { FIRST, FORGIVE } from './module-recovery.ts';

export const LONGEST_HOOK = 0.5;
const REPORTED = 8;

interface Fault { rest: number; until: number }

export class HookRecovery {
  any = false;
  private faults = new WeakMap<object, Fault>();
  private clock = 0;
  private told = 0;
  private report: (name: string, e: unknown) => void;

  constructor(report: (name: string, e: unknown) => void) { this.report = report; }

  pass(dt: number) { this.clock += dt; }

  rests(fn: object) {
    const f = this.faults.get(fn);
    return !!f && this.clock < f.until;
  }

  fail(fn: object, name: string, e: unknown) {
    let f = this.faults.get(fn);
    if (f) f.rest = this.clock - f.until >= FORGIVE ? FIRST : Math.min(LONGEST_HOOK, f.rest * 2);
    else {
      this.faults.set(fn, (f = { rest: FIRST, until: 0 }));
      this.any = true;
      if (this.told++ < REPORTED) this.report(name, e);
    }
    f.until = this.clock + f.rest;
  }
}
