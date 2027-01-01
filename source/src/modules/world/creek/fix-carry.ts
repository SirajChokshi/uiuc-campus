
import type { Kit } from '../infra/kit.ts';
import { quad } from './lining.ts';

const UNDER = 0.01, THICK = 0.36;
const CELL = [1, 3];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

export function carrySlab(k: Kit, at: (t: number, o: number) => number[], len: number, wl: number, wr: number, lod: number) {
  const cell = CELL[lod ? 1 : 0], n = Math.max(1, Math.ceil(len / cell)), m = Math.max(1, Math.ceil((wl + wr) / cell));
  const top: number[][][] = [];
  for (let i = 0; i <= n; i++) {
    const row: number[][] = [];
    for (let j = 0; j <= m; j++) { const [x, y, z] = at((len * i) / n, -wl + ((wl + wr) * j) / m); row.push([x, y - UNDER, z]); }
    top.push(row);
  }
  const sag = top.map((row) => row.map(() => 0));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = top[i][j], b = top[i + 1][j], c = top[i + 1][j + 1], d = top[i][j + 1];
    const over = (t: number, o: number, y: number) => y - (at((len * (i + t)) / n, -wl + ((wl + wr) * (j + o)) / m)[1] - UNDER);
    const e = Math.max(0, over(0.5, 0, (a[1] + b[1]) / 2), over(1, 0.5, (b[1] + c[1]) / 2), over(0.5, 1, (c[1] + d[1]) / 2), over(0, 0.5, (a[1] + d[1]) / 2),
      over(0.5, 0.5, Math.max(a[1] + c[1], b[1] + d[1]) / 2));
    for (const [p, q] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) sag[p][q] = Math.max(sag[p][q], e);
  }
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) top[i][j][1] -= sag[i][j];
  const low = (p: number[]) => [p[0], p[1] - THICK, p[2]];
  const face = (q: number[][], d: number[]) => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1, w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]), h = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]);
    quad(k, q, [d[0] / l, d[1] / l, d[2] / l], UV.map(([u, v]) => [u * w, v * h]));
  };
  const away = (a: number[], b: number[]) => [b[0] - a[0], 0, b[2] - a[2]];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const q = [top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]];
      face(q, [0, 1, 0]);
      face(q.map(low), [0, -1, 0]);
    }
    for (const [j, o] of [[0, 1], [m, m - 1]]) face([top[i][j], top[i + 1][j], low(top[i + 1][j]), low(top[i][j])], away(top[i][o], top[i][j]));
  }
  for (const [i, o] of [[0, 1], [n, n - 1]]) for (let j = 0; j < m; j++) face([top[i][j], top[i][j + 1], low(top[i][j + 1]), low(top[i][j])], away(top[o][j], top[i][j]));
}
