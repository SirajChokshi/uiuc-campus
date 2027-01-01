import { mat, shade, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';

export const bays = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

export const pane = (k: Kit, g: Mat, lit = 0.4): Mat => ({ ...g, c: shade(g.c, 0.9 + k.rnd() * 0.2), glow: k.rnd() < lit ? 0.5 + k.rnd() * 0.5 : 0.1 });

export function lite(k: Kit, g: Mat, fr: Mat, cx: number, y: number, w: number, h: number, cols = 2, rows = 2, lit = 0.4, z = 0.04) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, f = z + 0.02, t = 0.03;
  if (k.lo) return k.panel(pane(k, g, lit), x0, y, x1, y1, z + 0.04);
  k.panel(fr, x0 - 0.07, y - 0.07, x1 + 0.07, y1 + 0.07, z);
  k.panel(pane(k, g, lit), x0, y, x1, y1, z + 0.01);
  const c = k.hi ? cols : Math.min(cols, 2), r = k.hi ? rows : 1;
  for (let i = 1; i < c; i++) { const x = x0 + (w * i) / c; k.panel(fr, x - t, y, x + t, y1, f); }
  for (let i = 1; i < r; i++) { const yy = y + (h * i) / r; k.panel(fr, x0, yy - t, x1, yy + t, f + 0.003); }
}

const steel = mat('plain', 0xb0b3b5, { m: 0.7, r: 0.35 });
export function glassDoor(k: Kit, cx: number, y: number, w: number, h: number, fr: Mat, g: Mat, z = 0.12) {
  const x0 = cx - w / 2, x1 = cx + w / 2, n = Math.max(2, Math.round(w / 0.95));
  k.panel({ ...g, c: shade(g.c, 0.75), glow: 1.2 }, x0, y, x1, y + h, z);
  if (k.lo) return;
  for (let i = 0; i <= n; i++) { const x = x0 + (w * i) / n; k.relief(fr, x - (i % 2 || !i || i === n ? 0.07 : 0.1), y, x + (i % 2 || !i || i === n ? 0.07 : 0.1), y + h, 0.07, z); }
  k.relief(fr, x0 - 0.07, y + h - 0.1, x1 + 0.07, y + h + 0.08, 0.08, z);
  k.relief(fr, x0, y, x1, y + 0.25, 0.05, z);
  if (k.hi) for (const u of bays(x0, x1, n)) k.relief(steel, u - 0.32, y + 1, u + 0.32, y + 1.06, 0.13, z);
}

export function roofX(k: Kit, m: Mat, edge: Mat, x0: number, x1: number, prof: P2[], t = 0.18) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
    k.quad(m, [x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]);
    if (k.mid) k.quad(edge, [x0, yb - t, zb], [x1, yb - t, zb], [x1, ya - t, za], [x0, ya - t, za]);
    for (const [x, s] of [[x0, -1], [x1, 1]]) k.polyTo(edge, [[x, ya - t, za], [x, yb - t, zb], [x, yb, zb], [x, ya, za]], [s, 0, 0]);
  }
  const [zs, ys] = prof[0], [zn, yn] = prof[prof.length - 1];
  k.quad(edge, [x0, ys - t, zs], [x1, ys - t, zs], [x1, ys, zs], [x0, ys, zs]);
  k.quad(edge, [x1, yn - t, zn], [x0, yn - t, zn], [x0, yn, zn], [x1, yn, zn]);
}

export function roofAt(prof: P2[], z: number) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
    if (z <= za && z >= zb) return ya + ((yb - ya) * (z - za)) / (zb - za);
  }
  return z > prof[0][0] ? prof[0][1] : prof[prof.length - 1][1];
}

export function gableEnd(k: Kit, m: Mat, x: number, s: number, zn: number, zs: number, y0: number, prof: P2[]) {
  const top: V3[] = [[x, roofAt(prof, zn), zn], ...prof.filter(([z]) => z > zn && z < zs).map(([z, y]): V3 => [x, y, z]).reverse(), [x, roofAt(prof, zs), zs]];
  for (let i = 0; i < top.length - 1; i++) {
    const a = top[i], b = top[i + 1];
    k.polyTo(m, [[x, y0, a[2]], [x, y0, b[2]], b, a], [s, 0, 0]);
  }
}

export function course(k: Kit, e: Edge, m: Mat, y0: number, y1: number, d: number, u0 = 0, u1 = e.len) {
  if (k.lo) { k.wall(m, e.sub(u0, u1), y0, y1, 0.06); return; }
  k.on(e, () => k.relief(m, u0 < 0.01 ? -d : u0, y0, u1 > e.len - 0.01 ? u1 + d : u1, y1, d));
}

export function halfHip(k: Kit, m: Mat, under: Mat, x: number, y: number, z: number, yaw: number, w: number, len: number, h: number) {
  k.at(x, y, z, yaw, () => {
    const r = w / 2, i = Math.min(r, len);
    const A: V3 = [-r, 0, 0], B: V3 = [r, 0, 0], C: V3 = [0, h, -i], D: V3 = [0, h, -len], A2: V3 = [-r, 0, -len], B2: V3 = [r, 0, -len];
    k.poly(m, [A, B, C]);
    k.polyTo(m, [B, B2, D, C], [1, 1, 0]);
    k.polyTo(m, [A2, A, C, D], [-1, 1, 0]);
    k.quad(under, A2, B2, B, A);
  });
}
