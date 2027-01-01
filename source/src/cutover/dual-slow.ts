

import { QUALITIES } from '../core/quality.ts';
import type { Quality } from '../core/types.ts';
import { core } from './dual-core.ts';
import { engineLower } from './dual-learn.ts';

export const SLOW_MS = 1000 / 30 * 1.45;
export const STUCK = 60;
export const START = 15, GRACE = 5;
export const EXCUSED = 30;
const SPAN = 1000, FEWEST = 4;
const HITCH_MS = 250, RUN = 3, MOST_MS = 1000;
const AWAY_MS = 5000;

export interface Busy { held(): boolean; loading(): boolean }

export class SlowPlay {
  stuck = 0;
  busy: Busy;
  private grace = START;
  private excused = 0;
  private long = 0;
  private sum = 0; private n = 0; private top = 0;

  constructor(busy: Busy = { held: () => false, loading: () => false }) { this.busy = busy; }

  rest() { this.grace = Math.max(this.grace, GRACE); this.excused = 0; this.clear(); }

  private clear() { this.sum = this.n = this.top = 0; }

  frame(ms: number): boolean {
    if (!(ms > 0)) return false;
    if (ms > AWAY_MS || this.busy.held()) { this.rest(); return false; }
    if (ms > HITCH_MS) { if (++this.long < RUN) return false; } else this.long = 0;
    const t = Math.min(ms, MOST_MS), secs = t / 1000;
    if (this.busy.loading()) {
      if (this.excused < EXCUSED) { this.excused += secs; this.clear(); return false; }
    } else this.excused = Math.max(0, this.excused - secs / 2);
    if (this.grace > 0) { this.grace -= secs; return false; }
    this.sum += t; this.n++; this.top = Math.max(this.top, t);
    if (this.sum < SPAN || this.n < FEWEST) return false;
    const span = this.sum / 1000, avg = (this.sum - this.top) / (this.n - 1);
    this.clear();
    this.stuck = avg > SLOW_MS ? this.stuck + span : Math.max(0, this.stuck - span / 2);
    return this.stuck > STUCK;
  }
}

export const watched = core.SLOW_PLAY !== undefined;

interface Controller { starved: number; frame(ms: number, cpuMs: number): boolean }

export function watchSlow(d: Controller, q: Quality, tiers: Quality[], busy: Busy, lower = engineLower) {
  const below = QUALITIES[QUALITIES.indexOf(q) - 1];
  const slow = new SlowPlay(busy);
  if (!below || !tiers.includes(below)) return slow;
  const frame = d.frame.bind(d);
  let done = false;
  d.frame = (ms, cpu) => {
    const moved = frame(ms, cpu);
    if (!done && (slow.frame(ms) || d.starved > 20)) { done = true; lower(q); }
    return moved;
  };
  return slow;
}
