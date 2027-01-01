import type { Quality } from '../../../core/types.ts';

const MOST: Record<Quality, [count: number, bytes: number]> = { low: [1, 4 << 20], medium: [1, 8 << 20], high: [2, 16 << 20], ultra: [2, 24 << 20] };

export interface Holding { readonly bytes: number;   readonly pinned: boolean; free(): void }

export class Holdings<K, H extends Holding> {
  private all = new Map<K, H>();
  private most: number; private cap: number;
  constructor(q: Quality) { [this.most, this.cap] = MOST[q] ?? MOST.high; }

  get size() { return this.all.size; }
  get(k: K) { return this.all.get(k); }
  clear() { for (const k of [...this.all.keys()]) this.drop(k); }
  values() { return this.all.values(); }
  get bytes() { let n = 0; for (const h of this.all.values()) n += h.bytes; return n; }

  touch(k: K) { const h = this.all.get(k); if (h) { this.all.delete(k); this.all.set(k, h); } return h; }

  admit(bytes: number) {
    if (bytes > this.cap) return false;
    for (const [k, h] of this.all) {
      if (this.all.size < this.most && this.bytes + bytes <= this.cap) break;
      if (!h.pinned) this.drop(k);
    }
    return this.all.size < this.most && this.bytes + bytes <= this.cap;
  }
  add(k: K, h: H) { this.all.set(k, h); return h; }
  drop(k: K) { const h = this.all.get(k); if (h) { this.all.delete(k); h.free(); } }
}
