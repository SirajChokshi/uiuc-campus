
export const RING = 4;
export const SOON = 100;

interface Kept { idle: number }

export class KeptTails<K, T extends Kept> {
  private kept = new Map<K, T>();
  private starved = new Set<T>();
  private todo: K[];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private build: (k: K) => T;
  private live: (k: K) => boolean;
  private feed: (t: T, on: boolean) => void;
  private hurry: (() => boolean) | null = null;

  constructor(ahead: K[], build: (k: K) => T, live: (k: K) => boolean, feed: (t: T, on: boolean) => void) {
    this.todo = [...ahead]; this.build = build; this.live = live; this.feed = feed;
  }

  prepare(gap = 1500) {
    if (this.timer !== undefined || !this.todo.length) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.next();
      this.prepare(gap);
    }, this.hurry?.() ? Math.min(gap, SOON) : gap);
  }

  hasten(idle: () => boolean) {
    this.hurry = idle;
    if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined; }
    this.prepare();
  }

  next() {
    while (this.todo.length) {
      const k = this.todo.shift()!;
      if (this.kept.has(k) || this.live(k)) continue;
      this.kept.set(k, this.build(k));
      return;
    }
  }

  take(k: K) {
    const t = this.kept.get(k);
    if (t) { this.kept.delete(k); t.idle = 0; }
    return t;
  }

  rest(t: T, on: boolean, len: number) {
    if (on) { if (this.starved.delete(t)) this.feed(t, true); return false; }
    if (t.idle >= RING && !this.starved.has(t)) { this.starved.add(t); this.feed(t, false); return false; }
    return this.starved.has(t) && t.idle >= RING + len + 0.3;
  }

  put(k: K, t: T) { this.starved.delete(t); this.kept.set(k, t); }
}
