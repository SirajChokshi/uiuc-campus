import { cellKey } from '../util.ts';

export class Field {
  readonly width: number;
  data: Float32Array;
  count = 0;
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private table: Int32Array | null = new Int32Array(0);
  private sparse: Map<number, number> | null = null;

  constructor(width: number) { this.width = width; this.data = new Float32Array(width * 256); }

  find(i: number, j: number) {
    const t = this.table;
    if (t) { const u = i - this.i0, v = j - this.j0; return u >= 0 && v >= 0 && u < this.w && v < this.h ? t[u * this.h + v] : -1; }
    return this.sparse!.get(cellKey(i, j)) ?? -1;
  }

  cover(i0: number, j0: number, i1: number, j1: number) {
    if (!this.table || !(i0 <= i1 && j0 <= j1)) return;
    if (this.w && i0 >= this.i0 && j0 >= this.j0 && i1 < this.i0 + this.w && j1 < this.j0 + this.h) return;
    const a = this.w ? Math.min(i0, this.i0) : i0, b = this.w ? Math.min(j0, this.j0) : j0;
    const c = this.w ? Math.max(i1, this.i0 + this.w - 1) : i1, d = this.w ? Math.max(j1, this.j0 + this.h - 1) : j1;
    const pad = 16, w = c - a + 1 + pad * 2, h = d - b + 1 + pad * 2;
    if (a - pad < -8192 || b - pad < -8192 || c + pad >= 8192 || d + pad >= 8192 || w * h > 1 << 18) {
      const m = (this.sparse = new Map<number, number>());
      for (let u = 0; u < this.w; u++) for (let v = 0; v < this.h; v++) { const o = this.table[u * this.h + v]; if (o >= 0) m.set(cellKey(u + this.i0, v + this.j0), o); }
      this.table = null;
      return;
    }
    const t = new Int32Array(w * h).fill(-1), n0 = a - pad, m0 = b - pad;
    for (let u = 0; u < this.w; u++) t.set(this.table.subarray(u * this.h, (u + 1) * this.h), (u + this.i0 - n0) * h + (this.j0 - m0));
    this.table = t; this.i0 = n0; this.j0 = m0; this.w = w; this.h = h;
  }

  claim(i: number, j: number) {
    let o = this.find(i, j);
    if (o >= 0) return o;
    this.cover(i, j, i, j);
    o = this.count++ * this.width;
    if (o + this.width > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
    if (this.table) this.table[(i - this.i0) * this.h + (j - this.j0)] = o; else this.sparse!.set(cellKey(i, j), o);
    return o;
  }

  seal() { this.data = this.data.slice(0, this.count * this.width); }
}
