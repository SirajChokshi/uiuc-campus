

import { LINGER } from './walkin-street-view.ts';

interface Rows { n: number; list: Int32Array; id: Int32Array; clock: number }
interface Crowd { n: number; list: Int32Array; clock: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number>; who: (object | null)[]; update(dt: number): void }
interface Bodies { F: Crowd; R: Rows; join(a: object, i: number): void; update(): void }
interface Body { fed?: number; x: number; y: number; z: number }
interface Feed { take(r: number): void; update(): void; gather(f: unknown, e: unknown, far: number, reach: number, out: Body[], dress: unknown): void }
interface View { bodies?: Bodies | null; crowd?: { feed?: Feed } | null }

export type Wrap = <T extends object, K extends keyof T>(o: T, k: K, make: (f: T[K]) => T[K]) => void;

export class FarRows {
  private F: Crowd;
  private B: Bodies;
  private feed: Feed;
  private on = new Uint8Array(0);
  private of: (object | null)[] = [];

  static of(view: unknown) {
    const v = view as View | null, B = v?.bodies, feed = v?.crowd?.feed;
    return B?.F && B.R?.id && typeof B.F.update === 'function' && typeof feed?.gather === 'function' ? new FarRows(B, feed) : null;
  }

  private constructor(B: Bodies, feed: Feed) {
    this.B = B; this.F = B.F; this.feed = feed;
    this.on = new Uint8Array(B.R.id.length); this.of = new Array(B.R.id.length).fill(null);
  }

  attach(wrap: Wrap, held: () => boolean, sifted: () => boolean) {
    const B = this.B, feed = this.feed, R = B.R, F = this.F;
    wrap(B, 'join', (join) => (a, i) => {
      if (!held()) return join.call(B, a, i);
      const L = (B as unknown as { L?: { take(a: object): number } }).L;
      if (!L || !(a as { view?: unknown }).view) return;
      const id = L.take(a);
      if (id < 0) return;
      R.id[i] = id; R.clock = F.clock; feed.take(i);
      this.of[i] = a; this.on[i] = LINGER; this.drawn.add(a);
    });
    wrap(B, 'update', (update) => () => {
      if (!held()) return update.call(B);
      R.n = F.n; R.clock = F.clock; feed.update();
    });
    wrap(feed, 'gather', (gather) => (f, e, far, reach, out, dress) => {
      const from = out.length;
      gather.call(feed, f, e, far, reach, out, dress);
      if (!sifted()) return;
      let w = from;
      for (let i = from; i < out.length; i++) { const b = out[i]; if (b.fed === undefined || this.on[b.fed]) out[w++] = b; }
      out.length = w;
    });
  }

  walk(dt: number) { this.F.update(dt); }

  choose(pick: (x: number, y: number, z: number, was: boolean) => boolean, gone?: Set<object>) {
    const F = this.F;
    let n = 0;
    gone?.clear();
    if (gone) for (const a of this.drawn) if (!((a as { far?: number }).far! >= 0)) gone.add(a);
    this.drawn.clear();
    for (let k = 0; k < F.n; k++) {
      const i = F.list[k], a = F.who[i], was = this.on[i] === 1 && this.of[i] === a;
      const left = pick(F.x[i], F.y[i], F.z[i], was) ? LINGER : was ? this.on[i] - 1 : 0;
      this.on[i] = left; this.of[i] = a;
      if (left) { n++; this.drawn.add(a!); }
    }
    return n;
  }

  had(a: object) { return this.drawn.has(a); }
  private drawn = new Set<object>();

  fill(on: boolean) {
    const F = this.F;
    this.on.fill(0); this.drawn.clear();
    if (on) for (let k = 0; k < F.n; k++) { const i = F.list[k]; this.on[i] = 1; this.of[i] = F.who[i]; this.drawn.add(F.who[i]!); }
  }
}
