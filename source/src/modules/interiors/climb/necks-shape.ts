import type { Polygon, XZ } from '../../../core/data.ts';
import { cleanPoly, inPoly, inRect, polyArea, rPoly, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

const THIN = 0.95;
const DEEP = 1.0;
const LEAST = 1.3;

export const square = (p: Polygon) => p.every((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) < 0.02 || Math.abs(a[1] - b[1]) < 0.02; }));

function axis(v: number[]) {
  const s = v.slice().sort((a, b) => a - b), out: number[] = [];
  for (const q of s) if (!out.length || q - out[out.length - 1] > 0.03) out.push(q);
  return out;
}

export class Cells {
  xs: number[]; zs: number[]; W: number; H: number; lab: Uint8Array;
  constructor(a: Polygon, b: Polygon, others: Polygon[]) {
    const pts = [...a, ...b].flat(), box = rectOf(pts);
    const near = others.filter((o) => { const q = rectOf(o[0]); return q.x0 < box.x1 && q.x1 > box.x0 && q.z0 < box.z1 && q.z1 > box.z0; });
    const more = near.flat(2).filter(([x, z]) => inRect(box, x, z));
    this.xs = axis([...pts, ...more].map((q) => q[0])); this.zs = axis([...pts, ...more].map((q) => q[1]));
    this.W = this.xs.length - 1; this.H = this.zs.length - 1;
    this.lab = new Uint8Array(Math.max(0, this.W * this.H));
    if (this.lab.length > 20000) return;
    const boxes = near.map((o) => rectOf(o[0]));
    for (let k = 0; k < this.lab.length; k++) {
      const [x, z] = this.mid(k);
      this.lab[k] = inPoly(a, x, z) ? 1 : inPoly(b, x, z) ? 2 : near.some((o, i) => inRect(boxes[i], x, z) && inPoly(o, x, z)) ? 3 : 0;
    }
  }
  get ok() { return this.lab.length > 0 && this.lab.length <= 20000; }
  w(k: number) { const i = k % this.W; return this.xs[i + 1] - this.xs[i]; }
  h(k: number) { const j = (k / this.W) | 0; return this.zs[j + 1] - this.zs[j]; }
  area(k: number) { return this.w(k) * this.h(k); }
  mid(k: number): XZ { const i = k % this.W, j = (k / this.W) | 0; return [(this.xs[i] + this.xs[i + 1]) / 2, (this.zs[j] + this.zs[j + 1]) / 2]; }
  nb(k: number, e: number) {
    const i = k % this.W;
    if (e === 0) return i < this.W - 1 ? k + 1 : -1;
    if (e === 1) return i > 0 ? k - 1 : -1;
    if (e === 2) return k + this.W < this.lab.length ? k + this.W : -1;
    return k >= this.W ? k - this.W : -1;
  }
  len(k: number, e: number) { return e < 2 ? this.w(k) : this.h(k); }
  run(lab: Uint8Array, k: number, e: number) {
    let s = this.len(k, e);
    for (const d of [e & 2, (e & 2) + 1]) for (let m = this.nb(k, d); m >= 0 && lab[m] === lab[k] && s < 4; m = this.nb(m, d)) s += this.len(m, d);
    return s;
  }
  ahead(lab: Uint8Array, k: number, e: number) {
    let s = 0;
    for (let m = k; m >= 0 && lab[m] === lab[k] && s < 3; m = this.nb(m, e)) s += this.len(m, e);
    return s;
  }
  group(from: number, ok: (k: number) => boolean, seen = new Uint8Array(this.lab.length)) {
    const q = [from]; seen[from] = 1;
    for (let h = 0; h < q.length; h++) for (let e = 0; e < 4; e++) { const m = this.nb(q[h], e); if (m >= 0 && !seen[m] && ok(m)) { seen[m] = 1; q.push(m); } }
    return q;
  }
  parts(lab: Uint8Array, l: number) {
    const seen = new Uint8Array(lab.length), out: number[][] = [];
    for (let k = 0; k < lab.length; k++) if (lab[k] === l && !seen[k]) out.push(this.group(k, (m) => lab[m] === l, seen));
    return out;
  }
  sum(ks: number[]) { return ks.reduce((s, k) => s + this.area(k), 0); }
  total(lab: Uint8Array, l: number) { let s = 0; for (let k = 0; k < lab.length; k++) if (lab[k] === l) s += this.area(k); return s; }

  seam(lab: Uint8Array): { at: XZ; len: number } | null {
    let best: { at: XZ; len: number } | null = null;
    for (const e of [0, 2]) {
      const lines = e === 0 ? this.W : this.H, along = e === 0 ? this.H : this.W;
      for (let u = 0; u < lines - 1; u++) {
        let start = -1, len = 0;
        for (let v = 0; v <= along; v++) {
          const k = v < along ? (e === 0 ? v * this.W + u : u * this.W + v) : -1, m = k >= 0 ? this.nb(k, e) : -1;
          const good = k >= 0 && lab[k] + lab[m] === 3 && lab[k] > 0 && lab[m] > 0 && this.ahead(lab, k, e + 1) >= DEEP && this.ahead(lab, m, e) >= DEEP;
          if (good) { if (start < 0) start = v; len += e === 0 ? this.h(k) : this.w(k); continue; }
          if (start >= 0 && len >= LEAST && (!best || len > best.len)) {
            const c = e === 0 ? this.xs[u + 1] : this.zs[u + 1], t = (e === 0 ? this.zs : this.xs)[start] + len / 2;
            best = { at: e === 0 ? [c, t] : [t, c], len };
          }
          start = -1; len = 0;
        }
      }
    }
    return best;
  }

  outline(lab: Uint8Array, l: number): Polygon | null {
    const box: Rect = { x0: this.xs[0], z0: this.zs[0], x1: this.xs[this.W], z1: this.zs[this.H] };
    const P = new Partition(rPoly(box), this.xs, this.zs);
    const find = (a: number[], v: number) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
    const got = P.merge(P.pieces.map((c) => (lab[find(this.zs, c.cz) * this.W + find(this.xs, c.cx)] === l ? 1 : -1))).get(1) ?? [];
    return got.length === 1 ? cleanPoly(got[0], 0.01) : null;
  }
}

export interface Move { a: Polygon; b: Polygon; at: XZ; len: number; moved: number }

export function handOver(C: Cells, from: number, to: number, most: number): Move | null {
  const lab = C.lab, thin = new Uint8Array(lab.length);
  for (let k = 0; k < lab.length; k++) if (lab[k] === from && Math.min(C.run(lab, k, 0), C.run(lab, k, 2)) < THIN) thin[k] = 1;
  const seen = new Uint8Array(lab.length);
  let best: Move | null = null;
  for (let k = 0; k < lab.length; k++) {
    if (!thin[k] || seen[k]) continue;
    const g = C.group(k, (m) => !!thin[m], seen);
    if (!g.some((c) => [0, 1, 2, 3].some((e) => lab[C.nb(c, e)] === to))) continue;
    const moved = C.sum(g);
    if (moved > most || (best && moved >= best.moved)) continue;
    const next = lab.slice();
    for (const c of g) next[c] = to;
    const parts = C.parts(next, from).sort((m, n) => C.sum(n) - C.sum(m));
    if (!parts.length || parts.slice(1).some((q) => C.sum(q) > 1)) continue;
    for (const q of parts.slice(1)) for (const c of q) next[c] = to;
    const done = new Uint8Array(lab.length);
    for (let c = 0; c < lab.length; c++) {
      if (!thin[c] || next[c] !== from || done[c]) continue;
      const h = C.group(c, (m) => !!thin[m] && next[m] === from, done);
      if (C.sum(h) > 1.5 || !h.some((m) => [0, 1, 2, 3].some((e) => next[C.nb(m, e)] === to))) continue;
      for (const m of h) next[m] = to;
      if (C.parts(next, from).length !== 1) for (const m of h) next[m] = from;
    }
    best = finish(C, next, moved) ?? best;
  }
  return best;
}

export function fillGap(C: Cells, to: number): Move | null {
  const lab = C.lab, next = lab.slice();
  let moved = 0;
  for (let k = 0; k < lab.length; k++) {
    if (lab[k] !== 0) continue;
    for (const e of [0, 2]) {
      let s = C.len(k, e);
      const end = (d: number) => { let m = C.nb(k, d); while (m >= 0 && lab[m] === 0 && s < 1.1) { s += C.len(m, d); m = C.nb(m, d); } return m < 0 ? 0 : lab[m]; };
      const u = end(e), v = end(e + 1);
      if (s <= 1.0 && u + v === 3 && u > 0 && v > 0) { next[k] = to; moved += C.area(k); break; }
    }
  }
  if (!moved) return null;
  const keep = new Set(C.parts(next, to).sort((m, n) => C.sum(n) - C.sum(m))[0]);
  for (let k = 0; k < lab.length; k++) if (next[k] === to && !keep.has(k)) next[k] = lab[k];
  return finish(C, next, moved);
}

function finish(C: Cells, next: Uint8Array, moved: number): Move | null {
  if (C.parts(next, 1).length !== 1 || C.parts(next, 2).length !== 1) return null;
  const s = C.seam(next);
  if (!s) return null;
  const a = C.outline(next, 1), b = C.outline(next, 2);
  return a && b && Math.abs(polyArea(a) - C.total(next, 1)) < 0.2 ? { a, b, at: s.at, len: s.len, moved } : null;
}

const minus = (p: Polygon, q: Rect) => {
  const P = new Partition(p, [q.x0, q.x1], [q.z0, q.z1]);
  return (P.merge(P.pieces.map((c) => (inRect(q, c.cx, c.cz) ? -1 : 1))).get(1) ?? []).map((m) => cleanPoly(m, 0.01)).filter((m): m is Polygon => !!m);
};

export function unite(list: Polygon[]): Polygon | null {
  const pts = list.flat(2), box = rectOf(pts);
  const P = new Partition(rPoly(box), pts.map((q) => q[0]), pts.map((q) => q[1]));
  if (P.pieces.length > 20000) return null;
  const got = P.merge(P.pieces.map((c) => (list.some((m) => inPoly(m, c.cx, c.cz)) ? 1 : -1))).get(1) ?? [];
  return got.length === 1 ? cleanPoly(got[0], 0.01) : null;
}

export interface Carve { q: Rect; rest: Polygon; cost: number }

export function carvings(a: Polygon, b: Polygon, c: Polygon, near: XZ): Carve[] {
  const S = 0.25, N = 28, x0 = Math.round(near[0] / S) * S - (N / 2) * S, z0 = Math.round(near[1] / S) * S - (N / 2) * S;
  const ox = x0 + ((((a[0][0][0] - x0) % S) + S) % S), oz = z0 + ((((a[0][0][1] - z0) % S) + S) % S);
  const L = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) { const x = ox + ((k % N) + 0.5) * S, z = oz + (((k / N) | 0) + 0.5) * S; L[k] = inPoly(a, x, z) ? 1 : inPoly(b, x, z) ? 2 : inPoly(c, x, z) ? 3 : 0; }
  const sum = [0, 1, 2, 3].map((l) => {
    const t = new Int32Array((N + 1) * (N + 1));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) t[(j + 1) * (N + 1) + i + 1] = (L[j * N + i] === l ? 1 : 0) + t[j * (N + 1) + i + 1] + t[(j + 1) * (N + 1) + i] - t[j * (N + 1) + i];
    return (i0: number, j0: number, i1: number, j1: number) => t[j1 * (N + 1) + i1] - t[j0 * (N + 1) + i1] - t[j1 * (N + 1) + i0] + t[j0 * (N + 1) + i0];
  });
  const D = 4, M = 6;
  const contact = (l: number, i0: number, j0: number, i1: number, j1: number) => {
    const f = sum[l];
    let best = 0;
    for (let side = 0; side < 4; side++) {
      let run = 0;
      const horiz = side < 2;
      for (let u = horiz ? i0 : j0; u < (horiz ? i1 : j1); u++) {
        const ok = side === 0 ? j0 >= D && f(u, j0 - D, u + 1, j0) === D : side === 1 ? j1 + D <= N && f(u, j1, u + 1, j1 + D) === D
          : side === 2 ? i0 >= D && f(i0 - D, u, i0, u + 1) === D : i1 + D <= N && f(i1, u, i1 + D, u + 1) === D;
        run = ok ? run + 1 : 0;
        if (run > best) best = run;
      }
    }
    return best;
  };
  const found: { r: [number, number, number, number]; cost: number }[] = [];
  for (const w of [6, 8, 10, 12]) for (const h of [6, 8, 10, 12]) for (let j = 0; j + h <= N; j++) for (let i = 0; i + w <= N; i++) {
    if (sum[0](i, j, i + w, j + h)) continue;
    const took = sum[3](i, j, i + w, j + h) * S * S;
    if (took < 0.2 || took > 4) continue;
    const cost = took + (w * h * S * S) * 0.15;
    if (found.length >= 6 && cost >= found[5].cost) continue;
    if (contact(1, i, j, i + w, j + h) < M - 1 || contact(2, i, j, i + w, j + h) < M - 1) continue;
    found.push({ r: [i, j, i + w, j + h], cost });
    found.sort((m, n) => m.cost - n.cost);
    if (found.length > 6) found.pop();
  }
  const out: Carve[] = [];
  for (const { r: [i0, j0, i1, j1], cost } of found) {
    const q = { x0: ox + i0 * S, z0: oz + j0 * S, x1: ox + i1 * S, z1: oz + j1 * S }, rest = minus(c, q);
    if (rest.length === 1) out.push({ q, rest: rest[0], cost });
  }
  return out;
}
