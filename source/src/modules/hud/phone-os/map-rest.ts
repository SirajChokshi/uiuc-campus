
export const REST = 30000;

export class Rest {
  private drops = new Set<() => void>();
  private timer: unknown = 0;
  private used = 0;
  private now: () => number;
  private after: (f: () => void, ms: number) => unknown;
  busy: () => boolean = () => false;

  constructor(now: () => number = () => performance.now(), after: (f: () => void, ms: number) => unknown = (f, ms) => setTimeout(f, ms)) {
    this.now = now; this.after = after;
  }
  hold(drop: () => void) { this.drops.add(drop); }
  touch() {
    this.used = this.now();
    if (!this.timer) this.wait(REST);
  }
  private wait(ms: number) { this.timer = this.after(() => this.check(), ms); }
  private check() {
    this.timer = 0;
    if (this.busy()) { this.used = this.now(); this.wait(REST); return; }
    const left = REST - (this.now() - this.used);
    if (left > 0) { this.wait(left); return; }
    for (const d of this.drops) d();
  }
}

export const rest = new Rest();
