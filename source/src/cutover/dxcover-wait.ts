

export const STUCK = 5;
export const LIMIT = 12;
export const RENDERER = 3;
const STEP = 0.5;

export class Wait {
  t = 0;
  private still = 0;
  private seen = '';
  private built = 0;
  step(dt: number, mark: string, ready: boolean): 'wait' | 'open' | 'stuck' {
    const d = Math.min(STEP, Math.max(0, dt));
    this.t += d;
    if (mark !== this.seen) { this.seen = mark; this.still = 0; } else this.still += d;
    if (ready) { this.built += d; return this.built > RENDERER + STUCK ? 'stuck' : this.built > RENDERER ? 'open' : 'wait'; }
    return this.still > STUCK || this.t > LIMIT ? 'stuck' : 'wait';
  }
}

export interface Working {
  state: string; progress: number;
  slicer: { stats: { slices: number; ms: number } };
  quick: { course?: { models: number } };
  engine?: { left: number; pending: boolean } | null;
  prep?: { left: number };
}
export const markOf = (h: Working, models = 0) =>
  `${h.state}|${Math.round(h.progress * 200)}|${h.slicer.stats.slices}|${Math.round((h.quick.course?.models ?? 0) * 100)}|${h.prep?.left ?? 0}|${models}|${Math.round((h.engine?.left ?? 0) * 10)}`;
