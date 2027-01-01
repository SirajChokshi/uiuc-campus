import { cellKey } from '../util.ts';

const LIMIT = 8192;

export class Cells {
  readonly size: number;
  readonly start: Int32Array;
  readonly items: Int32Array;
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private sparse: Map<number, number> | null = null;
  private lastI = NaN; private lastJ = NaN; private lastS = -1;

  constructor(size: number, boxes: ArrayLike<number>, n: number) {
    this.size = size;
    const span = new Int32Array(n * 4);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity, refs = 0;
    for (let k = 0; k < n * 4; k += 4) {
      const a = Math.floor(boxes[k] / size), b = Math.floor(boxes[k + 1] / size), c = Math.floor(boxes[k + 2] / size), d = Math.floor(boxes[k + 3] / size);
      if (!(a <= c && b <= d)) { span[k] = 1; continue; }
      span[k] = a; span[k + 1] = b; span[k + 2] = c; span[k + 3] = d;
      refs += (c - a + 1) * (d - b + 1);
      if (a < i0) i0 = a; if (b < j0) j0 = b; if (c > i1) i1 = c; if (d > j1) j1 = d;
    }
    let slots = 0;
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    if (refs && i0 >= -LIMIT && j0 >= -LIMIT && i1 < LIMIT && j1 < LIMIT && w * h <= Math.max(4096, refs * 12)) {
      this.i0 = i0; this.j0 = j0; this.w = w; this.h = h; slots = w * h;
    } else if (refs) {
      const m = (this.sparse = new Map<number, number>());
      for (let k = 0; k < n * 4; k += 4) for (let i = span[k]; i <= span[k + 2]; i++) for (let j = span[k + 1]; j <= span[k + 3]; j++) {
        const key = cellKey(i, j);
        if (!m.has(key)) m.set(key, slots++);
      }
    }
    const start = (this.start = new Int32Array(slots + 1)), items = (this.items = new Int32Array(refs)), map = this.sparse;
    for (let k = 0; k < n * 4; k += 4) {
      const c = span[k + 2], b = span[k + 1], d = span[k + 3];
      for (let i = span[k]; i <= c; i++) {
        if (map) for (let j = b; j <= d; j++) start[map.get(cellKey(i, j))!]++;
        else for (let s = (i - i0) * h + (b - j0), e = s + (d - b); s <= e; s++) start[s]++;
      }
    }
    for (let s = 0; s < slots; s++) start[s + 1] += start[s];
    for (let q = n - 1, k = q * 4; q >= 0; k -= 4, q--) {
      const c = span[k + 2], b = span[k + 1], d = span[k + 3];
      for (let i = span[k]; i <= c; i++) {
        if (map) for (let j = b; j <= d; j++) items[--start[map.get(cellKey(i, j))!]] = q;
        else for (let s = (i - i0) * h + (b - j0), e = s + (d - b); s <= e; s++) items[--start[s]] = q;
      }
    }
  }

  get count() { return this.start.length - 1; }

  slot(i: number, j: number): number {
    if (this.sparse) return this.sparse.get(cellKey(i, j)) ?? -1;
    const u = i - this.i0, v = j - this.j0;
    if (!(u >= 0 && v >= 0 && u < this.w && v < this.h)) return -1;
    const s = u * this.h + v;
    return this.start[s] < this.start[s + 1] ? s : -1;
  }

  at(x: number, z: number): number {
    const i = Math.floor(x / this.size), j = Math.floor(z / this.size);
    if (i !== this.lastI || j !== this.lastJ) { this.lastI = i; this.lastJ = j; this.lastS = this.slot(i, j); }
    return this.lastS;
  }
}

export class Boxes {
  data: Float64Array;
  n = 0;
  constructor(cap = 64) { this.data = new Float64Array(Math.max(1, cap) * 4); }
  add(x0: number, z0: number, x1: number, z1: number) {
    if (this.n * 4 === this.data.length) { const d = new Float64Array(this.data.length * 2); d.set(this.data); this.data = d; }
    const d = this.data, k = this.n * 4;
    d[k] = x0; d[k + 1] = z0; d[k + 2] = x1; d[k + 3] = z1;
    return this.n++;
  }
  seg(ax: number, az: number, bx: number, bz: number, m = 0) {
    return this.add((ax < bx ? ax : bx) - m, (az < bz ? az : bz) - m, (ax > bx ? ax : bx) + m, (az > bz ? az : bz) + m);
  }
  cells(size: number) { return new Cells(size, this.data, this.n); }
}

export class PointCells {
  private size: number; private reach: number; private d2: number;
  private i0: number; private j0: number; private w: number; private h: number;
  private head: Int32Array;
  private sparse: Map<number, number> | null = null;
  private xs: Float64Array; private zs: Float64Array;
  private next: Int32Array; private id: Int32Array;
  private n = 0; private refs = 0;

  constructor(size: number, reach: number, d2: number, x0: number, z0: number, x1: number, z1: number, cap: number) {
    this.size = size; this.reach = reach; this.d2 = d2;
    this.i0 = Math.floor((x0 - reach) / size); this.j0 = Math.floor((z0 - reach) / size);
    this.w = Math.floor((x1 + reach) / size) - this.i0 + 1; this.h = Math.floor((z1 + reach) / size) - this.j0 + 1;
    const dense = this.w > 0 && this.h > 0 && this.w * this.h <= Math.max(4096, cap * 12) && this.i0 >= -LIMIT && this.j0 >= -LIMIT && this.i0 + this.w < LIMIT && this.j0 + this.h < LIMIT;
    if (!dense) this.sparse = new Map();
    this.head = new Int32Array(dense ? this.w * this.h : 0).fill(-1);
    cap = Math.max(16, cap);
    this.xs = new Float64Array(cap); this.zs = new Float64Array(cap);
    this.next = new Int32Array(cap * 2); this.id = new Int32Array(cap * 2);
  }

  x(id: number) { return this.xs[id]; }
  z(id: number) { return this.zs[id]; }

  add(x: number, z: number) {
    const id = this.n++, s = this.size, r = this.reach;
    if (id === this.xs.length) {
      const xs = new Float64Array(id * 2), zs = new Float64Array(id * 2);
      xs.set(this.xs); zs.set(this.zs); this.xs = xs; this.zs = zs;
    }
    this.xs[id] = x; this.zs[id] = z;
    const i1 = Math.floor((x + r) / s), j0 = Math.floor((z - r) / s), j1 = Math.floor((z + r) / s);
    for (let i = Math.floor((x - r) / s); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const e = this.refs++;
      if (e === this.next.length) {
        const next = new Int32Array(e * 2), ids = new Int32Array(e * 2);
        next.set(this.next); ids.set(this.id); this.next = next; this.id = ids;
      }
      this.id[e] = id;
      if (this.sparse) { const k = cellKey(i, j); this.next[e] = this.sparse.get(k) ?? -1; this.sparse.set(k, e); }
      else { const k = (i - this.i0) * this.h + (j - this.j0); this.next[e] = this.head[k]; this.head[k] = e; }
    }
    return id;
  }

  first(x: number, z: number, skip0 = -1, skip1 = -1) {
    const i = Math.floor(x / this.size), j = Math.floor(z / this.size);
    let e: number;
    if (this.sparse) e = this.sparse.get(cellKey(i, j)) ?? -1;
    else { const u = i - this.i0, v = j - this.j0; e = u >= 0 && v >= 0 && u < this.w && v < this.h ? this.head[u * this.h + v] : -1; }
    let best = -1;
    for (; e >= 0; e = this.next[e]) {
      const id = this.id[e];
      if (id >= skip0 && id <= skip1) continue;
      if ((this.xs[id] - x) ** 2 + (this.zs[id] - z) ** 2 < this.d2) best = id;
    }
    return best;
  }
}
