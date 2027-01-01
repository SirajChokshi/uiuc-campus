import type { Polygon } from '../../../core/data.ts';
import type { Steps } from '../hero-pace.ts';

export const BAND = 1.5;
const CELL = 0.2, MOST = 640;
const SLAB = 2.5;
const GAP = 1.2;

const AIRY = /\b(porch|portico|stoop|patio|courtyard|terrace|open[- ]air|outdoors?|garden|yard|balcony|roof ?top|roof deck|sun deck|pool deck|plaza)\b/i;
const INDOORS = /entrance|caf[eé]|lobby|vestibule|hall|corridor|gallery|room|office|shop|store|lounge/i;
export const airy = (kind = '') => AIRY.test(kind) && !INDOORS.test(kind);

export interface Storey {
  lo: number; hi: number;
  rooms: { polygon: Polygon; lo: number; hi: number; open?: boolean }[];
}

export class Floor {
  readonly lo: number; readonly hi: number;
  readonly x0: number; readonly z0: number; readonly nx: number; readonly nz: number; readonly cell: number;
  readonly d: Float32Array;
  readonly from: Int32Array;
  readonly low: Float32Array; readonly high: Float32Array;
  readonly top: number; readonly bottom: number;

  constructor(S: Storey) {
    const rooms = S.rooms.filter((r) => r.polygon?.[0]?.length > 2 && !r.open);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = S.hi, bottom = S.lo;
    const grow = (p: Polygon) => { for (const [x, z] of p[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } };
    for (const r of rooms) { grow(r.polygon); top = Math.max(top, r.hi); bottom = Math.min(bottom, r.lo); }
    if (!(x1 >= x0)) x0 = z0 = x1 = z1 = 0;
    this.lo = S.lo; this.hi = S.hi; this.top = top; this.bottom = bottom;
    const cell = (this.cell = Math.max(CELL, Math.max(x1 - x0, z1 - z0) / MOST)), pad = BAND + 2 * cell;
    this.x0 = x0 - pad; this.z0 = z0 - pad;
    const nx = (this.nx = Math.ceil((x1 - x0 + 2 * pad) / cell)), nz = (this.nz = Math.ceil((z1 - z0 + 2 * pad) / cell)), n = nx * nz;
    this.low = new Float32Array(n).fill(Infinity); this.high = new Float32Array(n).fill(-Infinity);
    this.d = new Float32Array(n).fill(Infinity); this.from = new Int32Array(n).fill(-1);
    const take = (k: number, lo: number, hi: number) => { if (lo < this.low[k]) this.low[k] = lo; if (hi > this.high[k]) this.high[k] = hi; this.d[k] = 0; this.from[k] = k; };
    for (const r of rooms) this.fill(r.polygon, (k) => take(k, r.lo, r.hi));
    this.close(take);
  }

  private close(take: (k: number, lo: number, hi: number) => void) {
    const { nx, nz, d, low, high } = this, most = Math.round(GAP / this.cell), add: number[] = [];
    for (const [len, lines, step, across] of [[nx, nz, 1, nx], [nz, nx, nx, 1]]) for (let q = 0; q < lines; q++) {
      let last = -1;
      for (let i = 0; i < len; i++) {
        const k = q * across + i * step;
        if (d[k] !== 0) continue;
        if (last >= 0 && i - last > 1 && i - last - 1 <= most) { const a = q * across + last * step; for (let m = a + step; m < k; m += step) add.push(m, Math.min(low[a], low[k]), Math.max(high[a], high[k])); }
        last = i;
      }
    }
    for (let i = 0; i < add.length; i += 3) take(add[i], add[i + 1], add[i + 2]);
  }

  private fill(p: Polygon, f: (k: number) => void) {
    const { x0, z0, nx, nz, cell } = this, rows = new Map<number, number[]>();
    for (const r of p) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const P = r[a], Q = r[b];
      if (P[1] === Q[1]) continue;
      const lo = Math.max(0, Math.ceil((Math.min(P[1], Q[1]) - z0) / cell - 0.5)), hi = Math.min(nz - 1, Math.floor((Math.max(P[1], Q[1]) - z0) / cell - 0.5));
      for (let j = lo; j <= hi; j++) {
        const z = z0 + (j + 0.5) * cell;
        if ((P[1] > z) === (Q[1] > z)) continue;
        const x = P[0] + ((Q[0] - P[0]) * (z - P[1])) / (Q[1] - P[1]), l = rows.get(j);
        if (l) l.push(x); else rows.set(j, [x]);
      }
    }
    for (const [j, xs] of rows) {
      xs.sort((m, n) => m - n);
      for (let e = 0; e + 1 < xs.length; e += 2) for (let i = Math.max(0, Math.ceil((xs[e] - x0) / cell - 0.5)); i < nx && x0 + (i + 0.5) * cell <= xs[e + 1]; i++) f(j * nx + i);
    }
  }

  *spread(): Steps {
    const { nx, nz, d, from, cell } = this;
    const pass = (k: number, i: number, j: number, m: number) => {
      const s = from[m];
      if (s < 0 || s === from[k]) return;
      const si = s % nx, sj = (s - si) / nx, v = Math.hypot(si - i, sj - j) * cell;
      if (v < d[k] && v <= BAND + cell) { d[k] = v; from[k] = s; }
    };
    for (let j = 1; j < nz - 1; j++) { if (j % 64 === 0) yield; for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (d[k] === 0) continue;
      pass(k, i, j, k - 1); pass(k, i, j, k - nx); pass(k, i, j, k - nx - 1); pass(k, i, j, k - nx + 1);
    } }
    for (let j = nz - 2; j > 0; j--) { if (j % 64 === 0) yield; for (let i = nx - 2; i > 0; i--) {
      const k = j * nx + i;
      if (d[k] === 0) continue;
      pass(k, i, j, k + 1); pass(k, i, j, k + nx); pass(k, i, j, k + nx - 1); pass(k, i, j, k + nx + 1);
    } }
  }

  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  holds(x: number, y: number, z: number, under = 0, over = 0) {
    const k = this.at(x, z);
    return k >= 0 && this.d[k] === 0 && y >= this.low[k] - under && y <= this.high[k] + over;
  }

  near(k: number) { return this.from[k]; }
  cx(k: number) { return this.x0 + ((k % this.nx) + 0.5) * this.cell; }
  cz(k: number) { return this.z0 + (Math.floor(k / this.nx) + 0.5) * this.cell; }
}

export interface Near {   d: number;   ox: number; oz: number }

export interface Pane { x: number; y: number; z: number; nx: number; nz: number; hw: number; hh: number }

export class Plan {
  readonly floors: Floor[] = [];
  panes: Pane[] = [];
  x0 = Infinity; z0 = Infinity; x1 = -Infinity; z1 = -Infinity;

  static *make(storeys: readonly Storey[]): Steps<Plan> {
    const P = new Plan(), list = [...storeys].sort((a, b) => a.lo - b.lo);
    for (let i = 0; i < list.length; i++) {
      const S = list[i], up = list.slice(i + 1).find((q) => q.lo > S.lo + 1);
      const hi = up && up.lo > S.hi && up.lo - S.hi <= SLAB ? up.lo : S.hi;
      const F = new Floor({ ...S, hi, rooms: S.rooms.map((r) => ({ ...r, lo: Math.min(r.lo, S.lo), hi: Math.max(r.hi, hi) })) });
      yield;
      yield* F.spread();
      P.add(F);
    }
    return P;
  }

  add(F: Floor) {
    this.floors.push(F);
    this.x0 = Math.min(this.x0, F.x0); this.z0 = Math.min(this.z0, F.z0);
    this.x1 = Math.max(this.x1, F.x0 + F.nx * F.cell); this.z1 = Math.max(this.z1, F.z0 + F.nz * F.cell);
  }

  holds(x: number, y: number, z: number, under = 0, over = 0) {
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return false;
    for (const F of this.floors) if (y >= F.bottom - under && y <= F.top + over && F.holds(x, y, z, under, over)) return true;
    return false;
  }

  deep(x: number, y: number, z: number, r: number) {
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return false;
    for (const F of this.floors) {
      if (y < F.bottom + 0.1 || y > F.top - 0.1 || !F.holds(x, y, z, -0.1, -0.1)) continue;
      if (F.holds(x + r, y, z) && F.holds(x - r, y, z) && F.holds(x, y, z + r) && F.holds(x, y, z - r)) return true;
    }
    return false;
  }

  near(x: number, y: number, z: number, out: Near, under = 0.3, over = 0.3) {
    out.d = Infinity;
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return false;
    for (const F of this.floors) {
      if (y < F.bottom - under || y > F.top + over) continue;
      const k = F.at(x, z);
      if (k < 0 || F.d[k] >= out.d) continue;
      const s = F.from[k];
      if (y < F.low[s] - under || y > F.high[s] + over) continue;
      out.d = F.d[k];
      if (s === k) { out.ox = out.oz = 0; continue; }
      const dx = x - F.cx(s), dz = z - F.cz(s), l = Math.hypot(dx, dz) || 1;
      out.ox = dx / l; out.oz = dz / l;
    }
    return out.d <= BAND;
  }
}
