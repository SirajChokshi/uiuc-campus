

export const guessWork = (area: number) => 250 + 0.09 * Math.min(area, 20000);
export function floorWork(rooms: number, area: number, items?: number) {
  const n = items ?? area * 0.33;
  return 180 + 3 * rooms + 0.22 * n;
}

export const DONE: Record<string, number> = { planning: 0, loading: 0.38, building: 0.41, built: 0.8, preparing: 0.81, ready: 1 };

export interface PaceLimits {
  least: number;
  share: number; most: number;
}

const MARGIN = 1.5;
const LONGEST = 60;

export function sliceFor(left: number, eta: number, gap: number, L: PaceLimits, yieldOf = 0.8) {
  if (!(gap > 0) || !Number.isFinite(eta)) return L.least;
  const frames = Math.max(1, ((eta - MARGIN) * 1000) / gap);
  const want = left / frames / yieldOf;
  const most = Math.min(L.most, Math.max(L.least, Math.min(gap, LONGEST) * L.share));
  return Math.min(most, Math.max(L.least, want));
}

export class Deadline {
  total: number;
  gap = 0;
  behind = false;
  private limits: PaceLimits;
  private clock: () => number;
  private last = 0;
  private stage = 'planning';
  private from = 0;
  private scale: number;
  private granted = 0; private filled = 0; private gave = 0; private seen = 0;

  constructor(total: number, limits: PaceLimits, scale = 1, clock: () => number = () => performance.now()) {
    this.total = total; this.limits = limits; this.scale = scale; this.clock = clock;
  }

  expect(total: number) { this.total = total; }

  left(stage: string, spent: number) {
    if (stage !== this.stage) { this.stage = stage; this.from = spent; }
    const all = this.total * this.scale, at = DONE[stage] ?? 0;
    if (at >= 1) return 0;
    const next = Object.values(DONE).find((v) => v > at) ?? 1, span = (next - at) * all, used = spent - this.from;
    const here = Math.max(span - used, used * 0.5);
    return here + (1 - next) * all;
  }

  frame(spent = this.seen) {
    const now = this.clock(), g = this.last ? now - this.last : 0;
    this.last = now;
    if (g > 0) { const c = Math.min(g, 100); this.gap = this.gap ? this.gap + (c - this.gap) * 0.1 : c; }
    const did = spent - this.seen;
    this.seen = spent;
    if (this.gave > 0 && did > 0.5) { this.granted = this.granted * 0.95 + this.gave; this.filled = this.filled * 0.95 + Math.min(did, this.gave * 1.5); }
  }
  slice(stage: string, spent: number, eta: number, floor = 0) {
    const gap = this.gap || 1000 / 60, k = this.granted > 20 ? Math.min(1, Math.max(0.5, this.filled / this.granted)) : 0.8;
    const ms = sliceFor(this.left(stage, spent), eta, gap, this.limits, k);
    this.behind = ms >= sliceFor(Infinity, 0, gap, this.limits) - 1e-6;
    return (this.gave = Math.max(floor, ms));
  }
}

export class Learned {
  scale = 1;
  note(guess: number, spent: number) {
    if (!(guess > 0) || !(spent > 0)) return;
    const k = Math.min(3, Math.max(0.4, spent / guess));
    this.scale = this.scale * 0.6 + k * 0.4;
  }
}
