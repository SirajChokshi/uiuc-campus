import type { Polygon } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';
import { CELL, type Grid } from './grid.ts';

let xs = new Float64Array(64), live = new Int32Array(64), shared = new Int32Array(256);

export class Spans {
  private minX: number; private minZ: number; private maxX: number; private maxZ: number;
  private e: Float64Array;
  runs = shared;
  count = 0;

  constructor(poly: Polygon) {
    const b = boundsOf(poly[0]);
    this.minX = b.minX; this.minZ = b.minZ; this.maxX = b.maxX; this.maxZ = b.maxZ;
    const list: number[][] = [];
    for (const ring of poly) {
      for (let a = 0, c = ring.length - 1; a < ring.length; c = a++) {
        const p = ring[a], q = ring[c];
        if (p[1] !== q[1]) list.push([p[0], p[1], q[0], q[1], Math.min(p[1], q[1])]);
      }
    }
    list.sort((u, v) => u[4] - v[4]);
    this.e = new Float64Array(list.length * 5);
    list.forEach((s, i) => this.e.set(s, i * 5));
  }

  cut(g: Grid): number {
    const n = g.n, x0 = g.x0, z0 = g.z0, E = this.e, edges = E.length / 5;
    this.count = 0;
    const j0 = Math.max(0, Math.ceil((this.minZ - z0) / CELL - 0.5)), j1 = Math.min(n - 1, Math.floor((this.maxZ - z0) / CELL - 0.5));
    if (j0 > j1 || this.maxX < x0 || this.minX > x0 + n * CELL) return 0;
    if (xs.length < edges) { xs = new Float64Array(edges * 2); live = new Int32Array(edges * 2); }
    let out = shared, m = 0, cells = 0, next = 0, open = 0;
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * CELL;
      while (next < edges && E[next * 5 + 4] <= z) live[open++] = next++ * 5;
      let k = 0;
      for (let l = 0; l < open; l++) {
        const o = live[l], pz = E[o + 1], qz = E[o + 3];
        if (pz > z === qz > z) { live[l--] = live[--open]; continue; }
        const px = E[o], x = px + ((E[o + 2] - px) * (z - pz)) / (qz - pz);
        let s = k++;
        while (s > 0 && xs[s - 1] > x) { xs[s] = xs[s - 1]; s--; }
        xs[s] = x;
      }
      if (out.length < m + k) { const more = new Int32Array(Math.max(64, (m + k) * 2)); more.set(out); out = shared = more; }
      for (let e = 0; e + 1 < k; e += 2) {
        const i0 = Math.max(0, Math.ceil((xs[e] - x0) / CELL - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[e + 1] - x0) / CELL - 0.5));
        if (i1 < i0) continue;
        out[m++] = j * n + i0; out[m++] = j * n + i1 + 1;
        cells += i1 - i0 + 1;
      }
    }
    this.runs = out; this.count = m;
    return cells;
  }
}
