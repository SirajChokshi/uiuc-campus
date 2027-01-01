import type { Kit, V } from '../infra/kit.ts';
import type { Mesh } from '../mesh.ts';
import type { Creek } from './build.ts';

export function packable(n: number[]): number[] {
  if (Math.abs(n[0]) <= 1 && Math.abs(n[1]) <= 1 && Math.abs(n[2]) <= 1) return n;
  const l = Math.hypot(n[0], n[1], n[2]);
  return [n[0] / l, n[1] / l, n[2] / l];
}

export function facing(k: Kit, p: V[], n: V) {
  let s = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[0], b = p[i], c = p[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    s += (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  }
  k.poly(s < 0 ? p.slice().reverse() : p, n);
}

export function outward(m: Mesh, a: number, b: number, c: number) {
  const P = m.pos, N = m.nor, i = a * 3, j = b * 3, k = c * 3;
  const ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[k] - P[i], vy = P[k + 1] - P[i + 1], vz = P[k + 2] - P[i + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (Math.hypot(nx, ny, nz) < 1e-9) return;
  const s = nx * (N[i] + N[j] + N[k]) + ny * (N[i + 1] + N[j + 1] + N[k + 1]) + nz * (N[i + 2] + N[j + 2] + N[k + 2]);
  if (s >= 0) m.idx.push(a, b, c); else m.idx.push(a, c, b);
}

const RUN = 3, SINK = 0.1, LEAST = 0.3;

export function footingOf(rows: number[][][], ground: (x: number, z: number) => number) {
  const n = rows.length, w = rows[0].length;
  const mid = (r: number[][]) => r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[2] / r.length], [0, 0]);
  const unit = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const foot = (p: number[], d: number[]) => {
    const reach = Math.max(LEAST, (p[1] - ground(p[0], p[2])) * RUN), x = p[0] + d[0] * reach, z = p[2] + d[1] * reach;
    return [x, Math.min(p[1], ground(x, z)) - SINK, z];
  };
  const m0 = mid(rows[0]), m1 = mid(rows[n - 1]), along = unit(m1[0] - m0[0], m1[1] - m0[1]);
  const across = (i: number) => {
    const r = rows[i], x = r[w - 1][0] - r[0][0], z = r[w - 1][2] - r[0][2];
    if (Math.hypot(x, z) > 0.3) return unit(x, z);
    const q = rows[n >> 1];
    return unit(q[w - 1][0] - q[0][0], q[w - 1][2] - q[0][2]);
  };
  const grid: number[][][] = [];
  for (let i = -1; i <= n; i++) {
    const k = Math.max(0, Math.min(n - 1, i)), e = i - k, r = rows[k], c = across(k), row: number[][] = [];
    for (let j = -1; j <= w; j++) {
      const l = Math.max(0, Math.min(w - 1, j)), f = j - l;
      row.push(e || f ? foot(r[l], unit(along[0] * e + c[0] * f, along[1] * e + c[1] * f)) : r[l]);
    }
    grid.push(row);
  }
  const pos: number[] = [], idx: number[] = [], W = w + 2;
  for (const r of grid) for (const p of r) pos.push(p[0], p[1], p[2]);
  const tri = (a: number, b: number, c: number) => {
    const cr = (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]);
    if (Math.abs(cr) < 1e-6) return;
    if (cr < 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < W; j++) {
    const a = i * W + j, b = a + W;
    tri(a, b, b + 1); tri(a, b + 1, a + 1);
  }
  return { pos, idx };
}

export function footing(c: Creek, rows: number[][][]) {
  const { pos, idx } = footingOf(rows, (x, z) => c.ground(x, z));
  c.mesh(pos, idx);
}

export const inMouth = (a: number, b: number, lo: number, hi: number, w0: number, w1: number) =>
  Math.min(a, b) > w0 && Math.max(a, b) < w1 && Math.max(a, b) > lo - 0.1 && Math.min(a, b) < hi + 0.1;
