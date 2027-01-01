

import { MiB, type Budget, type Level, type Limits } from './budget.ts';

export const KEY = 'commons-campus.memcap';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface Last {
  v: 1;
  cpu: number; gpu: number; level: Level;
  pressure: number;
  fill: number;
  clean: boolean;
  scale: number;
  q: string;
  at: number;
}

export const STEP = 0.05, LEAST = 0.9;
export const PRESSED = 0.5;
const STALE = 6 * 3600e3;

export function readLast(store: Store | null): Last | null {
  try {
    const r = JSON.parse(store?.getItem(KEY) ?? 'null') as Last | null;
    return r && r.v === 1 && Number.isFinite(r.scale) && Number.isFinite(r.at) ? r : null;
  } catch { return null; }
}

export function scaleAfter(last: Last | null, q: string, now: number, discarded = false): number {
  if (!last || last.q !== q || now - last.at > STALE) return 1;
  const was = Math.min(1, Math.max(LEAST, last.scale));
  if (last.clean || discarded) return Math.min(1, was + STEP / 2);
  if (!(last.pressure >= PRESSED) && last.level !== 'trim' && last.level !== 'hard') return Math.min(1, was + STEP / 2);
  return Math.max(LEAST, was - STEP);
}

export function scaled(l: Limits, k: number): Limits {
  if (k >= 1) return l;
  return { cpu: { soft: l.cpu.soft * k, hard: l.cpu.hard * k }, gpu: { soft: l.gpu.soft * k, hard: l.gpu.hard * k }, total: l.total * k };
}

export class SessionLog {
  readonly last: Last | null;
  readonly scale: number;
  private store: Store | null;
  private q: string;
  private fill = 0;
  private pressure = 0;
  private next = 0;
  private clean = false;
  private lost = false;
  private clock: () => number;

  constructor(store: Store | null, q: string, discarded = false, clock: () => number = Date.now) {
    this.store = store; this.q = q; this.clock = clock;
    this.last = readLast(store);
    this.scale = scaleAfter(this.last, q, clock(), discarded);
  }

  beat(b: Budget) {
    const f = b.fill();
    if (f > this.fill) this.fill = f;
    const p = b.phase === 'boot' ? (f >= 1 ? 1 : 0) : b.pressure;
    if (p > this.pressure) { if (this.pressure < PRESSED && p >= PRESSED) this.next = 0; this.pressure = p; }
    const t = this.clock();
    if (t < this.next) return;
    this.next = t + 10000;
    this.write(b);
  }
  leave(b: Budget, clean = true) { this.clean = clean; this.write(b); }
  fail(b: Budget) { this.lost = true; this.pressure = 1; this.write(b); }

  private write(b: Budget) {
    if (!this.store) return;
    const r: Last = { v: 1, cpu: Math.round(b.peak.cpu / MiB), gpu: Math.round(b.peak.gpu / MiB), level: this.lost ? 'hard' : b.worst, pressure: +this.pressure.toFixed(2), fill: +this.fill.toFixed(2), clean: this.clean && !this.lost, scale: +this.scale.toFixed(3), q: this.q, at: this.clock() };
    try { this.store.setItem(KEY, JSON.stringify(r)); } catch {   }
  }
}
