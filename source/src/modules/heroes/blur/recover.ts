
import type { HeroWhy } from '../api.ts';
import { isOwed, type Candidate } from '../budget.ts';
import { CLOSE } from './near.ts';
import { awakeTimeout } from '../../../core/awake.ts';

export const RECOVER = {
  proxy: 8000,
  hold: 20000,
  every: 1, short: 10,
  most: 120,
  pause: 1,
  logs: 20,
};


export class Attempt<T> {
  readonly end: Promise<void>;
  gone = false;
  over = false;
  readonly began: number;
  private finish!: () => void;
  private cancel = () => {};
  private readonly quit: () => void;

  constructor(work: Promise<T>, ms: number, on: { done(v: T): void; failed(e: unknown): void; quit(): void; late(v: T): void }, began = 0) {
    this.began = began;
    this.end = new Promise((r) => { this.finish = r; });
    this.quit = on.quit;
    if (ms > 0 && Number.isFinite(ms)) this.cancel = awakeTimeout(() => this.abandon(), ms);
    work.then((v) => {
      if (this.over) { guard('late load', () => on.late(v)); return; }
      this.close(() => { try { on.done(v); } catch (e) { on.failed(e); } });
    }, (e) => { if (!this.over) this.close(() => on.failed(e)); });
  }

  abandon() {
    if (this.over) return;
    this.gone = true;
    this.close(this.quit);
  }

  private close(fn: () => void) {
    this.over = true; this.cancel();
    try { guard('load', fn); } finally { this.finish(); }
  }
}


const told = new Map<string, number>();
let faults = 0, lastFault = '', logged = 0;
const untold: string[] = [];

export function report() {
  if (!untold.length) return;
  const list = (globalThis as { game?: { errors?: unknown } }).game?.errors;
  if (Array.isArray(list)) list.push(...untold.splice(0));
}

export function guard<T>(what: string, fn: () => T, otherwise?: T): T | undefined {
  try { return fn(); } catch (e) { fault(what, e); return otherwise; }
}
export function fault(what: string, e: unknown) {
  faults++;
  const n = (told.get(what) ?? 0) + 1;
  told.set(what, n);
  try {
    const err = e as Error | undefined, stack = err?.stack ?? '';
    lastFault = `${what}: ${err?.message ?? e}`;
    if (n === 1) { untold.push(`heroes: ${what}: ${stack && stack.includes(err?.message ?? '') ? stack : `${e}\n${stack}`.trim()}`); report(); }
    if ((n === 1 || n === 100 || n === 10000) && logged < RECOVER.logs) { logged++; console.error(`[heroes] ${what} (${n})`, e); }
  } catch {   }
}
export const faultsSeen = () => ({ count: faults, last: lastFault });


export class Holds {
  private on = new Set<{ since: number; lost: boolean }>();
  private lost = 0;
  watch<T>(p: Promise<T>) {
    const h = { since: -1, lost: false };
    this.on.add(h);
    const end = () => { if (h.lost) this.lost--; else this.on.delete(h); };
    p.then(end, end);
    return p;
  }
  expire(now: number, playing: boolean) {
    let any = false;
    for (const h of this.on) {
      if (!playing || h.since < 0) h.since = now;
      else if (now - h.since > RECOVER.hold) { h.lost = any = true; this.on.delete(h); this.lost++; }
    }
    return any;
  }
  count(running: number) { return Math.max(0, running - this.lost); }
  held(running: number) { return running > this.lost; }
}


export interface Watched extends Candidate {
  id: string;
  slots: { has(k: number): boolean; keys(): Iterable<number> };
  loading: { has(k: number): boolean };
  hidden?: boolean;
}

export const ideal = (h: Candidate) => (isOwed(h) ? 0 : h.levels.findIndex((l) => h.d <= l.reach));
export const short = (shown: number, want: number) => want >= 0 && (shown < 0 || shown > want);

export interface Mend<H> {
  shown(h: H): number;
  mend(h: H, n: number): void;
  moving(h: H, now: number): boolean;
  replan(): void;
}

interface Mark { since: number; shown: number; n: number; next: number }

export class Watchdog<H extends Watched> {
  private marks = new Map<H, Mark>();
  private last = -Infinity;
  acts = 0;

  repairs(h: H) { return this.marks.get(h)?.n ?? 0; }
  waited(h: H, now: number) { const m = this.marks.get(h); return m ? now - m.since : 0; }

  tick(list: readonly H[], now: number, how: Mend<H>) {
    if (now - this.last < RECOVER.every) return;
    if (now - this.last > RECOVER.short) this.marks.clear();
    this.last = now;
    let again = false;
    for (const h of list) {
      const seen = how.shown(h);
      if (h.d > CLOSE.reach || h.hidden || !short(seen, h.want)) { if (this.marks.size) this.marks.delete(h); continue; }
      let m = this.marks.get(h);
      if (!m) this.marks.set(h, (m = { since: now, shown: seen, n: 0, next: now + RECOVER.short }));
      if (seen >= 0 && (m.shown < 0 || seen < m.shown)) m.next = Math.max(m.next, now + RECOVER.short);
      m.shown = seen;
      if (now < m.next) continue;
      if (how.moving(h, now)) { m.next = now + RECOVER.short; continue; }
      m.n++; this.acts++;
      m.next = now + Math.min(RECOVER.most, RECOVER.short * 2 ** m.n);
      guard('watchdog', () => how.mend(h, m.n));
      again = true;
    }
    if (again) how.replan();
  }
}


export interface Facts {
  seen: number;
  queued: boolean; loading: boolean; pending: boolean; held: boolean; booted: boolean; covered: boolean;
}

export function whyNot(h: Watched, f: Facts): HeroWhy {
  const best = ideal(h);
  if (h.hidden) return 'hidden';
  if (h.want < 0) return h.levels.length && h.levels.every((_, k) => h.broken.has(k)) ? 'failed' : 'out of range';
  if (short(f.seen, h.want)) {
    if (h.slots.has(h.want)) return f.pending ? 'shadow proxy' : 'not shown';
    if (f.loading) return 'loading';
    if (f.held) return 'settling';
    if (!f.booted) return 'starting';
    return f.queued ? 'queued' : 'not asked';
  }
  if (h.shown > f.seen) return 'indoors';
  if (best >= 0) for (let k = best; k < h.want; k++) if (h.broken.has(k)) return 'failed';
  if (f.covered) return 'handoff';
  if (best >= 0 && h.want > best) return 'budget';
  return 'ok';
}

export const lodOf = (h: Candidate, k: number) => (k >= 0 && h.levels[k] ? h.levels[k].level : -1);
