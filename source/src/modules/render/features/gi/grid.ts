import type { Polygon } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';

export const SIZE = 256, CELL = 1.5;
export const PAD = 40, WIDE = SIZE + 2 * PAD;
export const SPAN = SIZE * CELL;

export interface Grid { x0: number; z0: number; n: number }

export const wide = (i: number, j: number) => (j + PAD) * WIDE + i + PAD;

const xs: number[] = [];

export function rasterize(g: Grid, poly: Polygon, fill: (k: number) => void) {
  const b = boundsOf(poly[0]), n = g.n;
  const j0 = Math.max(0, Math.ceil((b.minZ - g.z0) / CELL - 0.5)), j1 = Math.min(n - 1, Math.floor((b.maxZ - g.z0) / CELL - 0.5));
  if (j0 > j1 || b.maxX < g.x0 || b.minX > g.x0 + n * CELL) return;
  for (let j = j0; j <= j1; j++) {
    const z = g.z0 + (j + 0.5) * CELL;
    xs.length = 0;
    for (const ring of poly) {
      for (let a = 0, c = ring.length - 1; a < ring.length; c = a++) {
        const p = ring[a], q = ring[c];
        if (p[1] > z !== q[1] > z) xs.push(p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]));
      }
    }
    xs.sort((u, v) => u - v);
    for (let e = 0; e + 1 < xs.length; e += 2) {
      const i0 = Math.max(0, Math.ceil((xs[e] - g.x0) / CELL - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[e + 1] - g.x0) / CELL - 0.5));
      for (let i = i0; i <= i1; i++) fill(j * n + i);
    }
  }
}

export function blur(src: Float32Array, dst: Float32Array, across: boolean, from: number, to: number) {
  const row = SIZE * 4;
  for (let j = from; j < to; j++) {
    const a = j * row, z = a + row;
    if (across) {
      for (let k = a; k < a + 4; k++) dst[k] = (src[k] + 2 * src[k] + src[k + 4]) * 0.25;
      for (let k = a + 4; k < z - 4; k++) dst[k] = (src[k - 4] + 2 * src[k] + src[k + 4]) * 0.25;
      for (let k = z - 4; k < z; k++) dst[k] = (src[k - 4] + 2 * src[k] + src[k]) * 0.25;
    } else {
      const l = j > 0 ? -row : 0, r = j < SIZE - 1 ? row : 0;
      for (let k = a; k < z; k++) dst[k] = (src[k + l] + 2 * src[k] + src[k + r]) * 0.25;
    }
  }
}
