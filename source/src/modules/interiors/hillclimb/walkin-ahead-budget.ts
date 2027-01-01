
import { WEBGL_ROOM } from '../../../core/memcap/index.ts';
import type { Quality } from '../../../core/types.ts';
import { CAP, MB, SLOTS } from './walkin-ahead-cap.ts';

export { CAP, MB, SLOTS };
const TIGHT = 0.5;
export const PRESSURE = { heap: [1, 0.93, 1.2, 1.12], stream: [1.2, 1.1, 1.6, 1.5], gpu: [1, 0.93, 1.2, 1.12] } as const;
export const HEAP_LIMIT: Record<Quality, number> = { low: 2000 * MB, medium: 3000 * MB, high: 4500 * MB, ultra: 7000 * MB };
export const GPU_LIMIT: Record<Quality, number> = { low: 1600 * MB, medium: 2400 * MB, high: 3600 * MB, ultra: 6000 * MB };

export function limitsOn(q: Quality, webgl = false, cap = 0) {
  const k: Quality = q in HEAP_LIMIT ? q : 'high';
  if (!webgl) return { heap: HEAP_LIMIT[k], gpu: GPU_LIMIT[k] };
  const [c, g] = WEBGL_ROOM[k], heap = HEAP_LIMIT[k] * c;
  return { heap: cap > 0 ? Math.max(HEAP_LIMIT[k], Math.min(heap, cap * 0.75)) : heap, gpu: GPU_LIMIT[k] * g };
}
const WINDOW = 5;
const EASE = 10;

export type Pressure = 0 | 1 | 2;
export interface Fill { heap?: number; stream?: number; gpu?: number }

export type Urgency = 'idle' | 'ahead' | 'near';
export interface Holding { id: string; bytes: number; rank: number; use: Urgency; drop(): void; alone?: number }

export interface Outer {
  admit(bytes: number, use?: Urgency, key?: string): boolean;
  hold(key: string, bytes: number, evict: (() => boolean | void) | null, use?: Urgency): void;
  drop(key: string): void;
  tight(): boolean;
}

const level = (v: number | undefined, [on, off, hard, soft]: readonly number[], was: Pressure): Pressure => {
  if (!v || !(v > 0)) return 0;
  if (v >= hard || (was === 2 && v >= soft)) return 2;
  return v >= on || (was >= 1 && v >= off) ? 1 : 0;
};

export class Budget {
  readonly cap: number;
  readonly slots: number;
  pressure: Pressure = 0;
  readonly stats = { evicted: 0, refused: 0, over: 0, peak: 0 };
  private held = new Map<object, Holding>();
  private outer: Outer | null = null;
  private calm = 0;
  private heaps: number[] = [];

  constructor(q: Quality) { this.cap = CAP[q] ?? CAP.high; this.slots = SLOTS[q] ?? 1; }

  link(o: Outer | null) { this.outer = o; }

  get used() { let n = 0; for (const h of this.held.values()) n += h.bytes; return n; }
  get count() { return this.held.size; }
  get limit() { return this.pressure === 2 ? 0 : this.pressure === 1 ? this.cap * TIGHT : this.cap; }
  get tight() { return this.outer ? this.outer.tight() : this.pressure > 0; }

  feel(f: Fill, dt: number) {
    if (this.outer) return;
    this.heaps.push(f.heap ?? 0); if (this.heaps.length > WINDOW) this.heaps.shift();
    const heap = this.heaps.length < WINDOW ? 0 : Math.min(...this.heaps);
    const p = Math.max(level(heap, PRESSURE.heap, this.pressure), level(f.stream, PRESSURE.stream, this.pressure), level(f.gpu, PRESSURE.gpu, this.pressure)) as Pressure;
    if (p >= this.pressure) { this.pressure = p; this.calm = 0; }
    else if ((this.calm += dt) >= EASE) { this.pressure = p; this.calm = 0; }
    this.enforce();
  }

  allows(key: object, bytes: number, rank: number, use: Urgency, alone = 0) {
    if (this.outer) return use === 'near' || !this.outer.tight();
    return this.plan(key, bytes, rank, use, alone) !== null;
  }

  admit(key: object, h: Holding) {
    const o = this.outer;
    if (o) {
      const cold = [...this.held].filter(([k]) => k !== key).sort((a, b) => b[1].rank - a[1].rank);
      while (cold.length >= this.slots) {
        if (cold[0][1].rank <= h.rank) { this.stats.refused++; return false; }
        this.evict(cold.shift()![0]);
      }
      if (!o.admit(h.bytes, h.use, h.id)) { this.stats.refused++; return false; }
    } else {
      const out = this.plan(key, h.bytes, h.rank, h.use, h.alone);
      if (!out) { this.stats.refused++; return false; }
      for (const k of out) this.evict(k);
      if (h.bytes > this.limit) this.stats.over++;
    }
    this.held.set(key, h);
    this.tell(key, h);
    this.stats.peak = Math.max(this.stats.peak, this.used);
    return true;
  }

  update(key: object, bytes: number, rank: number, use: Urgency) {
    const h = this.held.get(key);
    if (!h) return false;
    const same = h.bytes === bytes && h.use === use;
    h.bytes = bytes; h.rank = rank; h.use = use;
    if (!same) this.tell(key, h);
    this.stats.peak = Math.max(this.stats.peak, this.used);
    this.enforce();
    return this.held.has(key);
  }
  get(key: object) { return this.held.get(key); }
  forget(key: object) { const h = this.held.get(key); if (h) { this.held.delete(key); this.outer?.drop(h.id); } }

  private tell(key: object, h: Holding) {
    this.outer?.hold(h.id, h.bytes, () => { if (this.held.get(key) === h) { this.held.delete(key); this.stats.evicted++; h.drop(); } }, h.use);
  }

  private fits(count: number, bytes: number, use: Urgency, alone = 0) {
    if (count > this.slots) return false;
    if (this.pressure === 2) return use === 'near' && count === 1;
    if (this.pressure === 1 && use === 'idle') return false;
    return bytes <= this.limit || (use === 'near' && count === 1) || (count === 1 && !this.pressure && bytes <= alone);
  }

  private plan(key: object, bytes: number, rank: number, use: Urgency, alone = 0): object[] | null {
    const others = [...this.held].filter(([k]) => k !== key).sort((a, b) => b[1].rank - a[1].rank);
    let used = others.reduce((n, [, h]) => n + h.bytes, 0), count = others.length;
    const out: object[] = [];
    for (const [k, h] of others) {
      if (this.fits(count + 1, used + bytes, use, alone)) break;
      if (h.rank <= rank) return null;
      out.push(k); used -= h.bytes; count--;
    }
    return this.fits(count + 1, used + bytes, use, alone) ? out : null;
  }

  enforce() {
    if (this.outer) return;
    while (this.held.size) {
      let cold: object | null = null, worst = -Infinity;
      for (const [k, h] of this.held) if (h.rank > worst) { worst = h.rank; cold = k; }
      const c = this.held.get(cold!)!;
      if (this.fits(this.held.size, this.used, c.use, c.alone)) return;
      this.evict(cold!);
    }
  }

  shed(bytes: number) {
    let freed = 0;
    for (const [k, h] of [...this.held].sort((a, b) => b[1].rank - a[1].rank)) {
      if (freed >= bytes) break;
      freed += h.bytes; this.evict(k);
    }
    return freed;
  }

  private evict(k: object) {
    const h = this.held.get(k);
    if (!h) return;
    this.forget(k); this.stats.evicted++;
    h.drop();
  }
}
