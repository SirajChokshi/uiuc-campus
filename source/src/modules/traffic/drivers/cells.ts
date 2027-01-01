export class Cells<T> {
  private head = new Int32Array(1024).fill(-1);
  private next = new Int32Array(256);
  private key = new Int32Array(256 * 2);
  private items: (T | undefined)[] = [];
  private touched: number[] = [];
  private size: number;
  count = 0;

  constructor(size: number) { this.size = size; }

  clear() {
    for (let k = 0; k < this.touched.length; k++) this.head[this.touched[k]] = -1;
    for (let k = 0; k < this.count; k++) this.items[k] = undefined;
    this.touched.length = 0; this.count = 0;
  }

  push(x: number, z: number, t: T) {
    const i = Math.floor(x / this.size), j = Math.floor(z / this.size), h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & 1023, n = this.count++;
    if (n >= this.next.length) {
      const a = new Int32Array(n * 2), b = new Int32Array(n * 4);
      a.set(this.next); b.set(this.key); this.next = a; this.key = b;
    }
    if (this.head[h] < 0) this.touched.push(h);
    this.next[n] = this.head[h]; this.head[h] = n;
    this.key[2 * n] = i; this.key[2 * n + 1] = j; this.items[n] = t;
  }

  into(out: T[], x0: number, z0: number, x1: number, z1: number) {
    if (!this.count) return out;
    const s = this.size, i1 = Math.floor(x1 / s), j0 = Math.floor(z0 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (let e = this.head[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & 1023]; e >= 0; e = this.next[e]) if (this.key[2 * e] === i && this.key[2 * e + 1] === j) out.push(this.items[e]!);
    }
    return out;
  }
}

export class Regions<T> {
  private tiles = new Map<number, T[]>();
  private last = NaN;
  private fill: (t: T) => void;
  private done = new Set<T>();
  static readonly SIZE = 200;

  constructor(fill: (t: T) => void) { this.fill = fill; }
  add(t: T, x0: number, z0: number, x1: number, z1: number) {
    const S = Regions.SIZE;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
      const k = (i + 2048) * 4096 + j + 2048, l = this.tiles.get(k);
      if (l) l.push(t); else this.tiles.set(k, [t]);
    }
  }
  need(x: number, z: number) {
    const k = (Math.floor(x / Regions.SIZE) + 2048) * 4096 + Math.floor(z / Regions.SIZE) + 2048;
    if (k === this.last) return;
    this.last = k;
    const l = this.tiles.get(k);
    if (!l) return;
    this.tiles.delete(k);
    for (const t of l) if (!this.done.has(t)) { this.done.add(t); this.fill(t); }
  }
}
