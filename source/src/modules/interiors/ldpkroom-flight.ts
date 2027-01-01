
import { memcap, MiB, type Budget, type Reservation } from '../../core/memcap/index.ts';

export type Gauge = Pick<Budget, 'active' | 'level' | 'reserve' | 'pressureOf'> & { stage?(): number; scale?(pool: 'cpu'): number };

export function stageOf(b: Gauge = memcap): number {
  const s = b.stage?.();
  if (typeof s === 'number') return s;
  return b.level === 'hard' ? 4 : b.level === 'trim' ? 2 : 0;
}

export function scaleOf(b: Gauge = memcap): number {
  const s = b.scale?.('cpu');
  if (typeof s === 'number' && Number.isFinite(s)) return Math.min(1, Math.max(0.25, s));
  return b.level === 'hard' ? 0.5 : b.level === 'trim' ? 0.75 : 1;
}

export function lanesNow(n: number, b: Gauge = memcap, least = 1): number {
  if (stageOf(b) >= 4) return Math.min(n, least);
  return Math.max(1, Math.round(n * scaleOf(b)));
}

export function bytesNow(bytes: number, b: Gauge = memcap): number {
  return bytes * scaleOf(b) * (stageOf(b) >= 3 ? 0.5 : 1);
}

const NONE: Reservation = { release() {} };

export function claim(bytes: number, patience: number, b: Gauge = memcap): Promise<Reservation> | undefined {
  if (!b.active || !(bytes > 0)) return undefined;
  return b.reserve('cpu', bytes, stageOf(b) > 0 ? patience : 0).catch(() => NONE);
}

export interface FlightStats { now: number; peak: number; jobs: number; most: number; held: number;   late: number }

export class Flight {
  readonly stats: FlightStats = { now: 0, peak: 0, jobs: 0, most: 0, held: 0, late: 0 };
  private budget: Gauge;
  private name: string;

  constructor(name: string, budget: Gauge = memcap) { this.budget = budget; this.name = name; }

  fits(bytes: number, lanes: number, most: number, least = 1): boolean {
    const s = this.stats;
    if (!s.jobs) return true;
    const ok = s.jobs < lanesNow(lanes, this.budget, least) && (s.jobs < least || s.now + bytes <= bytesNow(most, this.budget));
    if (!ok) s.held++;
    return ok;
  }

  take(bytes: number): () => void {
    const s = this.stats;
    if (!s.most) note(this.name, s);
    s.now += bytes; s.jobs++;
    if (s.now > s.peak) s.peak = s.now;
    if (s.jobs > s.most) s.most = s.jobs;
    let on = true;
    return () => { if (on) { on = false; s.now -= bytes; if (--s.jobs === 0) s.now = 0; } };
  }

  get pressed() { return stageOf(this.budget) > 0; }

  async run<T>(bytes: number, patience: number, job: () => Promise<T>): Promise<T> {
    const asked = claim(bytes, patience, this.budget);
    if (!asked) return job();
    const r = await asked;
    try { return await job(); } finally { r.release(); }
  }
}

export function note(name: string, stats: object) {
  const notes = (globalThis as { __cut?: { notes?: Record<string, Record<string, unknown>> } }).__cut?.notes;
  if (notes) (notes.ldpkroom ??= {})[name] = stats;
}

export const costOf = (w: number, h: number) => Math.round(w * h * 5.4);
export const RUSH_BYTES = 112 * MiB, CALM_BYTES = 64 * MiB;
export const WAIT = 250;
