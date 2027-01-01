
import type { Library, Lod, Model } from '../library.ts';

type Shelf = { waiting?: { m: Model; l: Lod }[]; busy?: number; refine(m: Model, i: number): void };
type Beyond = { hold?: () => boolean };

export const EASE = 6;
const FIRST = 0.5, EVERY = 0.4;
export const BEYOND = 6, LEAST = 3, STAIRS = 5;

export const spacing = (t: number) => EVERY * (1 - 0.7 * Math.min(1, t / EASE));

export class Ease {
  readonly stats = { held: 0, passed: 0 };
  private lib: Shelf;
  private beyond: Beyond | undefined;
  private queue: [Model, Lod, number][] = [];
  private asked = new Set<Lod>();
  private own: Library['refine'] | null = null;
  private wrap: Library['refine'] | null = null;
  private hold: (() => boolean) | null = null;
  private t = -1; private next = 0;
  private near: () => boolean = () => false;

  constructor(lib: Library, beyond?: unknown) { this.lib = lib as unknown as Shelf; this.beyond = beyond as Beyond; }

  get on() { return this.t >= 0; }

  begin(near: () => boolean) {
    this.end();
    const L = this.lib;
    if (typeof L.refine !== 'function' || !Array.isArray(L.waiting)) return;
    this.t = 0; this.next = FIRST; this.near = near;
    this.own = L.refine;
    L.refine = this.wrap = (m, i) => {
      const l = m.lods[i];
      if (!l || l.state !== 'idle' || this.asked.has(l)) return;
      this.asked.add(l); this.queue.push([m, l, i]); this.stats.held++;
    };
    const B = this.beyond;
    if (B && typeof B.hold === 'function') {
      const hold = (this.hold = B.hold);
      B.hold = () => hold() || (this.t >= 0 && this.t < BEYOND && (this.t < LEAST || !this.near()));
    }
  }

  tick(dt: number) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= Math.max(EASE, BEYOND)) { this.end(); return; }
    if (!this.wrap) return;
    if (this.t >= EASE) { this.release(); return; }
    if (this.t < this.next || (this.lib.busy ?? 0) >= 2) return;
    while (this.queue.length) {
      const [m, l, i] = this.queue.shift()!;
      this.asked.delete(l);
      if (l.state !== 'idle') continue;
      this.own!.call(this.lib, m, i);
      this.stats.passed++; this.next = this.t + spacing(this.t);
      return;
    }
  }

  private release() {
    if (!this.wrap) return;
    const L = this.lib as unknown as Partial<Library>;
    if (L.refine === this.wrap) delete L.refine;
    for (const [m, l, i] of this.queue) if (l.state === 'idle') this.own!.call(this.lib, m, i);
    this.queue = []; this.asked.clear(); this.wrap = this.own = null;
  }

  end() {
    this.release();
    if (this.hold && this.beyond) this.beyond.hold = this.hold;
    this.hold = null; this.t = -1;
  }
}
