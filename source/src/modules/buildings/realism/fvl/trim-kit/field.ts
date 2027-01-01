
import type { MeshBuf, Surf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';

export const CELL = 0.2;
const SKIN = 1, BUSY = 2;
export const THIN = 4;
export const PIPE = 8;
export const SILL = 16;
const pipe = (id: number) => id === -7101 || id === -7102;
const BIN = 6;
const key = (x: number, z: number) => (x + 4096) * 8192 + z + 4096;

export class Bins {
  private grid = new Map<number, number[]>();
  readonly m: MeshBuf;
  constructor(m: MeshBuf, from: number, to: number) {
    this.m = m;
    const { f, idx } = m;
    for (let i = from; i < to; i += 3) {
      const a = idx[i] * 10, b = idx[i + 1] * 10, c = idx[i + 2] * 10;
      const x0 = Math.floor(Math.min(f[a], f[b], f[c]) / BIN), x1 = Math.floor(Math.max(f[a], f[b], f[c]) / BIN);
      const z0 = Math.floor(Math.min(f[a + 2], f[b + 2], f[c + 2]) / BIN), z1 = Math.floor(Math.max(f[a + 2], f[b + 2], f[c + 2]) / BIN);
      if (x1 - x0 > 30 || z1 - z0 > 30) continue;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = key(x, z), l = this.grid.get(k);
        if (l) l.push(i); else this.grid.set(k, [i]);
      }
    }
  }
  near(e: Edge) {
    const seen = new Set<number>(), out: number[] = [];
    for (let s = 0; ; s = Math.min(e.len, s + BIN / 2)) {
      for (const o of [-0.5, 1]) {
        const k = key(Math.floor((e.a[0] + e.tx * s + e.nx * o) / BIN), Math.floor((e.a[1] + e.tz * s + e.nz * o) / BIN));
        if (seen.has(k)) continue;
        seen.add(k);
        for (const i of this.grid.get(k) ?? []) out.push(i);
      }
      if (s >= e.len) break;
    }
    return out;
  }
}

export interface Read {
  solid: (s: number) => boolean;
  lip: number; lipD: number;
  thin: [number, number][]; thinD: number;
}

export class Field {
  readonly e: Edge; readonly y0: number; readonly W: number; readonly H: number;
  private cw: number; private ch: number;
  private cells: Uint8Array;
  private coat: Uint8Array;
  readonly surfs: Surf[] = [];
  du = 0; dv = 0;

  constructor(bins: Bins, e: Edge, y0: number, y1: number, R: Read) {
    this.e = e; this.y0 = y0;
    this.W = Math.max(1, Math.round(e.len / CELL)); this.H = Math.max(1, Math.round((y1 - y0) / CELL));
    this.cw = e.len / this.W; this.ch = (y1 - y0) / this.H;
    this.cells = new Uint8Array(this.W * this.H); this.coat = new Uint8Array(this.W * this.H);
    const { f, idx, c } = bins.m, ax = e.a[0], az = e.a[1];
    let shifted = 0, lastC = -1, lastS = -1, lastN = 0;
    for (const i of bins.near(e)) {
      const A = idx[i] * 10, B = idx[i + 1] * 10, C = idx[i + 2] * 10;
      const ya = f[A + 1], yb = f[B + 1], yc = f[C + 1];
      let lo = Math.min(ya, yb, yc), hi = Math.max(ya, yb, yc);
      if (hi < y0 || lo > y1) continue;
      const oa = (f[A] - ax) * e.nx + (f[A + 2] - az) * e.nz, ob = (f[B] - ax) * e.nx + (f[B + 2] - az) * e.nz, oc = (f[C] - ax) * e.nx + (f[C + 2] - az) * e.nz;
      const o0 = Math.min(oa, ob, oc), o1 = Math.max(oa, ob, oc);
      if (o1 < -0.7 || o0 > 0.8) continue;
      const sa = (f[A] - ax) * e.tx + (f[A + 2] - az) * e.tz, sb = (f[B] - ax) * e.tx + (f[B + 2] - az) * e.tz, sc = (f[C] - ax) * e.tx + (f[C + 2] - az) * e.tz;
      let s0 = Math.min(sa, sb, sc), s1 = Math.max(sa, sb, sc);
      if (s1 < 0.1 || s0 > e.len - 0.1) continue;
      const k = idx[i] * 4, surf = c[k + 3], id = f[A + 9];
      const facing = f[A + 3] * e.nx + f[A + 5] * e.nz > 0.45 && Math.abs(f[A + 4]) < 0.1;
      if (o0 > -0.006 && o1 < 0.006) {
        if (!facing) continue;
        if (R.solid(surf) && id >= 0) {
          const col = (c[k] << 16) | (c[k + 1] << 8) | c[k + 2];
          if (col !== lastC || surf !== lastS) {
            let n = this.surfs.findIndex((q) => q.s === surf && q.c === col);
            if (n < 0 && this.surfs.length < 250) n = this.surfs.push({ c: col, s: surf }) - 1;
            lastC = col; lastS = surf; lastN = n + 1;
          }
          if (shifted < 2 && (id > 0 || !shifted)) { this.du = f[A + 6] - sa; this.dv = f[A + 7] - ya; shifted = id > 0 ? 2 : 1; }
          this.fill(s0 < 0.1 ? 0 : s0, s1 > e.len - 0.1 ? e.len : s1, lo, hi, SKIN, lastN, 0.5);
        } else this.fill(s0, s1, lo, hi, BUSY, 0, 0.3);
        continue;
      }
      if (o1 < -0.006) { if (facing && (id > 0 || !R.solid(surf))) this.fill(s0, s1, lo, hi, BUSY, 0, 0.15); continue; }
      if (o1 < 0.012) continue;
      if (o1 - o0 > 0.5) {
        [s0, s1, lo, hi] = clip([[sa, ya, oa], [sb, yb, ob], [sc, yc, oc]], 0.01, 0.6);
        if (s1 < 0.1 || s0 > e.len - 0.1) continue;
      }
      if (pipe(id) && s1 - s0 < 0.6 && hi - lo < 40 && (hi - lo > 0.8 || o1 > 0.2)) { this.fill(s0, s1, lo, hi, PIPE, 0, 0.15); continue; }
      if (lo >= R.lip && o1 <= R.lipD) continue;
      if (o1 <= R.thinD && R.thin.some(([a, b]) => lo >= a && hi <= b)) { this.fill(s0, s1, lo, hi, THIN, 0, 0.15); continue; }
      this.fill(s0, s1, lo, hi, BUSY, 0, 0.15);
    }
  }

  private fill(s0: number, s1: number, y0: number, y1: number, bit: number, coat: number, inset: number) {
    let i0 = Math.floor(s0 / this.cw + inset), i1 = Math.ceil(s1 / this.cw - inset) - 1, j0 = Math.floor((y0 - this.y0) / this.ch + inset), j1 = Math.ceil((y1 - this.y0) / this.ch - inset) - 1;
    if (bit !== SKIN) { if (i1 < i0) i0 = i1 = Math.floor((s0 + s1) / 2 / this.cw); if (j1 < j0) j0 = j1 = Math.floor(((y0 + y1) / 2 - this.y0) / this.ch); }
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(this.W - 1, i1); j1 = Math.min(this.H - 1, j1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.W + i; this.cells[k] |= bit; if (coat) this.coat[k] = coat; }
  }

  block(s0: number, s1: number, y0: number, y1: number, thin: boolean | number = false) { if (s1 > 0 && s0 < this.e.len && y1 > this.y0 && y0 < this.y0 + this.H * this.ch) this.fill(s0, s1, y0, y1, typeof thin === 'number' ? thin : thin ? THIN : BUSY, 0, 0.25); }
  private free(i: number, j: number, pass: number) { return i >= 0 && j >= 0 && i < this.W && j < this.H && (this.cells[j * this.W + i] & ~pass) === SKIN; }
  private col(s: number) { return Math.min(this.W - 1, Math.max(0, Math.floor(s / this.cw))); }
  private row(y: number) { return Math.min(this.H - 1, Math.max(0, Math.floor((y - this.y0) / this.ch))); }

  runs(s0: number, s1: number, y0: number, y1: number, least = 1, pass = 0): [number, number][] {
    const out: [number, number][] = [], j0 = this.row(y0 + 0.06), j1 = Math.max(j0, this.row(y1 - 0.06));
    let start = -1;
    const first = this.col(s0 + 0.06), end = this.col(s1 - 0.06);
    for (let i = first; i <= end + 1; i++) {
      let ok = i <= end;
      for (let j = j0; ok && j <= j1; j++) ok = this.free(i, j, pass);
      if (ok && start < 0) start = i;
      else if (!ok && start >= 0) {
        const a = start === first ? s0 : start * this.cw, b = i > end ? s1 : i * this.cw;
        if (b - a >= least) out.push([a, b]);
        start = -1;
      }
    }
    return out;
  }
  rise(s0: number, s1: number, y0: number, y1: number, pass = 0): [number, number] {
    let best: [number, number] = [0, 0], start = -1;
    if (y1 - y0 < 0.1) return best;
    const i0 = this.col(s0 + 0.06), i1 = this.col(s1 - 0.06), first = this.row(y0 + 0.06), end = Math.max(first, this.row(y1 - 0.06));
    for (let j = first; j <= end + 1; j++) {
      let ok = j <= end;
      for (let i = i0; ok && i <= i1; i++) ok = this.free(i, j, pass);
      if (ok && start < 0) start = j;
      else if (!ok && start >= 0) {
        const a = start === first ? y0 : this.y0 + start * this.ch, b = j > end ? y1 : this.y0 + j * this.ch;
        if (b - a > best[1] - best[0]) best = [a, b];
        start = -1;
      }
    }
    return best;
  }
  at(s: number, y: number): Surf | undefined { return this.surfs[this.coat[this.row(y) * this.W + this.col(s)] - 1]; }
}

function clip(t: number[][], a: number, b: number): [number, number, number, number] {
  let p = t;
  for (const [lim, g] of [[a, 1], [b, -1]]) {
    const q: number[][] = [];
    for (let i = 0; i < p.length; i++) {
      const u = p[i], v = p[(i + 1) % p.length], du = (u[2] - lim) * g, dv = (v[2] - lim) * g;
      if (du >= 0) q.push(u);
      if (du * dv < 0) { const k = du / (du - dv); q.push([u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, lim]); }
    }
    p = q;
  }
  let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [s, y] of p) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [s0, s1, y0, y1];
}
