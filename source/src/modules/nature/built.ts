import type { Bounds } from '../../core/data.ts';
import { Grid } from './site.ts';
import type { Solid, Solids } from './volumes.ts';

export const CELL = 0.5, LAYER = 0.625;
const N = 32, TILE = N * CELL, LAYERS = 64;

type Arr = ArrayLike<number>;
export interface Tris { pos: Arr; stride?: number; offset?: number; idx?: Arr | null; start?: number; end?: number; m?: Arr | null; skip?: (v: number) => boolean }

interface Tile { bits: Uint32Array; base: number }

const key = (i: number, j: number) => Grid.key(i, j);

export function span(a: number, b: number, w: number) {
  a -= w * 32; b -= w * 32;
  if (b < 0 || a > 31 || a > b) return 0;
  if (a < 0) a = 0;
  if (b > 31) b = 31;
  return ((b === 31 ? 0xffffffff : (1 << (b + 1)) - 1) & (-1 << a)) >>> 0;
}
export const lowest = (a: number, b: number) => (a ? 31 - Math.clz32(a & -a) : b ? 63 - Math.clz32(b & -b) : -1);
export const highest = (a: number, b: number) => (b ? 63 - Math.clz32(b) : a ? 31 - Math.clz32(a) : -1);

export class Patch {
  x0 = 0; z0 = 0; y0 = 0; n = 0;
  bits = new Uint32Array(0);
  list = new Int32Array(0);
  count = 0;
  reset(x: number, z: number, y: number, r: number) {
    const i0 = Math.floor((x - r) / CELL), j0 = Math.floor((z - r) / CELL);
    this.n = Math.ceil((2 * r) / CELL) + 1;
    this.x0 = i0 * CELL; this.z0 = j0 * CELL; this.y0 = Math.floor(y / LAYER) * LAYER; this.count = 0;
    const need = this.n * this.n;
    if (this.list.length < need) { this.bits = new Uint32Array(need * 2); this.list = new Int32Array(need); }
    else this.bits.fill(0, 0, need * 2);
  }
  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  hit(x: number, z: number, lo: number, hi: number) {
    const c = this.cell(x, z);
    if (c < 0) return false;
    const a = this.bits[c * 2], b = this.bits[c * 2 + 1];
    if (!a && !b) return false;
    const l0 = Math.max(0, Math.floor((lo - this.y0) / LAYER)), l1 = Math.min(LAYERS - 1, Math.floor((hi - this.y0) / LAYER));
    return l1 >= l0 && ((a & span(l0, l1, 0)) !== 0 || (b & span(l0, l1, 1)) !== 0);
  }
  nearest(x: number, z: number, r: number, lo: number, hi: number): [number, number, number] {
    const l0 = Math.max(0, Math.floor((lo - this.y0) / LAYER)), l1 = Math.min(LAYERS - 1, Math.floor((hi - this.y0) / LAYER));
    const m0 = span(l0, l1, 0), m1 = span(l0, l1, 1);
    let best = r * r, bx = 0, bz = 0, found = false;
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / CELL)), i1 = Math.min(this.n - 1, Math.floor((x + r - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((z - r - this.z0) / CELL)), j1 = Math.min(this.n - 1, Math.floor((z + r - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = (j * this.n + i) * 2;
      if (!(this.bits[c] & m0) && !(this.bits[c + 1] & m1)) continue;
      const cx = this.x0 + i * CELL, cz = this.z0 + j * CELL;
      const dx = Math.max(cx, Math.min(cx + CELL, x)) - x, dz = Math.max(cz, Math.min(cz + CELL, z)) - z, d = dx * dx + dz * dz;
      if (d < best || (d === 0 && !found)) { best = d; bx = d ? dx : cx + CELL / 2 - x; bz = d ? dz : cz + CELL / 2 - z; found = true; }
    }
    return found ? [Math.sqrt(best), bx, bz] : [Infinity, 0, 0];
  }
}

function columns(s: Solid, i0: number, j0: number, i1: number, j1: number, xs: number[], put: (i: number, j: number) => void) {
  const E = s.edges, ja = Math.max(j0, Math.ceil(s.b.minZ / CELL - 0.5)), jb = Math.min(j1, Math.floor(s.b.maxZ / CELL - 0.5));
  for (let j = ja; j <= jb; j++) {
    const z = (j + 0.5) * CELL;
    xs.length = 0;
    for (let e = 0; e < E.length; e += 4) {
      const az = E[e + 1], bz = E[e + 3];
      if (az > z !== bz > z) xs.push(E[e] + ((z - az) * (E[e + 2] - E[e])) / (bz - az));
    }
    if (xs.length > 2) xs.sort((p, q) => p - q); else if (xs[0] > xs[1]) { const t = xs[0]; xs[0] = xs[1]; xs[1] = t; }
    for (let m = 0; m + 1 < xs.length; m += 2) {
      const a = Math.max(i0, Math.ceil(xs[m] / CELL - 0.5)), b = Math.min(i1, Math.floor(xs[m + 1] / CELL - 0.5));
      for (let i = a; i <= b; i++) put(i, j);
    }
  }
}

export class Built {
  private tiles = new Map<number, Tile>();
  private want = new Map<number, boolean>();
  private drawn = new Set<string>();
  private found: Solid[] = [];
  private xs: number[] = [];
  private last: Tile | undefined;
  private lastKey = NaN;
  private solids: Solids;
  private ground: (x: number, z: number) => number;
  private wanted: (x: number, z: number, half: number) => boolean;

  constructor(solids: Solids, ground: (x: number, z: number) => number, wanted: (x: number, z: number, half: number) => boolean = () => true) {
    this.solids = solids; this.ground = ground; this.wanted = wanted;
  }
  get size() { return this.tiles.size; }
  retire(owners: Iterable<string>) { for (const o of owners) this.drawn.add(o); }

  private tile(i: number, j: number, make: boolean): Tile | undefined {
    const k = key(i, j);
    if (k === this.lastKey && this.last) return this.last;
    let t = this.tiles.get(k);
    if (!t && make) {
      let w = this.want.get(k);
      if (w === undefined) this.want.set(k, (w = this.wanted((i + 0.5) * TILE, (j + 0.5) * TILE, TILE / 2)));
      if (!w) return undefined;
      let g = Infinity;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) g = Math.min(g, this.ground((i + a) * TILE, (j + b) * TILE));
      this.tiles.set(k, (t = { bits: new Uint32Array(N * N * 2), base: Math.floor(g / LAYER) - 4 }));
    }
    if (t) { this.last = t; this.lastKey = k; }
    return t;
  }

  private mark(i: number, j: number, lo: number, hi: number) {
    const t = this.tile(Math.floor(i / N), Math.floor(j / N), true);
    if (!t) return;
    const a = Math.max(0, Math.floor(lo / LAYER) - t.base), b = Math.min(LAYERS - 1, Math.floor(hi / LAYER) - t.base);
    if (b < a) return;
    const c = ((j & (N - 1)) * N + (i & (N - 1))) * 2;
    t.bits[c] |= span(a, b, 0);
    if (b > 31) t.bits[c + 1] |= span(a, b, 1);
  }

  wants(b: Bounds) {
    for (let i = Math.floor(b.minX / TILE); i <= Math.floor(b.maxX / TILE); i++) for (let j = Math.floor(b.minZ / TILE); j <= Math.floor(b.maxZ / TILE); j++) {
      const k = key(i, j);
      let w = this.want.get(k);
      if (w === undefined) this.want.set(k, (w = this.wanted((i + 0.5) * TILE, (j + 0.5) * TILE, TILE / 2)));
      if (w) return true;
    }
    return false;
  }

  add(t: Tris, from = t.start ?? 0, to = t.end ?? (t.idx ? t.idx.length : Math.floor(t.pos.length / (t.stride ?? 3)))) {
    const P = t.pos, S = t.stride ?? 3, O = t.offset ?? 0, I = t.idx, M = t.m, skip = t.skip, v = V;
    for (let n = from; n + 2 < to; n += 3) {
      const a = I ? I[n] : n, b = I ? I[n + 1] : n + 1, c = I ? I[n + 2] : n + 2;
      if (a === b || (skip && skip(a))) continue;
      for (let k = 0; k < 3; k++) {
        const o = (k === 0 ? a : k === 1 ? b : c) * S + O, x = P[o], y = P[o + 1], z = P[o + 2];
        if (M) { v[k * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[k * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[k * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
        else { v[k * 3] = x; v[k * 3 + 1] = y; v[k * 3 + 2] = z; }
      }
      this.tri();
    }
  }

  private tri() {
    const ax = V[0], ay = V[1], az = V[2], bx = V[3], by = V[4], bz = V[5], cx = V[6], cy = V[7], cz = V[8];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    if (!(x1 - x0 < 2000 && z1 - z0 < 2000 && y1 - y0 < 500)) return;
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    if (i1 - i0 <= 1 && j1 - j0 <= 1) {
      if (i0 === i1 && j0 === j1) { this.mark(i0, j0, y0, y1); return; }
      if (x1 - x0 < CELL * 0.6 && z1 - z0 < CELL * 0.6) { this.mark(Math.floor((x0 + x1) / 2 / CELL), Math.floor((z0 + z1) / 2 / CELL), y0, y1); return; }
    }
    if (i1 - i0 > 2 || j1 - j0 > 2) {
      let any = false;
      for (let i = Math.floor(i0 / N); i <= Math.floor(i1 / N) && !any; i++) for (let j = Math.floor(j0 / N); j <= Math.floor(j1 / N) && !any; j++) any = !!this.tile(i, j, true);
      if (!any) return;
    }
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, area = ux * wz - uz * wx;
    if (Math.abs(ny) > 0.35 * Math.hypot(nx, ny, nz) && Math.abs(area) > 1e-6) {
      const gx = -nx / ny, gz = -nz / ny, rise = (Math.abs(gx) + Math.abs(gz)) * CELL * 0.5, s = area > 0 ? 1 : -1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * CELL - ax, pz = (j + 0.5) * CELL - az;
        const e0 = (ux * pz - uz * px) * s, e1 = (px * wz - pz * wx) * s, e2 = ((wx - ux) * (pz - uz) - (wz - uz) * (px - ux)) * s;
        if (e0 < 0 || e1 < 0 || e2 < 0) continue;
        const y = ay + gx * px + gz * pz;
        this.mark(i, j, Math.max(y0, y - rise), Math.min(y1, y + rise));
      }
      if (i1 - i0 > 1 || j1 - j0 > 1) { this.edge(0, 3); this.edge(3, 6); this.edge(6, 0); }
      return;
    }
    let p = 0, q = 3;
    const d01 = (bx - ax) ** 2 + (bz - az) ** 2, d02 = (cx - ax) ** 2 + (cz - az) ** 2, d12 = (cx - bx) ** 2 + (cz - bz) ** 2;
    if (d02 >= d01 && d02 >= d12) q = 6; else if (d12 > d01) { p = 3; q = 6; }
    const r = 9 - p - q, len = Math.sqrt(Math.max(d01, d02, d12));
    if (len < 1e-4) { this.mark(i0, j0, y0, y1); return; }
    const ox = V[p], oz = V[p + 2], dx = (V[q] - ox) / len, dz = (V[q + 2] - oz) / len, mid = (V[r] - ox) * dx + (V[r + 2] - oz) * dz;
    const steps = Math.max(1, Math.ceil(len / (CELL * 0.5))), h = len / steps;
    for (let k = 0; k < steps; k++) {
      const s0 = k * h, s1 = s0 + h, sm = s0 + h / 2;
      const ya = V[p + 1] + ((V[q + 1] - V[p + 1]) * s0) / len, yb = V[p + 1] + ((V[q + 1] - V[p + 1]) * s1) / len;
      const yc = s0 < mid ? V[p + 1] + ((V[r + 1] - V[p + 1]) * s0) / mid : V[r + 1] + ((V[q + 1] - V[r + 1]) * (s0 - mid)) / (len - mid || 1);
      const yd = s1 < mid ? V[p + 1] + ((V[r + 1] - V[p + 1]) * s1) / mid : V[r + 1] + ((V[q + 1] - V[r + 1]) * (s1 - mid)) / (len - mid || 1);
      let lo = Math.min(ya, yb, yc, yd), hi = Math.max(ya, yb, yc, yd);
      if (mid > s0 && mid < s1) { lo = Math.min(lo, V[r + 1]); hi = Math.max(hi, V[r + 1]); }
      this.mark(Math.floor((ox + dx * sm) / CELL), Math.floor((oz + dz * sm) / CELL), lo, hi);
    }
  }

  private edge(p: number, q: number) {
    const dx = V[q] - V[p], dy = V[q + 1] - V[p + 1], dz = V[q + 2] - V[p + 2], n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / CELL);
    const mx = (V[0] + V[3] + V[6]) / 3, mz = (V[2] + V[5] + V[8]) / 3;
    for (let k = 0; k <= n; k++) {
      const f = n ? k / n : 0;
      let x = V[p] + dx * f, z = V[p + 2] + dz * f;
      const ex = mx - x, ez = mz - z, e = Math.hypot(ex, ez), pullIn = e > 1e-3 ? Math.min(e, 0.2) / e : 0;
      x += ex * pullIn; z += ez * pullIn;
      const y = V[p + 1] + dy * f;
      this.mark(Math.floor(x / CELL), Math.floor(z / CELL), y, y);
    }
  }

  any(x: number, z: number, r: number) {
    this.found.length = 0;
    if (this.solids.within(x - r, z - r, x + r, z + r, this.found).length) return true;
    if (!this.tiles.size) return false;
    for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) if (this.tiles.has(key(i, j))) return true;
    return false;
  }

  patch(out: Patch, x: number, y: number, z: number, r: number) {
    out.reset(x, z, y, r);
    const n = out.n, B = out.bits, i0 = Math.round(out.x0 / CELL), j0 = Math.round(out.z0 / CELL), base = Math.round(out.y0 / LAYER);
    if (this.tiles.size) for (let ti = Math.floor(i0 / N); ti <= Math.floor((i0 + n - 1) / N); ti++) for (let tj = Math.floor(j0 / N); tj <= Math.floor((j0 + n - 1) / N); tj++) {
      const t = this.tiles.get(key(ti, tj));
      if (!t) continue;
      const sh = base - t.base, T = t.bits;
      const a0 = Math.max(i0, ti * N), a1 = Math.min(i0 + n, ti * N + N), b0 = Math.max(j0, tj * N), b1 = Math.min(j0 + n, tj * N + N);
      for (let j = b0; j < b1; j++) for (let i = a0; i < a1; i++) {
        const s = ((j & (N - 1)) * N + (i & (N - 1))) * 2, lo = T[s], hi = T[s + 1];
        if (!lo && !hi) continue;
        const d = ((j - j0) * n + i - i0) * 2;
        let l: number, h: number;
        if (sh === 0) { l = lo; h = hi; }
        else if (sh > 0 && sh < 32) { l = (lo >>> sh) | (hi << (32 - sh)); h = hi >>> sh; }
        else if (sh >= 32) { l = sh < 64 ? hi >>> (sh - 32) : 0; h = 0; }
        else if (sh > -32) { l = lo << -sh; h = (hi << -sh) | (lo >>> (32 + sh)); }
        else { l = 0; h = sh > -64 ? lo << (-sh - 32) : 0; }
        if (hi & 0x80000000 && sh > 0) { const top = 63 - sh; if (top < 63) { l = (l | span(Math.max(0, top), 63, 0)) >>> 0; h = (h | span(Math.max(0, top), 63, 1)) >>> 0; } }
        B[d] = l; B[d + 1] = h;
      }
    }
    const fill = (set: Solids) => {
      this.found.length = 0;
      for (const s of set.within(out.x0, out.z0, out.x0 + n * CELL, out.z0 + n * CELL, this.found)) {
        const l0 = s.lo === -Infinity ? 0 : Math.max(0, Math.floor((s.lo - out.y0) / LAYER)), l1 = Math.min(LAYERS - 1, Math.floor((s.hi - out.y0 - 0.05) / LAYER));
        if (l1 < l0) continue;
        if (s.owner !== undefined && this.drawn.has(s.owner)) {
          columns(s, i0, j0, i0 + n - 1, j0 + n - 1, this.xs, (i, j) => {
            const d = ((j - j0) * n + i - i0) * 2, top = highest(B[d], B[d + 1]);
            if (top < l0 + 3) return;
            B[d] |= span(l0, top, 0); B[d + 1] |= span(l0, top, 1);
          });
          continue;
        }
        const m0 = span(l0, l1, 0), m1 = span(l0, l1, 1);
        columns(s, i0, j0, i0 + n - 1, j0 + n - 1, this.xs, (i, j) => { const d = ((j - j0) * n + i - i0) * 2; B[d] |= m0; B[d + 1] |= m1; });
      }
    };
    fill(this.solids);
    for (let c = 0; c < n * n; c++) if (B[c * 2] || B[c * 2 + 1]) out.list[out.count++] = c;
    return out;
  }
}

const V = new Float64Array(9);
