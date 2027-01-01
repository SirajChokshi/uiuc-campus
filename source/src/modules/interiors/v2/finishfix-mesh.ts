import type { Buf, Mat, Mesher } from '../mesher.ts';

export interface Tri {
  x: number; y: number; z: number; nx: number; ny: number; nz: number; area: number;
  w: number; h: number;
  col: readonly number[];
}
export interface Move { to: Mat; uv?: (x: number, y: number, z: number, u: number, v: number) => [number, number]; tint?: readonly number[] }

export function moveTris(M: Mesher, from: Mat, pick: (t: Tri) => Move | undefined): number {
  const b = M.bufs.get(from);
  if (!b?.idx.length) return 0;
  const P = b.pos, N = b.nor, I = b.idx, keep: number[] = [], maps = new Map<Buf, Map<number, number>>();
  let moved = 0;
  for (let i = 0; i < I.length; i += 3) {
    const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3;
    const ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2, nx = N[p], ny = N[p + 1], nz = N[p + 2];
    const s1 = ux * nz - uz * nx, s2 = vx * nz - vz * nx;
    const m = area > 1e-6 ? pick({
      x: (P[p] + P[q] + P[r]) / 3, y: (P[p + 1] + P[q + 1] + P[r + 1]) / 3, z: (P[p + 2] + P[q + 2] + P[r + 2]) / 3, nx, ny, nz, area, col: [b.col[p], b.col[p + 1], b.col[p + 2]],
      w: Math.max(0, s1, s2) - Math.min(0, s1, s2), h: Math.max(0, uy, vy) - Math.min(0, uy, vy),
    }) : undefined;
    if (!m) { keep.push(I[i], I[i + 1], I[i + 2]); continue; }
    moved += area;
    const o = M.buf(m.to);
    let map = maps.get(o);
    if (!map) maps.set(o, (map = new Map()));
    for (let k = 0; k < 3; k++) {
      const v = I[i + k];
      let at = map.get(v);
      if (at === undefined) {
        at = o.n; map.set(v, at);
        const j = v * 3, t = m.tint;
        o.pos.push(P[j], P[j + 1], P[j + 2]); o.nor.push(N[j], N[j + 1], N[j + 2]);
        o.col.push(b.col[j] * (t ? t[0] : 1), b.col[j + 1] * (t ? t[1] : 1), b.col[j + 2] * (t ? t[2] : 1));
        const u0 = b.uv[v * 2], v0 = b.uv[v * 2 + 1];
        if (m.uv) o.uv.push(...m.uv(P[j], P[j + 1], P[j + 2], u0, v0)); else o.uv.push(u0, v0);
      }
      o.idx.push(at);
    }
  }
  if (moved) b.idx = keep;
  return moved;
}

export function planar(x: number, y: number, z: number, nx: number, ny: number, nz: number): [number, number] {
  return Math.abs(ny) > 0.7 ? [x, ny > 0 ? -z : z] : [x * nz - z * nx, y];
}
