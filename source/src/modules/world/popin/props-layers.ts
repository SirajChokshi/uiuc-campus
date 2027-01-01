

interface Store { take(d: ArrayLike<number>): number; give(i: number): void }
interface Held { i: number; key: string; refs: number }

export function fingerprint(d: ArrayLike<number>): string {
  const b = ArrayBuffer.isView(d) && d.byteOffset % 4 === 0 ? new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2) : new Uint32Array(Uint8Array.from(d).buffer, 0, d.length >> 2);
  let h1 = 0x811c9dc5 | 0, h2 = 0x9e3779b9 | 0, h3 = 0x85ebca6b | 0, h4 = 0xc2b2ae35 | 0;
  for (let i = 0; i + 1 < b.length; i += 2) {
    const v = b[i], w = b[i + 1];
    h1 = Math.imul(h1 ^ v, 0x01000193); h1 ^= h1 >>> 13;
    h2 = Math.imul(h2 ^ w, 0x5bd1e995); h2 ^= h2 >>> 15;
    h3 = Math.imul((h3 + v + h2) | 0, 0x27d4eb2f);
    h4 = Math.imul((h4 + w + h1) | 0, 0x165667b1);
  }
  return `${h1 >>> 0}:${h2 >>> 0}:${h3 >>> 0}:${h4 >>> 0}`;
}

export class SharedLayers {
  private store: Store;
  private byKey = new Map<string, Held>();
  private byLayer = new Map<number, Held>();
  constructor(store: Store) { this.store = store; }

  take(d: ArrayLike<number>) {
    const key = fingerprint(d), had = this.byKey.get(key);
    if (had) { had.refs++; return had.i; }
    const i = this.store.take(d);
    if (i >= 0) { const h = { i, key, refs: 1 }; this.byKey.set(key, h); this.byLayer.set(i, h); }
    return i;
  }

  give(i: number) {
    const h = this.byLayer.get(i);
    if (!h) return this.store.give(i);
    if (--h.refs > 0) return;
    this.byKey.delete(h.key); this.byLayer.delete(i);
    this.store.give(i);
  }
}
