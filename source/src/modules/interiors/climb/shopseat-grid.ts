import type { Polygon, XZ } from '../../../core/data.ts';
import { inPoly, type Rect } from '../geom.ts';

export interface Seam { a: XZ; b: XZ; len: number; left: number; right: number }
export interface Piece { label: number; area: number; cells: number[] }

const TOL = 0.12;
export const square = (p: Polygon) => p.every((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) < TOL || Math.abs(a[1] - b[1]) < TOL; }));

function lines(fixed: number[], extra: number[]) {
  const out: number[] = [];
  for (const v of fixed) if (!out.some((o) => Math.abs(o - v) < 0.03)) out.push(v);
  for (const v of extra) if (!out.some((o) => Math.abs(o - v) < 0.35)) out.push(v);
  return out.sort((a, b) => a - b);
}

export class Cells {
  xs: number[]; zs: number[]; w: number; h: number;
  src: Int32Array;
  label: Int32Array;

  constructor(polys: Polygon[], cuts: Rect[]) {
    const pts = polys.flat(2);
    this.xs = lines(pts.map((p) => p[0]), cuts.flatMap((r) => [r.x0, r.x1]));
    this.zs = lines(pts.map((p) => p[1]), cuts.flatMap((r) => [r.z0, r.z1]));
    this.w = this.xs.length - 1; this.h = this.zs.length - 1;
    this.src = new Int32Array(this.w * this.h).fill(-1);
    for (let k = 0; k < this.src.length; k++) { const [x, z] = this.mid(k); this.src[k] = polys.findIndex((p) => inPoly(p, x, z)); }
    this.label = this.src.slice();
  }
  mid(k: number): XZ { const i = k % this.w, j = (k / this.w) | 0; return [(this.xs[i] + this.xs[i + 1]) / 2, (this.zs[j] + this.zs[j + 1]) / 2]; }
  area(k: number) { const i = k % this.w, j = (k / this.w) | 0; return (this.xs[i + 1] - this.xs[i]) * (this.zs[j + 1] - this.zs[j]); }
  total(label: number) { let s = 0; for (let k = 0; k < this.label.length; k++) if (this.label[k] === label) s += this.area(k); return s; }
  swap(from: number, to: number) { for (let k = 0; k < this.label.length; k++) if (this.label[k] === from) this.label[k] = to; }
  private around(k: number): [number, number][] {
    const i = k % this.w, j = (k / this.w) | 0, dx = this.xs[i + 1] - this.xs[i], dz = this.zs[j + 1] - this.zs[j], o: [number, number][] = [];
    if (i > 0) o.push([k - 1, dz]); if (i < this.w - 1) o.push([k + 1, dz]);
    if (j > 0) o.push([k - this.w, dx]); if (j < this.h - 1) o.push([k + this.w, dx]);
    return o;
  }
  pieces(): { of: Int32Array; list: Piece[] } {
    const of = new Int32Array(this.label.length).fill(-1), list: Piece[] = [];
    for (let k = 0; k < of.length; k++) {
      if (of[k] >= 0 || this.label[k] < 0) continue;
      const p: Piece = { label: this.label[k], area: 0, cells: [k] }, n = list.push(p) - 1;
      of[k] = n;
      for (const c of p.cells) { p.area += this.area(c); for (const [m] of this.around(c)) if (of[m] < 0 && this.label[m] === p.label) { of[m] = n; p.cells.push(m); } }
    }
    return { of, list };
  }
  tidy(least: (label: number) => number) {
    for (let n = 0; n < 40; n++) {
      const { of, list } = this.pieces();
      const bad = list.map((p, i) => ({ p, i })).filter(({ p, i }) => p.area < least(p.label) || list.some((q, j) => q.label === p.label && (q.area > p.area || (q.area === p.area && j < i)))).sort((a, b) => a.p.area - b.p.area);
      let done = false;
      for (const { p, i } of bad) {
        const by = new Map<number, number>();
        for (const c of p.cells) for (const [m, l] of this.around(c)) if (of[m] >= 0 && of[m] !== i) by.set(this.label[m], (by.get(this.label[m]) ?? 0) + l);
        const to = [...by].sort((a, b) => b[1] - a[1])[0];
        if (!to) continue;
        for (const c of p.cells) this.label[c] = to[0];
        done = true; break;
      }
      if (!done) return;
    }
  }
  seams(): Seam[] {
    const out: Seam[] = [], at = (i: number, j: number) => (i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.label[j * this.w + i]);
    for (const ax of [0, 1]) {
      const A = ax ? this.zs : this.xs, B = ax ? this.xs : this.zs, get = (i: number, j: number) => (ax ? at(j, i) : at(i, j));
      const pt = (a: number, b: number): XZ => (ax ? [b, a] : [a, b]);
      for (let i = 0; i < A.length; i++) {
        let j0 = 0;
        for (let j = 1; j < B.length; j++) {
          const l = get(i - 1, j0), r = get(i, j0);
          if (j < B.length - 1 && get(i - 1, j) === l && get(i, j) === r) continue;
          if (l !== r) out.push({ a: pt(A[i], B[j0]), b: pt(A[i], B[j]), len: B[j] - B[j0], left: l, right: r });
          j0 = j;
        }
      }
    }
    return out;
  }
  shape(label: number): Polygon | null {
    const has = (i: number, j: number) => i >= 0 && j >= 0 && i < this.w && j < this.h && this.label[j * this.w + i] === label;
    const next = new Map<number, number[]>(), V = (i: number, j: number) => j * (this.w + 1) + i;
    const edge = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      if (!has(i, j)) continue;
      if (!has(i, j - 1)) edge(V(i, j), V(i + 1, j));
      if (!has(i + 1, j)) edge(V(i + 1, j), V(i + 1, j + 1));
      if (!has(i, j + 1)) edge(V(i + 1, j + 1), V(i, j + 1));
      if (!has(i - 1, j)) edge(V(i, j + 1), V(i, j));
    }
    const start = next.keys().next().value;
    if (start === undefined) return null;
    const ring: number[] = [];
    for (let v = start; ;) {
      ring.push(v);
      const l = next.get(v);
      if (!l) return null;
      const n = l.pop()!;
      if (!l.length) next.delete(v);
      v = n;
      if (v === start) break;
    }
    if (next.size) return null;
    const P = (v: number): XZ => [this.xs[v % (this.w + 1)], this.zs[Math.floor(v / (this.w + 1))]];
    const pts = ring.map(P);
    return [pts.filter((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1])); })];
  }
}
