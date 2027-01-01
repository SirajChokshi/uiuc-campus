
import type { Mesh } from './mesh.ts';
import type { Model } from './model.ts';
import type { Body, Piece, Waters } from './realism/water-site.ts';
import { L } from './surfaces.ts';
import { bedOf, marginY, marginsIn, type Bed } from './terrainfix/water/bed.ts';
import { Grid, clamp, hash2, lerp, noise, segDist, smooth } from './util.ts';

type Edge = Bed['edges'][number];
type Rgb = [number, number, number];

const ABOVE = 2.5;
const TUCK = 0.12;

const key = (x: number, z: number) => `${Math.round(x * 200)},${Math.round(z * 200)}`;

function above(share: (x: number, z: number) => number, r: Edge['a']) {
  const l = Math.hypot(r.mx, r.mz) || 1;
  return Math.max(share(r.x - (r.mx / l) * ABOVE, r.z - (r.mz / l) * ABOVE), share(r.x - (r.mx / l) * 1, r.z - (r.mz / l) * 1) * 0.9);
}

export function dressSlopes(g: Mesh, M: Model, b: Body, from: number, share: (x: number, z: number) => number, tint: (base: ArrayLike<number>, x: number, z: number, k: number) => Rgb) {
  const bed = marginsIn(M, b.z.b).find((q) => q.z === b.z.seat?.owner);
  if (!bed) return;
  const { pos, uv, col } = g, mat = L.grass * 8 + 1;
  const lines = new Grid<{ r: Edge['a']; k: number }>(4), seen = new Set<Edge['a']>();
  for (const e of bed.edges) {
    if (e.layer !== L.grass) continue;
    for (const r of [e.a, e.b]) {
      if (seen.has(r)) continue;
      seen.add(r);
      const k = above(share, r);
      if (k <= 0.02) continue;
      const f = r.run + 0.6, o = -Math.max(r.berm, 0.2) - 0.1;
      lines.add({ r, k }, Math.min(r.x + r.mx * f, r.x + r.mx * o) - 0.01, Math.min(r.z + r.mz * f, r.z + r.mz * o) - 0.01, Math.max(r.x + r.mx * f, r.x + r.mx * o) + 0.01, Math.max(r.z + r.mz * f, r.z + r.mz * o) + 0.01);
    }
  }
  if (!lines.cells.size) return;
  const B = b.z.b;
  for (let v = 0; v < from; v++) {
    const o = v * 3, c = v * 4, x = pos[o], y = pos[o + 1], z = pos[o + 2];
    if (col[c + 3] >> 3 !== L.grass || x < B.minX - 6 || x > B.maxX + 6 || z < B.minZ - 6 || z > B.maxZ + 6) continue;
    if (Math.abs(uv[v * 2] - (x + y * 0.7)) > 1e-3 || Math.abs(uv[v * 2 + 1] - (z + y * 0.7)) > 1e-3) continue;
    for (const { r, k } of lines.at(x, z)) {
      const d = ((x - r.x) * r.mx + (z - r.z) * r.mz) / (r.mx * r.mx + r.mz * r.mz || 1);
      if (Math.abs(x - r.x - r.mx * d) > 2e-3 || Math.abs(z - r.z - r.mz * d) > 2e-3) continue;
      const t = tint([col[c], col[c + 1], col[c + 2]], x, z, k);
      col[c] = t[0]; col[c + 1] = t[1]; col[c + 2] = t[2]; col[c + 3] = mat;
      break;
    }
  }
  for (let v = from; v < g.n; v++) {
    const o = v * 3, x = pos[o], z = pos[o + 2];
    if (!bed.open(x, z)) continue;
    const n = nearest(bed, x, z, 8);
    if (n) pos[o + 1] = Math.min(pos[o + 1], height(bed, n) - TUCK);
  }
}

function nearest(bed: Bed, x: number, z: number, reach: number) {
  let best: Edge | undefined, d = reach, t = 0;
  for (const e of bed.rims.near(x, z, reach)) {
    const q = segDist(x, z, [e.a.x, e.a.z], [e.b.x, e.b.z]);
    if (q >= d) continue;
    const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z;
    d = q; best = e; t = clamp(((x - e.a.x) * dx + (z - e.a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  }
  if (!best) return undefined;
  const { a, b } = best, m = (p: number, q: number) => lerp(p, q, t);
  return { d, r: { x: m(a.x, b.x), z: m(a.z, b.z), mx: m(a.mx, b.mx), mz: m(a.mz, b.mz), g: m(a.g, b.g), lift: m(a.lift, b.lift), top: m(a.top, b.top), run: m(a.run, b.run), berm: m(a.berm, b.berm) } };
}

const height = (bed: Bed, n: { d: number; r: Edge['a'] }) => marginY(bed, n.r, n.d / (Math.hypot(n.r.mx, n.r.mz) || 1));

export function slopeClump(W: Waters, p: Piece): [number, number, number] | undefined {
  const bed = bedOf(W.M, p.body.z), run = bed?.rimAt(p.ax, p.az)?.run ?? 0;
  if (!bed || run < 1.8) return undefined;
  const i = Math.round(p.ax * 4), j = Math.round(p.az * 4), len = Math.hypot(p.bx - p.ax, p.bz - p.az);
  const x0 = lerp(p.ax, p.bx, hash2(i, j, 171)), z0 = lerp(p.az, p.bz, hash2(i, j, 172));
  if (hash2(i, j, 173) > (len * (run - 1)) / 3.5 * (0.4 + 0.8 * smooth(0.3, 0.7, noise(x0 / 7, z0 / 7, 157)))) return undefined;
  const o = lerp(1, run - 0.2, hash2(i, j, 174)), x = x0 - p.m0[0] * o, z = z0 - p.m0[1] * o;
  if (!bed.open(x, z)) return undefined;
  const n = nearest(bed, x, z, 8);
  return n && [x, height(bed, n), z];
}
