import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const BLUE: Surf = { s: SURF.plain, c: 0x8e9aa4 };
const STONE: Surf = { s: SURF.dressed, c: 0xeee4d0 };
const NORTH = edgeAB([1323.1, 648.3], [1310.7, 648.3]);

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, d);
const arc = (c: number, r: number, y: number, rise: number, i: number, n: number): [number, number] => {
  const t = Math.PI * (1 - i / n);
  return [c + r * Math.cos(t), y + rise * Math.sin(t)];
};
const face = (k: MassSite, e: Edge, pts: [number, number][], d: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, d)), e.nx, 0, e.nz);
const half = (c: number, r: number, y: number, rise: number, n: number) => Array.from({ length: n + 1 }, (_, i) => arc(c, r, y, rise, i, n));

function arched(k: MassSite, c: number) {
  const m = k.m, e = NORTH, y = k.model.base + 0.85, top = y + 1.55, h = 0.75, n = k.lod ? 6 : 12;
  m.paint(WHITE);
  quad(k, e, c - h, c + h, y, top, 0.03);
  face(k, e, half(c, h, top, h, n), 0.03);
  m.paint(BLUE);
  for (const s of [-1, 1]) {
    const a = c + s * (h + 0.03), b = c + s * (h + 0.5);
    if (k.lod === 2) quad(k, e, Math.min(a, b), Math.max(a, b), y, top, 0.04);
    else m.relief(e, Math.min(a, b), Math.max(a, b), y, top, 0.06, k.lod > 0);
  }
  if (k.lod === 2) return;
  const win = { ...k.detail.style.win, frame: WHITE.c };
  for (const s of [-1, 1]) {
    const w = c + s * 0.35;
    k.pane(e, w - 0.27, w + 0.27, y + 0.08, top - 0.05, 0.04, win, MODE.punched);
    if (k.lod) continue;
    m.paint(WHITE);
    for (const t of [-0.09, 0.09]) quad(k, e, w + t - 0.012, w + t + 0.012, y + 0.08, top - 0.05, 0.05);
    for (let j = 1; j < 5; j++) quad(k, e, w - 0.27, w + 0.27, y + 0.08 + j * 0.284, y + 0.105 + j * 0.284, 0.05);
  }
  m.paint(STONE).relief(e, c - h - 0.06, c + h + 0.06, y - 0.1, y, 0.1, k.lod > 0);
}

function door(k: MassSite, e: Edge, c: number, y: number, top: number, d: number) {
  const m = k.m, a = c - 0.36, b = c + 0.36, lo = y + 0.5, hi = y + 2.0;
  m.paint(WHITE); quad(k, e, c - 0.62, c + 0.62, y, top, d);
  m.paint({ s: SURF.plain, c: 0x2c3034 }); quad(k, e, a - 0.04, b + 0.04, lo - 0.04, hi + 0.04, d + 0.01);
  m.paint({ s: SURF.plain, c: 0x56626a }); quad(k, e, a, b, lo, hi, d + 0.02);
  m.paint(BLUE); quad(k, e, a, b, y + 0.14, y + 0.34, d + 0.01);
  if (k.lod) return;
  m.paint({ s: SURF.plain, c: 0xd8d8d4 });
  for (const q of [1, 2]) quad(k, e, a + q * 0.24 - 0.015, a + q * 0.24 + 0.015, lo, hi, d + 0.03);
  for (let j = 1; j < 5; j++) quad(k, e, a, b, lo + j * 0.3 - 0.015, lo + j * 0.3 + 0.015, d + 0.03);
}

function entry(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || o.seat === undefined) return;
  const m = k.m, e = o.wall.e, [a, b] = o.room, c = (a + b) / 2, back = o.seat, R = (b - a) / 2, r = 0.72;
  const wall = k.detail.style.wall, y = o.ground + o.rise, ceil = k.model.base + 3.3, spring = y + 2.3, rise = Math.min(0.66, ceil - spring - 0.05);
  const n = k.lod === 2 ? 4 : k.lod ? 8 : 14, A = half(c, r, spring, rise, n);
  m.paint(wall);
  quad(k, e, a, c - r, spring, ceil + 0.02, 0); quad(k, e, c + r, b, spring, ceil + 0.02, 0);
  for (let i = 0; i < n; i++) {
    const [s0, y0] = A[i], [s1, y1] = A[i + 1];
    face(k, e, [[s0, y0], [s1, y1], [s1, ceil + 0.02], [s0, ceil + 0.02]], 0);
    if (k.lod < 2) m.faceTo([at(e, s0, y0, 0), at(e, s1, y1, 0), at(e, s1, y1, back), at(e, s0, y0, back)], e.tx * (y0 - y1), -(s1 - s0), e.tz * (y0 - y1));
  }
  if (k.lod === 2) return;
  for (const [s0, s1] of [[a, c - r], [c + r, b]]) m.faceTo([at(e, s0, spring, 0), at(e, s1, spring, 0), at(e, s1, spring, back), at(e, s0, spring, back)], 0, -1, 0);
  m.paint({ s: wall.s, c: shade(wall.c, 0.9) });
  for (let i = 0; i < n; i++) face(k, e, [A[i], A[i + 1], arc(c, r + 0.2, spring, rise + 0.2, i + 1, n), arc(c, r + 0.2, spring, rise + 0.2, i, n)], 0.02);
  m.paint({ s: SURF.plain, c: 0xd8d2c4 }); face(k, e, A, back + 0.02);
  m.paint(wall); quad(k, e, c - r, c + r, spring - 0.02, spring + 0.16, back + 0.03);
  const d = back + 0.22;
  door(k, e, c, y, spring, d);
  m.paint(WHITE);
  for (const s of [-1, 1]) {
    const u = c + s * 0.62, v = c + s * (R - 0.12);
    quad(k, e, Math.min(u, v), Math.max(u, v), y, spring, d - 0.1);
    m.paint({ s: SURF.plain, c: 0x3a4248 }); quad(k, e, Math.min(u, v) + 0.12, Math.max(u, v) - 0.12, y + 0.5, y + 2.0, d - 0.09); m.paint(WHITE);
    const [x, z] = pt2(e, c + s * 0.86, -0.2);
    m.cyl(x, y, z, 0.13, 0.11, spring - y, k.lod ? 6 : 12);
    if (!k.lod) { m.cyl(x, y, z, 0.17, 0.16, 0.14, 12); m.box(x, spring - 0.1, z, 0.34, 0.1, 0.34, 1, 0, 2); }
  }
  m.paint(STONE);
  for (const s of [-1, 1]) face(k, e, Array.from({ length: 12 }, (_, i): [number, number] => [c + s * 1.4 + 0.17 * Math.cos(i * 0.5236), spring + 0.5 + 0.17 * Math.sin(i * 0.5236)]), 0.03);
  if (!k.lod) {
    const [x, z] = pt2(e, c, -0.35);
    m.paint({ s: SURF.metal, c: 0x2a2a2a }).cyl(x, spring + 0.42, z, 0.012, 0.012, 0.25, 4, false);
    m.cyl(x, spring + 0.2, z, 0.07, 0.09, 0.24, 6);
  }
}

function stoop(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || o.seat === undefined) return;
  k.m.paint({ s: SURF.concrete, c: 0x8a8c8c }).ebox(o.wall.e, o.room[0], o.room[1], o.ground - 0.6, o.ground + o.rise, o.seat, 0.4, 1);
}

function balustrade(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, { minX, maxX, minZ, maxZ } = k.mass.box, y = k.mass.y1, west = minX < 1310, i = 0.15;
  const inner = west ? maxX : minX, outer = west ? minX + i : maxX - i;
  const runs: [number, number, number, number][] = [[inner, minZ + i, outer, minZ + i], [outer, minZ + i, outer, maxZ - i], [outer, maxZ - i, inner, maxZ - i]];
  m.paint(WHITE);
  for (const [x0, z0, x1, z1] of runs) {
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    m.box(cx, y, cz, L + 0.2, 0.14, 0.24, ux, uz); m.box(cx, y + 0.68, cz, L + 0.24, 0.12, 0.28, ux, uz, 0);
    const n = Math.round(L / (k.lod ? 0.6 : 0.24));
    for (let j = 1; j < n; j++) {
      const x = x0 + (ux * L * j) / n, z = z0 + (uz * L * j) / n;
      if (k.lod) m.box(x, y + 0.14, z, 0.16, 0.54, 0.12, ux, uz, 3);
      else { m.cyl(x, y + 0.14, z, 0.06, 0.075, 0.2, 4, false); m.cyl(x, y + 0.34, z, 0.075, 0.04, 0.34, 4, false); }
    }
  }
  for (const z of [minZ + i, maxZ - i]) m.box(outer, y, z, 0.32, 0.88, 0.32);
}

function grounds(k: MassSite) {
  if (k.lod === 2) return;
  const n = k.lod ? 4 : 14, z0 = 627.4, z1 = 647.0, x = 1316.9;
  const P = (dx: number, i: number): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x + dx, k.groundY(x + dx, z) + 0.07, z]; };
  k.m.paint({ s: SURF.concrete, c: 0x8e8a82 });
  for (let i = 0; i < n; i++) k.m.faceTo([P(-0.85, i), P(0.85, i), P(0.85, i + 1), P(-0.85, i + 1)], 0, 1, 0);
}

function build(k: MassSite) {
  const p = k.mass.part;
  if (p > 1) { balustrade(k); return; }
  D.eaves(k, D.outerWalls(k), { frieze: 0.35, color: WHITE });
  if (p === 0) { arched(k, 1.7); arched(k, 10.7); }
  else { entry(k); if (k.lod < 2) stoop(k); grounds(k); }
}

export default {
  id: 'osm:way/402081526',
  keepCorrections: true,
  style(st) { st.bands = false; },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', bands: true, noLamp: 'all' });
    for (const o of model.doors ?? []) {
      o.rise = 0.15;
      const e = o.wall.e;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: o.ground + o.rise }];
    }
    model.detail?.forEach((d, i) => {
      if (model.masses[i].part === 1) for (const w of d.walls) (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 });
    });
  },
  draw: build,
  collide: stoop,
} satisfies Site;
