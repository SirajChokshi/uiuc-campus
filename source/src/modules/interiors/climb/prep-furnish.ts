import type { XZ } from '../../../core/data.ts';
import type { Grid, Rect } from '../geom.ts';

interface Seg { a: XZ; b: XZ }

export function offSeg(p: XZ, a: XZ, b: XZ, r: number) {
  const m = r + 1e-6, x = p[0], z = p[1];
  return (x < a[0] - m && x < b[0] - m) || (x > a[0] + m && x > b[0] + m) || (z < a[1] - m && z < b[1] - m) || (z > a[1] + m && z > b[1] + m);
}

const BIN = 2;

export class WallBins<W extends Seg> {
  private walls: W[]; private r: number;
  private bins: Map<number, W[]> | null = null;
  t = 0;

  constructor(walls: W[], r: number) { this.walls = walls; this.r = r; }

  private near(x: number, z: number): W[] | undefined {
    if (this.walls.length < 12) return this.walls;
    if (!this.bins) {
      this.bins = new Map();
      const m = this.r + 0.01;
      for (const w of this.walls) {
        const i0 = Math.floor((Math.min(w.a[0], w.b[0]) - m) / BIN), i1 = Math.floor((Math.max(w.a[0], w.b[0]) + m) / BIN);
        const j0 = Math.floor((Math.min(w.a[1], w.b[1]) - m) / BIN), j1 = Math.floor((Math.max(w.a[1], w.b[1]) + m) / BIN);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const k = i * 65536 + j, l = this.bins.get(k);
          if (l) l.push(w); else this.bins.set(k, [w]);
        }
      }
    }
    return this.bins.get(Math.floor(x / BIN) * 65536 + Math.floor(z / BIN));
  }

  nearest(x: number, z: number): W | null {
    const list = this.near(x, z);
    if (!list) return null;
    let best: W | null = null, bd = this.r, lim = bd * bd * (1 + 1e-9);
    for (let i = 0; i < list.length; i++) {
      const w = list[i], ax = w.a[0], az = w.a[1], dx = w.b[0] - ax, dz = w.b[1] - az, l2 = dx * dx + dz * dz;
      const t = l2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, u = x - ax - dx * t, v = z - az - dz * t, s = u * u + v * v;
      if (s > lim) continue;
      const d = Math.hypot(u, v);
      if (d < bd) { bd = d; lim = d * d * (1 + 1e-9); best = w; this.t = t; }
    }
    return best;
  }
}

let prev = new Int32Array(0), queue = new Int32Array(0), goal = new Uint8Array(0);

export function trails(g: Grid, cells: number[], room: Int32Array, reach: Uint8Array, i: number, at: (k: number) => void) {
  const N = g.n, W = g.w;
  if (prev.length < N) { prev = new Int32Array(N).fill(-1); queue = new Int32Array(N); goal = new Uint8Array(N); }
  const P = prev, q = queue, G = goal, start = cells[0];
  let todo = 0, n = 1;
  q[0] = start;
  for (let c = 1; c < cells.length; c++) {
    const k = cells[c];
    if (k === start) continue;
    if (k < 0) todo++; else if (!G[k]) { G[k] = 1; todo++; }
  }
  P[start] = start;
  for (let h = 0; h < n && todo; h++) {
    const k = q[h];
    for (let s = 0; s < 4; s++) {
      const m = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + W : k - W;
      if (P[m] !== -1 || room[m] !== i || !reach[m]) continue;
      P[m] = k; q[n++] = m;
      if (G[m]) { G[m] = 0; todo--; }
    }
  }
  for (let c = 1; c < cells.length; c++) {
    if (cells[c] >= 0) G[cells[c]] = 0;
    for (let k = cells[c], s = 0; P[k] >= 0 && P[k] !== k; s++) { const b = P[k]; P[k] = -1; if (s % 2 === 0) at(k); k = b; }
  }
  for (let h = 0; h < n; h++) P[q[h]] = -1;
}

export function cover(g: Grid, r: Rect, room: Int32Array, block: Uint8Array, lanes: ReadonlySet<number>) {
  const i0 = Math.max(0, g.ci(r.x0)), i1 = Math.min(g.w - 1, g.ci(r.x1)), j0 = Math.max(0, g.cj(r.z0)), j1 = Math.min(g.h - 1, g.cj(r.z1));
  for (let j = j0; j <= j1; j++) for (let k = j * g.w + i0, e = j * g.w + i1; k <= e; k++) if (!block[k] && room[k] >= 0 && !lanes.has(k)) block[k] = 2;
}

export function roomsIn(got: Uint8Array, room: Int32Array, n: number) {
  const seen = new Uint8Array(n);
  for (let k = 0; k < got.length; k++) if (got[k]) seen[room[k]] = 1;
  return seen;
}

export class Ways {
  private g: Grid; private box: Rect; private i0: number; private j0: number; private w: number; private h: number;
  private weight: Float64Array; private dist: Float64Array; private prev: Int32Array;

  constructor(g: Grid, box: Rect, starts: number[][]) {
    this.g = g; this.box = box;
    let i0 = g.ci(box.x0) - 1, j0 = g.cj(box.z0) - 1, i1 = g.ci(box.x1) + 1, j1 = g.cj(box.z1) + 1;
    for (const l of starts) for (const k of l) { const i = k % g.w, j = (k - i) / g.w; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    this.i0 = Math.max(0, i0); this.j0 = Math.max(0, j0);
    this.w = Math.max(0, Math.min(g.w - 1, i1) - this.i0 + 1); this.h = Math.max(0, Math.min(g.h - 1, j1) - this.j0 + 1);
    const n = this.w * this.h;
    this.weight = new Float64Array(n).fill(NaN); this.dist = new Float64Array(n); this.prev = new Int32Array(n);
  }
  private at(k: number) {
    const i = (k % this.g.w) - this.i0, j = Math.floor(k / this.g.w) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  add(r: Rect, block: Uint8Array, c: number) {
    const g = this.g, i0 = Math.max(this.i0, g.ci(r.x0)), i1 = Math.min(this.i0 + this.w - 1, g.ci(r.x1)), j1 = Math.min(this.j0 + this.h - 1, g.cj(r.z1));
    for (let j = Math.max(this.j0, g.cj(r.z0)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (block[j * g.w + i] !== 2) continue;
      const m = (j - this.j0) * this.w + i - this.i0, was = this.weight[m];
      this.weight[m] = (was === was ? was : 0) + c;
    }
  }
  find(base: Uint8Array, got: Uint8Array, block: Uint8Array, start: number[], stop: (k: number) => boolean): number[] | null {
    const { g, box, weight, dist, prev, w } = this, W = g.w, levels: number[][] = [start.slice()];
    dist.fill(Infinity); prev.fill(-1);
    for (const k of start) dist[this.at(k)] = 0;
    const x0 = box.x0 - 0, x1 = box.x1 + 0, z0 = box.z0 - 0, z1 = box.z1 + 0;
    for (let c = 0; c < levels.length; c++) {
      const level = levels[c];
      if (!level) continue;
      for (let h = 0; h < level.length; h++) {
        const k = level[h], i = k % W, j = (k - i) / W, m = (j - this.j0) * w + i - this.i0;
        if (dist[m] !== c) continue;
        if (got[k] && stop(k)) {
          const path: number[] = [];
          for (let q = k; q >= 0; q = prev[this.at(q)]) if (block[q] === 2) path.push(q);
          return path;
        }
        for (let s = 0; s < 4; s++) {
          const di = s === 0 ? 1 : s === 1 ? -1 : 0, dj = s === 2 ? 1 : s === 3 ? -1 : 0, q = k + di + dj * W;
          if (!base[q]) continue;
          const x = g.x0 + (i + di + 0.5) * g.cell, z = g.z0 + (j + dj + 0.5) * g.cell;
          if (!(x >= x0 && x <= x1 && z >= z0 && z <= z1)) continue;
          const o = m + di + dj * w;
          let step = 0;
          if (block[q] === 2) { step = weight[o]; if (step !== step || step === Infinity) continue; }
          if (c + step >= dist[o]) continue;
          dist[o] = c + step; prev[o] = k;
          (levels[c + step] ??= []).push(q);
        }
      }
    }
    return null;
  }
}
