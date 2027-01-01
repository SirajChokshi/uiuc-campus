import type { Grid } from './util.ts';

interface Band { reach: number; ids: Int32Array; col: Int32Array; row: Int32Array; at: Float64Array }

const EDGES = [150, 300, 450, 700, 1100];

export class ReachGrid<T extends { x: number; z: number }> {
  private items: T[] = [];
  private bands: Band[] = [];
  private found = new Int32Array(0);
  private size: number;

  constructor(grid: Grid<T>, reach: (t: T) => number) {
    this.size = grid.size;
    const lists: { id: number; i: number; j: number; r: number }[][] = Array.from({ length: EDGES.length + 1 }, () => []);
    for (const key of [...grid.cells.keys()].sort((a, b) => a - b)) {
      const i = Math.floor(key / 16384) - 8192, j = (key % 16384) - 8192;
      for (const t of grid.cells.get(key)!) {
        const r = reach(t);
        let b = 0;
        while (b < EDGES.length && !(r <= EDGES[b])) b++;
        lists[b].push({ id: this.items.length, i, j, r });
        this.items.push(t);
      }
    }
    this.found = new Int32Array(this.items.length);
    for (const l of lists) {
      if (!l.length) continue;
      const B: Band = { reach: 0, ids: new Int32Array(l.length), col: new Int32Array(l.length), row: new Int32Array(l.length), at: new Float64Array(l.length * 3) };
      l.forEach((e, k) => {
        const t = this.items[e.id];
        B.reach = Math.max(B.reach, e.r); B.ids[k] = e.id; B.col[k] = e.i; B.row[k] = e.j;
        B.at[k * 3] = t.x; B.at[k * 3 + 1] = t.z; B.at[k * 3 + 2] = (e.r + 0.01) ** 2;
      });
      this.bands.push(B);
    }
  }

  each(x: number, z: number, limit: number, f: (t: T) => void) {
    const s = this.size, F = this.found;
    let n = 0;
    for (const B of this.bands) {
      const R = Math.min(limit, B.reach), i0 = Math.floor((x - R) / s), i1 = Math.floor((x + R) / s), j0 = Math.floor((z - R) / s), j1 = Math.floor((z + R) / s);
      const C = B.col, W = B.row, A = B.at;
      let lo = 0, hi = C.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < i0) lo = m + 1; else hi = m; }
      for (let k = lo; k < C.length && C[k] <= i1; k++) {
        if (W[k] < j0 || W[k] > j1) continue;
        const dx = A[k * 3] - x, dz = A[k * 3 + 1] - z;
        if (!(dx * dx + dz * dz > A[k * 3 + 2])) F[n++] = B.ids[k];
      }
    }
    if (this.bands.length > 1) F.subarray(0, n).sort();
    for (let k = 0; k < n; k++) f(this.items[F[k]]);
  }
}
