import type { Quality } from '../../../core/types.ts';

const BUDGET: Record<Quality, number> = { low: 6, medium: 12, high: 24, ultra: 48 };
const AT_ONCE = 2;

export interface Shelf {
  has(key: string): boolean;
  held(key: string): boolean;
  load(key: string): Promise<void>;
  sweep(): void;
  weight(): number;
}

export class Spare {
  private keys = new Set<string>();
  private queue: string[] = [];
  private busy = 0;
  private open = false;
  private turn = 0;
  private shelf: Shelf;
  private budget: number;
  done: Promise<void> = Promise.resolve();
  private finish: () => void = () => {};

  constructor(shelf: Shelf, quality: Quality) { this.shelf = shelf; this.budget = BUDGET[quality] ?? BUDGET.medium; }

  hold: () => boolean = () => false;

  has(key: string) { return this.keys.has(key) || this.pinned.has(key); }
  private pinned = new Set<string>();
  pin(keys: Iterable<string>) { const had = this.pinned.size; this.pinned = new Set(keys); if (had) this.shelf.sweep(); }
  get size() { return this.keys.size; }

  set(keys: Iterable<string>, after: Promise<unknown> = Promise.resolve(), also: Iterable<string> = []) {
    const want = [...new Set(keys)];
    this.keys = new Set([...want, ...[...also].filter((k) => this.shelf.has(k))]);
    this.queue = want.filter((k) => !this.shelf.has(k) && !this.shelf.held(k));
    this.shelf.sweep();
    this.finish();
    this.done = new Promise((r) => (this.finish = r));
    const turn = ++this.turn;
    this.open = false;
    const go = () => { if (turn === this.turn) { this.open = true; this.pump(); } };
    after.then(go, go);
    return this.done;
  }

  pause() { this.turn++; this.open = false; this.queue = []; this.finish(); }
  clear() { this.pause(); this.keys.clear(); }

  private pump() {
    if (!this.open) return;
    if (this.queue.length && (this.shelf.weight() > this.budget || this.hold())) this.queue = [];
    while (this.busy < AT_ONCE && this.queue.length) {
      const k = this.queue.shift()!;
      if (this.shelf.has(k) || this.shelf.held(k)) continue;
      this.busy++;
      void this.shelf.load(k).finally(() => { this.busy--; this.pump(); });
    }
    if (!this.busy && !this.queue.length) this.finish();
  }
}
