import type { NetHit, WEdge } from '../network.ts';
import { Grid, cellKey, segT } from '../util.ts';
import { Boxes, type Cells } from './cells.ts';

const SIZE = 24;

export class EdgeIndex {
  private edges: WEdge[];
  private cells: Cells;
  private edgeOf: Int32Array;
  private segOf: Int32Array;
  private late: Grid<{ e: WEdge; i: number }> | null = null;
  private seen: Uint32Array;
  private stamp = 0;

  constructor(edges: WEdge[]) {
    this.edges = edges.slice();
    let n = 0;
    for (const e of edges) n += e.line.n - 1;
    this.edgeOf = new Int32Array(n); this.segOf = new Int32Array(n);
    const boxes = new Boxes(n);
    for (let q = 0; q < edges.length; q++) {
      const { p, n: m } = edges[q].line;
      for (let i = 0; i < m - 1; i++) {
        const k = boxes.seg(p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3]);
        this.edgeOf[k] = q; this.segOf[k] = i;
      }
    }
    this.cells = boxes.cells(SIZE);
    this.seen = new Uint32Array(edges.length);
  }

  add(e: WEdge) {
    const late = (this.late ??= new Grid(SIZE)), p = e.line.p;
    for (let i = 0; i < e.line.n - 1; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3];
      late.insert({ e, i }, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    }
  }

  near(x: number, z: number, r: number): WEdge[] {
    const out: WEdge[] = [], c = this.cells, seen = this.seen, late = this.late;
    let more: Set<WEdge> | null = null;
    if (++this.stamp === 0xffffffff) { seen.fill(0); this.stamp = 1; }
    const stamp = this.stamp;
    for (let i = Math.floor((x - r) / SIZE); i <= Math.floor((x + r) / SIZE); i++)
      for (let j = Math.floor((z - r) / SIZE); j <= Math.floor((z + r) / SIZE); j++) {
        const s = c.slot(i, j);
        if (s >= 0) for (let t = c.start[s], e = c.start[s + 1]; t < e; t++) {
          const q = this.edgeOf[c.items[t]];
          if (seen[q] !== stamp) { seen[q] = stamp; out.push(this.edges[q]); }
        }
        const l = late?.cells.get(cellKey(i, j));
        if (l) for (const g of l) if (!(more ??= new Set()).has(g.e)) { more.add(g.e); out.push(g.e); }
      }
    return out;
  }

  nearest(x: number, z: number, r: number, filter?: (e: WEdge) => boolean): NetHit | null {
    const c = this.cells, late = this.late;
    let bd = r, best: WEdge | null = null, bk = 0, bt = 0, bx0 = 0, bz0 = 0;
    for (let i = Math.floor((x - r) / SIZE); i <= Math.floor((x + r) / SIZE); i++)
      for (let j = Math.floor((z - r) / SIZE); j <= Math.floor((z + r) / SIZE); j++) {
        const s = c.slot(i, j);
        if (s >= 0) for (let u = c.start[s], end = c.start[s + 1]; u < end; u++) {
          const it = c.items[u], e = this.edges[this.edgeOf[it]];
          if (filter && !filter(e)) continue;
          const k = this.segOf[it], p = e.line.p, ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3];
          const t = segT(x, z, ax, az, bx, bz), px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
          if (Math.abs(px - x) > bd + 1e-6 || Math.abs(pz - z) > bd + 1e-6) continue;
          const d = Math.hypot(px - x, pz - z);
          if (d < bd) { bd = d; best = e; bk = k; bt = t; bx0 = px; bz0 = pz; }
        }
        const l = late?.cells.get(cellKey(i, j));
        if (l) for (const { e, i: k } of l) {
          if (filter && !filter(e)) continue;
          const p = e.line.p, ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3];
          const t = segT(x, z, ax, az, bx, bz), px = ax + (bx - ax) * t, pz = az + (bz - az) * t, d = Math.hypot(px - x, pz - z);
          if (d < bd) { bd = d; best = e; bk = k; bt = t; bx0 = px; bz0 = pz; }
        }
      }
    if (!best) return null;
    const cc = best.line.c;
    return { edge: best, s: cc[bk] + bt * (cc[bk + 1] - cc[bk]), x: bx0, z: bz0, dist: bd };
  }
}
