import type { XZ } from '../../../core/data.ts';
import { Edge, edgesOf, mat, mix, shade, triangulate, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';

export const bays = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

export function disc(k: Kit, m: Mat, x: number, y: number, r: number, z: number, rx = r) {
  const n = k.pick(20, 12, 8);
  k.poly(m, Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * rx, y + Math.sin(a) * r, z]; }));
}
export function ring(k: Kit, m: Mat, x: number, y: number, r: number, t: number, z: number, rx = r) {
  const n = k.pick(20, 12, 8);
  const p = (i: number, o: number, d: number): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * (rx + o), y + Math.sin(a) * (r + o), d]; };
  for (let i = 0; i < n; i++) {
    k.quad(m, p(i, 0, z), p(i, t, z), p(i + 1, t, z), p(i + 1, 0, z));
    if (k.hi) { k.quad(m, p(i, t, 0), p(i + 1, t, 0), p(i + 1, t, z), p(i, t, z)); k.quad(m, p(i, 0, z), p(i + 1, 0, z), p(i + 1, 0, 0), p(i, 0, 0)); }
  }
}

export function bars(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, t = 0.05, z = 0.08) {
  if (k.lo) return;
  const outer = t * 1.8;
  if (k.hi) {
    k.relief(m, x0, y0, x0 + outer, y1, z); k.relief(m, x1 - outer, y0, x1, y1, z);
    k.relief(m, x0 + outer, y0, x1 - outer, y0 + outer, z); k.relief(m, x0 + outer, y1 - outer, x1 - outer, y1, z);
  }
  const c = k.hi ? cols : Math.min(cols, 2), r = k.hi ? rows : Math.min(rows, rows > 3 ? 3 : 1);
  for (let i = 1; i < c; i++) { const x = x0 + ((x1 - x0) * i) / c; k.panel(m, x - t / 2, y0, x + t / 2, y1, z); }
  for (let i = 1; i < r; i++) { const y = y0 + ((y1 - y0) * i) / r; k.panel(m, x0, y - t / 2, x1, y + t / 2, z + 0.005); }
}

export function lite(k: Kit, g: Mat, fr: Mat, cx: number, y: number, w: number, h: number, cols = 2, rows = 2) {
  k.panel(g, cx - w / 2, y, cx + w / 2, y + h, 0.04);
  bars(k, fr, cx - w / 2, y, cx + w / 2, y + h, cols, rows, 0.05, 0.07);
}

export const pane = (k: Kit, g: Mat, lit = 0.4): Mat => ({ ...g, c: shade(g.c, 0.88 + k.rnd() * 0.24), glow: k.rnd() < lit ? 0.45 + k.rnd() * 0.6 : 0 });

export function glazing(k: Kit, e: Edge, y0: number, y1: number | ((u: number) => number), o: { glass: Mat; frame: Mat; bay?: number; row?: number; lit?: number; u0?: number; u1?: number; d?: number }) {
  const u0 = o.u0 ?? 0, u1 = o.u1 ?? e.len, top = typeof y1 === 'number' ? () => y1 : y1, d = o.d ?? 0.03;
  const w = u1 - u0, n = Math.max(1, Math.round(w / (o.bay ?? 1.6))), bw = w / n, row = o.row ?? 2.4;
  const h0 = top(u0), h1 = top(u1);
  k.on(e, () => {
    const face = (m: Mat, a: number, b: number, lo: number, ta: number, tb: number, z: number) => k.quad(m, [a, lo, z], [b, lo, z], [b, tb, z], [a, ta, z]);
    if (!k.hi) {
      const cm: Mat = { s: 'curtain', c: o.glass.c, glow: (o.lit ?? 0.5) * 1.4 };
      k.quad(cm, [u0, y0, d], [u1, y0, d], [u1, h1, d], [u0, h0, d], [[0, 0], [n, 0], [n, (h1 - y0) / row], [0, (h0 - y0) / row]]);
      return;
    }
    const hmax = Math.max(h0, h1);
    for (let i = 0; i < n; i++) {
      const a = u0 + i * bw, b = a + bw, ta = top(a), tb = top(b);
      for (let y = y0; y < Math.max(ta, tb) - 0.01; y += row) {
        const t = (y - y0) / Math.max(1, hmax - y0);
        const g: Mat = { ...o.glass, c: shade(mix(o.glass.c, shade(o.glass.c, 1.12), t), 0.94 + k.rnd() * 0.12), glow: k.rnd() < (o.lit ?? 0.5) ? 0.6 + k.rnd() * 0.4 : 0.25 };
        face(g, a, b, y, Math.max(y, Math.min(y + row, ta)), Math.max(y, Math.min(y + row, tb)), d);
      }
    }
    for (let i = 0; i <= n; i++) { const u = u0 + i * bw; k.relief(o.frame, u - 0.04, y0, u + 0.04, top(u), 0.1, d); }
    for (let y = y0; y < hmax - 0.2; y += row) {
      let a = u0, b = u1;
      if (h0 < y) a = u0 + (w * (y - h0)) / (h1 - h0);
      if (h1 < y) b = u0 + (w * (y - h0)) / (h1 - h0);
      k.relief(o.frame, a, y - 0.04, b, y + 0.04, 0.08, d);
    }
  });
}

export function wallTo(k: Kit, m: Mat, e: Edge, y0: number | ((x: number, z: number) => number), y1: number | ((x: number, z: number) => number)) {
  const f0 = typeof y0 === 'number' ? () => y0 : y0, f1 = typeof y1 === 'number' ? () => y1 : y1;
  k.quad(m, [e.a[0], f0(...e.a), e.a[1]], [e.b[0], f0(...e.b), e.b[1]], [e.b[0], f1(...e.b), e.b[1]], [e.a[0], f1(...e.a), e.a[1]]);
}

function surface(k: Kit, m: Mat, r: XZ[], y: (x: number, z: number) => number, down = false) {
  const { pts, tris } = triangulate([r]);
  for (const t of tris) k.polyTo(m, t.map((i): V3 => [pts[i][0], y(pts[i][0], pts[i][1]), pts[i][1]]), [0, down ? -1 : 1, 0]);
}

export function slab(k: Kit, top: Mat, under: Mat, edge: Mat, r: XZ[], y: (x: number, z: number) => number, t: number | ((x: number, z: number) => number)) {
  const th = typeof t === 'number' ? () => t : t, lo = (x: number, z: number) => y(x, z) - th(x, z);
  surface(k, top, r, y);
  surface(k, under, r, lo, true);
  for (const e of edgesOf(r)) wallTo(k, edge, e, lo, y);
}

export function campusSign(k: Kit, x: number, z: number, nx: number, nz: number, text: string, bg = 0x1c2438) {
  if (k.lo) return;
  const ink = mat('plain', bg);
  k.face(x, z, nx, nz, () => {
    for (const s of [-0.8, 0.8]) k.cbox(ink, s, -0.5, 0, 0.1, 2.3, 0.1);
    k.box(ink, -0.8, 0.7, -0.03, 0.8, 1.75, 0.03, '');
    k.box(mat('plain', 0xd85a1e), -0.72, 1.55, 0.03, 0.72, 1.67, 0.04, 'n');
    k.sign({ text, fg: 0xffffff, bg, font: 'sans' }, 0, 1.15, 1.45, 0.6, 0.05);
  }, k.groundAt(x, z));
}

export function glassDoor(k: Kit, cx: number, y: number, w: number, h: number, fr: Mat, g: Mat, z = 0.1) {
  k.panel({ ...g, glow: 1.1 }, cx - w / 2, y, cx + w / 2, y + h, z);
  if (k.lo) return;
  const n = Math.max(2, 2 * Math.round(w / 2));
  k.relief(fr, cx - w / 2 - 0.08, y, cx - w / 2 + 0.04, y + h, 0.08, z); k.relief(fr, cx + w / 2 - 0.04, y, cx + w / 2 + 0.08, y + h, 0.08, z);
  k.relief(fr, cx - w / 2, y + h - 0.08, cx + w / 2, y + h + 0.06, 0.08, z);
  for (let i = 1; i < n; i++) { const x = cx - w / 2 + (w * i) / n; k.relief(fr, x - 0.05, y, x + 0.05, y + h, 0.06, z); }
  k.relief(fr, cx - w / 2, y, cx + w / 2, y + 0.22, 0.05, z);
  if (k.hi) for (const u of bays(cx - w / 2, cx + w / 2, n)) k.relief(mat('plain', 0xa8aaac, { m: 0.7, r: 0.35 }), u - 0.3, y + 1, u + 0.3, y + 1.06, 0.12, z);
}

