import { Grid, cellKey } from '../util.ts';

const EMPTY: never[] = [];
const WORTH = 256;
const RECENT = 256;

const colOf = (key: number) => Math.floor(key / 16384) - 8192, rowOf = (key: number) => (key % 16384) - 8192;

class PackedGrid<T> extends Grid<T> {
  private items: T[] = [];
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private start = new Int32Array(1);
  private list: Int32Array | Uint16Array = new Int32Array(0);
  private seen = new Uint32Array(0);
  private gen = 0;
  private recent: (T[] | undefined)[] = [];
  private recentAt = new Int32Array(RECENT).fill(-1);
  private thawed: Map<number, T[]> | null = null;

  static pack<T>(g: Grid<T>): Grid<T> {
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity, n = 0;
    for (const [key, l] of g.cells) {
      const i = colOf(key), j = rowOf(key);
      if (!(i >= -8000 && i <= 8000 && j >= -8000 && j <= 8000) || cellKey(i, j) !== key) return g;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      n += l.length;
    }
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    if (w * h > 1e6) return g;
    const p = new PackedGrid<T>(g.size);
    p.i0 = i0; p.j0 = j0; p.w = w; p.h = h;
    const start = (p.start = new Int32Array(w * h + 1));
    for (const [key, l] of g.cells) start[(colOf(key) - i0) * h + rowOf(key) - j0 + 1] = l.length;
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const ids = new Map<T, number>(), list = new Int32Array(n);
    for (const [key, l] of g.cells) {
      let at = start[(colOf(key) - i0) * h + rowOf(key) - j0];
      for (const t of l) {
        let id = ids.get(t);
        if (id === undefined) { id = p.items.length; ids.set(t, id); p.items.push(t); }
        list[at++] = id;
      }
    }
    p.list = p.items.length < 65536 ? Uint16Array.from(list) : list;
    p.seen = new Uint32Array(p.items.length);
    Object.defineProperty(p, 'cells', { configurable: true, enumerable: true, get: () => p.thaw(), set: (m: Map<number, T[]>) => { p.thawed = m; } });
    return p;
  }

  private thaw() {
    if (this.thawed) return this.thawed;
    const m = new Map<number, T[]>();
    for (let c = 0; c < this.w * this.h; c++) if (this.start[c + 1] > this.start[c]) m.set(cellKey(this.i0 + Math.floor(c / this.h), this.j0 + (c % this.h)), this.fill(c));
    this.recent = [];
    return (this.thawed = m);
  }
  private cell(i: number, j: number) {
    i -= this.i0; j -= this.j0;
    return i >= 0 && j >= 0 && i < this.w && j < this.h ? i * this.h + j : -1;
  }
  private fill(c: number) {
    const a = this.start[c], out = new Array<T>(this.start[c + 1] - a);
    for (let k = 0; k < out.length; k++) out[k] = this.items[this.list[a + k]];
    return out;
  }

  override add(item: T, x0: number, z0: number, x1 = x0, z1 = z0) { this.thaw(); super.add(item, x0, z0, x1, z1); }
  override at(x: number, z: number): T[] {
    if (this.thawed) return super.at(x, z);
    const c = this.cell(Math.floor(x / this.size), Math.floor(z / this.size));
    if (c < 0 || this.start[c] === this.start[c + 1]) return EMPTY;
    const r = c & (RECENT - 1);
    if (this.recentAt[r] === c) return this.recent[r]!;
    this.recentAt[r] = c;
    return (this.recent[r] = this.fill(c));
  }
  override some(x: number, z: number, r: number, f: (t: T) => boolean) {
    if (this.thawed) return super.some(x, z, r, f);
    const s = this.size;
    for (let i = Math.max(this.i0, Math.floor((x - r) / s)), e = Math.min(this.i0 + this.w - 1, Math.floor((x + r) / s)); i <= e; i++)
      for (let j = Math.max(this.j0, Math.floor((z - r) / s)), g = Math.min(this.j0 + this.h - 1, Math.floor((z + r) / s)); j <= g; j++) {
        const c = (i - this.i0) * this.h + j - this.j0;
        for (let k = this.start[c]; k < this.start[c + 1]; k++) if (f(this.items[this.list[k]])) return true;
      }
    return false;
  }
  override box(x0: number, z0: number, x1: number, z1: number): T[] {
    if (this.thawed) return super.box(x0, z0, x1, z1);
    const s = this.size, out: T[] = [], seen = this.seen;
    if (this.gen === 0xffffffff) { seen.fill(0); this.gen = 0; }
    const gen = ++this.gen;
    for (let i = Math.max(this.i0, Math.floor(x0 / s)), e = Math.min(this.i0 + this.w - 1, Math.floor(x1 / s)); i <= e; i++)
      for (let j = Math.max(this.j0, Math.floor(z0 / s)), g = Math.min(this.j0 + this.h - 1, Math.floor(z1 / s)); j <= g; j++) {
        const c = (i - this.i0) * this.h + j - this.j0;
        for (let k = this.start[c]; k < this.start[c + 1]; k++) {
          const id = this.list[k];
          if (seen[id] !== gen) { seen[id] = gen; out.push(this.items[id]); }
        }
      }
    return out;
  }
}

export function packGrid<T>(g: Grid<T>): Grid<T> {
  return g instanceof PackedGrid || g.cells.size < WORTH ? g : PackedGrid.pack(g);
}
