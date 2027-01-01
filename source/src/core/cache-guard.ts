import { awakeNow } from './awake.ts';

export const CACHE_WAIT = { ms: 10000, hidden: 30000, rest: 5000, restMost: 60000 };

let shunned: number | undefined;

interface Wait { awake: number; all: number; due?: 'awake' | 'all'; over: (hidden: boolean) => void }
const waits = new Set<Wait>();
let timer: ReturnType<typeof setTimeout> | undefined;

function arm() {
  if (timer !== undefined || !waits.size) return;
  const every = Math.max(2, Math.min(250, CACHE_WAIT.ms / 8)), from = awakeNow(), wall = performance.now();
  timer = setTimeout(() => {
    timer = undefined;
    const step = Math.max(0, awakeNow() - from), passed = Math.max(0, performance.now() - wall);
    const awake = step > every * 2 ? every : step;
    const all = awake + Math.max(0, passed - step);
    const most = Math.max(CACHE_WAIT.hidden, CACHE_WAIT.ms);
    for (const w of [...waits]) {
      if (w.due) { waits.delete(w); w.over(w.due === 'all'); continue; }
      w.awake += awake; w.all += all;
      if (w.awake >= CACHE_WAIT.ms) w.due = 'awake';
      else if (w.all >= most) w.due = 'all';
    }
    arm();
  }, every);
}

interface Hooks<T> { stuck?: () => void; late?: (v: T) => void; answered?: () => void; hold?: (quit: () => void) => () => void }

function guarded<T, N>(read: () => T | PromiseLike<T>, none: N, { stuck, late, answered, hold }: Hooks<T>): Promise<T | N> {
  if (shunned !== undefined) {
    if (awakeNow() === shunned) return Promise.resolve(none);
    shunned = undefined;
  }
  return new Promise((ok) => {
    let over = false, free = () => {};
    const w: Wait = { awake: 0, all: 0, over: (hidden) => {
      over = true; free();
      if (hidden) shunned = awakeNow(); else stuck?.();
      ok(none);
    } };
    if (hold) free = hold(() => { over = true; waits.delete(w); ok(none); });
    waits.add(w); arm();
    const end = (v: T | N, good: boolean) => {
      if (over) { if (good) late?.(v as T); return; }
      over = true; waits.delete(w); free();
      if (!waits.size && timer !== undefined) { clearTimeout(timer); timer = undefined; }
      answered?.();
      ok(v);
    };
    new Promise<T>((r) => r(read())).then((v) => end(v, true), () => end(none, false));
  });
}

export function fromCache<T, N>(read: () => T | PromiseLike<T>, none: N, stuck?: () => void, late?: (v: T) => void): Promise<T | N> {
  return guarded(read, none, { stuck, late });
}

export const SKIPPED: unique symbol = Symbol('skipped');

export class CacheGate {
  private until = -Infinity;
  private rest = 0;
  private trying = false;
  private pending = new Set<() => void>();

  get resting() { return this.trying || awakeNow() < this.until; }

  read<T>(read: () => T | PromiseLike<T>): Promise<T | undefined | typeof SKIPPED> {
    if (this.resting) return Promise.resolve(SKIPPED);
    const trial = this.rest > 0;
    if (trial) this.trying = true;
    let gave = false;
    return guarded<T, undefined | typeof SKIPPED>(read, undefined, {
      hold: (quit) => {
        const q = () => { gave = true; quit(); };
        this.pending.add(q);
        return () => { this.pending.delete(q); };
      },
      answered: () => { this.rest = 0; this.until = -Infinity; this.trying = false; },
      stuck: () => {
        gave = true; this.trying = false;
        this.rest = this.rest ? Math.min(this.rest * 2, CACHE_WAIT.restMost) : CACHE_WAIT.rest;
        this.until = awakeNow() + this.rest;
        const others = [...this.pending]; this.pending.clear();
        for (const q of others) q();
      },
    }).then((v) => {
      if (trial && !gave) this.trying = false;
      return gave ? SKIPPED : v;
    });
  }
}
