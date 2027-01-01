

export const LOCK_LIMIT = 120;
const STEP = 1;

export type Release = () => void;
const NONE: Release = () => {};

interface Hold { what: string; age: number; busy?: () => boolean }
type Listener = (on: boolean) => void;

export class TransitLock {
  private holds = new Set<Hold>();
  private listeners: Listener[] = [];
  private limit: number;

  constructor(limit = LOCK_LIMIT) { this.limit = limit; }

  get held() { if (this.holds.size) this.sweep(); return this.holds.size > 0; }
  get holders() { this.sweep(); return [...this.holds].map((h) => h.what); }

  private sweep() { for (const h of this.holds) if (h.busy && !h.busy()) this.end(h); }

  holdWhile(what: string, busy: () => boolean) { this.take({ what, age: 0, busy }); }

  watch(f: Listener) {
    this.listeners.push(f);
    return () => { this.listeners = this.listeners.filter((q) => q !== f); };
  }

  hold(what: string): Release {
    const h: Hold = { what, age: 0 };
    this.take(h);
    return () => this.end(h);
  }

  private take(h: Hold) {
    this.sweep();
    this.holds.add(h);
    if (this.holds.size === 1) this.tell(true);
  }

  during<T>(what: string, fn: () => Promise<T> | T): Promise<T> {
    const end = this.hold(what);
    let p: Promise<T>;
    try { p = Promise.resolve(fn()); } catch (e) { end(); return Promise.reject(e); }
    return p.then((v) => { end(); return v; }, (e) => { end(); throw e; });
  }

  tick(dt: number) {
    if (!this.holds.size) return;
    this.sweep();
    if (!(dt > 0)) return;
    for (const h of this.holds) if ((h.age += dt) > this.limit) {
      console.warn(`[lock] released "${h.what}" after ${this.limit} s`);
      this.end(h);
    }
  }

  private end(h: Hold) {
    if (this.holds.delete(h) && !this.holds.size) this.tell(false);
  }

  private tell(on: boolean) {
    for (const f of this.listeners) try { f(on); } catch (e) { console.warn('[lock]', e); }
  }
}

interface Game { input?: object; interactions?: object }
const locks = new WeakMap<object, TransitLock>();

export function lockOf(ctx: Game): TransitLock {
  let l = locks.get(ctx);
  if (!l) {
    locks.set(ctx, (l = new TransitLock()));
    for (const part of [ctx.input, ctx.interactions]) if (part && typeof part === 'object') locks.set(part, l);
  }
  return l;
}

export const inTransit = (ctx: object | null | undefined) => !!ctx && !!locks.get(ctx)?.held;

export const holdLock = (ctx: Game | null | undefined, what: string): Release => (ctx ? lockOf(ctx).hold(what) : NONE);

export function underLock<T>(ctx: Game | null | undefined, what: string, fn: () => Promise<T> | T): Promise<T> {
  return ctx ? lockOf(ctx).during(what, fn) : Promise.resolve(fn());
}

export function watchLock(ctx: Game, f: Listener) { return lockOf(ctx).watch(f); }

export function lockClock(ctx: Game, stepped: boolean, now = () => performance.now()) {
  const l = lockOf(ctx);
  let last = now();
  return (dt: number) => {
    const t = now(), gap = (t - last) / 1000;
    last = t;
    l.tick(stepped ? dt : Math.min(STEP, gap));
  };
}

type Fade = (to: number, seconds?: number) => Promise<void>;
const DARK = 0.9, FADE = 'fade';

export function lockFades(ctx: Game, fade: Fade): Fade {
  const l = lockOf(ctx);
  let end: Release | null = null;
  return (to, seconds) => {
    if ((Number(to) || 0) >= DARK) { if (!end || !l.holders.includes(FADE)) end = l.hold(FADE); }
    else if (end) { end(); end = null; }
    return fade(to, seconds);
  };
}

export function holdWhile(ctx: Game | null | undefined, what: string, busy: () => boolean) {
  if (ctx) lockOf(ctx).holdWhile(what, busy);
}
