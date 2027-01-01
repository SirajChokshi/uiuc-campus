

import { Trickle, type Pace } from '../../../core/early-trickle.ts';
import type { Preparation, Preparer, Request } from '../../../core/prepare-ahead.ts';

export type Gait = 'walk' | 'drive' | 'menu' | 'load';
interface Own extends Pace { flight: number; patience: number }
const TRIVIAL = 5;
export const GAITS: Record<Exclude<Gait, 'walk'>, Own> = {
  drive: { rest: 20, least: 1000, most: 2000, flight: 1, patience: 1000 },
  menu: { rest: 1, least: 50, most: 200, flight: 2, patience: 500 },
  load: { rest: 4, least: 250, most: 600, flight: 1, patience: 0 },
};
export const WITHIN = 8000;

export class DrivePace {
  readonly job: Preparation;
  private trickle: Trickle;
  private gait: Gait = 'walk'; private running = false;
  private next = 0; private spent = 0; private made = 0; private asked = 0;
  private kinds: number; private due = -1; private put: (() => void)[] = [];

  constructor(ahead: Pick<Preparer, 'prepare'>, q: Request, kinds = 0) { this.trickle = new Trickle(ahead, q); this.job = this.trickle.job; this.kinds = kinds; }

  stop() { this.job.stop(); }

  update(now: number, hold: boolean, gait: Gait) {
    const job = this.job;
    if (gait === 'load' && !job.left.get('view')) gait = 'walk';
    if (gait !== this.gait) {
      this.gait = gait; job.paused = true; job.request.paced = false;
      this.running = false; this.next = 0;
      if (!job.over) {
        if (gait === 'load') { this.put = job.rehearsals; job.rehearsals = []; if (this.due < 0) this.due = now + WITHIN; }
        else if (this.put.length) { job.rehearsals = this.put; this.put = []; }
      }
      if (gait === 'walk') this.trickle.update(now, true);
    }
    if (gait === 'walk') { this.trickle.update(now, hold); return; }
    if (job.over) return;
    const G = GAITS[gait], load = gait === 'load', made = job.stats.compiled + (load ? job.stats.built : 0);
    if (this.running) {
      if (!job.paused) {
        if (hold) { job.paused = true; job.request.paced = false; this.running = false; }
        else if (now - this.asked >= G.patience) job.request.paced = true;
        return;
      }
      job.request.paced = false; this.running = false;
      const cpu = job.stats.ms - this.spent;
      if (load) this.next = made === this.made ? now : this.asked + Math.min(G.most, Math.max(G.least, cpu * G.rest, (this.due - this.asked) / Math.max(1, this.kinds - job.at + 1)));
      else this.next = cpu < TRIVIAL && made === this.made ? now : now + Math.min(G.most, Math.max(G.least, cpu * G.rest));
    }
    if (hold || now < this.next || job.inFlight >= G.flight) return;
    this.asked = now; this.running = true; this.spent = job.stats.ms; this.made = made; job.paused = false;
    if (G.patience <= 0) job.request.paced = true;
  }
}
