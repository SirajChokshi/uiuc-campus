export interface Line<Q, A> {
  send(q: Q, moved?: ArrayBuffer[]): void;
  listen(got: (a: A) => void, fail: () => void): void;
  close(): void;
}

export function openLine<Q, A>(make: () => Worker): Line<Q, A> | null {
  if (typeof Worker === 'undefined') return null;
  let w: Worker;
  try { w = make(); } catch { return null; }
  return {
    send: (q, moved) => w.postMessage(q, moved ?? []),
    listen(got, fail) {
      const lost = (e: Event) => { e.preventDefault(); w.terminate(); fail(); };
      w.onmessage = (e: MessageEvent<A>) => got(e.data);
      w.onerror = lost; w.onmessageerror = lost;
    },
    close: () => w.terminate(),
  };
}

export class Slices {
  spent = 0;
  private chores: (() => boolean)[] = [];
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private every: number;
  constructor(every = 8) { this.every = every; }
  get idle() { return !this.chores.length; }
  add(slice: () => boolean) { this.chores.push(slice); this.wait(); }
  clear() { this.chores = []; if (this.timer) clearTimeout(this.timer); this.timer = 0; }
  run() {
    const c = this.chores[0];
    if (!c) return;
    const t = performance.now();
    if (c() && this.chores[0] === c) this.chores.shift();
    this.spent += performance.now() - t;
  }
  private wait() {
    if (this.timer || !this.chores.length) return;
    this.timer = setTimeout(() => { this.timer = 0; this.run(); this.wait(); }, this.every);
  }
}
