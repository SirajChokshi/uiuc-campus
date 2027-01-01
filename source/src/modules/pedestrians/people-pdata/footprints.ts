import type { Building, Polygon } from '../../../core/data.ts';
import type { Block } from '../obstacles.ts';
import { Grid, cellKey, crosses, segT } from '../util.ts';
import { Boxes, type Cells } from './cells.ts';

const SIZE = 8, R = 0.05, M = R + 1.5;

export class FootprintList {
  readonly b: Building[] = [];
  readonly poly: Polygon[] = [];
  add(b: Building, poly: Polygon) { this.b.push(b); this.poly.push(poly); }
}

export class Footprints {
  readonly b: Building[];
  readonly box: Float64Array;
  readonly g: Float64Array;
  private first: Int32Array;
  private owner: Int32Array;
  readonly near: Cells;
  private edges: Cells;
  private bands: Map<number, { k: number; e: Float64Array[] }> | null = null;

  private filed: Int32Array;
  private up: Uint8Array;
  private count = 0;
  private added = new Grid<Block>(SIZE);
  private stamps = new Map<number, number[]>();
  private lists = new Map<number, Block[]>();
  private made = new Map<number, Block>();
  private lastI = NaN; private lastJ = NaN;
  private from = 0; private to = 0;
  here: Block[] | undefined;
  private known: Block[] | undefined;

  constructor(list: FootprintList) {
    const n = list.b.length;
    this.b = list.b.slice();
    this.box = new Float64Array(n * 4); this.first = new Int32Array(n + 1); this.filed = new Int32Array(n).fill(-1);
    let total = 0;
    for (const poly of list.poly) for (const ring of poly) total += ring.length;
    const g = (this.g = new Float64Array(total * 4));
    this.owner = new Int32Array(total); this.up = new Uint8Array(total);
    const outer = new Boxes(n), inner = new Boxes(total);
    let e = 0;
    for (let s = 0; s < n; s++) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      this.first[s] = e;
      for (const ring of list.poly[s]) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j], c = ring[i], x = c[0], z = c[1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
        g[e * 4] = a[0]; g[e * 4 + 1] = a[1]; g[e * 4 + 2] = x; g[e * 4 + 3] = z;
        this.owner[e++] = s;
        inner.seg(a[0], a[1], x, z, M);
      }
      const box = this.box;
      box[s * 4] = x0; box[s * 4 + 1] = z0; box[s * 4 + 2] = x1; box[s * 4 + 3] = z1;
      outer.add(x0 - 2, z0 - 2, x1 + 2, z1 + 2);
      const m = e - this.first[s];
      const nb = m < 24 ? 1 : Math.min(64, Math.ceil(m / 8), Math.max(1, Math.ceil((z1 - z0) / 2)));
      if (nb > 1) {
        const k = nb / (z1 - z0 + 1e-6), rows: number[][] = Array.from({ length: nb }, () => []);
        const band = (z: number) => Math.min(nb - 1, Math.max(0, Math.floor((z - z0) * k)));
        for (let q = this.first[s] * 4; q < e * 4; q += 4) {
          if (g[q + 1] === g[q + 3]) continue;
          for (let r = band(Math.min(g[q + 1], g[q + 3])), hi = band(Math.max(g[q + 1], g[q + 3])); r <= hi; r++) rows[r].push(g[q], g[q + 1], g[q + 2], g[q + 3]);
        }
        (this.bands ??= new Map()).set(s, { k, e: rows.map((r) => Float64Array.from(r)) });
      }
    }
    this.first[n] = e;
    this.near = outer.cells(32);
    this.edges = inner.cells(SIZE);
  }

  has(s: number, x: number, z: number) {
    const b = this.box, o = s * 4;
    if (x < b[o] || x > b[o + 2] || z < b[o + 1] || z > b[o + 3]) return false;
    let e = this.g, i = this.first[s] * 4, end = this.first[s + 1] * 4;
    if (end - i >= 96 && this.bands) {
      const d = this.bands.get(s);
      if (d) { e = d.e[Math.min(d.e.length - 1, Math.max(0, Math.floor((z - b[o + 1]) * d.k)))]; i = 0; end = e.length; }
    }
    let inside = false;
    for (; i < end; i += 4) {
      const az = e[i + 1], bz = e[i + 3];
      if ((az > z) !== (bz > z) && x < ((e[i + 2] - e[i]) * (z - az)) / (bz - az) + e[i]) inside = !inside;
    }
    return inside;
  }

  overlaps(x0: number, z0: number, x1: number, z1: number) {
    const c = this.near, s = c.size, b = this.box, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++)
      for (let j = Math.floor(z0 / s); j <= j1; j++) {
        const q = c.slot(i, j);
        if (q < 0) continue;
        for (let r = c.start[q], e = c.start[q + 1]; r < e; r++) {
          const o = c.items[r] * 4;
          if (b[o] <= x1 && b[o + 2] >= x0 && b[o + 1] <= z1 && b[o + 3] >= z0) return true;
        }
      }
    return false;
  }

  file(x: number, z: number) {
    const c = this.near, q = c.at(x, z);
    if (q < 0) return;
    for (let r = c.start[q]; r < c.start[q + 1]; r++) {
      const s = c.items[r];
      if (this.filed[s] >= 0) continue;
      this.filed[s] = this.count++;
      this.up.fill(1, this.first[s], this.first[s + 1]);
      if (this.lists.size) for (let e = this.first[s]; e < this.first[s + 1]; e++) {
        const g = this.g, k = e * 4;
        this.each(Math.min(g[k], g[k + 2]) - M, Math.min(g[k + 1], g[k + 3]) - M, Math.max(g[k], g[k + 2]) + M, Math.max(g[k + 1], g[k + 3]) + M, (l) => l.push(this.block(e)));
      }
    }
  }

  private each(x0: number, z0: number, x1: number, z1: number, f: (l: Block[]) => void) {
    for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++)
      for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) { const l = this.lists.get(cellKey(i, j)); if (l) f(l); }
  }

  add(b: Block, x0: number, z0: number, x1: number, z1: number) {
    if (this.count) for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++)
      for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) {
        const key = cellKey(i, j), at = this.added.cells.get(key)?.length ?? 0, st = this.stamps.get(key);
        if (!st) this.stamps.set(key, [at, this.count]);
        else if (st[st.length - 1] !== this.count) st.push(at, this.count);
      }
    this.added.insert(b, x0, z0, x1, z1);
    if (this.lists.size) this.each(x0, z0, x1, z1, (l) => l.push(b));
    this.lastI = NaN;
  }

  private block(e: number): Block {
    let b = this.made.get(e);
    if (!b) {
      const g = this.g, k = e * 4;
      b = { ax: g[k], az: g[k + 1], bx: g[k + 2], bz: g[k + 3], r: R, wall: true, owner: this.b[this.owner[e]].id, mapped: true };
      this.made.set(e, b);
    }
    return b;
  }

  seek(x: number, z: number) {
    const i = Math.floor(x / SIZE), j = Math.floor(z / SIZE);
    if (i === this.lastI && j === this.lastJ) return;
    this.lastI = i; this.lastJ = j;
    const c = this.edges, q = c.slot(i, j), key = cellKey(i, j);
    if (q < 0) this.from = this.to = 0; else { this.from = c.start[q]; this.to = c.start[q + 1]; }
    this.here = this.added.cells.get(key);
    this.known = undefined;
  }

  any() {
    if (this.here) return true;
    for (let r = this.from; r < this.to; r++) if (this.filed[this.owner[this.edges.items[r]]] >= 0) return true;
    return false;
  }

  hits(x: number, z: number, r: number, ignore: string | undefined) {
    const g = this.g, m = r + R, items = this.edges.items;
    for (let t0 = this.from; t0 < this.to; t0++) {
      const e = items[t0], k = e * 4, ax = g[k], bx = g[k + 2];
      if (ax < bx ? x < ax - m || x > bx + m : x < bx - m || x > ax + m) continue;
      const az = g[k + 1], bz = g[k + 3];
      if (az < bz ? z < az - m || z > bz + m : z < bz - m || z > az + m) continue;
      if (!this.up[e] || (ignore !== undefined && this.b[this.owner[e]].id === ignore)) continue;
      const t = segT(x, z, ax, az, bx, bz), dx = ax + (bx - ax) * t - x, dz = az + (bz - az) * t - z;
      if (dx * dx + dz * dz < m * m) return true;
    }
    return false;
  }

  crosses(ax: number, az: number, bx: number, bz: number, ignore: string | undefined) {
    const g = this.g, items = this.edges.items;
    for (let t0 = this.from; t0 < this.to; t0++) {
      const e = items[t0];
      if (!this.up[e]) continue;
      const k = e * 4;
      if (crosses(ax, az, bx, bz, g[k], g[k + 1], g[k + 2], g[k + 3]) && (ignore === undefined || this.b[this.owner[e]].id !== ignore)) return true;
    }
    return false;
  }

  list(x: number, z: number): Block[] | undefined {
    this.seek(x, z);
    if (this.known) return this.known;
    const key = cellKey(this.lastI, this.lastJ);
    let l = this.lists.get(key);
    if (!l) {
      const walls: number[] = [];
      for (let r = this.from; r < this.to; r++) { const e = this.edges.items[r]; if (this.up[e]) walls.push(e); }
      const add = this.here;
      if (!add && !walls.length) return undefined;
      const f = this.filed, o = this.owner, out: Block[] = [];
      walls.sort((u, v) => f[o[u]] - f[o[v]] || u - v);
      let w = 0;
      if (add) {
        const st = this.stamps.get(key);
        for (let a = 0, r = 0, before = 0; a < add.length; a++) {
          while (st && r < st.length && st[r] <= a) { before = st[r + 1]; r += 2; }
          while (w < walls.length && f[o[walls[w]]] < before) out.push(this.block(walls[w++]));
          out.push(add[a]);
        }
      }
      while (w < walls.length) out.push(this.block(walls[w++]));
      this.lists.set(key, (l = out.slice()));
    }
    return (this.known = l);
  }

  visit(x0: number, z0: number, x1: number, z1: number, f: (b: Block) => void) {
    for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++)
      for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) {
        const l = this.list(i * SIZE, j * SIZE);
        if (l) for (let k = 0; k < l.length; k++) f(l[k]);
      }
  }

  remove(w: Block) {
    const x0 = Math.min(w.ax, w.bx) - 2, z0 = Math.min(w.az, w.bz) - 2, x1 = Math.max(w.ax, w.bx) + 2, z1 = Math.max(w.az, w.bz) + 2;
    const c = this.edges, q = c.at(w.ax, w.az);
    let edge = -1;
    if (q >= 0) for (let r = c.start[q]; r < c.start[q + 1]; r++) if (this.made.get(c.items[r]) === w) { edge = c.items[r]; break; }
    this.visit(x0, z0, x1, z1, () => {});
    if (edge >= 0) { this.up[edge] = 0; this.made.delete(edge); }
    else for (let i = Math.floor(x0 / SIZE); i <= Math.floor(x1 / SIZE); i++)
      for (let j = Math.floor(z0 / SIZE); j <= Math.floor(z1 / SIZE); j++) {
        const key = cellKey(i, j), a = this.added.cells.get(key), k = a ? a.indexOf(w) : -1;
        if (k < 0) continue;
        a!.splice(k, 1);
        const st = this.stamps.get(key);
        if (st) for (let r = 0; r < st.length; r += 2) if (st[r] > k) st[r]--;
      }
    this.each(x0, z0, x1, z1, (l) => { const k = l.indexOf(w); if (k >= 0) l.splice(k, 1); });
    this.lastI = NaN;
  }
}

export function coversHalf(whole: Polygon, parts: readonly Polygon[]) {
  const w = new Outline(whole), bits = parts.map((p) => new Outline(p));
  const xs = new Float64Array(14), zs = new Float64Array(14), rows = new Int32Array(14);
  for (let i = 0; i < 14; i++) { xs[i] = w.x0 + ((i + 0.5) / 14) * (w.x1 - w.x0); zs[i] = w.z0 + ((i + 0.5) / 14) * (w.z1 - w.z0); }
  let tot = 0, cov = 0;
  for (let j = 0; j < 14; j++) { const m = (rows[j] = w.row(xs, zs[j], 0x3fff)); for (let b = m; b; b &= b - 1) tot++; }
  if (!tot) return false;
  let left = tot;
  for (let j = 0; j < 14; j++) {
    let m = rows[j];
    if (!m) continue;
    for (let b = m; b; b &= b - 1) left--;
    for (let k = 0; k < bits.length && m; k++) {
      const hit = bits[k].row(xs, zs[j], m);
      for (let b = hit; b; b &= b - 1) cov++;
      m &= ~hit;
    }
    if (!(cov / tot < 0.5)) return true;
    if ((cov + left) / tot < 0.5) return false;
  }
  return false;
}

class Outline {
  x0 = Infinity; z0 = Infinity; x1 = -Infinity; z1 = -Infinity;
  private e: Float64Array; private n = 0;
  constructor(poly: Polygon) {
    let n = 0;
    for (const ring of poly) n += ring.length;
    const e = (this.e = new Float64Array(n * 4));
    let k = 0;
    for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i], x = b[0], z = b[1];
      if (x < this.x0) this.x0 = x; if (x > this.x1) this.x1 = x; if (z < this.z0) this.z0 = z; if (z > this.z1) this.z1 = z;
      if (a[1] === z) continue;
      e[k] = a[0]; e[k + 1] = a[1]; e[k + 2] = x; e[k + 3] = z; k += 4;
    }
    this.n = k;
  }
  row(xs: Float64Array, z: number, m: number) {
    if (z < this.z0 || z > this.z1) return 0;
    const e = this.e;
    let inside = 0;
    for (let i = 0; i < this.n; i += 4) {
      const az = e[i + 1], bz = e[i + 3];
      if ((az > z) === (bz > z)) continue;
      const c = ((e[i + 2] - e[i]) * (z - az)) / (bz - az) + e[i];
      for (let k = 0; k < 14; k++) if (m & (1 << k) && xs[k] < c) inside ^= 1 << k;
    }
    if (inside) for (let k = 0; k < 14; k++) if (xs[k] < this.x0 || xs[k] > this.x1) inside &= ~(1 << k);
    return inside;
  }
}
