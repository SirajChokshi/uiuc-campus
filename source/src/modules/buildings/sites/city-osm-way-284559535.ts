
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const SW: XZ = [-1225.2, -1205.4], SE: XZ = [-1196.1, -1214.5], NE: XZ = [-1200, -1227.1], NW: XZ = [-1229.2, -1218.0];
const S = edgeAB(SW, SE), E = edgeAB(SE, NE), N = edgeAB(NE, NW), W = edgeAB(NW, SW);

const ROOF: Surf = { s: SURF.shingle, c: 0x6c6d70 };
const WOOD: Surf = { s: SURF.wood, c: 0x7a5240 };
const SOFFIT: Surf = { s: SURF.wood, c: 0x5a3e32 };
const SLATS: Surf = { s: SURF.louver, c: 0x4e342a };
const STONE: Surf = { s: SURF.dressed, c: 0xcfc4a8 };
const CONC: Surf = { s: SURF.concrete, c: 0xb9b0a0 };
const MAROON: Surf = { s: SURF.brick_painted, c: 0x6e2e28 };
const BOARD: Surf = { s: SURF.plain, c: 0x7e4e3c };
const IRON: Surf = { s: SURF.plain, c: 0x2c2826 };
const PIPE: Surf = { s: SURF.plain, c: 0x5c4034 };
const VENT: Surf = { s: SURF.metal, c: 0x8c8e90 };

const EAVE = 1.5, RISE = 3.3, HALF = 6.6, GABLET = 3.6, PARAPET = 1.5;
const UP = 6.2, UH = 2.6, LO = 1.3, LH = 2.0, LINE = 4.45;
const dim = (p: Surf, f: number): Surf => ({ s: p.s, c: shade(p.c, f) });

function pane(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, cols: number, frame: number, o: number) {
  const w = Math.round((b - a) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.08, cols, rows: 1, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, glass: 0x3a4248, group: 1, shutter: 0, uneven: 0, lift: 0.2 };
  k.m.paint({ s: SURF.plain, c: frame }, k.kit.id(`dep|${w}|${h}|${cols}|${frame}`, win), b - a).wall(e, a, b, y0, y1, 0, 0, o);
}

function roof(k: MassSite, y: number) {
  const m = k.m, L = S.len, pitch = RISE / HALF;
  const P = (u: number, v: number, h: number): P3 => at(S, u, y + h, -v);
  const drop = -EAVE * pitch * 0.45;
  const gh = RISE - GABLET * pitch, gu = HALF - GABLET, end = L - 0.5;
  const quad = (p: P3[], du: number, dv: number, up = 1) => m.faceTo(p, S.tx * du - S.nx * dv, up, S.tz * du - S.nz * dv);
  m.paint(ROOF);
  for (const sg of [1, -1]) {
    const V = (v: number) => (sg > 0 ? v : 2 * HALF - v);
    quad([P(-EAVE, V(-EAVE), drop), P(end, V(-EAVE), drop), P(end, V(0), 0), P(L - gu, V(gu), gh), P(gu, V(gu), gh)], 0, -sg);
    quad([P(gu, V(gu), gh), P(L - gu, V(gu), gh), P(L - gu, HALF, RISE), P(gu, HALF, RISE)], 0, -sg);
  }
  quad([P(-EAVE, -EAVE, drop), P(-EAVE, 2 * HALF + EAVE, drop), P(gu, HALF + GABLET, gh), P(gu, HALF - GABLET, gh)], -1, 0);
  quad([P(end, 0, 0), P(end, 2 * HALF, 0), P(L - gu, HALF + GABLET, gh), P(L - gu, HALF - GABLET, gh)], 1, 0);
  for (const [u, sg] of [[gu, -1], [L - gu, 1]]) {
    m.paint(WOOD); quad([P(u, HALF - GABLET, gh - 0.05), P(u, HALF + GABLET, gh - 0.05), P(u, HALF, RISE)], sg, 0, 0);
    if (k.lod === 2) continue;
    const f = u + sg * 0.03, g = 2.8;
    m.paint(SLATS); quad([P(f, HALF - g, gh + 0.15), P(f, HALF + g, gh + 0.15), P(f, HALF, gh + 0.15 + g * pitch)], sg, 0, 0);
    if (k.lod) continue;
    const o = u + sg * 0.35;
    m.paint(ROOF);
    for (const s of [-1, 1]) quad([P(u, HALF + s * (GABLET + 0.2), gh - 0.2 * pitch + 0.02), P(o, HALF + s * (GABLET + 0.2), gh - 0.2 * pitch + 0.02), P(o, HALF, RISE + 0.02), P(u, HALF, RISE + 0.02)], 0, s);
    m.paint(dim(WOOD, 1.15));
    for (const s of [-1, 1]) m.beam(P(o, HALF + s * (GABLET + 0.2), gh - 0.2 * pitch - 0.06), P(o, HALF, RISE - 0.06), 0.16);
    m.beam(P(f, HALF, gh), P(f, HALF, RISE - 0.15), 0.1);
    m.beam(P(f, HALF - GABLET + 0.3, gh + 0.1), P(f, HALF + GABLET - 0.3, gh + 0.1), 0.12);
  }
  const ring: [number, number][] = [[end, -EAVE], [-EAVE, -EAVE], [-EAVE, 2 * HALF + EAVE], [end, 2 * HALF + EAVE]];
  const dirs = [[0, -1], [-1, 0], [0, 1]];
  m.paint(WOOD);
  for (let i = 0; i < 3; i++) {
    const [a, b] = [ring[i], ring[i + 1]];
    quad([P(a[0], a[1], drop - 0.24), P(b[0], b[1], drop - 0.24), P(b[0], b[1], drop + 0.02), P(a[0], a[1], drop + 0.02)], dirs[i][0], dirs[i][1], 0);
  }
  for (const sg of [1, -1]) { const V = (v: number) => (sg > 0 ? v : 2 * HALF - v); quad([P(end, V(-EAVE), drop - 0.24), P(end, V(0.3), -0.2), P(end, V(0.3), 0.15), P(end, V(0), 0), P(end, V(-EAVE), drop)], 1, 0, 0); }
  m.paint(SOFFIT);
  quad([P(-EAVE, -EAVE, drop - 0.22), P(end, -EAVE, drop - 0.22), P(end, 0.3, -0.2), P(0.3, 0.3, -0.2)], 0, 0, -1);
  quad([P(-EAVE, 2 * HALF + EAVE, drop - 0.22), P(end, 2 * HALF + EAVE, drop - 0.22), P(end, 2 * HALF - 0.3, -0.2), P(0.3, 2 * HALF - 0.3, -0.2)], 0, 0, -1);
  quad([P(-EAVE, -EAVE, drop - 0.22), P(-EAVE, 2 * HALF + EAVE, drop - 0.22), P(0.3, 2 * HALF - 0.3, -0.2), P(0.3, 0.3, -0.2)], 0, 0, -1);
  if (k.lod === 2) return;
  for (const u of [10.5, 21.5]) {
    const p = P(u, HALF, RISE - 0.3);
    m.paint(VENT).cyl(p[0], p[1], p[2], 0.28, 0.28, 1.0, k.lod ? 6 : 10, false);
    m.paint(dim(VENT, 0.8)).cyl(p[0], p[1] + 1.0, p[2], 0.42, 0.3, 0.35, k.lod ? 6 : 10);
  }
  if (k.lod) return;
  m.paint(WOOD);
  const brace = (e: Edge, s: number) => {
    m.beam(at(e, s, y - 1.5, 0.05), at(e, s, y + drop - 0.2, EAVE - 0.15), 0.12);
    m.beam(at(e, s, y - 0.3, 0.05), at(e, s, y + drop - 0.28, EAVE - 0.15), 0.12);
  };
  for (const e of [S, N]) for (let i = 0; i <= 5; i++) {
    const s = Math.min(e.len - 0.6, Math.max(0.4, (e.len * i) / 5));
    if ((e === S && i === 5) || (e === N && i === 0)) continue;
    brace(e, s);
  }
  for (const s of [0.4, W.len / 3, (2 * W.len) / 3, W.len - 0.4]) brace(W, s);
}

function parapet(k: MassSite, y: number, brick: Surf) {
  const m = k.m, L = E.len, base = k.model.base, top = y + PARAPET;
  m.paint(brick).ebox(E, 0, L, y - 0.7, top, -0.55, 0.02);
  if (k.lod === 2) return;
  m.paint(CONC).ebox(E, -0.04, L + 0.04, top, top + 0.12, -0.55, 0.07);
  const lo = base + 5.6, hi = top - 0.6;
  m.paint(dim(brick, 0.9));
  for (const [a, b] of [[0.9, L / 2 - 0.4], [L / 2 + 0.4, L - 0.9]]) m.wall(E, a, b, lo, hi, a, lo, 0.04);
  m.paint(brick);
  for (const [a, b] of [[0, 0.9], [L / 2 - 0.4, L / 2 + 0.4], [L - 0.9, L]]) m.relief(E, a, b, lo, hi, 0.16, !!k.lod);
  m.relief(E, 0, L, hi, top, 0.16, !!k.lod);
}

function dress(k: MassSite, e: Edge, c: number, w: number, y0: number, h: number, brick: Surf) {
  const m = k.m, a = c - w / 2, b = c + w / 2, n = w > 3.5 ? 3 : 2;
  if (k.lod < 2) {
    m.paint(e === W ? brick : { s: SURF.plain, c: 0xc4bcaa });
    const g = e === W ? 0.16 : 0.1;
    for (let i = 1; i < n; i++) { const x = a + (w * i) / n; if (k.lod) m.wall(e, x - g, x + g, y0, y0 + h, x, y0, 0.03); else m.ebox(e, x - g, x + g, y0, y0 + h, -0.22, 0.02, 3); }
  }
  m.paint(STONE);
  if (k.lod) { m.wall(e, a - 0.12, b + 0.12, y0 - 0.16, y0, 0, 0, 0.08); return; }
  m.relief(e, a - 0.14, b + 0.14, y0 - 0.16, y0, 0.14);
  m.paint(dim(brick, 0.86)).relief(e, a - 0.08, b + 0.08, y0 + h, y0 + h + 0.3, 0.04, true);
  if (k.close) {
    m.paint(dim(brick, 0.7));
    for (let s = a; s < b; s += 0.24) m.wall(e, s, s + 0.02, y0 + h, y0 + h + 0.3, 0, 0, 0.045);
  }
}

function closed(k: MassSite, e: Edge, c: number, w: number, y0: number, h: number, fill: Surf, brick: Surf) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  m.paint(fill).wall(e, a, b, y0, y0 + h, a, y0, 0.05);
  if (k.lod === 2) return;
  m.paint(dim(brick, 0.92));
  m.relief(e, a - 0.2, a, y0, y0 + h, 0.16, !!k.lod);
  m.relief(e, b, b + 0.2, y0, y0 + h, 0.16, !!k.lod);
  m.paint(dim(brick, 0.84)).relief(e, a - 0.2, b + 0.2, y0 + h, y0 + h + 0.32, 0.16, !!k.lod);
}

function longSide(k: MassSite, e: Edge, y: number, brick: Surf, gaps: [number, number, number, number][]) {
  const m = k.m, L = e.len, bay = L / 5, base = k.model.base;
  const cuts = gaps.filter((g) => g[2] < 1.7).sort((p, q) => p[0] - q[0]);
  m.paint(MAROON);
  if (k.lod === 2) { m.wall(e, 0, L, base + 0.9, base + LO - 0.05, 0, 0.9, 0.03); return; }
  let s = 0;
  for (const [a, b, y0] of [...cuts, [L, L, 0, 0]]) {
    if (a > s) m.wall(e, s, a, base + 0.9, base + 1.7, s, 0.9, 0.03);
    if (y0 > 0.95) m.wall(e, a, b, base + 0.9, base + y0, a, 0.9, 0.03);
    s = Math.max(s, b);
  }
  for (let i = 0; i <= 5; i++) {
    const c = Math.min(L - 0.4, Math.max(0.4, i * bay));
    m.paint(brick).relief(e, c - 0.4, c + 0.4, base + 1.7, y - 0.2, 0.14, !!k.lod);
    m.paint(MAROON).relief(e, c - 0.4, c + 0.4, base + 0.9, base + 1.7, 0.14, !!k.lod);
    m.paint(CONC).relief(e, c - 0.42, c + 0.42, base - 0.4, base + 0.9, 0.17, !!k.lod);
    if (!k.lod && i > 0 && i < 5) {
      m.paint(IRON).relief(e, c - 0.12, c + 0.12, base + LINE - 0.5, base + LINE + 0.3, 0.2);
      if (i % 2) m.paint(PIPE).ebox(e, c + 0.5, c + 0.6, base + 0.2, y - 0.25, 0.06, 0.16);
    }
  }
  m.paint(IRON).relief(e, 0.1, L - 0.1, base + LINE, base + LINE + 0.12, 0.17, true);
}

function doorHead(k: MassSite, e: Edge, c: number, w: number, h: number, frame: number, brick: Surf) {
  const base = k.model.base, d = k.doors.find((q) => q.wall.e.nx * e.nx + q.wall.e.nz * e.nz > 0.9);
  const s = d ? (pt2(d.wall.e, d.s)[0] - e.a[0]) * e.tx + (pt2(d.wall.e, d.s)[1] - e.a[1]) * e.tz : c;
  const hw = (d?.w ?? w) / 2, top = d ? d.ground + d.rise + d.h : base + h, foot = d ? d.ground + d.rise : base;
  const fr: Surf = { s: SURF.plain, c: frame };
  if (k.lod === 2) return;
  pane(k, e, s - hw, s + hw, top + 0.1, base + LO + LH, 2, frame, 0.04);
  k.m.paint(fr);
  k.m.relief(e, s - hw - 0.1, s - hw, foot, base + LO + LH, 0.08, !!k.lod);
  k.m.relief(e, s + hw, s + hw + 0.1, foot, base + LO + LH, 0.08, !!k.lod);
  k.m.relief(e, s - hw, s + hw, top, top + 0.1, 0.08, !!k.lod);
  k.m.paint(dim(brick, 0.86)).relief(e, s - hw - 0.15, s + hw + 0.15, base + LO + LH, base + LO + LH + 0.3, 0.08, true);
}

function draw(k: MassSite) {
  const y = k.mass.y1, base = k.model.base, brick = k.detail.style.wall, bay = S.len / 5;
  roof(k, y);
  parapet(k, y, brick);
  const c = (i: number) => (i + 0.5) * bay;
  const gap = (i: number, w: number, y0: number): [number, number, number, number] => [c(i) - w / 2, c(i) + w / 2, y0, 0];
  longSide(k, S, y, brick, [gap(0, 4, LO), gap(1, 2.8, LO), gap(2, 2.8, LO), gap(3, 2.2, 0), gap(4, 2.8, 0.9)]);
  longSide(k, N, y, brick, [gap(0, 2.8, 0.9), gap(1, 2.8, LO), gap(2, 2.8, LO), gap(3, 2.8, LO)]);
  for (const [e, i] of [[S, 4], [N, 0]] as [Edge, number][]) {
    closed(k, e, c(i), 2.8, base + 0.9, 2.5, BOARD, brick);
    if (k.lod < 2) {
      k.m.paint(CONC).relief(e, c(i) - 1.6, c(i) + 1.6, base - 0.4, base + 0.9, 0.2, !!k.lod);
      k.m.paint(STONE);
      for (const sg of [-1, 1]) k.m.relief(e, c(i) + sg * 1.5 - 0.12, c(i) + sg * 1.5 + 0.12, base + 0.9, base + 1.8, 0.2, !!k.lod);
    }
    if (!k.lod) for (let j = 1; j < 5; j++) k.m.paint(dim(BOARD, 0.75)).wall(e, c(i) - 1.4, c(i) + 1.4, base + 0.9 + j * 0.5, base + 0.93 + j * 0.5, 0, 0, 0.06);
  }
  doorHead(k, S, c(3), 2.0, 2.4, 0x3a2c26, brick);
  const wb = W.len / 3;
  doorHead(k, W, 1.5 * wb, 2.0, 2.3, 0xdcdad4, brick);
  closed(k, W, 0.5 * wb, 3.0, base + UP, UH, BOARD, brick);
  if (k.lod === 2) return;
  k.m.paint(STONE).relief(W, 0.5 * wb - 1.7, 0.5 * wb + 1.7, base + UP - 0.16, base + UP, 0.2, !!k.lod);
  k.m.paint(brick);
  for (const a of [0, W.len - 0.7]) k.m.relief(W, a, a + 0.7, base + 0.9, y - 0.2, 0.12, !!k.lod);
  for (let i = 0; i < 5; i++) for (const e of [S, N]) dress(k, e, c(i), 4.0, base + UP, UH, brick);
  dress(k, S, c(0), 4.0, base + LO, LH, brick);
  for (const i of [1, 2]) dress(k, S, c(i), 2.8, base + LO, LH, brick);
  for (const i of [1, 2, 3]) dress(k, N, c(i), 2.8, base + LO, LH, brick);
  dress(k, N, c(4), 2.6, base + 1.9, 1.4, brick);
  dress(k, W, 1.5 * wb, 2.8, base + UP, UH, brick);
  dress(k, W, 2.5 * wb, 2.8, base + UP, UH, brick);
  dress(k, W, 2.5 * wb, 2.8, base + LO, LH, brick);
  if (!k.lod) k.m.paint({ s: SURF.lamp, c: 0xfff0d0 }).relief(S, c(3) - 1.6, c(3) - 1.4, base + 3.9, base + 4.1, 0.15);
}

export default {
  id: 'osm:way/284559535',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', noSign: true }); },
  draw,
} satisfies Site;
