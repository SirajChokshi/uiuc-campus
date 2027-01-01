import { SURF } from '../mesh.ts';
import { bounds, coat, draw, fill, here, surfOf, type Frame } from '../realism/mf-craft-signs-draw.ts';
import { layout, type Layout } from '../realism/mf-craft-signs-type.ts';
import type { Brush } from '../realism/mf-parts-core.ts';

const INK = 0x1d1b1a, WHITE = 0xf2efe8, SIDE = { s: SURF.plain, c: 0x2a2827 };
const FACE: Layout = { face: 'serifBold', h: 0.4, w: 3.5, track: 0.16, stretch: 0.92 };

type P2 = [number, number];
const rounded = (a: number, b: number, y0: number, y1: number, r: number, n: number): P2[] => {
  if (!n) return [[a, y0], [b, y0], [b, y1], [a, y1]];
  const out: P2[] = [];
  for (const [cx, cy, t0] of [[b - r, y0 + r, -1], [b - r, y1 - r, 0], [a + r, y1 - r, 1], [a + r, y0 + r, 2]])
    for (let i = 0; i <= n; i++) { const t = (t0 + i / n) * Math.PI / 2; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  return out;
};

function stroke(g: Brush, pts: P2[], w: number, o: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l * w / 2, uy = (y1 - y0) / l * w / 2;
    g.q([x0 + uy - ux * 0.6, y0 - ux - uy * 0.6, o], [x1 + uy + ux * 0.6, y1 - ux + uy * 0.6, o], [x1 - uy + ux * 0.6, y1 + ux + uy * 0.6, o], [x0 - uy - ux * 0.6, y0 + ux - uy * 0.6, o], [0, 0, 1]);
  }
}

function cabinet(g: Brush, pts: P2[], d: number) {
  g.use(SIDE); g.slab(pts, 0, d - 0.004);
  coat(g, surfOf(WHITE, WHITE, true)); g.sheet(pts, d);
}

function bowl(g: Brush, s: number, y: number, k: number, o: number) {
  const P = (l: P2[]): P2[] => l.map(([x, v]) => [s + x * k, y + v * k]);
  const w = 0.07 * k;
  g.paint(INK, SURF.plain);
  stroke(g, P([[-0.48, -0.12], [0.48, -0.12]]), w, o);
  stroke(g, P([[-0.4, -0.12], [-0.36, -0.28], [-0.24, -0.4], [0.24, -0.4], [0.36, -0.28], [0.4, -0.12]]), w, o);
  stroke(g, P([[-0.46, 0.26], [0.48, 0.44]]), w, o);
  stroke(g, P([[-0.46, 0.33], [0.48, 0.33]]), w, o);
  for (const x of [-0.34, -0.22, -0.1]) stroke(g, P([[x, 0.42], [x + 0.04, 0.2], [x - 0.02, 0.05], [x, -0.12]]), w * 0.9, o);
  const arc = (cx: number, r: number): P2[] => Array.from({ length: 6 }, (_, i) => [cx + Math.cos(i / 5 * Math.PI) * r, -0.12 + Math.sin(i / 5 * Math.PI) * r]);
  stroke(g, P(arc(0.2, 0.17)), w, o);
  stroke(g, P(arc(0.2, 0.06)), w, o);
}

export function susuruSign(on: Frame, s: number, y: number, o: number) {
  const B0 = layout('SUSURU RAMEN', FACE), d = 0.12, pad = 0.055;
  draw(on, bounds(B0, s, y, 0, d + 0.02), { o }, (g) => {
    const B = layout('SUSURU RAMEN', FACE, g.close ? 1 : 2);
    const n = g.close ? 2 : g.hi ? 1 : 0;
    if (g.hi) {
      for (const q of B.glyphs) {
        const a = s + q.x + q.g.x0 * q.sx, b = s + q.x + q.g.x1 * q.sx;
        cabinet(g, rounded(a - pad, b + pad, y + B.y0 - pad, y + B.y1 + pad, 0.07, n), d);
      }
    } else for (const w of B.words) cabinet(g, rounded(s + w.x0 - pad, s + w.x1 + pad, y + B.y0 - pad, y + B.y1 + pad, 0, 0), d);
    g.paint(INK, SURF.plain);
    const lift = g.hi ? 0.006 : 0.02;
    for (const q of B.glyphs) for (const sh of q.g.shapes) fill(g, sh, { ...here(s, y), x: q.x, y: q.y, sx: q.sx, sy: q.sy }, d + lift);
    const ms = s + B.x0 - 0.45;
    cabinet(g, rounded(ms - 0.3, ms + 0.3, y - 0.28, y + 0.28, 0.1, n), d);
    if (g.hi) bowl(g, ms, y, 0.5, d + lift);
    const sy = y + B.y0 - pad - 0.11, T: Layout = { face: 'condensed', h: 0.11, w: 2.5, track: 0.08 };
    const S = layout('SUSHI - BENTO - RAMEN BAR', T, 1), cs = s + 0.25;
    cabinet(g, rounded(cs + S.x0 - 0.08, cs + S.x1 + 0.08, sy - 0.1, sy + 0.1, 0, 0), d * 0.8);
    if (g.hi) {
      g.paint(INK, SURF.plain);
      for (const q of S.glyphs) for (const sh of q.g.shapes) fill(g, sh, { ...here(cs, sy), x: q.x, y: q.y, sx: q.sx, sy: q.sy }, d * 0.8 + lift);
    }
  });
}
