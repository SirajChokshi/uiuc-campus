
import { SpatialHash } from '../../../core/geo.ts';

export class Grow {
  a: Float64Array;
  n = 0;
  constructor(cap = 1024) { this.a = new Float64Array(cap); }
  room(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new Float64Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  push3(x: number, y: number, z: number) { this.room(3); const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.n = n + 3; }
  push4(x: number, y: number, z: number, w: number) { this.room(4); const a = this.a, n = this.n; a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = w; this.n = n + 4; }
  done() { return this.a.slice(0, this.n); }
}

export class Grid {
  readonly size: number;
  readonly i0: number; readonly j0: number; readonly w: number; readonly h: number;
  readonly start: Int32Array;
  readonly items: Int32Array;
  private lo: Int32Array;

  constructor(size: number, box: Float64Array, count: number) {
    this.size = size;
    const c = new Int32Array(count * 4);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let k = 0; k < count; k++) {
      const o = k * 4, a = Math.floor(box[o] / size), b = Math.floor(box[o + 1] / size), d = Math.floor(box[o + 2] / size), e = Math.floor(box[o + 3] / size);
      if (!(a <= d && b <= e)) { c[o] = 1; c[o + 2] = 0; continue; }
      c[o] = a; c[o + 1] = b; c[o + 2] = d; c[o + 3] = e;
      if (a < i0) i0 = a; if (b < j0) j0 = b; if (d > i1) i1 = d; if (e > j1) j1 = e;
    }
    if (i0 > i1) { i0 = j0 = 0; i1 = j1 = -1; }
    const w = i1 - i0 + 1, h = j1 - j0 + 1, start = new Int32Array(w * h + 1);
    this.i0 = i0; this.j0 = j0; this.w = w; this.h = h;
    let total = 0;
    for (let k = 0; k < count; k++) {
      const o = k * 4;
      for (let i = c[o]; i <= c[o + 2]; i++) for (let j = c[o + 1]; j <= c[o + 3]; j++) { start[(i - i0) * h + j - j0 + 1]++; total++; }
    }
    for (let k = 0; k < w * h; k++) start[k + 1] += start[k];
    const fill = start.slice(0, w * h), items = new Int32Array(total);
    for (let k = 0; k < count; k++) {
      const o = k * 4;
      for (let i = c[o]; i <= c[o + 2]; i++) for (let j = c[o + 1]; j <= c[o + 3]; j++) items[fill[(i - i0) * h + j - j0]++] = k;
    }
    this.start = start; this.items = items;
    const lo = new Int32Array(count * 2);
    for (let k = 0; k < count; k++) { lo[k * 2] = c[k * 4]; lo[k * 2 + 1] = c[k * 4 + 1]; }
    this.lo = lo;
  }

  cell(x: number, z: number) {
    const i = Math.floor(x / this.size) - this.i0, j = Math.floor(z / this.size) - this.j0;
    return i >= 0 && i < this.w && j >= 0 && j < this.h ? i * this.h + j : -1;
  }

  before(a: number, b: number, qi: number, qj: number) {
    const lo = this.lo;
    const ai = Math.max(qi, lo[a * 2]), bi = Math.max(qi, lo[b * 2]);
    if (ai !== bi) return ai < bi;
    const aj = Math.max(qj, lo[a * 2 + 1]), bj = Math.max(qj, lo[b * 2 + 1]);
    return aj !== bj ? aj < bj : a < b;
  }

  gather(x: number, z: number, r: number) {
    const s = this.size, qi = Math.floor((x - r) / s), qj = Math.floor((z - r) / s);
    const ei = Math.floor((x + r) / s), ej = Math.floor((z + r) / s);
    if (!(qi <= ei && qj <= ej)) return 0;
    const { i0, j0, w, h, start, items } = this, lo = this.lo;
    const a0 = Math.max(qi, i0), a1 = Math.min(ei, i0 + w - 1), b0 = Math.max(qj, j0), b1 = Math.min(ej, j0 + h - 1);
    let n = 0;
    if (b0 > b1) return 0;
    for (let i = a0; i <= a1; i++) {
      const base = (i - i0) * h - j0;
      for (let j = b0; j <= b1; j++) {
        const end = start[base + j + 1];
        for (let p = start[base + j]; p < end; p++) {
          const k = items[p];
          if (i !== qi && lo[k * 2] < i) continue;
          if (j !== qj && lo[k * 2 + 1] < j) continue;
          if (n === found.length) { const f = new Int32Array(n * 2); f.set(found); found = f; }
          found[n++] = k;
        }
      }
    }
    return n;
  }
}

export let found = new Int32Array(256);

export class GridView<T> extends SpatialHash<T> {
  private grid: Grid;
  private item: (k: number) => T;
  constructor(grid: Grid, item: (k: number) => T) { super(grid.size); this.grid = grid; this.item = item; }
  override at(x: number, z: number): readonly T[] | undefined {
    const g = this.grid, c = g.cell(x, z);
    if (c < 0 || g.start[c] === g.start[c + 1]) return undefined;
    const out: T[] = [];
    for (let p = g.start[c]; p < g.start[c + 1]; p++) out.push(this.item(g.items[p]));
    return out;
  }
  override query(x: number, z: number, r = 0): T[] {
    const n = this.grid.gather(x, z, r), out: T[] = new Array(n);
    for (let p = 0; p < n; p++) out[p] = this.item(found[p]);
    return out;
  }
}
