import { SURF, at, edgeAB, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0f0ec };
const TAUPE: Surf = { s: SURF.siding, c: 0x857c76 };
const SEAM: Surf = { s: SURF.plain, c: 0xc4c6c3 };
const INK: Surf = { s: SURF.plain, c: 0x4a423a };
const ZN = -657.9, FRONT = ZN - 0.85, LO = 2.8, HI = 8.6, HW = 1.45;

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function bay(k: MassSite, cx: number) {
  const e = edgeAB([cx + HW, FRONT], [cx - HW, FRONT]), b = k.model.base, W = 2 * HW, t = 0.17, mid = 0.12, m = k.m;
  const win = { ...k.model.detail![0].style.win, frame: WHITE.c };
  const cols = [[t, HW - mid], [HW + mid, W - t]];
  for (const f of [0, 1]) {
    const y = b + LO + f * 2.9;
    for (const [a, c] of cols) {
      quad(m.paint(TAUPE), e, a, c, y + 0.17, y + 1.25, 0.03);
      k.pane(e, a, c, y + 1.42, y + 2.74, 0.03, win, 1, WHITE);
      if (!k.lod) m.paint(WHITE).relief(e, a, c, y + 2.05, y + 2.11, 0.08);
    }
    if (!k.lod) {
      m.paint(WHITE).relief(e, t, W - t, y - (f ? 0.16 : 0), y + 0.17, 0.08);
      m.relief(e, t, W - t, y + 1.25, y + 1.42, 0.08);
    }
  }
  if (k.lod) return;
  m.paint(WHITE).relief(e, 0, t, b + LO, b + HI, 0.08);
  m.relief(e, W - t, W, b + LO, b + HI, 0.08);
  m.relief(e, HW - mid, HW + mid, b + LO, b + HI, 0.08);
  m.relief(e, t, W - t, b + HI - 0.16, b + HI, 0.08);
}

function skirt(k: MassSite) {
  const e = edgeAB([524.85, ZN], [508.6, ZN]), b = k.model.base, m = k.m;
  m.paint(WHITE).relief(e, 0, e.len, b - 0.2, b + 0.12, 0.06);
  if (k.lod || !k.fine) return;
  m.paint(SEAM);
  for (let s = 0.3; s < e.len - 0.1; s += 0.22) quad(m, e, s, s + 0.02, b + 0.12, b + 0.92, 0.03);
}

type Stroke = [number, number][];
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Stroke =>
  Array.from({ length: n + 1 }, (_, i) => { const t = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });

function digits(k: MassSite) {
  const e = edgeAB([524.85, ZN], [508.6, ZN]), b = k.model.base, m = k.m.paint(INK), c = 524.85 - 510.1, w = 0.062, n = k.lod ? 8 : 14;
  const zero = [arc(0, 0, 0.15, 0.27, 0, 360, n)];
  const glyphs: Stroke[][] = [
    [[[-0.13, 0.17], [0.03, 0.31], [0.03, -0.32]]],
    zero, zero,
    [arc(0, 0.14, 0.14, 0.13, 160, -90, n / 2 | 0), arc(0, -0.13, 0.16, 0.14, 90, -160, n / 2 | 0)],
  ];
  glyphs.forEach((g, i) => {
    const y = b + 7.45 - i * 0.9;
    for (const st of g) for (let j = 0; j + 1 < st.length; j++) {
      const [x0, y0] = st[j], [x1, y1] = st[j + 1], l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, q = 0.02;
      const P = (x: number, yy: number, a: number, d: number): P3 => at(e, c + 1.05 * (x + ux * a - uy * d), y + 1.05 * (yy + uy * a + ux * d), 0.04);
      m.faceTo([P(x0, y0, -q, -w), P(x1, y1, q, -w), P(x1, y1, q, w), P(x0, y0, -q, w)], e.nx, 0, e.nz);
    }
  });
}

export default {
  id: 'osm:way/556874147',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw(k) {
    if (k.mass.part !== 0) return;
    for (const cx of [513.0, 518.6]) bay(k, cx);
    if (k.lod === 2) return;
    digits(k);
    skirt(k);
    const north = D.wallsFacing(k, 'N'), walls = D.outerWalls(k);
    D.course(k, north, { y: k.model.base + 0.97, h: 0.1, d: 0.07, color: WHITE });
    D.eaves(k, walls, { frieze: 0.24, fascia: 0.26, color: WHITE });
    D.surround(k, D.windows(k, north), { casing: { width: 0.12, d: 0.09 }, head: false, sill: false, color: WHITE });
    D.surround(k, D.windows(k, walls.filter((w) => !north.includes(w))), { casing: 0.1, head: false, sill: 'wood', color: WHITE });
  },
} satisfies Site;
