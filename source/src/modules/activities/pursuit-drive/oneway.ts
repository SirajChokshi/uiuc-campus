import type { XZ } from '../../../core/data.ts';
import type { RoadGraph } from '../graph.ts';
import { Grid } from './grid.ts';

const ORDER = 40;
const CELL = 60;

export interface Spot { seg: number; from: number; to: number; len: number; along: number; off: number }

export class OneWays {
  private xz: Float64Array;
  private from: Int32Array; private to: Int32Array; private len: Float64Array; private one: Uint8Array;
  private grid: Grid;

  constructor(g: RoadGraph, on: number) {
    const nodes = g.nodes, first = g.nearest([0, 0]), comp = first >= 0 ? nodes[first].comp : NaN;
    const F: number[] = [], T: number[] = [], L: number[] = [], O: boolean[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.comp !== comp) continue;
      for (const e of n.edges) {
        const one = !nodes[e.to].edges.some((b) => b.to === i);
        if (!one && e.to < i) continue;
        F.push(i); T.push(e.to); L.push(e.len); O.push(one);
      }
    }
    const reach = 2 * on + 1;
    const box = (k: number, pad: number, out: number[]) => {
      const a = nodes[F[k]].at, b = nodes[T[k]].at;
      out.push(Math.floor((Math.min(a[0], b[0]) - pad) / CELL), Math.floor((Math.min(a[1], b[1]) - pad) / CELL),
        Math.floor((Math.max(a[0], b[0]) + pad) / CELL), Math.floor((Math.max(a[1], b[1]) + pad) / CELL));
    };
    const ones: number[] = [], near: number[] = [];
    for (let k = 0; k < F.length; k++) if (O[k]) { ones.push(k); box(k, reach, near); }
    const around = new Grid(CELL, near);
    const competes = (k: number) => {
      const a = nodes[F[k]].at, b = nodes[T[k]].at;
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const c = around.cell(i, j);
        if (c < 0) continue;
        for (let q = around.start[c]; q < around.start[c + 1]; q++) {
          const o = ones[around.items[q]], u = nodes[F[o]].at, v = nodes[T[o]].at;
          if (Math.min(u[0], v[0]) - reach <= x1 && Math.max(u[0], v[0]) + reach >= x0 && Math.min(u[1], v[1]) - reach <= z1 && Math.max(u[1], v[1]) + reach >= z0) return true;
        }
      }
      return false;
    };
    const keep: number[] = [];
    for (let k = 0; k < F.length; k++) if (O[k] || (ones.length && competes(k))) keep.push(k);

    const n = keep.length, span: number[] = [];
    this.from = new Int32Array(n); this.to = new Int32Array(n); this.len = new Float64Array(n); this.one = new Uint8Array(n);
    this.xz = new Float64Array(n * 4);
    keep.forEach((k, s) => {
      this.from[s] = F[k]; this.to[s] = T[k]; this.len[s] = L[k]; this.one[s] = O[k] ? 1 : 0;
      const a = nodes[F[k]].at, b = nodes[T[k]].at;
      this.xz[s * 4] = a[0]; this.xz[s * 4 + 1] = a[1]; this.xz[s * 4 + 2] = b[0]; this.xz[s * 4 + 3] = b[1];
      box(k, 0, span);
    });
    this.grid = new Grid(CELL, span);
  }

  private before(s: number, t: number, x: number, z: number, on: number) {
    const q = this.xz, u = s * 4, v = t * 4;
    for (let k = 0; k < 2; k++) {
      const lo = Math.floor(((k ? z : x) - on) / ORDER);
      const a = Math.max(lo, Math.floor(Math.min(q[u + k], q[u + k + 2]) / ORDER)), b = Math.max(lo, Math.floor(Math.min(q[v + k], q[v + k + 2]) / ORDER));
      if (a !== b) return a < b;
    }
    return s < t;
  }

  spot(p: XZ, on: number): Spot | null {
    const G = this.grid, xz = this.xz, x = p[0], z = p[1];
    const i0 = Math.max(G.i0, Math.floor((x - on) / CELL)), i1 = Math.min(G.i0 + G.w - 1, Math.floor((x + on) / CELL));
    const j0 = Math.max(G.j0, Math.floor((z - on) / CELL)), j1 = Math.min(G.j0 + G.h - 1, Math.floor((z + on) / CELL));
    let best = -1, low = on, along = 0;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = G.cell(i, j);
      for (let q = G.start[c]; q < G.start[c + 1]; q++) {
        const s = G.items[q];
        if (s === best) continue;
        const ax = xz[s * 4], az = xz[s * 4 + 1], dx = xz[s * 4 + 2] - ax, dz = xz[s * 4 + 3] - az, len = this.len[s];
        const t = Math.min(len, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len));
        const off = Math.hypot(ax + (dx * t) / len - x, az + (dz * t) / len - z);
        if (off < low || (off === low && best >= 0 && this.before(s, best, x, z, on))) { low = off; best = s; along = t; }
      }
    }
    if (best < 0 || !this.one[best]) return null;
    const len = this.len[best];
    return along > 2 && along < len - 2 ? { seg: best, from: this.from[best], to: this.to[best], len, along, off: low } : null;
  }
}
