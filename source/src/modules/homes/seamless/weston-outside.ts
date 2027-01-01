
import { bounded } from '../../../core/preload-pace.ts';
import type { Offer } from '../../../core/seamless/burst-stages.ts';
import { sharedEntry } from '../../../core/shared-images.ts';
import type { Encoder } from '../blocks.ts';
import { encodersFor } from '../preload-effort.ts';
import { EarlyCopies } from './burst-late.ts';

export interface Foreseen { on: boolean; seconds: number;   pledge?(): void }

const LOAD_S = 5;

export const foresees = (inside: boolean, near: number, gap: number, speed: number, r: { far: number; lead: number }) =>
  inside || (near < r.far && gap < Math.max(speed, 1.5) * (r.lead + LOAD_S));

export const NEAR_MS = 1500, MOST_MS = 6000;

export const patience = (seconds: number) => Math.min(MOST_MS, Math.max(NEAR_MS, seconds * 1000));

export class OutsideCopies extends EarlyCopies {
  private outer = new Set<object>();
  private texels = 0;
  private least: number; private most: number; private full: number;
  private foreseen: (() => Foreseen) | null = null;

  constructor(encode: Encoder, crew: number, when: () => boolean, inside: () => boolean, least: number, most: number) {
    super(encode, crew, when, inside);
    this.full = crew; this.least = least; this.most = Math.max(least, most);
  }

  foresee(f: () => Foreseen) { this.foreseen = f; }
  ahead() { return !!this.foreseen?.().on; }

  override offer(o: Offer) {
    if (!o.inner && this.foreseen) { this.outer.add(o.key); const f = this.foreseen(); if (f.on) f.pledge?.(); }
    this.texels += o.width * o.height;
    super.offer(o);
  }

  protected override room() {
    if (!this.foreseen || this.on()) return this.full;
    return encodersFor(this.texels, this.foreseen().seconds, this.least, this.most);
  }

  outside(source: object) { const k = sharedEntry(source); return !!k && this.outer.has(k); }
}

export class Due<I> {
  private left = new Set<I>();
  private done: (() => void) | null = null;
  private all: Promise<void> | null = null;

  add(i: I) { this.left.add(i); }
  has(i: I) { return this.left.has(i); }
  get size() { return this.left.size; }
  end(i: I) { if (this.left.delete(i) && !this.left.size) this.done?.(); }

  async wait(ms: number) {
    if (!this.left.size) return;
    this.all ??= new Promise<void>((r) => { this.done = r; });
    await bounded(this.all, ms);
  }
}
