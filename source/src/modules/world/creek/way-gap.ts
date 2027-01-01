import type { Edge } from '../graph.ts';
import type { Model } from '../model.ts';
import { cellKey, clamp } from '../util.ts';

const CELL = 8, W = 6;

export function wayGapOf(M: Model, r: number, keep: (e: Edge) => boolean = (e) => !e.hidden && !e.bridge) {
  const cells = new Map<number, Float64Array>();
  const cellAt = (i: number, j: number) => {
    const key = cellKey(i, j);
    let c = cells.get(key);
    if (c) return c;
    const x0 = i * CELL, z0 = j * CELL, out: number[] = [];
    for (const { e, k } of M.g.segs.box(x0 - r, z0 - r, x0 + CELL + r, z0 + CELL + r)) {
      if (!keep(e)) continue;
      const L = e.line, ax = L.p[k][0], az = L.p[k][1], bx = L.p[k + 1][0], bz = L.p[k + 1][1], l = L.s[k + 1] - L.s[k] || 1e-9;
      if (Math.max(ax, bx) < x0 - r - 0.01 || Math.min(ax, bx) > x0 + CELL + r + 0.01 || Math.max(az, bz) < z0 - r - 0.01 || Math.min(az, bz) > z0 + CELL + r + 0.01) continue;
      out.push(ax, az, (bx - ax) / l, (bz - az) / l, l, e.hw);
    }
    cells.set(key, (c = Float64Array.from(out)));
    return c;
  };
  return (x: number, z: number, below = r) => {
    const c = cellAt(Math.floor(x / CELL), Math.floor(z / CELL));
    let g = Math.min(r, below);
    for (let i = 0; i < c.length; i += W) {
      const ax = c[i], az = c[i + 1], dx = c[i + 2], dz = c[i + 3], hw = c[i + 5], lim = Math.min(r, g + hw) + 1e-6;
      const t = clamp((x - ax) * dx + (z - az) * dz, 0, c[i + 4]), ex = x - (ax + dx * t), ez = z - (az + dz * t);
      if (lim < 0 || ex * ex + ez * ez > lim * lim) continue;
      const d = Math.hypot(ex, ez);
      if (d <= r) g = Math.min(g, d - hw);
    }
    return g;
  };
}
