

export const FIRST = 0.25, LONGEST = 30;
export const FORGIVE = 60;

interface Fault { rest: number; until: number }

export class Recovery {
  resting = false;
  private faults = new Map<string, Fault>();
  private clock = 0;
  private soonest = Infinity;
  private report: (name: string, e: unknown) => void;
  private resume: boolean;

  constructor(report: (name: string, e: unknown) => void, resume = true) { this.report = report; this.resume = resume; }

  pass(dt: number) {
    this.clock += dt;
    if (this.clock < this.soonest) return;
    this.soonest = Infinity;
    for (const f of this.faults.values()) if (f.until > this.clock && f.until < this.soonest) this.soonest = f.until;
    this.resting = this.soonest < Infinity;
  }

  rests(name: string) {
    const f = this.faults.get(name);
    return !!f && this.clock < f.until;
  }

  fail(name: string, e: unknown) {
    let f = this.faults.get(name);
    if (f) f.rest = this.clock - f.until >= FORGIVE ? FIRST : Math.min(LONGEST, f.rest * 2);
    else { this.faults.set(name, (f = { rest: FIRST, until: 0 })); this.report(name, e); }
    f.until = this.resume ? this.clock + f.rest : Infinity;
    this.resting = true;
    if (f.until < this.soonest) this.soonest = f.until;
  }
}
