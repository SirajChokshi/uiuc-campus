import { SURF, shade, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';
import { Brush, MAT, type P2, type Profile } from '../realism/mf-parts-core.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import { handle } from '../realism/mf-craft-doors-leaf.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { paint, type Build, type Face, type Pen, type Side } from './_irwin-academic-center-kit.ts';

export type { Brush, P2 };
export type Win = CW.WindowOpts;

const pen = new Brush();
export function penOn(p: Pen, e: Edge): Brush {
  pen.on(p.b, e); pen.base = p.base; pen.off = 0; pen.col = false;
  pen.lod = p.lod; pen.hi = p.lod === 0; pen.close = p.close;
  p.b.style = 0; p.b.bay = 0;
  return pen;
}
export function ink(B: Build, i: number, e: Edge, f: (g: Brush) => void, max = 1) { B.add(i, (p) => f(penOn(p, e)), max); }

const box = (F: Face, c: number, w: number, y0: number, y1: number) => { const [s0, s1] = F.span(c - w / 2, c + w / 2); return { s0, s1, y0, y1 }; };

export function win(B: Build, F: Side, c: number, w: number, y0: number, y1: number, o: Win) {
  const r = box(F, c, w, y0, y1);
  if (y1 < F.top - 0.02 && y0 > F.foot) { B.cut(F, r); hole(B, F.i, F.e, r, { reveal: F.w.style.wall, ...o }); return; }
  B.add(F.i, (p) => CW.window(CW.on(p.k, F.w), r, o));
}
export function hole(B: Build, i: number, e: Edge, r: { s0: number; s1: number; y0: number; y1: number }, o: Win) {
  const open: Win = { mount: 'open', ...o };
  B.add(i, (p) => {
    if (p.lod < 2) { CW.window(CW.on(p.k, e), r, open); return; }
    p.b.paint(FAR).wall(e, r.s0, r.s1, p.base + r.y0, p.base + r.y1, 0, 0, 0.03);
  }, 2);
}
const FAR = paint(0x4a5258);
export function holeOn(B: Build, i: number, F: Face, c: number, w: number, y0: number, y1: number, o: Win) { hole(B, i, F.e, box(F, c, w, y0, y1), o); }

export function french(B: Build, F: Side, c: number, w: number, y0: number, y1: number, reveal: Surf, frame: Surf, lit = 1) {
  const r = box(F, c, w, y0, y1), depth = 0.2, f = -depth + 0.06, st = 0.1, foot = 0.2;
  B.cut(F, r);
  const leaf: CW.Light = { stack: [{ size: foot - 0.1, fill: 'panel', fillSurf: frame }, { grid: [2, 6] }], bar: 0.04 };
  hole(B, F.i, F.e, r, { kind: 'fixed', lights: [leaf, leaf], frame, frameW: 0.1, mullion: 0.2, muntin: 0.022, depth, reveal, sill: false, glass: 0x36424c, lit });
  B.add(F.i, (p) => {
    const g = penOn(p, F.e), m = (r.s0 + r.s1) / 2;
    g.use(MAT.stone).box(r.s0, r.s1, y0 - 0.1, y0 + 0.015, -depth, 0.03, 0.01, 8);
    if (g.close) {
      for (const [a, b] of [[r.s0, m - 0.006], [m + 0.006, r.s1]]) {
        g.use(frame).frame(a, b, y0, y1, st + 0.012, f + 0.012, f - 0.03, 0.92, 15, foot);
        g.ring(a + st + 0.012, b - st - 0.012, y0 + foot, y1 - st - 0.012, f + 0.012, 0.015, f - 0.01, true, 0.85, 0.7);
      }
      g.use(frame, 0.35).front(m - 0.006, m + 0.006, y0, y1, f + 0.004);
      g.use(MAT.brass);
      for (const s of [r.s0 + 0.012, r.s1 - 0.012]) for (const y of [0.3, 1.2, y1 - y0 - 0.3]) g.front(s - 0.01, s + 0.01, y0 + y - 0.05, y0 + y + 0.05, f + 0.016);
    }
    handle(g, 'lever', m - 0.06, y0, f + 0.012, -1, MAT.brass);
    handle(g, 'lever', m + 0.06, y0, f + 0.012, 1, MAT.brass);
  }, 0);
}

export function letters(B: Build, i: number, F: Face, text: string, t: number, h: number, o: Signs.LetterOpts) {
  B.add(i, (p) => Signs.lettering(Signs.frame(p.k, F.e, B.base), text, F.s(t), h, p.close ? o : { ...o, style: 'flat' }));
}

export function soldiers(g: Brush, brick: Surf, s0: number, s1: number, y: number, h = 0.2, d = 0.015) {
  if (!g.hi) return;
  g.use(brick, 0.93);
  const run = (a: number, b: number) => {
    const i0 = g.v(a, y, d, 0, 0, 1, 1, y, a), i1 = g.v(b, y, d, 0, 0, 1, 1, y, b), i2 = g.v(b, y + h, d, 0, 0, 1, 1, y + h, b), i3 = g.v(a, y + h, d, 0, 0, 1, 1, y + h, a);
    g.m.q(i0, i1, i2, i3);
  };
  run(s0, s1);
  if (!g.close) return;
  g.quad([s0, y + h, d, s1, y + h, d, s1, y + h, 0, s0, y + h, 0], 0, 1, 0);
  g.quad([s0, y, d, s1, y, d, s1, y, 0, s0, y, 0], 0, -1, 0, 0.6);
}

export function blind(B: Build, F: Side, c: number, w: number, y0: number, y1: number, brick: Surf) {
  const r = box(F, c, w, y0, y1), d = -0.05;
  B.cut(F, r);
  B.add(F.i, (p) => {
    if (p.lod > 0) { p.b.paint({ c: shade(brick.c, 0.94), s: brick.s }).wall(F.e, r.s0, r.s1, p.base + y0, p.base + y1, 0, 0, 0.02); return; }
    const g = penOn(p, F.e);
    g.use(brick).ring(r.s0, r.s1, y0, y1, 0, 0, d, true, 0.95, 0.75);
    g.use(brick, 0.93).front(r.s0, r.s1, y0, y1, d);
    g.use(brick, 0.95).cheek([[d, y0 - 0.08], [0.04, y0 - 0.08], [0.04, y0 - 0.01], [d, y0 + 0.02]], r.s0 - 0.05, r.s1 + 0.05, 1, true);
    soldiers(g, brick, r.s0 - 0.04, r.s1 + 0.04, y1);
  }, 2);
}

export function mould(g: Brush, P: P2[], sec: Profile, closed = false, ao = 1, smooth = true) {
  const Q = closed ? [...P, P[0]] : P, n = Q.length, N: P2[] = [];
  for (let i = 0; i < n - 1; i++) { const x = Q[i + 1][0] - Q[i][0], y = Q[i + 1][1] - Q[i][1], l = Math.hypot(x, y) || 1; N.push([-y / l, x / l]); }
  const M = Q.map((_, i): P2 => {
    const a = N[i - 1] ?? (closed ? N[n - 2] : N[0]), b = N[i] ?? (closed ? N[0] : N[n - 2]), k = 1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
  });
  g.sweep(n, sec, (i, a, b) => [Q[i][0] + M[i][0] * a, Q[i][1] + M[i][1] * a, b], (i) => [N[i][0], N[i][1], 0], () => [0, 0, 1], -1, ao, smooth);
}

export function cage(g: Brush, s: number, y: number, o: number, k = 1) {
  const r0 = 0.085 * k, r1 = 0.14 * k, lo = y - 0.2 * k, hi = y + 0.16 * k, n = 6;
  g.use(MAT.lamp).lathe(s, o, [[r0, lo], [r1, hi]], n, 1, true);
  g.use(MAT.iron);
  if (!g.close) { g.lathe(s, o, [[r1 * 1.2, hi], [0, hi + 0.2 * k]], n, 1, true); if (g.hi) g.lathe(s, o, [[0, lo - 0.12 * k], [r0 + 0.02, lo]], n, 1, true); return; }
  g.lathe(s, o, [[0, lo - 0.16 * k], [0.025 * k, lo - 0.1 * k], [0.02 * k, lo - 0.07 * k], [r0 + 0.02 * k, lo - 0.02 * k], [r0 + 0.02 * k, lo + 0.01 * k]], n, 1, true);
  g.lathe(s, o, [[r1, hi - 0.01 * k], [r1 + 0.035 * k, hi], [r1 + 0.035 * k, hi + 0.03 * k], [r1 * 0.6, hi + 0.1 * k], [0.03 * k, hi + 0.2 * k], [0.045 * k, hi + 0.24 * k], [0, hi + 0.33 * k]], n, 1, true);
  const at = (j: number, r: number, h: number): P3 => { const t = (j / n) * Math.PI * 2; return [s + Math.cos(t) * r, h, o + Math.sin(t) * r]; };
  for (let j = 0; j < n; j++) {
    g.bar(at(j, r0 + 0.006, lo), at(j, r1 + 0.006, hi), 0.018 * k);
    if (g.close) g.bar(at(j, r1 + 0.008, hi - 0.07 * k), at(j + 1, r1 + 0.008, hi - 0.07 * k), 0.012 * k);
  }
}

function curl(g: Brush, s: number, o: number, y: number, r: number, a0: number, dir: number) {
  const pts: P3[] = [], n = g.close ? 12 : 7;
  for (let i = 0; i <= n; i++) { const u = i / n, t = a0 + dir * u * 5.4, q = r * (1 - 0.7 * u); pts.push([s, y + Math.sin(t) * q, o + Math.cos(t) * q]); }
  g.tube(pts, 0.011, 4, false);
}

export function bracketLamp(g: Brush, s: number, y: number) {
  const out = 0.36, top = y + 0.52;
  cage(g, s, y, out, 1.05);
  g.use(MAT.iron);
  g.slab([[s, top - 0.55], [s + 0.06, top - 0.4], [s + 0.06, top + 0.05], [s, top + 0.16], [s - 0.06, top + 0.05], [s - 0.06, top - 0.4]], 0, 0.025);
  g.bar([s, top, 0], [s, top, out + 0.1], 0.03);
  g.bar([s, y + 0.3, out], [s, top, out], 0.02);
  if (!g.hi) return;
  g.bar([s, top - 0.3, 0.02], [s, top, 0.2], 0.022);
  g.ball(s, top, out + 0.12, 0.03, 6);
  curl(g, s, 0.09, top + 0.09, 0.09, -Math.PI / 2, -1);
  curl(g, s, 0.075, top - 0.08, 0.07, Math.PI / 2, 1);
  for (const sd of [-1, 1]) for (const [y0, r, dir] of [[top + 0.02, 0.075, 1], [top - 0.42, 0.06, -1]]) {
    const pts: P3[] = [], n = g.close ? 10 : 6;
    for (let i = 0; i <= n; i++) { const u = i / n, t = Math.PI + dir * u * 5.2, q = r * (1 - 0.65 * u); pts.push([s + sd * (0.05 + r + Math.cos(t) * q), y0 + Math.sin(t) * q, 0.03]); }
    g.tube(pts, 0.011, 4, false);
  }
}

export function pendant(g: Brush, s: number, top: number, o: number, drop = 0.85) {
  const y = top - drop;
  cage(g, s, y, o, 0.95);
  g.use(MAT.iron).bar([s, y + 0.28, o], [s, top, o], 0.022);
  if (g.close) g.lathe(s, o, [[0, top - 0.05], [0.09, top - 0.01], [0.09, top]], 8);
}

export function stations(a: number, c: number, step: number, keep: number[] = []) {
  const n = Math.max(1, Math.round((c - a) / step)), out = [a, c, ...keep];
  for (let i = 1; i < n; i++) { const t = a + ((c - a) * i) / n; if (keep.every((k) => Math.abs(k - t) > step * 0.4)) out.push(t); }
  return out.sort((p, q) => p - q);
}

export function sweepPlan(b: MeshBuf, Y: number, path: XZ[], sec: XZ[], surf: Surf, tone?: (u: number, h: number) => number) {
  const n = path.length, N: XZ[] = [], U = [0];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    N.push([-(c[1] - a[1]) / l, (c[0] - a[0]) / l]);
    if (i) U.push(U[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  b.paint(surf);
  for (let k = 0; k + 1 < sec.length; k++) {
    const [o0, h0] = sec[k], [o1, h1] = sec[k + 1], l = Math.hypot(o1 - o0, h1 - h0) || 1, nh = (h1 - h0) / l, ny = -(o1 - o0) / l, i0 = b.nv;
    for (let i = 0; i < n; i++) for (const [o, h] of [sec[k], sec[k + 1]]) {
      if (tone) b.col = shade(surf.c, tone(U[i], h));
      b.v(path[i][0] + N[i][0] * o, Y + h, path[i][1] + N[i][1] * o, N[i][0] * nh, ny, N[i][1] * nh, U[i], Y + h - o);
    }
    for (let i = 0; i + 1 < n; i++) {
      const a = i0 + i * 2;
      b.q(a, a + 2, a + 3, a + 1);
    }
  }
  b.col = surf.c;
}

export const GLOW = paint(0xffc98a, SURF.lamp);
