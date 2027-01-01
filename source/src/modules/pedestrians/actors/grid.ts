export class Heap {
  private k: number[] = [];
  private f: number[] = [];
  get size() { return this.k.length; }
  clear() { this.k.length = 0; this.f.length = 0; }
  push(key: number, f: number) {
    const K = this.k, F = this.f;
    let i = K.length;
    K.push(key); F.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      K[i] = K[p]; F[i] = F[p]; i = p;
    }
    K[i] = key; F[i] = f;
  }
  top() { return this.f[0]; }
  pop() {
    const K = this.k, F = this.f, out = K[0], key = K.pop()!, f = F.pop()!, n = K.length;
    if (!n) return out;
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && F[c + 1] < F[c]) c++;
      if (F[c] >= f) break;
      K[i] = K[c]; F[i] = F[c]; i = c;
    }
    K[i] = key; F[i] = f;
    return out;
  }
}

import { Lattice } from '../people-proute/lattice.ts';

export interface Field {
  cost(x: number, z: number): number;
  step?(ax: number, az: number, bx: number, bz: number): boolean;
  clear(ax: number, az: number, bx: number, bz: number): boolean;
}

export type Job<T> = Generator<void, T>;
export function finish<T>(job: Job<T>): T { for (;;) { const r = job.next(); if (r.done) return r.value; } }
type Opts = { cell?: number; margin?: number; limit?: number; partial?: boolean; weight?: number;   pocket?: boolean };
export const search = (field: Field, ax: number, az: number, bx: number, bz: number, opts: Opts = {}) => finish(searching(field, ax, az, bx, bz, opts));

export function* searching(field: Field, ax: number, az: number, bx: number, bz: number, opts: Opts = {}): Job<number[] | null> {
  const d = Math.hypot(bx - ax, bz - az);
  const cell = opts.cell ?? (d < 20 ? 0.5 : d < 60 ? 0.75 : 1.25), margin = opts.margin ?? Math.max(8, d * 0.5), limit = opts.limit ?? 6000, wgt = opts.weight ?? 1.3;
  const x0 = Math.min(ax, bx) - margin, z0 = Math.min(az, bz) - margin;
  const W = Math.ceil((Math.abs(bx - ax) + margin * 2) / cell) + 1, H = Math.ceil((Math.abs(bz - az) + margin * 2) / cell) + 1, N = W * H;
  if (N > 400000) return null;
  const ox = ax - Math.round((ax - x0) / cell) * cell, oz = az - Math.round((az - z0) / cell) * cell;
  const at = (x: number, z: number) => Math.min(W - 1, Math.max(0, Math.round((x - ox) / cell))) + Math.min(H - 1, Math.max(0, Math.round((z - oz) / cell))) * W;
  const s = at(ax, az), t = at(bx, bz);
  const L = new Lattice(field, W, H, limit, (i) => ox + i * cell, (j) => oz + j * cell);
  let pts: number[];
  try {
    L.aim(s, t, wgt, opts.pocket && !opts.partial && limit >= 4000 ? 1024 : 0);
    while (L.run()) yield;
    const shut = L.cells.shut[t];
    if (!shut && (!opts.partial || L.near === s)) return null;
    pts = L.path(shut ? t : L.near);
    if (shut) { pts[pts.length - 2] = bx; pts[pts.length - 1] = bz; }
  } finally { L.free(); }
  return smooth(field, pts);
}

export function* flood<T>(field: Field, ax: number, az: number, hit: (x: number, z: number) => { v: T; extra: number; x: number; z: number } | null, opts: { cell: number; reach: number; limit: number }): Job<{ pts: number[]; v: T } | { pts: null; sealed: boolean }> {
  const { cell, reach, limit } = opts, K = Math.ceil(reach / cell), W = K * 2 + 1;
  const L = new Lattice<T>(field, W, W, limit, (i) => ax + (i - K) * cell, (j) => az + (j - K) * cell);
  let pts: number[], v: T;
  try {
    L.spread(K + K * W, cell, hit);
    while (L.run()) yield;
    const best = L.best;
    if (!best) return { pts: null, sealed: !L.cells.heap.size };
    pts = L.path(best.k); v = best.v;
    pts.push(best.x, best.z);
  } finally { L.free(); }
  return { pts: smooth(field, pts), v };
}

export function smooth(field: Pick<Field, 'clear'>, pts: number[]): number[] {
  const n = pts.length / 2;
  if (n <= 2) return pts;
  const out = [pts[0], pts[1]];
  let i = 0;
  while (i < n - 1) {
    let j = i + 1;
    let step = 2;
    while (j < n - 1) {
      const k = Math.min(n - 1, i + step);
      if (!field.clear(pts[i * 2], pts[i * 2 + 1], pts[k * 2], pts[k * 2 + 1])) {
        let lo = j, hi = k;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (field.clear(pts[i * 2], pts[i * 2 + 1], pts[m * 2], pts[m * 2 + 1])) lo = m; else hi = m; }
        j = lo; break;
      }
      j = k; step *= 2;
    }
    out.push(pts[j * 2], pts[j * 2 + 1]);
    i = j;
  }
  return out;
}

export class Budget {
  private ms: number | undefined;
  private left: number;
  private owed = 0;
  private spare: number;
  constructor(ms?: number) { this.ms = ms; this.left = ms ?? Infinity; this.spare = (ms ?? 0) * 0.5; }
  reset(scale = 1) {
    if (this.ms === undefined) return;
    this.left = Math.max(this.ms * 0.25, this.ms * scale - this.owed);
    this.owed = 0; this.spare = this.ms * 0.5;
  }
  run<T>(job: Job<T>, fresh = false, extra = 0): { v: T } | null {
    if (this.ms === undefined) return { v: finish(job) };
    const allow = Math.max(0, fresh ? this.spare : this.left) + extra * this.ms;
    if (allow <= 0) return null;
    const t0 = performance.now();
    let spent = 0;
    try {
      for (;;) {
        const r = job.next();
        spent = performance.now() - t0;
        if (r.done) return { v: r.value };
        if (spent >= allow) return null;
      }
    } finally {
      if (fresh) { this.spare -= spent; this.owed += spent; } else this.left -= spent;
    }
  }
}
