import type { Rect } from '../geom.ts';
import type { Sheet } from './beside-sheet.ts';

export const WIDE = 2.2;

class Heap {
  k = new Int32Array(4096); c = new Float64Array(4096); size = 0;
  push(k: number, c: number) {
    if (this.size === this.k.length) {
      const K = new Int32Array(this.size * 2), C = new Float64Array(this.size * 2);
      K.set(this.k); C.set(this.c); this.k = K; this.c = C;
    }
    const K = this.k, C = this.c;
    let i = this.size++;
    while (i > 0) { const p = (i - 1) >> 1; if (C[p] <= c) break; K[i] = K[p]; C[i] = C[p]; i = p; }
    K[i] = k; C[i] = c;
  }
  pop() {
    const K = this.k, C = this.c, top = K[0], n = --this.size, k = K[n], c = C[n];
    let i = 0;
    for (;;) {
      let m = 2 * i + 1;
      if (m >= n) break;
      if (m + 1 < n && C[m + 1] < C[m]) m++;
      if (C[m] >= c) break;
      K[i] = K[m]; C[i] = C[m]; i = m;
    }
    K[i] = k; C[i] = c;
    return top;
  }
}

export function clearances(S: Sheet, free: (k: number) => boolean, most = 8, among?: number[]): Float32Array[] {
  const { W, H, n } = S, ok = new Uint8Array(n), out = [0, 1, 2, 3].map(() => new Float32Array(n));
  if (among) { for (const k of among) if (free(k)) ok[k] = 1; }
  else for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) if (free(j * W + i)) ok[j * W + i] = 1;
  const w = Float64Array.from({ length: W }, (_, i) => (S.xs[i + 1] - S.xs[i]) / 2), h = Float64Array.from({ length: H }, (_, j) => (S.zs[j + 1] - S.zs[j]) / 2);
  const [px, nx, pz, nz] = out;
  for (let j = 1; j < H - 1; j++) {
    for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      if (!ok[k]) continue;
      nx[k] = Math.min(most, w[i] + (ok[k - 1] ? nx[k - 1] + w[i - 1] : 0));
      nz[k] = Math.min(most, h[j] + (ok[k - W] ? nz[k - W] + h[j - 1] : 0));
    }
    for (let i = W - 2; i > 0; i--) { const k = j * W + i; if (ok[k]) px[k] = Math.min(most, w[i] + (ok[k + 1] ? px[k + 1] + w[i + 1] : 0)); }
  }
  for (let j = H - 2; j > 0; j--) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (ok[k]) pz[k] = Math.min(most, h[j] + (ok[k + W] ? pz[k + W] + h[j + 1] : 0)); }
  return out;
}

export interface Search {
  cost(k: number): number;
  cross?(k: number, m: number): number;
  goal(k: number): number;
  turn?: number;
  limit?: number;
}

let M: { n: number; cost: Float64Array; prev: Int32Array; per: Float32Array; ends: Float32Array; seed: Uint8Array; H: Heap } | null = null;
function memory(n: number) {
  if (!M || M.n < n) M = { n, cost: new Float64Array(n * 4).fill(Infinity), prev: new Int32Array(n * 4), per: new Float32Array(n).fill(-1), ends: new Float32Array(n).fill(-1), seed: new Uint8Array(n), H: new Heap() };
  return M;
}

export function search(S: Sheet, from: number[], q: Search): { cells: number[]; cost: number } | null {
  const { cost, prev, per, ends, seed, H } = memory(S.n), N = S.N, half = S.half, touched: number[] = [], seen: number[] = [];
  const turn = q.turn ?? 8, limit = q.limit ?? 400, cross = q.cross;
  H.size = 0;
  for (const k of from) seed[k] = 1;
  for (const k of from) {
    if (seed[k] === 2) continue;
    seed[k] = 2;
    for (let d = 0; d < 4; d++) if (from.length === 1 || !seed[k + N[d]]) { const u = k * 4 + d; cost[u] = 0; prev[u] = -1; touched.push(u); H.push(u, 0); }
  }
  let best = limit, end = -1;
  while (H.size) {
    const c = H.c[0], s = H.pop();
    if (c >= best) break;
    if (c > cost[s] + 1e-3) continue;
    const k = s >> 2, d = s & 3;
    let g = ends[k];
    if (g < 0) { g = ends[k] = q.goal(k); seen.push(k); }
    if (c + g < best) { best = c + g; end = s; }
    for (let e = 0; e < 4; e++) {
      if (e === (d ^ 1)) continue;
      const m = k + N[e];
      let w = per[m];
      if (w < 0) { w = per[m] = q.cost(m); seen.push(m); }
      if (w === Infinity) continue;
      const ax = e >> 1, t = c + w * (half[ax][k] + half[ax][m]) + (e === d ? 0 : turn) + (cross ? cross(k, m) : 0), u = m * 4 + e;
      if (t < cost[u] && t < best) { if (cost[u] === Infinity) touched.push(u); cost[u] = t; prev[u] = s; H.push(u, t); }
    }
  }
  let out: { cells: number[]; cost: number } | null = null;
  if (end >= 0) {
    const cells: number[] = [];
    for (let s = end; s >= 0; s = prev[s]) cells.push(s >> 2);
    out = { cells: cells.reverse(), cost: best };
  }
  for (const u of touched) cost[u] = Infinity;
  for (const k of seen) { per[k] = -1; ends[k] = -1; }
  for (const k of from) seed[k] = 0;
  return out;
}

export function snap(a: Float64Array, v: number) {
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; }
  return v - a[lo] < a[hi] - v ? a[lo] : a[hi];
}

export function band(S: Sheet, k: number, axis: 0 | 1, D: Float32Array[], wide = WIDE): [number, number] {
  const c = axis ? S.cz(k) : S.cx(k), A = axis ? S.zs : S.xs, up = D[axis * 2][k], dn = D[axis * 2 + 1][k];
  if (up + dn < wide + 1.2) return [c - dn, c + up];
  let lo = c - wide / 2;
  if (dn - wide / 2 < 1.3 && dn <= up) lo = c - dn; else if (up - wide / 2 < 1.3) lo = c + up - wide;
  lo = snap(A, lo);
  let hi = snap(A, lo + wide);
  if (hi - lo < wide - 0.3) hi = snap(A, lo + wide + 0.3);
  if (c + up - hi < 1.2 && c + up - lo < wide + 1.6) hi = c + up;
  return [lo, hi];
}

export function bands(S: Sheet, cells: number[], D: Float32Array[], wide = WIDE): Rect[] {
  const runs: [number, number, 0 | 1][] = [];
  for (let i = 0; i + 1 < cells.length;) {
    const ax = (Math.abs(cells[i + 1] - cells[i]) === 1 ? 0 : 1) as 0 | 1;
    let j = i + 1;
    while (j + 1 < cells.length && (Math.abs(cells[j + 1] - cells[j]) === 1 ? 0 : 1) === ax) j++;
    runs.push([i, j, ax]);
    i = j;
  }
  const side = runs.map(([i, j, ax]) => band(S, cells[(i + j) >> 1], (1 - ax) as 0 | 1, D, wide));
  return runs.map(([i, j, ax], n) => {
    const A = ax ? S.zs : S.xs, at = (k: number) => (ax ? S.cz(k) : S.cx(k));
    const a = at(cells[i]), b = at(cells[j]), sg = b > a ? 1 : -1;
    let lo = Math.min(a, b), hi = Math.max(a, b);
    const first = sg > 0 ? 0 : 1;
    const ext = (nb: [number, number] | undefined, k: number, low: boolean) => {
      if (nb) { if (low) lo = Math.min(lo, nb[0]); else hi = Math.max(hi, nb[1]); return; }
      const room = D[ax * 2 + (low ? 1 : 0)][k], d = room - wide / 2 < 1.2 ? room : wide / 2;
      if (low) lo = snap(A, at(k) - d); else hi = snap(A, at(k) + d);
    };
    ext(side[n - 1], cells[i], first === 0); ext(side[n + 1], cells[j], first === 1);
    const [u, v] = side[n];
    return ax ? { x0: u, x1: v, z0: lo, z1: hi } : { x0: lo, x1: hi, z0: u, z1: v };
  });
}
