import type { XZ } from '../../../core/data.ts';
import { edgesOf, inside, mat, rect, shade, type Door, type Edge, type Kit, type Mat, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Site } from '../../../modules/landmarks/site.ts';

export const bays = (a: number, b: number, n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

export const pane = (k: Kit, g: Mat, lit = 0.4): Mat => ({ ...g, c: shade(g.c, 0.9 + k.rnd() * 0.2), glow: k.rnd() < lit ? 0.5 + k.rnd() * 0.6 : 0 });

export const membrane = (c: number) => mat('concrete', c, { r: 0.9 });

export function bars(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, t = 0.06, z = 0.08, border = true) {
  if (k.lo) return;
  if (border && k.hi) {
    const o = t * 1.3;
    k.panel(m, x0, y0, x0 + o, y1, z); k.panel(m, x1 - o, y0, x1, y1, z);
    k.panel(m, x0 + o, y0, x1 - o, y0 + o, z); k.panel(m, x0 + o, y1 - o, x1 - o, y1, z);
  }
  const c = k.hi ? cols : Math.min(cols, 2), r = k.hi ? rows : rows > 3 ? Math.ceil(rows / 3) : 1;
  for (let i = 1; i < c; i++) { const x = x0 + ((x1 - x0) * i) / c; k.panel(m, x - t / 2, y0, x + t / 2, y1, z + 0.003); }
  for (let i = 1; i < r; i++) { const y = y0 + ((y1 - y0) * i) / r; k.panel(m, x0, y - t / 2, x1, y + t / 2, z + 0.006); }
}

export function lite(k: Kit, g: Mat, fr: Mat, cx: number, y: number, w: number, h: number, cols = 2, rows = 2, z = 0.04) {
  k.panel(g, cx - w / 2, y, cx + w / 2, y + h, z);
  bars(k, fr, cx - w / 2, y, cx + w / 2, y + h, cols, rows, 0.06, z + 0.03);
}

export function glazing(k: Kit, e: Edge, u0: number, u1: number, y0: number, y1: number, o: { glass: Mat; frame: Mat; bay?: number; row?: number; lit?: number; d?: number; vary?: boolean }) {
  const w = u1 - u0, h = y1 - y0, d = o.d ?? 0.04;
  if (w < 0.2 || h < 0.2) return;
  const n = Math.max(1, Math.round(w / (o.bay ?? 1.5))), r = Math.max(1, Math.round(h / (o.row ?? 2))), lit = o.lit ?? 0.6;
  k.on(e, () => {
    if (!k.hi) {
      k.panel({ s: 'curtain', c: o.glass.c, r: 0.2, m: 0.4, glow: lit * 1.3 }, u0, y0, u1, y1, d + 0.02, [[0, 0], [n, 0], [n, r], [0, r]]);
      return;
    }
    if (o.vary === false) k.panel({ ...o.glass, glow: lit }, u0, y0, u1, y1, d);
    else for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) k.panel(pane(k, o.glass, lit), u0 + (w * i) / n, y0 + (h * j) / r, u0 + (w * (i + 1)) / n, y0 + (h * (j + 1)) / r, d);
    for (let i = 0; i <= n; i++) { const u = u0 + (w * i) / n; k.relief(o.frame, u - 0.045, y0, u + 0.045, y1, 0.09, d); }
    for (let j = 0; j <= r; j++) { const y = y0 + (h * j) / r; k.panel(o.frame, u0, y - 0.045, u1, y + 0.045, d + 0.05); }
  });
}

export function glassDoor(k: Kit, cx: number, y: number, w: number, h: number, fr: Mat, g: Mat, z = 0.16) {
  k.panel({ ...g, glow: 1.1 }, cx - w / 2, y, cx + w / 2, y + h, z);
  if (k.lo) return;
  const x0 = cx - w / 2, x1 = cx + w / 2;
  for (const x of [x0, cx, x1]) k.relief(fr, x - 0.07, y, x + 0.07, y + h, 0.07, z);
  k.relief(fr, x0 - 0.07, y + h - 0.06, x1 + 0.07, y + h + 0.1, 0.07, z);
  k.relief(fr, x0, y, x1, y + 0.22, 0.05, z);
  if (k.hi) k.relief(mat('plain', 0xb0b2b4, { m: 0.7, r: 0.35 }), x0 + 0.15, y + 1, x1 - 0.15, y + 1.07, 0.13, z);
}

export function steelDoor(k: Kit, d: Door, leaf: Mat, fr: Mat, w = d.main ? 1.9 : 1.1, h = 2.2) {
  d.done = true;
  if (k.lo) return;
  const u = Math.min(Math.max(d.u, Math.min(w / 2 + 0.4, d.edge.len / 2)), Math.max(d.edge.len - w / 2 - 0.4, d.edge.len / 2));
  const y = Math.max(0, k.groundAt(...d.edge.at(u, 1.2)));
  k.on(d.edge, () => {
    k.relief(fr, u - w / 2 - 0.1, y - 0.5, u + w / 2 + 0.1, y + h + 0.1, 0.1);
    k.panel(leaf, u - w / 2, y - 0.3, u + w / 2, y + h, 0.12);
    if (k.hi) { k.relief(mat('plain', 0xfff0d0, { glow: 3 }), u - 0.15, y + h + 0.35, u + 0.15, y + h + 0.5, 0.15); if (w > 1.5) k.panel(fr, u - 0.02, y, u + 0.02, y + h, 0.13); }
  });
}

export function strip(k: Kit, m: Mat, a: P2, b: P2, t: number, z: number) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ox = (-(b[1] - a[1]) / l) * t / 2, oy = ((b[0] - a[0]) / l) * t / 2;
  k.quad(m, [a[0] - ox, a[1] - oy, z], [b[0] - ox, b[1] - oy, z], [b[0] + ox, b[1] + oy, z], [a[0] + ox, a[1] + oy, z]);
}

export interface Mass { r: XZ[]; lo: number; hi: number; wall: Mat; roof: Mat; mat?: (e: Edge) => Mat }
export interface Span { e: Edge; from: number; m: Mass }

export const block = (x0: number, z0: number, x1: number, z1: number, hi: number, wall: Mat, roof: Mat, lo = -3): Mass => ({ r: rect(x0, z0, x1, z1), lo, hi, wall, roof });

export function masses(k: Kit, s: Site, list: Mass[]): Span[] {
  const out: Span[] = [];
  const cover = (m: Mass, x: number, z: number) => {
    let c = -Infinity;
    for (const q of list) if (q !== m && q.lo <= Math.max(m.lo, 0) + 0.1 && inside(q.r, x, z)) c = Math.max(c, q.hi >= m.hi ? Infinity : q.hi);
    return c;
  };
  for (const m of list) {
    for (const e of edgesOf(m.r)) {
      const n = Math.max(1, Math.ceil(e.len / 0.5));
      let start = 0, cur = cover(m, ...e.at(e.len / n / 2, 0.5));
      const emit = (a: number, b: number) => {
        if (cur === Infinity || b - a < 0.3) return;
        const sub = a < 0.01 && b > e.len - 0.01 ? e : e.sub(a, b), from = Math.max(m.lo, cur);
        k.wall(m.mat?.(sub) ?? m.wall, sub, from === cur ? from - 0.05 : from, m.hi);
        out.push({ e: sub, from, m });
      };
      for (let i = 1; i < n; i++) {
        const c = cover(m, ...e.at(((i + 0.5) * e.len) / n, 0.5));
        if (c !== cur) { emit(start, (i * e.len) / n); start = (i * e.len) / n; cur = c; }
      }
      emit(start, e.len);
    }
    k.cap(m.roof, m.r, m.hi);
    if (m.lo > 0) k.cap(shadeU(m.wall), m.r, m.lo, true);
    k.solidPrism(m.r, m.lo, m.hi);
  }
  s.adopt(out.filter((q) => q.from < 0.5).map((q) => q.e), 5);
  return out;
}
const shadeU = (m: Mat): Mat => ({ ...m, c: shade(m.c, 0.85) });

export function coping(k: Kit, q: Span, m: Mat, d = 0.08, h = 0.25) {
  if (!k.mid) return;
  k.on(q.e, () => k.relief(m, 0, q.m.hi - h, q.e.len, q.m.hi + 0.03, d));
}
