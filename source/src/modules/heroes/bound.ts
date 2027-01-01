
import { planCap, type Budget, type Candidate, type Level } from './budget.ts';

export const SLACK = 0.1;
export const PATIENCE = 4;
export const boundOf = (b: Budget) => planCap(b) + b.mb * SLACK;

interface Held { mb: number; images?: Map<object, number> }
export interface Holder extends Candidate {
  slots: Map<number, { p: Held; idle: number }>;
  leaving: { k: number } | null;
}

export class Ledger {
  mb = 0;
  private seen = new Set<object>();
  cost(l: Held) {
    let m = l.mb;
    if (l.images) for (const [i, v] of l.images) if (!this.seen.has(i)) m += v;
    return m;
  }
  add(l: Held) {
    this.mb += l.mb;
    if (l.images) for (const [i, v] of l.images) if (!this.seen.has(i)) { this.seen.add(i); this.mb += v; }
  }
}

export interface Keeper<H extends Holder> {
  live: readonly H[];
  coming(): [H, number][];
  needed(h: H, k: number): boolean;
  free(h: H, k: number): void;
  leave(h: H): void;
  lower(h: H, k: number): void;
}

const coarsest = (h: Candidate) => { for (let k = h.levels.length - 1; k >= 0; k--) if (!h.broken.has(k)) return k; return -1; };

export class Bound<H extends Holder> {
  readonly cap: number;
  private readonly k: Keeper<H>;
  waited = 0;
  private since = new Map<Level, number>();
  private readonly now: () => number;

  constructor(cap: number, keeper: Keeper<H>, now = () => performance.now() / 1000) { this.cap = cap; this.k = keeper; this.now = now; }

  ledger() {
    const l = new Ledger();
    for (const h of this.k.live) for (const s of h.slots.values()) l.add(s.p);
    for (const [h, k] of this.k.coming()) if (!h.slots.has(k)) l.add(h.levels[k]);
    return l;
  }

  trim(need = 0, spare?: H): Ledger {
    let l = this.ledger();
    const over = () => l.mb + need > this.cap;
    if (!over()) return l;
    const idle: { h: H; k: number; rank: number }[] = [];
    for (const h of this.k.live) for (const [k, s] of h.slots) if (!this.k.needed(h, k)) {
      idle.push({ h, k, rank: (h.want >= 0 && k === h.want + 1 ? 1e5 : 0) - h.d + s.idle * 2 });
    }
    idle.sort((p, q) => p.rank - q.rank);
    for (const { h, k } of idle) { this.k.free(h, k); l = this.ledger(); if (!over()) return l; }
    const far = this.k.live.filter((h) => h !== spare && h.want >= 0).sort((p, q) => q.d - p.d);
    for (const h of far) {
      const k = h.leaving?.k ?? -1;
      if (k < 0 || k >= h.shown) continue;
      this.k.leave(h);
      if (!this.k.needed(h, k)) this.k.free(h, k);
      l = this.ledger();
      if (!over()) return l;
    }
    for (const h of far) {
      const k = h.shown;
      if (k < 0 || k >= h.want) continue;
      let to = -1;
      for (const c of h.slots.keys()) if (c > h.want && (to < 0 || c < to)) to = c;
      if (to < 0) continue;
      this.k.lower(h, to);
      if (!this.k.needed(h, k)) this.k.free(h, k);
      l = this.ledger();
      if (!over()) return l;
    }
    return l;
  }

  admit(h: H, k: number, awaited = false): boolean {
    if (k === coarsest(h)) return true;
    const level: Level = h.levels[k];
    let l = this.ledger();
    if (l.mb + l.cost(level) > this.cap) l = this.trim(l.cost(level), h);
    let go = awaited || l.mb + l.cost(level) <= this.cap;
    if (!go && h.want >= 0 && k >= h.want) {
      const t = this.now(), from = this.since.get(level);
      go = !this.k.coming().length || (from !== undefined && t - from >= PATIENCE);
      if (!go && from === undefined) this.since.set(level, t);
    }
    if (go) this.since.delete(level); else this.waited++;
    return go;
  }
}
