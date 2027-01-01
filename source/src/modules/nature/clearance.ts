import type { Solid, Solids } from './volumes.ts';

export const SIDE = 1024;
const MASK = SIDE - 1, STEP = 96;
const JOIN = 1;
const EMPTY = 0x00ff00ff;
const texel = (i: number, j: number) => (j & MASK) * SIDE + (i & MASK);
const pack = (a: number, b: number, c: number, d: number) => (a | (b << 8) | (c << 16) | (d << 24)) >>> 0;

function merge(v: number, lo: number, hi: number, join: number) {
  let a = v & 255, b = (v >>> 8) & 255, c = (v >>> 16) & 255, d = v >>> 24, x: number;
  if (a > b) return pack(lo, hi, 255, 0);
  if (lo < a) { x = a; a = lo; lo = x; x = b; b = hi; hi = x; }
  if (lo <= b + join) {
    b = Math.max(b, hi);
    return c <= b + join ? pack(a, Math.max(b, d), 255, 0) : pack(a, b, c, d);
  }
  if (c > d) return pack(a, b, lo, hi);
  if (lo < c) { x = c; c = lo; lo = x; x = d; d = hi; hi = x; }
  if (lo <= d + join) return pack(a, b, c, Math.max(d, hi));
  return c - b < lo - d ? pack(a, d, lo, hi) : pack(a, b, c, Math.max(d, hi));
}

export class ClearanceMap {
  readonly data: Uint32Array;
  readonly cell: number;
  readonly datum: number;
  readonly unit: number;
  private join: number;
  x = 0; z = 0; half = 0;
  private i0 = NaN; private j0 = NaN;
  private sets: { of: Solids; grow: number }[] = [];
  private found: Solid[] = [];
  private xs: number[] = [];

  constructor(cell: number, datum: number, top: number) {
    this.cell = cell;
    this.datum = datum - 1;
    this.unit = Math.max(0.25, (top + 40 - this.datum) / 254);
    this.data = new Uint32Array(SIDE * SIDE).fill(EMPTY);
    this.join = JOIN / this.unit;
  }
  add(of: Solids, grow = 0) { this.sets.push({ of, grow }); }
  swap(k: number, of: Solids, boxes: { minX: number; minZ: number; maxX: number; maxZ: number }[]) {
    this.sets[k].of = of;
    if (Number.isNaN(this.i0)) return false;
    let hit = false;
    for (const b of boxes) {
      const c = this.cell, a0 = Math.max(this.i0, Math.floor(b.minX / c) - 2), b0 = Math.max(this.j0, Math.floor(b.minZ / c) - 2);
      const a1 = Math.min(this.i0 + SIDE, Math.ceil(b.maxX / c) + 2), b1 = Math.min(this.j0 + SIDE, Math.ceil(b.maxZ / c) + 2);
      if (a1 > a0 && b1 > b0) { this.draw(a0, b0, a1, b1); hit = true; }
    }
    return hit;
  }

  follow(x: number, z: number) {
    const c = this.cell;
    if (Math.abs(x - this.x) < STEP * c && Math.abs(z - this.z) < STEP * c && this.half) return false;
    const i = Math.round(x / c / 32) * 32 - SIDE / 2, j = Math.round(z / c / 32) * 32 - SIDE / 2, oi = this.i0, oj = this.j0;
    this.i0 = i; this.j0 = j; this.x = (i + SIDE / 2) * c; this.z = (j + SIDE / 2) * c; this.half = (SIDE / 2 - 1) * c;
    const di = i - oi, dj = j - oj;
    if (!(Math.abs(di) < SIDE / 2 && Math.abs(dj) < SIDE / 2)) { this.draw(i, j, i + SIDE, j + SIDE); return true; }
    const k0 = Math.max(j, oj), k1 = Math.min(j, oj) + SIDE;
    if (di > 0) this.draw(oi + SIDE, k0, i + SIDE, k1); else if (di < 0) this.draw(i, k0, oi, k1);
    if (dj > 0) this.draw(i, oj + SIDE, i + SIDE, j + SIDE); else if (dj < 0) this.draw(i, j, i + SIDE, oj);
    return true;
  }

  at(x: number, z: number): number[] {
    const v = this.data[texel(Math.floor(x / this.cell), Math.floor(z / this.cell))];
    return [0, 8, 16, 24].map((s) => this.datum + ((v >>> s) & 255) * this.unit);
  }

  private draw(i0: number, j0: number, i1: number, j1: number) {
    const c = this.cell, D = this.data;
    const from = i0 & MASK, len = i1 - i0;
    for (let j = j0; j < j1; j++) { const r = (j & MASK) * SIDE; D.fill(EMPTY, r + from, r + Math.min(SIDE, from + len)); if (from + len > SIDE) D.fill(EMPTY, r, r + from + len - SIDE); }
    for (const { of, grow } of this.sets) {
      this.found.length = 0;
      for (const s of of.within(i0 * c - grow, j0 * c - grow, i1 * c + grow, j1 * c + grow, this.found)) {
        const lo = s.lo === -Infinity ? 0 : Math.max(0, Math.min(254, Math.floor((s.lo - this.datum) / this.unit)));
        const hi = Math.max(0, Math.min(255, Math.ceil((s.hi - this.datum) / this.unit)));
        if (hi > lo) this.fill(s, lo, hi, grow, i0, j0, i1, j1);
      }
    }
  }

  private fill(s: Solid, lo: number, hi: number, grow: number, i0: number, j0: number, i1: number, j1: number) {
    const c = this.cell, D = this.data, xs = this.xs, E = s.edges;
    const row = (z: number) => {
      xs.length = 0;
      for (let e = 0; e < E.length; e += 4) {
        const az = E[e + 1], bz = E[e + 3];
        if (az > z !== bz > z) xs.push(E[e] + ((z - az) * (E[e + 2] - E[e])) / (bz - az));
      }
      if (xs.length > 2) xs.sort((p, q) => p - q); else if (xs[0] > xs[1]) { const t = xs[0]; xs[0] = xs[1]; xs[1] = t; }
    };
    const stamp = (j: number, a: number, b: number) => {
      const from = Math.max(i0, a), to = Math.min(i1, b);
      if (to <= from) return;
      const r = (j & MASK) * SIDE;
      for (let i = from; i < to; i++) { const k = r + (i & MASK); D[k] = merge(D[k], lo, hi, this.join); }
    };
    const ja = Math.max(j0, Math.floor((s.b.minZ - grow) / c)), jb = Math.min(j1, Math.ceil((s.b.maxZ + grow) / c));
    for (let j = ja; j < jb; j++) {
      const z = (j + 0.5) * c;
      for (let o = grow ? -1 : 0; o <= (grow ? 1 : 0); o++) {
        row(z + o * grow);
        for (let m = 0; m + 1 < xs.length; m += 2) stamp(j, Math.ceil((xs[m] - grow) / c - 0.5), Math.ceil((xs[m + 1] + grow) / c - 0.5));
      }
    }
  }
}
