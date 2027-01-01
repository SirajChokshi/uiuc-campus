

import type { Zone } from '../../areas.ts';
import { dist, inPoly, lerp } from '../../util.ts';

export const BED = 0.1;
const BEND = 2, SHORE = 2;

type Stencil = (x: number, z: number) => [number, number][];

function overBeds(list: readonly Zone[], step: number, f: (x: number, z: number) => void) {
  for (const z of list) {
    if (!z.water) continue;
    for (const r of z.poly) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(dist(a, b) / step));
      for (let k = 0; k < n; k++) f(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n));
    }
    for (let x = z.b.minX + step / 2; x < z.b.maxX; x += step) for (let y = z.b.minZ + step / 2; y < z.b.maxZ; y += step) if (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y)) f(x, y);
  }
}

export function holdBeds(list: readonly Zone[], cell: number, h0: Float64Array, stencil: Stencil, around: (i: number) => number[], free: Uint8Array, reach: Float64Array, give: Float64Array) {
  const held: [number, number][][] = [], bed = new Set<number>();
  overBeds(list, cell / 8, (x, z) => {
    const all = stencil(x, z), st = all.filter(([i, v]) => free[i] && v > 1e-6);
    for (const [i, v] of all) if (BED / v < 1) bed.add(i);
    if (!st.length) return;
    held.push(st);
    for (const [i, v] of st) {
      reach[i] = Math.min(reach[i], BED / v);
      give[i] = Math.min(give[i], Math.max(0.02, 1 - v * 4));
    }
  });

  const near = new Set(bed);
  let front = [...bed];
  for (let k = 0; k < SHORE; k++) {
    const next: number[] = [];
    for (const i of front) for (const j of around(i)) if (!near.has(j)) { near.add(j); next.push(j); }
    front = next;
  }
  const mean = (h: Float64Array, nb: number[]) => { let m = 0; for (const j of nb) m += h[j]; return m / nb.length; };
  const banks = [...near].filter((i) => free[i]).map((i) => { const nb = around(i); return { i, nb, was: h0[i] - mean(h0, nb) }; });

  return {
    ask(was: number, g: number, pull: [number, number][]) {
      if (!pull.some(([i]) => near.has(i))) return g;
      let can = 0;
      for (const [i, w] of pull) if (free[i]) can += Math.abs(w) * Math.min(reach[i], BEND);
      return Math.max(g, was - can);
    },
    shore(h: Float64Array) {
      for (const { i, nb, was } of banks) {
        const mid = mean(h, nb) + was;
        h[i] = h[i] < h0[i] ? Math.max(h[i], Math.min(h0[i], mid - BEND)) : Math.min(h[i], Math.max(h0[i], mid + BEND));
      }
    },
    keep(h: Float64Array) {
      for (const st of held) {
        let d = 0;
        for (const [i, v] of st) d += (h[i] - h0[i]) * v;
        if (Math.abs(d) <= BED) continue;
        let along = 0;
        for (const [i, v] of st) if ((h[i] - h0[i]) * d > 0) along += (h[i] - h0[i]) * v;
        const k = 1 - (Math.abs(d) - BED) / Math.abs(along);
        for (const [i] of st) if ((h[i] - h0[i]) * d > 0) h[i] = h0[i] + (h[i] - h0[i]) * k;
      }
    },
  };
}
