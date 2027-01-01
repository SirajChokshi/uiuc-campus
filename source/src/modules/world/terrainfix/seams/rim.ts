
import { Mesh, type MeshData } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import type { Terrain } from '../../terrain.ts';

const LIP = 6, SINK = 0.6;

export function joinRim(t: Terrain, h: MeshData, P: number): MeshData {
  if (t.flat) return h;
  const g = new Mesh(t);
  for (let i = 0; i < h.pos.length; i++) { g.pos.push(h.pos[i]); g.nor.push(h.nor[i]); }
  for (let i = 0; i < h.uv.length; i++) g.uv.push(h.uv[i]);
  for (let i = 0; i < h.col.length; i++) g.col.push(h.col[i]);
  for (let i = 0; i < h.idx.length; i += 3) if (Math.min(h.idx[i], h.idx[i + 1], h.idx[i + 2]) >= P) g.idx.push(h.idx[i], h.idx[i + 1], h.idx[i + 2]);
  g.use(L.grass, 0xffffff, 1, 0);
  const X = (i: number) => g.pos[i * 3], Z = (i: number) => g.pos[i * 3 + 2];
  const lip = (x: number, z: number) => {
    const ix = x <= t.x0 ? LIP : x >= t.x1 ? -LIP : 0, iz = z <= t.z0 ? LIP : z >= t.z1 ? -LIP : 0;
    return g.v(x + ix, t.at(x + ix, z + iz) - SINK, z + iz, 0, 1, 0, 0, 0);
  };
  const lips = Array.from({ length: P }, (_, i) => lip(X(i), Z(i)));
  for (let i = 0; i < P; i++) {
    const a = i, b = (i + 1) % P, ax = X(a), az = Z(a), bx = X(b), bz = Z(b), alongX = az === bz;
    const o = alongX ? t.x0 : t.z0, s0 = (alongX ? ax : az) - o, s1 = (alongX ? bx : bz) - o;
    const row = [a], under = [lips[a]];
    const k0 = Math.floor(Math.min(s0, s1) / t.cell) + 1, k1 = Math.ceil(Math.max(s0, s1) / t.cell) - 1;
    for (let q = 0; q <= k1 - k0; q++) {
      const s = (s1 > s0 ? k0 + q : k1 - q) * t.cell;
      if (Math.abs(s - s0) < 0.05 || Math.abs(s - s1) < 0.05) continue;
      const x = alongX ? o + s : ax, z = alongX ? az : o + s;
      row.push(g.v(x, t.at(x, z), z, 0, 1, 0, 0, 0)); under.push(lip(x, z));
    }
    row.push(b); under.push(lips[b]);
    const m = row.length - 1, half = m >> 1;
    for (let k = 0; k < m; k++) {
      const far = (k < half ? a : b) + P;
      g.up(row[k], row[k + 1], far);
      if (k === half) g.up(row[k], b + P, a + P);
      g.up(row[k], row[k + 1], under[k + 1]); g.up(row[k], under[k + 1], under[k]);
    }
  }
  return g.data()!;
}
