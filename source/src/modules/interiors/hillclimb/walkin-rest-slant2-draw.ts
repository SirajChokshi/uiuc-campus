import type { XZ } from '../../../core/data.ts';
import type { Dressing } from '../climb/sidegrade-draw.ts';
import type { Mat, Mesher } from '../mesher.ts';
import type { Mine } from './walkin-rest-slant2-fit.ts';

type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
export interface Own { draw(D: Dressing, usual: () => void): void; solid(put: Solid, deep: number): void }

export function chord(w: Mine): [number, number] {
  const { at, n } = w.exit.door, t: XZ = [-n[1], n[0]], r = w.treads[0].r;
  let a = -Infinity, b = Infinity;
  for (const [o, v, l, h] of [[at[0], t[0], r.x0, r.x1], [at[1], t[1], r.z0, r.z1]]) {
    if (Math.abs(v) < 1e-9) continue;
    const p = (l - o) / v, q = (h - o) / v;
    a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
  }
  return [a, b];
}

function face(M: Mesher, m: Mat, col: number, a: XZ, b: XZ, n: XZ, y0: number, y1: number) {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) return;
  if (-(b[1] - a[1]) * n[0] + (b[0] - a[0]) * n[1] < 0) [a, b] = [b, a];
  M.quad(m, col, [a[0], y0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, y1 - y0, 0], undefined, 0.75, 1);
}

export function trimTo(w: Mine): Own {
  const { at, n, w: wide } = w.exit.door, t: XZ = [-n[1], n[0]], [a, b] = chord(w);
  const on = (s: number, o = 0): XZ => [at[0] + t[0] * s + n[0] * o, at[1] + t[1] * s + n[1] * o];
  const off = (x: number, z: number) => (x - at[0]) * n[0] + (z - at[1]) * n[1];
  const sides: [number, number][] = [[a, Math.min(b, -wide / 2)], [Math.max(a, wide / 2), b]].filter(([p, q]) => q - p > 0.01) as [number, number][];
  return {
    draw(D, usual) {
      const M = D.M, from = new Map([...M.bufs].map(([m, B]) => [m, B.n]));
      usual();
      const k = Math.abs(n[0]) >= Math.abs(n[1]) ? 0 : 1;
      for (const [m, B] of M.bufs) for (let i = from.get(m) ?? 0; i < B.n; i++) {
        const f = off(B.pos[i * 3], B.pos[i * 3 + 2]);
        if (f < 0) B.pos[i * 3 + k * 2] -= f / n[k];
      }
      if (w.drop <= 0) return;
      M.place();
      const fin = D.fin[w.room], u = D.under?.(w.room), mat = u?.mat ?? fin.wall, col = u?.col ?? fin.wc;
      for (const [p, q] of sides) {
        face(M, mat, col, on(p), on(q), n, -w.drop - 0.02, 0.01);
        face(M, 'paint', fin.trim, on(p, 0.012), on(q, 0.012), n, -w.drop, -w.drop + 0.11);
      }
    },
    solid(put, deep) {
      if (w.drop <= 0) return;
      const c = on((a + b) / 2, -0.1);
      put(c[0], -deep, c[1], b - a + 0.2, deep, 0.2, Math.atan2(-t[1], t[0]));
    },
  };
}
