import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CONC = { s: SURF.concrete, c: 0xa39d92 };
const IRON = { s: SURF.metal, c: 0x262626 };
const WHITE = { s: SURF.plain, c: 0xeeece6 };
const LEAF = { s: SURF.plain, c: 0xe4e2dc };
const PANEL = { s: SURF.plain, c: 0xcfcbc3 };
const SCREEN = { s: SURF.plain, c: 0x5a4a3e };
const GLASS = { s: SURF.glass, c: 0x2a3034 };
const BRASS = { s: SURF.metal, c: 0xb09050 };
const HALF = 2.5, LAND = 1.3, FLIGHT = 1.45, TREAD = 0.3, GAP = 1.75;

const face = (k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => k.m.wall(e, a, b, lo, hi, 0, 0, o);
function bar(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, d: number) {
  if (k.lod) face(k, e, a, b, lo, hi, d); else k.m.relief(e, a, b, lo, hi, d);
}

function door(k: MassSite, e: Edge, c: number, y: number, h: number, grid: boolean) {
  const m = k.m, hw = 0.5, t = 0.13, top = y + h, z = grid ? 0.1 : 0;
  m.paint(LEAF); face(k, e, c - hw, c + hw, y, top, z + 0.06);
  m.paint(WHITE);
  bar(k, e, c - hw - t, c - hw, y, top, z + 0.14); bar(k, e, c + hw, c + hw + t, y, top, z + 0.14); bar(k, e, c - hw - t, c + hw + t, top, top + 0.15, z + 0.14);
  if (grid) {
    m.paint(GLASS); face(k, e, c - 0.32, c + 0.32, y + 1.05, top - 0.18, z + 0.075);
    if (k.lod) return;
    m.paint(WHITE);
    for (const i of [1, 2]) {
      const s = c - 0.32 + (i * 0.64) / 3, v = y + 1.05 + (i * (h - 1.23)) / 3;
      face(k, e, s - 0.02, s + 0.02, y + 1.05, top - 0.18, z + 0.085); face(k, e, c - 0.32, c + 0.32, v - 0.02, v + 0.02, z + 0.085);
    }
    m.paint(PANEL);
    for (const sg of [-1, 1]) face(k, e, c + sg * 0.19 - 0.12, c + sg * 0.19 + 0.12, y + 0.25, y + 0.85, z + 0.07);
  } else {
    m.paint(SCREEN); face(k, e, c - 0.38, c + 0.38, y + 0.6, top - 0.12, z + 0.075);
    if (k.lod) return;
    m.paint(WHITE); face(k, e, c - 0.38, c + 0.38, y + 1.2, y + 1.25, z + 0.085);
  }
  m.paint(BRASS).relief(e, c - 0.44, c - 0.39, y + 0.95, y + 1.05, z + 0.12);
}

function entry(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o || k.lod === 2) return;
  const m = k.m, e = o.wall.e, y = o.ground + o.rise, top = y + o.h, c = o.s;
  door(k, e, c, y, o.h, true);
  for (const sg of [-1, 1]) door(k, e, c + sg * GAP, y, o.h, false);
  const cy = top + 0.4, a = c - 2.7, b = c + 2.7, d = 1.6;
  m.paint(WHITE).ebox(e, a, b, cy, cy + 0.4, 0, d);
  if (!k.lod) {
    m.paint(PANEL).wall(e, a, b, cy + 0.33, cy + 0.4, 0, 0, d + 0.01);
    m.paint(WHITE);
    for (const s of [a + 0.3, c, b - 0.3]) m.beam(at(e, s, cy - 0.35, 0.02), at(e, s, cy, 0.6), 0.07);
  }
  m.paint(WHITE);
  for (const { q, inner } of k.detail.roof.eaves) {
    if (inner) continue;
    const [p, , u, v] = q;
    const ox = v[0] - p[0], oz = v[2] - p[2], l = Math.hypot(ox, oz) || 1;
    const F = (w: P3, h: number): P3 => [w[0] + (ox / l) * 0.03, w[1] - h, w[2] + (oz / l) * 0.03];
    m.faceTo([F(v, -0.02), F(u, -0.02), F(u, 0.24), F(v, 0.24)], ox, 0, oz);
  }
  const wins = D.windows(k, o.wall, { all: true });
  D.sill(k, wins, { kind: 'brick', h: 0.08, d: 0.05, ext: 0.05 });
  if (!k.lod) for (const w of wins) if (w.width > 1.5) {
    const n = w.width > 2.3 ? 3 : 2;
    m.paint(WHITE);
    for (let i = 1; i < n; i++) { const s = w.s0 + (i * w.width) / n; m.relief(e, s - 0.05, s + 0.05, w.y0, w.y1, 0.03, true); }
  }
}

function rail(k: MassSite, pts: P3[]) {
  const m = k.m, up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
  for (const p of pts) m.beam(p, up(p, 0.9), 0.04);
  for (let i = 1; i < pts.length; i++) { m.beam(up(pts[i - 1], 0.9), up(pts[i], 0.9), 0.045); m.beam(up(pts[i - 1], 0.45), up(pts[i], 0.45), 0.03); }
}

function stoop(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const m = k.m, e = o.wall.e, c = o.s, g = o.ground, y = g + o.rise;
  const n = Math.max(1, Math.ceil(o.rise / 0.18)), r = o.rise / n, out = LAND + (n - 1) * TREAD;
  const a = c - FLIGHT, b = c + FLIGHT;
  if (k.col) {
    m.ebox(e, c - HALF, c + HALF, g - 1, y, 0, LAND, 1);
    m.faceTo([at(e, a, y, LAND), at(e, b, y, LAND), at(e, b, g, out + TREAD), at(e, a, g, out + TREAD)], 0, 1, 0);
    return;
  }
  m.paint(CONC).ebox(e, c - HALF, c + HALF, g - 1.2, y + 0.01, 0, LAND, 1);
  if (k.lod) {
    m.faceTo([at(e, a, y, LAND), at(e, b, y, LAND), at(e, b, g, out), at(e, a, g, out)], 0, 1, 0);
    for (const [s, sg] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, g - 1, LAND), at(e, s, y, LAND), at(e, s, g, out), at(e, s, g - 1, out)], e.tx * sg, 0, e.tz * sg);
    return;
  }
  for (let i = 1; i < n; i++) m.ebox(e, a, b, g - 1.2, y - i * r, LAND + (i - 1) * TREAD, LAND + i * TREAD, 1);
  m.paint(IRON);
  for (const sg of [-1, 1]) {
    const s = c + sg * (FLIGHT - 0.08), t = c + sg * (HALF - 0.08);
    rail(k, [at(e, t, y, 0.1), at(e, t, y, LAND - 0.08), at(e, s, y, LAND - 0.08), at(e, s, g + r, out - 0.15)]);
  }
}

export default {
  id: 'osm:way/1275406728',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSign: true });
    const o = model.doors?.find((d) => d.main);
    if (!o) return;
    const e = o.wall.e;
    model.terraces = [{ at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: HALF, hd: 1 }];
  },
  draw(k) { stoop(k); entry(k); },
  collide: stoop,
} satisfies Site;
