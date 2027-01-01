import { Lane, cancelled } from '../../../core/stream/queue.ts';

export type Level = 'coarse' | 'fine';
export interface Source<T> {
  fine: boolean;
  booting(): boolean;
  room(): boolean;
  load(level: Level, how: { direct: boolean; lane: Lane; signal: AbortSignal }): Promise<T | null>;
  show(now: T | null): void;
  free(t: T): void;
}
interface Slot<T> { now: T | null; job: { done: Promise<void>; stop: AbortController } | null; seen: number; retry: number }

export const LINGER = 8;

export class Held<T> {
  private src: Source<T>;
  private slots: Record<Level, Slot<T>> = { coarse: { now: null, job: null, seen: 0, retry: -1 }, fine: { now: null, job: null, seen: 0, retry: -1 } };
  private clock = 0;
  private shown: T | null = null;

  constructor(src: Source<T>, first: T | null = null) {
    this.src = src;
    if (first) { this.slots.coarse.now = first; this.apply(); }
  }
  get level(): Level | null { return this.slots.fine.now ? 'fine' : this.slots.coarse.now ? 'coarse' : null; }

  async prime(wanted: boolean, ms: number) {
    const c = this.slots.coarse;
    if (!wanted) { if (this.src.booting()) this.drop('coarse'); return; }
    c.seen = this.clock;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.load('coarse', true, Lane.urgent), new Promise((ok) => (timer = setTimeout(ok, ms)))]);
    clearTimeout(timer);
  }

  sweep(dt: number, near: boolean, close: boolean) {
    this.clock += dt;
    const { coarse, fine } = this.slots, room = this.src.room();
    const wantFine = close && this.src.fine && !this.src.booting() && !!coarse.now && room;
    for (const [level, want, linger] of [['fine', wantFine, room ? LINGER : 0], ['coarse', near, LINGER]] as const) {
      const s = this.slots[level];
      if (want) s.seen = this.clock;
      else if (s.now && (this.clock - s.seen >= linger || (level === 'fine' && !coarse.now))) this.drop(level);
      else if (s.job && this.clock - s.seen >= LINGER) s.job.stop.abort();
    }
    if (near) void this.load('coarse', this.src.booting(), close ? Lane.urgent : Lane.fill);
    if (wantFine && !fine.now) void this.load('fine', false, Lane.refine);
  }

  private load(level: Level, direct: boolean, lane: Lane) {
    const s = this.slots[level];
    if (s.now) return Promise.resolve();
    if (s.job) return s.job.done;
    if (this.clock < s.retry) return Promise.resolve();
    const stop = new AbortController();
    const done = this.src.load(level, { direct, lane, signal: stop.signal }).then((t) => {
      if (!t) return;
      if (stop.signal.aborted || (level === 'fine' && !this.slots.coarse.now)) { this.src.free(t); return; }
      s.now = t; s.seen = this.clock;
      this.apply();
    }).catch((err) => {
      if (stop.signal.aborted || cancelled(err)) return;
      console.warn(`nature: ${level} planting atlas skipped`, err);
      s.retry = this.clock + 15;
    }).finally(() => { s.job = null; });
    s.job = { done, stop };
    return done;
  }

  private drop(level: Level) {
    if (level === 'coarse') { this.slots.fine.job?.stop.abort(); this.drop('fine'); }
    const s = this.slots[level], t = s.now;
    if (!t) return;
    s.now = null;
    this.apply();
    this.src.free(t);
  }
  private apply() {
    const t = this.slots.fine.now ?? this.slots.coarse.now;
    if (t !== this.shown) this.src.show((this.shown = t));
  }
}

export class Easing {
  readonly aim: number[];
  private wait = -1;
  private cut: number[];
  constructor(cut: number[]) { this.cut = cut; this.aim = [...cut]; }
  to(l: number, want: number, snap: boolean) {
    this.aim[l] = want;
    const c = this.cut[l];
    this.cut[l] = snap || want < c ? want : Math.min(want, c + 2);
    if (this.cut[l] < want && this.wait < 0) this.wait = 0.25;
    return this.cut[l];
  }
  due(dt: number) {
    if (this.wait < 0 || (this.wait -= dt) > 0) return false;
    this.wait = -1;
    return this.cut.some((v, l) => v < this.aim[l]);
  }
  stop() { this.wait = -1; }
}
