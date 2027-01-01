import { awakeTimeout } from '../awake.ts';
import { flow } from '../stall.ts';

export const Lane = {
  urgent: 0,
  fill: 1,
  refine: 2,
  ahead: 3,
} as const;
export type Lane = (typeof Lane)[keyof typeof Lane];

export interface Priority { lane: Lane; score: number }

const AGE = 10;
export const clock = () => performance.now() / 1000;

const rank = (p: Priority, waited: number) => (p.lane === Lane.refine && waited > AGE ? Lane.fill : p.lane);
export function compare(a: Priority, aw: number, b: Priority, bw: number) {
  return rank(a, aw) - rank(b, bw) || b.score - a.score || bw - aw;
}
export const raised = (into: Priority, p: Priority) => {
  if (compare(p, 0, into, 0) < 0) { into.lane = p.lane; into.score = p.score; }
  return into;
};

export class Cancelled extends Error { constructor(what = 'load') { super(`${what} cancelled`); this.name = 'AbortError'; } }
export const cancelled = (e: unknown) => (e as Error)?.name === 'AbortError';

export class Stalled extends Error { constructor(what = 'load') { super(`${what} stalled`); this.name = 'TimeoutError'; } }
export const PATIENCE = 30, LIMIT = 150;
export const WAIT = 15, WAIT_MOST = 60;

const WAITS = [4, 10, 30, 60, 120];

function timer(f: () => void, s: number): () => void {
  if (typeof document !== 'undefined') return awakeTimeout(f, s * 1000);
  const t = setTimeout(f, s * 1000);
  (t as { unref?(): void }).unref?.();
  return () => clearTimeout(t);
}

const told = new Set<string>();
export function contain(what: string, e: unknown) {
  if (told.has(what)) return;
  told.add(what);
  console.error(`[${what}]`, e);
  (globalThis as { game?: { errors?: string[] } }).game?.errors?.push(`${what}: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
}

export function within<T>(work: Promise<T>, seconds: number, what?: string, stop?: () => void, late?: (v: T) => void): Promise<T> {
  if (!(seconds < Infinity)) return work;
  return new Promise<T>((ok, no) => {
    let over = false;
    const t = timer(() => { over = true; stop?.(); no(new Stalled(what)); }, seconds);
    work.then((v) => { t(); if (over) late?.(v); else ok(v); }, (e) => { t(); if (!over) no(e); });
  });
}
export function atMost(work: Promise<unknown>, seconds: number): Promise<void> {
  if (seconds === Infinity) return work as Promise<void>;
  const step = Math.min(seconds, 2), most = Math.max(seconds, WAIT_MOST);
  let stop = () => {}, idle = 0, all = 0, seen = flow();
  return new Promise<void>((ok, no) => {
    const arm = () => {
      stop = timer(() => {
        const now = flow();
        all += step; idle = now !== seen ? 0 : idle + step; seen = now;
        if (idle >= seconds || all >= most) ok(); else arm();
      }, step);
    };
    arm();
    work.then(() => ok(), no);
  }).finally(() => stop());
}

export class Again {
  fails = 0;
  private at = 0;
  get due() { return !this.fails || clock() >= this.at; }
  get wait() { return Math.max(0, this.at - clock()); }
  fail() { this.at = clock() + WAITS[Math.min(++this.fails, WAITS.length) - 1]; }
  ok() { this.fails = 0; this.at = 0; }
  get patience() { return LIMIT * 2 ** Math.min(2, this.fails); }
}

export interface QueueOptions {
  slots: number;
  aheadSlots?: number;
  inflight?: number;
  patience?: number;
}

interface Job { pri: () => Priority; size: number; at: number; start: () => void; lane: Lane; allow?: (p: Priority) => boolean }

export class Queue {
  slots: number;
  aheadSlots: number;
  inflight: number;
  holdAhead = false;
  private waiting = new Set<Job>();
  private running = new Set<Job>();
  private bytes = 0;
  private kicked = false;
  private patience: number;
  private overdue = 0;

  constructor(o: QueueOptions) { this.slots = o.slots; this.aheadSlots = o.aheadSlots ?? Math.max(1, Math.floor(o.slots / 3)); this.inflight = o.inflight ?? Infinity; this.patience = o.patience ?? Infinity; }

  get backlog() { return this.waiting.size; }
  get active() { return this.running.size; }

  run<T>(pri: () => Priority, work: () => Promise<T>, o: { signal?: AbortSignal; size?: number;   allow?: (p: Priority) => boolean } = {}): Promise<T> {
    return new Promise<T>((ok, fail) => {
      if (o.signal?.aborted) return fail(new Cancelled());
      const drop = () => { if (this.waiting.delete(job)) fail(new Cancelled()); };
      const job: Job = {
        pri, size: o.size ?? 0, at: clock(), lane: Lane.refine, allow: o.allow,
        start: () => {
          o.signal?.removeEventListener('abort', drop);
          this.waiting.delete(job); this.running.add(job); this.bytes += job.size;
          const free = () => { if (this.running.delete(job)) { this.bytes -= job.size; this.pump(); } };
          const t = this.patience < Infinity ? timer(() => { if (this.overdue < this.slots) { this.overdue++; free(); } }, this.patience) : undefined;
          Promise.resolve().then(work).then(ok, fail).finally(() => { t?.(); if (this.running.has(job)) free(); else this.overdue--; });
        },
      };
      o.signal?.addEventListener('abort', drop, { once: true });
      this.waiting.add(job);
      if (!this.kicked) { this.kicked = true; queueMicrotask(() => { this.kicked = false; this.pump(); }); }
    });
  }

  pump() {
    if (!this.waiting.size) return;
    const t = clock();
    const list = [...this.waiting].map((j) => ({ j, p: j.pri(), w: t - j.at })).sort((a, b) => compare(a.p, a.w, b.p, b.w));
    let ahead = 0;
    for (const j of this.running) if (j.lane === Lane.ahead) ahead++;
    for (const { j, p } of list) {
      if (j.allow && !j.allow(p)) continue;
      if (this.running.size >= this.slots) return;
      if (this.running.size && this.bytes + j.size > this.inflight) return;
      if (p.lane === Lane.ahead) {
        if (this.holdAhead || ahead >= this.aheadSlots) return;
        ahead++;
      }
      j.lane = p.lane;
      j.start();
    }
  }
}
