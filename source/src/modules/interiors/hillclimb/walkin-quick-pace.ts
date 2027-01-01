
export const PRESSED = 3;
const CLOSING = 0.35, WAITING = 0.6;
const LEAST = 8, MOST = 16, WAITS = 14, LONGEST = 28;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function sliceFor(calm: number, gap: number, eta: number, waiting: boolean): number {
  const g = gap > 0 ? gap : 33;
  if (waiting) return Math.max(calm, clamp(g * WAITING, WAITS, LONGEST));
  const k = 1 - clamp((eta - 1) / (PRESSED - 1), 0, 1);
  return Math.max(calm, calm + (clamp(g * CLOSING, LEAST, MOST) - calm) * (0.5 + 0.5 * k));
}

export class Frames {
  gap = 0;
  private at = 0;
  note(now: number, own: number) {
    if (this.at) {
      const g = clamp(now - this.at - own, 8, 60);
      this.gap = this.gap ? this.gap + (g - this.gap) * 0.1 : g;
    }
    this.at = now;
  }
}

export const FAIR = 2.2, MOSTLY = 3.2;

export type Stage = 'planning' | 'loading' | 'building' | 'preparing' | 'ready' | string;

const USUAL: Record<string, number> = { planning: 0.3, loading: 0.4, building: 0.6, preparing: 0.4 };
const ORDER = ['planning', 'loading', 'building', 'preparing'];

export class Course {
  private stage = 'planning';
  private since: number;
  models = 0;
  private stood = -1;
  constructor(now: number) { this.since = now; }

  at(stage: Stage, now: number) { if (stage !== this.stage) { this.stage = stage; this.since = now; } }
  built(now: number) { this.stood = now; }

  left(now: number): number {
    const i = ORDER.indexOf(this.stage);
    if (i < 0) return 0;
    const spent = Math.max(0, now - this.since), usual = USUAL[this.stage];
    let here = Math.min(1.5, Math.max(usual * 0.25, usual - spent, spent > usual * 3 ? spent * 0.4 : 0));
    if (this.stage === 'building' && this.stood >= 0) {
      const w = Math.max(0, now - this.stood);
      here = Math.min(1.2, this.models > 0.2 ? (w * (1 - this.models)) / this.models : 0.6);
    }
    for (let k = i + 1; k < ORDER.length; k++) here += USUAL[ORDER[k]];
    return here;
  }
}

export function givesUp(t: number, left: number, engine = 0): boolean {
  if (t > MOSTLY) return true;
  if (engine > 0 && t > 0.3 && t + engine > MOSTLY) return true;
  return t > FAIR && t + Math.max(left, engine) > MOSTLY + 0.3;
}
