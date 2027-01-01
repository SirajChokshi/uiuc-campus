import { Edge, M, mat, mix, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Site } from '../../../modules/landmarks/site.ts';

export const wall = (x0: number, z0: number, x1: number, z1: number) => new Edge([x0, z0], [x1, z1]);

export interface SashOpts { frame?: Mat; glass?: Mat; cols?: number; rows?: number; lit?: number; z?: number; mid?: boolean }

export function sash(k: Kit, cx: number, y: number, w: number, h: number, o: SashOpts = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, z = o.z ?? 0.04;
  k.panel(k.glassFor({ glass: o.glass, lit: o.lit ?? 0.3 }), x0, y, x1, y1, z);
  if (k.lo) return;
  const fr = o.frame ?? M.frame, cols = o.cols ?? 1, rows = o.rows ?? 2, t = 0.04;
  if (!k.hi) {
    if (o.mid === false) return;
    if (cols > 1) k.panel(fr, cx - 0.07, y, cx + 0.07, y1, z + 0.04);
    else if (rows > 1) k.panel(fr, x0, y + h / 2 - 0.07, x1, y + h / 2 + 0.07, z + 0.04);
    return;
  }
  const f = 0.07;
  k.panel(fr, x0, y, x0 + f, y1, z + 0.025); k.panel(fr, x1 - f, y, x1, y1, z + 0.025);
  k.panel(fr, x0 + f, y, x1 - f, y + f, z + 0.025); k.panel(fr, x0 + f, y1 - f, x1 - f, y1, z + 0.025);
  for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; k.panel(fr, x - t, y, x + t, y1, z + 0.03); }
  for (let i = 1; i < rows; i++) { const yy = y + (h * i) / rows; k.panel(fr, x0, yy - t, x1, yy + t, z + 0.035); }
}

export const span = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

export function oval(k: Kit, m: Mat, cx: number, cy: number, rx: number, ry = rx, z = 0.05, d = 0) {
  const n = k.pick(12, 8, 6);
  const pts: P2[] = Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * rx, cy + Math.sin((i / n) * 2 * Math.PI) * ry]);
  if (d > 0 && k.hi) k.extrude(m, pts, z, z + d);
  else k.poly(m, pts.map(([a, b]): V3 => [a, b, z + d]));
}

export function pediment(k: Kit, m: Mat, x0: number, x1: number, y: number, h: number, z0: number, z1: number) {
  k.extrude(m, [[x0, y], [x1, y], [(x0 + x1) / 2, y + h]], z0, z1);
}

export function leaves(k: Kit, cx: number, y: number, w: number, h: number, leaf: Mat = M.darkFrame, z = 0) {
  k.panel({ ...M.glass, glow: 1 }, cx - w / 2, y, cx + w / 2, y + h, z + 0.06);
  if (!k.mid) return;
  k.panel(leaf, cx - 0.07, y, cx + 0.07, y + h, z + 0.1);
  if (!k.hi) return;
  for (const s of [-1, 1]) k.panel(leaf, cx + (s * w) / 2 - (s > 0 ? 0.12 : 0), y, cx + (s * w) / 2 + (s < 0 ? 0.12 : 0), y + h, z + 0.1);
  k.panel(leaf, cx - w / 2, y, cx + w / 2, y + 0.35, z + 0.105);
  k.panel(leaf, cx - w / 2, y + h - 0.12, cx + w / 2, y + h, z + 0.105);
  if (h > 2.7) k.panel(leaf, cx - w / 2, y + 2.3, cx + w / 2, y + 2.42, z + 0.105);
  k.panel(M.steel, cx - w / 2 + 0.2, y + 1, cx + w / 2 - 0.2, y + 1.06, z + 0.12);
}

export function flight(k: Kit, m: Mat, cx: number, w: number, top: number, g: number, d0: number) {
  const x0 = cx - w / 2, x1 = cx + w / 2, drop = top - g, run = 0.34, n = Math.round(drop / 0.16), end = d0 + n * run;
  if (d0 > 0) { k.box(m, x0, -3, 0, x1, top, d0, 'bn'); k.solid(x0, -3, 0, x1, top, d0); }
  if (n < 1) return d0;
  if (k.lo) k.quad(m, [x0, g, end], [x1, g, end], [x1, top, d0], [x0, top, d0]);
  else for (let i = 0; i < n; i++) k.box(m, x0, -3, d0 + i * run, x1, top - (drop * i) / n, d0 + (i + 1) * run, 'bn');
  k.ramp(x0, x1, d0, end, top, g);
  return end;
}

export const groundOn = (s: Site, e: Edge, u: number, d = 3) => s.ground(...e.at(u, d));

export function claim(s: Site, x: number, z: number, r = 6) {
  for (const d of s.doors) if (Math.hypot(d.at[0] - x, d.at[1] - z) < r) d.done = true;
}

export function farRow(k: Kit, x0: number, x1: number, y0: number, y1: number, wallC: number, z = 0.06) {
  k.panel(mat('plain', mix(0x3a4652, wallC, 0.5), { glow: 0.25 }), x0, y0, x1, y1, z);
}

export function carve(k: Kit, text: string, fg: number, cx: number, cy: number, w: number, h: number, z: number, mid = false) {
  if (k.hi || (mid && k.mid)) k.sign({ text, fg, font: 'serif' }, cx, cy, w, h, z);
}

export function transomWin(k: Kit, cx: number, y: number, w: number, h: number, o: SashOpts = {}) {
  sash(k, cx, y, w, h, { ...o, rows: 1 });
  if (k.mid) { const fr = o.frame ?? M.frame, t = k.hi ? 0.06 : 0.1; k.panel(fr, cx - w / 2, y + h * 0.76 - t, cx + w / 2, y + h * 0.76 + t, (o.z ?? 0.04) + 0.045); }
}

export function ionic(k: Kit, m: Mat, x: number, y: number, z: number, r: number, h: number) {
  if (!k.hi) return k.column(m, x, y, z, r, h, 'ionic');
  k.cbox(m, x, y, z, r * 2.5, r * 0.45, r * 2.5);
  k.lathe(m, x, y, z, [[r * 1.22, r * 0.45], [r * 1.15, r * 0.75], [r, r]], 16);
  const cap = y + h - r, b = y + r * 0.9, N = 32;
  const ring = (rr: number, yy: number): V3[] => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * 2 * Math.PI, q = rr * (i % 2 ? 1 : 0.93); return [x + Math.cos(a) * q, yy, z - Math.sin(a) * q]; });
  k.grid(m, [ring(r, b), ring(r * 0.97, b + (cap - b) * 0.4), ring(r * 0.86, cap)], { flat: true });
  k.lathe(m, x, cap, z, [[r * 0.9, -0.05], [r * 1.1, r * 0.3], [r * 1.15, r * 0.6]], 16);
  k.cbox(m, x, cap + r * 0.2, z, r * 2.6, r * 0.5, r * 1.8, '');
  k.cbox(m, x, y + h - r * 0.32, z, r * 2.8, r * 0.32, r * 2.3, '');
  for (const s of [-1, 1]) k.tube(m, [[x + s * r * 1.25, cap + r * 0.15, z - r * 0.95], [x + s * r * 1.25, cap + r * 0.15, z + r * 0.95]], r * 0.42, 10);
}
