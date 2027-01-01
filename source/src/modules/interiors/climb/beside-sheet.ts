
import type { Polygon, XZ } from '../../../core/data.ts';
import { area, cleanPoly, inPoly, polyArea, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

export const EMPTY = -1, TAKEN = -2, SCRAP = -3;

function lines(first: number[], rest: number[], step: number): Float64Array {
  const out: number[] = [];
  const add = (v: number[], tol: number) => {
    for (const q of v.slice().sort((a, b) => a - b)) {
      let lo = 0, hi = out.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (out[m] < q) lo = m + 1; else hi = m; }
      if ((lo < out.length && out[lo] - q < tol) || (lo > 0 && q - out[lo - 1] < tol)) continue;
      out.splice(lo, 0, q);
    }
  };
  add(first, 0.04); add(rest, 0.25);
  const all: number[] = [];
  for (let i = 0; i < out.length; i++) {
    all.push(out[i]);
    if (i + 1 < out.length) { const d = out[i + 1] - out[i], n = Math.ceil(d / step - 1e-6); for (let k = 1; k < n; k++) all.push(out[i] + (d * k) / n); }
  }
  return Float64Array.from(all);
}

function find(a: Float64Array, v: number) {
  let lo = 0, hi = a.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; }
  return lo;
}

export const square = (p: Polygon) => p.every((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) < 0.03 || Math.abs(a[1] - b[1]) < 0.03; }));

export interface Seam { a: number; b: number; p: XZ; q: XZ; len: number; n: XZ }

export class Sheet {
  xs: Float64Array; zs: Float64Array; W: number; H: number; n: number;
  lab: Int32Array;
  was: Int32Array;
  N: number[];
  size: Float32Array;
  X: Float64Array; Z: Float64Array; half: Float64Array[];

  constructor(walls: XZ[], more: XZ[], step = 0.5) {
    const box = rectOf(walls), inside = more.filter(([x, z]) => x > box.x0 - 1 && x < box.x1 + 1 && z > box.z0 - 1 && z < box.z1 + 1);
    const xs = [...lines(walls.map((q) => q[0]), inside.map((q) => q[0]), step)], zs = [...lines(walls.map((q) => q[1]), inside.map((q) => q[1]), step)];
    this.xs = Float64Array.from([xs[0] - 1, ...xs, xs[xs.length - 1] + 1]);
    this.zs = Float64Array.from([zs[0] - 1, ...zs, zs[zs.length - 1] + 1]);
    this.W = this.xs.length - 1; this.H = this.zs.length - 1; this.n = this.W * this.H;
    this.lab = new Int32Array(this.n).fill(EMPTY); this.was = new Int32Array(this.n).fill(EMPTY);
    this.N = [1, -1, this.W, -this.W];
    this.size = new Float32Array(this.n);
    this.X = new Float64Array(this.n); this.Z = new Float64Array(this.n); this.half = [new Float64Array(this.n), new Float64Array(this.n)];
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) {
      const k = j * this.W + i, w = this.xs[i + 1] - this.xs[i], h = this.zs[j + 1] - this.zs[j];
      this.size[k] = w * h; this.X[k] = (this.xs[i] + this.xs[i + 1]) / 2; this.Z[k] = (this.zs[j] + this.zs[j + 1]) / 2; this.half[0][k] = w / 2; this.half[1][k] = h / 2;
    }
  }
  i(k: number) { return k % this.W; }
  j(k: number) { return (k / this.W) | 0; }
  w(k: number) { const i = k % this.W; return this.xs[i + 1] - this.xs[i]; }
  h(k: number) { const j = (k / this.W) | 0; return this.zs[j + 1] - this.zs[j]; }
  cx(k: number) { return this.X[k]; }
  cz(k: number) { return this.Z[k]; }
  pt(k: number): XZ { return [this.cx(k), this.cz(k)]; }
  rect(k: number): Rect { const i = k % this.W, j = (k / this.W) | 0; return { x0: this.xs[i], z0: this.zs[j], x1: this.xs[i + 1], z1: this.zs[j + 1] }; }
  at(x: number, z: number) { return x < this.xs[0] || z < this.zs[0] || x >= this.xs[this.W] || z >= this.zs[this.H] ? -1 : find(this.zs, z) * this.W + find(this.xs, x); }
  along(k: number, e: number) { return this.half[e >> 1][k] * 2; }
  across(k: number, e: number) { return this.half[1 - (e >> 1)][k] * 2; }
  sum(ks: Iterable<number>) { let s = 0; for (const k of ks) s += this.size[k]; return s; }
  box(ks: Iterable<number>): Rect {
    let i0 = this.W, j0 = this.H, i1 = 0, j1 = 0;
    for (const k of ks) { const i = k % this.W, j = (k / this.W) | 0; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    return { x0: this.xs[i0], z0: this.zs[j0], x1: this.xs[i1 + 1], z1: this.zs[j1 + 1] };
  }
  each(r: Rect, f: (k: number) => void) {
    const i0 = find(this.xs, r.x0), i1 = find(this.xs, r.x1), j0 = find(this.zs, r.z0), j1 = find(this.zs, r.z1);
    for (let j = j0; j <= j1; j++) {
      const z = (this.zs[j] + this.zs[j + 1]) / 2;
      if (z < r.z0 || z > r.z1) continue;
      for (let i = i0; i <= i1; i++) { const x = (this.xs[i] + this.xs[i + 1]) / 2; if (x >= r.x0 && x <= r.x1) f(j * this.W + i); }
    }
  }
  fill(p: Polygon, f: (k: number) => void) {
    const b = rectOf(p[0]), xs: number[] = [];
    for (let j = find(this.zs, b.z0), j1 = find(this.zs, b.z1); j <= j1; j++) {
      const z = (this.zs[j] + this.zs[j + 1]) / 2;
      xs.length = 0;
      for (const r of p) for (let i = 0, q = r.length - 1; i < r.length; q = i++) {
        const a = r[q], c = r[i];
        if (a[1] > z !== c[1] > z) xs.push(a[0] + ((z - a[1]) * (c[0] - a[0])) / (c[1] - a[1]));
      }
      xs.sort((m, n) => m - n);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = find(this.xs, xs[k]); i < this.W; i++) {
        const x = (this.xs[i] + this.xs[i + 1]) / 2;
        if (x > xs[k + 1]) break;
        if (x >= xs[k]) f(j * this.W + i);
      }
    }
  }
  groups(of: (k: number) => number, ok: (l: number) => boolean = (l) => l >= 0, among?: Iterable<number>) {
    const { n, W } = this, id = new Int32Array(n).fill(-1), list: { l: number; cells: number[]; area: number }[] = [];
    const grow = (s: number) => {
      if (id[s] >= 0) return;
      const l = of(s);
      if (!ok(l)) return;
      const g = list.length, cells = [s];
      let a = 0;
      id[s] = g;
      for (let h = 0; h < cells.length; h++) {
        const k = cells[h];
        a += this.size[k];
        let m = k + 1;
        if (id[m] < 0 && of(m) === l) { id[m] = g; cells.push(m); }
        m = k - 1;
        if (id[m] < 0 && of(m) === l) { id[m] = g; cells.push(m); }
        m = k + W;
        if (id[m] < 0 && of(m) === l) { id[m] = g; cells.push(m); }
        m = k - W;
        if (id[m] < 0 && of(m) === l) { id[m] = g; cells.push(m); }
      }
      list.push({ l, cells, area: a });
    };
    if (among) for (const k of among) grow(k); else for (let k = W; k < n - W; k++) grow(k);
    return { id, list };
  }
  border(cells: Iterable<number>, of: (k: number) => number = (k) => this.lab[k]) {
    const out = new Map<number, number>();
    for (const k of cells) { const l = of(k); for (let e = 0; e < 4; e++) { const o = of(k + this.N[e]); if (o !== l) out.set(o, (out.get(o) ?? 0) + this.across(k, e)); } }
    return out;
  }
  run(k: number, e: number, most = 6, lab: ArrayLike<number> = this.lab) {
    const H = this.half[e >> 1], o = this.N[e], l = lab[k];
    let s = H[k] * 2;
    for (let m = k + o; s < most && lab[m] === l; m += o) s += H[m] * 2;
    for (let m = k - o; s < most && lab[m] === l; m -= o) s += H[m] * 2;
    return s;
  }
  runs(lab: Int32Array = this.lab): Float32Array[] {
    const { W, H, n, xs, zs } = this, X = new Float32Array(n), Z = new Float32Array(n);
    for (let j = 0; j < H; j++) for (let i = 0, k = j * W; i < W;) {
      let e = i + 1;
      while (e < W && lab[k + e] === lab[k + i]) e++;
      X.fill(xs[e] - xs[i], k + i, k + e); i = e;
    }
    for (let i = 0; i < W; i++) for (let j = 0; j < H;) {
      let e = j + 1;
      while (e < H && lab[e * W + i] === lab[j * W + i]) e++;
      const len = zs[e] - zs[j];
      for (let t = j; t < e; t++) Z[t * W + i] = len;
      j = e;
    }
    return [X, Z];
  }
  deep(k: number, e: number, most = 3) {
    const H = this.half[e >> 1], o = this.N[e], lab = this.lab, l = lab[k];
    let s = 0;
    for (let m = k; s < most && lab[m] === l; m += o) s += H[m] * 2;
    return s;
  }
  inner(cells: number[], thick = 0): Rect {
    let best = this.rect(cells[0]), ba = 0;
    this.rects(cells, (r) => {
      const a = (r.x1 - r.x0) * (r.z1 - r.z0) + (thick && Math.min(r.x1 - r.x0, r.z1 - r.z0) >= thick ? 1e6 : 0);
      if (a > ba) { ba = a; best = r; }
    });
    return best;
  }
  widest(cells: number[]): number {
    let best = 0;
    this.rects(cells, (r) => { best = Math.max(best, Math.min(r.x1 - r.x0, r.z1 - r.z0)); });
    return best;
  }
  private rects(cells: number[], f: (r: Rect) => void) {
    let i0 = this.W, j0 = this.H, i1 = 0, j1 = 0;
    for (const k of cells) { const i = k % this.W, j = (k / this.W) | 0; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    const w = i1 - i0 + 1, h = j1 - j0 + 1, m = new Uint8Array(w * h), top = new Int32Array(w).fill(-1);
    for (const k of cells) m[(((k / this.W) | 0) - j0) * w + (k % this.W) - i0] = 1;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) top[i] = m[j * w + i] ? (top[i] < 0 ? j : top[i]) : -1;
      for (let i = 0; i < w; i++) {
        if (top[i] < 0 || (i > 0 && top[i - 1] === top[i])) continue;
        let t = top[i];
        for (let q = i; q < w && top[q] >= 0; q++) {
          if (top[q] > t) t = top[q];
          if (q + 1 < w && top[q + 1] >= 0 && top[q + 1] <= t) continue;
          let s = i;
          while (s > 0 && top[s - 1] >= 0 && top[s - 1] <= t) s--;
          f({ x0: this.xs[i0 + s], x1: this.xs[i0 + q + 1], z0: this.zs[j0 + t], z1: this.zs[j0 + j + 1] });
        }
      }
    }
  }
  seams(ok: (a: number, b: number) => boolean, deep = 0.9): Seam[] {
    const out: Seam[] = [];
    for (const e of [0, 2]) {
      const U = e ? this.H : this.W, V = e ? this.W : this.H, A = e ? this.zs : this.xs, B = e ? this.xs : this.zs;
      for (let u = 0; u < U - 1; u++) {
        let s = -1, a = -9, b = -9;
        for (let v = 0; v <= V; v++) {
          const k = e ? u * this.W + v : v * this.W + u, m = k + this.N[e];
          const p = v < V ? this.lab[k] : -9, q = v < V ? this.lab[m] : -9;
          if (s < 0 && (p === q || p < 0 || q < 0)) continue;
          const good = p !== q && p >= 0 && q >= 0 && ok(p, q) && (!deep || (this.deep(k, e + 1, deep) >= deep && this.deep(m, e, deep) >= deep));
          if (s >= 0 && (!good || p !== a || q !== b)) {
            const c = A[u + 1], t0 = B[s], t1 = B[v];
            out.push(e ? { a, b, p: [t0, c], q: [t1, c], len: t1 - t0, n: [0, -1] } : { a, b, p: [c, t0], q: [c, t1], len: t1 - t0, n: [-1, 0] });
            s = -1;
          }
          if (good && s < 0) { s = v; a = p; b = q; }
        }
      }
    }
    return out;
  }
  outlines(lab: Int32Array = this.lab, only?: (l: number) => boolean): Map<number, Polygon[]> {
    const { W, xs, zs } = this, V = W + 1;
    const edges = new Map<number, Map<number, number[]>>();
    const add = (l: number, from: number, to: number) => {
      let g = edges.get(l);
      if (!g) edges.set(l, (g = new Map()));
      const o = g.get(from);
      if (o) o.push(to); else g.set(from, [to]);
    };
    for (let k = 0; k < this.n; k++) {
      const l = lab[k];
      if (l < 0 || (only && !only(l))) continue;
      const i = k % W, j = (k / W) | 0, v = j * V + i;
      if (lab[k - W] !== l) add(l, v, v + 1);
      if (lab[k + 1] !== l) add(l, v + 1, v + 1 + V);
      if (lab[k + W] !== l) add(l, v + 1 + V, v + V);
      if (lab[k - 1] !== l) add(l, v + V, v);
    }
    const P = (v: number): XZ => [xs[v % V], zs[(v / V) | 0]];
    const dir = (a: number, b: number) => (b === a + 1 ? 0 : b === a + V ? 1 : b === a - 1 ? 2 : 3);
    const out = new Map<number, Polygon[]>();
    for (const [l, g] of edges) {
      const outers: XZ[][] = [], holes: XZ[][] = [];
      for (const [s, list] of g) while (list.length) {
        const ring: XZ[] = [];
        let a = s, b = list.pop()!, d0 = dir(a, b), d = d0;
        ring.push(P(a));
        while (b !== s) {
          const next = g.get(b)!;
          let pick = 0;
          if (next.length > 1) pick = next.findIndex((c) => dir(b, c) === (d + 1) % 4);
          if (pick < 0) pick = 0;
          const c = next.splice(pick, 1)[0], e = dir(b, c);
          if (e !== d) ring.push(P(b));
          a = b; b = c; d = e;
        }
        if (d === d0) ring.shift();
        const r = area(ring);
        if (r > 0.01) outers.push(ring); else if (r < -0.01) holes.push(ring);
      }
      outers.sort((m, n) => area(n) - area(m));
      const polys: Polygon[] = outers.map((r) => [r]);
      for (const h of holes) {
        const [a, b] = h, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const x = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * 0.01, z = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * 0.01;
        [...polys].reverse().find((p) => inPoly([p[0]], x, z))?.push(h);
      }
      out.set(l, polys);
    }
    return out;
  }
  clip(src: Polygon, cells: number[]): Polygon | null {
    const mark = new Uint8Array(this.n);
    for (const k of cells) mark[k] = 1;
    const grown = mark.slice();
    for (const k of cells) for (const o of this.N) if (this.was[k + o] < 0) grown[k + o] = 1;
    const b = this.box(cells), cut = (a: Float64Array, lo: number, hi: number) => [...a].filter((v) => v > lo - 1.5 && v < hi + 1.5);
    const Q = new Partition(src, cut(this.xs, b.x0, b.x1), cut(this.zs, b.z0, b.z1));
    if (Q.pieces.length > 30000) return null;
    const got = Q.merge(Q.pieces.map((c) => { const k = this.at(c.cx, c.cz); return k >= 0 && grown[k] ? 0 : -1; })).get(0) ?? [];
    const p = got[0] && cleanPoly(got[0], 0.02);
    return p && Math.abs(polyArea(p) - this.sum(cells)) < Math.max(3, this.sum(cells) * 0.12) ? p : null;
  }
}

export function cover(p: Polygon, step = 1.5): Rect[] {
  const c = cleanPoly(p, 0.05);
  if (!c) return [];
  const q = c.map((r) => {
    const pts = r.map((v): XZ => [v[0], v[1]]);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      for (const k of [0, 1]) { const off = Math.abs(a[k] - b[k]), len = Math.abs(a[1 - k] - b[1 - k]); if (off > 0 && off < Math.min(0.6, 0.08 + len * 0.03)) b[k] = a[k]; }
    }
    return pts;
  });
  const poly = cleanPoly(q, 0.02) ?? c, box = rectOf(poly[0]);
  if (square(poly)) {
    const Q = new Partition(poly, [], []);
    return mergeRects(Q.pieces.map((s) => ({ x0: s.xa / 200, x1: s.xb / 200, z0: Math.min(s.t0, s.t1) / 200, z1: Math.max(s.b0, s.b1) / 200 })));
  }
  const flip = box.z1 - box.z0 > box.x1 - box.x0, T = (v: XZ): XZ => (flip ? [v[1], v[0]] : v);
  const R = poly.map((r) => r.map(T)), B = rectOf(R[0]);
  const cuts = [B.x0];
  const marks = [...new Set(R.flat().map((v) => v[0]))].sort((a, b) => a - b);
  const upright = new Set<number>();
  for (const r of R) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (Math.abs(a[0] - b[0]) < 0.03 && Math.abs(a[1] - b[1]) > 1.5) upright.add(a[0]); });
  for (const x of marks) if (upright.has(x) && x - cuts[cuts.length - 1] > 1 && B.x1 - x > 1) cuts.push(x);
  cuts.push(B.x1);
  const xs: number[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) { const d = cuts[i + 1] - cuts[i], n = Math.max(1, Math.round(d / step)); for (let k = 0; k < n; k++) xs.push(cuts[i] + (d * k) / n); }
  xs.push(B.x1);
  const span = (x: number) => {
    const zs: number[] = [];
    for (const r of R) r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (a[0] > x !== b[0] > x) zs.push(a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0])); });
    return zs.sort((a, b) => a - b);
  };
  const out: Rect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], iv: [number, number][] = [];
    const samples = [x0 + 0.01, x1 - 0.01, ...marks.filter((m) => m > x0 + 0.02 && m < x1 - 0.02).flatMap((m) => [m - 0.01, m + 0.01])];
    for (const x of samples) { const zs = span(x); for (let k = 0; k + 1 < zs.length; k += 2) iv.push([zs[k], zs[k + 1]]); }
    iv.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < iv.length;) {
      let [z0, z1] = iv[k++];
      while (k < iv.length && iv[k][0] < z1 + 1.5) z1 = Math.max(z1, iv[k++][1]);
      const m = span((x0 + x1) / 2);
      for (let t = 0; t + 1 < m.length; t += 2) { if (m[t] > z0 && m[t] - z0 < 0.3) z0 = m[t]; if (m[t + 1] < z1 && z1 - m[t + 1] < 0.3) z1 = m[t + 1]; }
      if (z1 - z0 > 0.2) out.push(flip ? { x0: z0, x1: z1, z0: x0, z1: x1 } : { x0, x1, z0, z1 });
    }
  }
  return mergeRects(out);
}

function mergeRects(list: Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const r of list) {
    const o = out.find((q) => Math.abs(q.x1 - r.x0) < 0.01 && Math.abs(q.z0 - r.z0) < 0.01 && Math.abs(q.z1 - r.z1) < 0.01) ?? out.find((q) => Math.abs(q.z1 - r.z0) < 0.01 && Math.abs(q.x0 - r.x0) < 0.01 && Math.abs(q.x1 - r.x1) < 0.01);
    if (o) { o.x1 = Math.max(o.x1, r.x1); o.z1 = Math.max(o.z1, r.z1); } else out.push({ ...r });
  }
  return out;
}
