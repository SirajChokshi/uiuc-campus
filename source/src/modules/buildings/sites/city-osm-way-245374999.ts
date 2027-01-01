
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const WHITE = S(0xeeede8), SHINGLE = S(0x5a4a40, SURF.shingle), CHEEK = S(0x4e4038, SURF.siding), FASCIA = S(0x8a7a6c);
const AC = S(0xc9c7c0), GRILLE = S(0x55565a, SURF.louver), VENT = S(0x7c6e59), HOSE = S(0x2c2c2c);
const GREEN = S(0x1f4a38), PAPER = S(0xf2f2ee), CONCRETE = S(0xb3aea4, SURF.concrete), STEEL = S(0x9a9c9c, SURF.metal);

const X0 = -584.75, X1 = -572.6, X2 = -568.2, X3 = -556.05, ZN = -918.45, ZS = -907.65;
const north = edgeAB([X3, ZN], [X0, ZN]), south = edgeAB([X0, ZS], [X3, ZS]), east = edgeAB([X3, ZS], [X3, ZN]), west = edgeAB([X0, ZN], [X0, ZS]);
const H = 8.8;

type Q = [number, number, number];
const q = (k: MassSite, e: Edge, p: Q[], ds: number, dy: number, dn: number) =>
  k.m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dn, dy, e.tz * ds + e.nz * dn);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const ground = (k: MassSite, e: Edge, s: number, o = 0.5) => k.groundY(...pt2(e, s, o));

function hood(k: MassSite) {
  const m = k.m, e = north, b = k.model.base, c = X3 + 570.4, a = c - 1.75, z = c + 1.75;
  const lo = b + 2.75, band = lo + 0.35, hi = b + 6.8, d = 1.1;
  m.paint(SHINGLE);
  q(k, e, [[a, band, d], [z, band, d], [z, hi, 0.02], [a, hi, 0.02]], 0, 0.25, 1);
  m.paint(FASCIA);
  flat(k, e, a, z, lo, band, d);
  m.paint(CHEEK);
  q(k, e, [[a, lo, 0], [a, lo, d], [a, band, d], [a, hi, 0]], -1, 0, 0);
  q(k, e, [[z, lo, 0], [z, lo, d], [z, band, d], [z, hi, 0]], 1, 0, 0);
  if (k.lod > 1) return;
  m.paint(S(0x6e6258));
  q(k, e, [[a, lo, 0], [z, lo, 0], [z, lo, d], [a, lo, d]], 0, -1, 0);
  if (k.lod) return;
  m.paint(FASCIA);
  for (const [s, dir] of [[a - 0.01, -1], [z + 0.01, 1]]) q(k, e, [[s, lo, 0], [s, lo, d], [s, band, d], [s, band, 0]], dir, 0, 0);
  m.paint(S(0x3d332d)).relief(e, a, z, hi - 0.05, hi + 0.08, 0.08, true);
}

function spout(k: MassSite, e: Edge, s: number, top: number) {
  const g = ground(k, e, s);
  k.m.paint(WHITE);
  if (k.lod) { flat(k, e, s - 0.05, s + 0.05, g, top, 0.1); return; }
  k.m.relief(e, s - 0.045, s + 0.045, g + 0.15, top - 0.3, 0.11);
  k.m.ebox(e, s - 0.045, s + 0.045, top - 0.3, top - 0.2, 0, 0.36);
  k.m.ebox(e, s - 0.045, s + 0.045, top - 0.3, top, 0.27, 0.36, 3);
}

function spouts(k: MassSite) {
  const top = k.model.base + H - 0.08;
  for (const [e, x] of [[south, (v: number) => v - X0], [north, (v: number) => X3 - v]] as [Edge, (v: number) => number][])
    for (const seam of [X1, X2]) for (const off of [-0.14, 0.14]) spout(k, e, x(seam) + off, top);
  const s = east.len - 0.22, g = ground(k, east, s);
  spout(k, east, s, top);
  if (!k.lod) k.m.paint(HOSE).ebox(east, s - 1.1, s, g - 0.02, g + 0.1, 0.12, 0.24, 1);
}

function coolers(k: MassSite) {
  const b = k.model.base, fh = H / 3;
  for (const [e, x, flip] of [[south, (v: number) => v - X0, 1], [north, (v: number) => X3 - v, -1]] as [Edge, (v: number) => number, number][])
    for (const [cx, dir] of [[X1 - 2.2, 1], [X2 + 2.2, -1]]) for (let f = 0; f < 3; f++) {
      if (e === north && f === 1 && dir > 0) continue;
      const s = x(cx + dir * 0.52 * (f === 1 ? -1 : 1) * flip), y = b + f * fh + 0.62;
      k.m.paint(AC);
      if (k.lod) { flat(k, e, s - 0.32, s + 0.32, y, y + 0.4, 0.3); continue; }
      k.m.relief(e, s - 0.32, s + 0.32, y, y + 0.4, 0.38);
      k.m.paint(GRILLE);
      flat(k, e, s - 0.27, s + 0.27, y + 0.05, y + 0.35, 0.39);
    }
}

function sign(k: MassSite) {
  const e = east, c = e.len - 1.3, y = k.model.base + 2.3, w = 1.7, a = c - w / 2, z = c + w / 2;
  const rows: [number, number, Surf, string[], string?][] = [
    [0, 0.3, PAPER, ['217.356.8750']], [0.3, 0.95, GREEN, ['105 S. Fourth St.', '1 & 2 bdrm']], [0.95, 1.25, PAPER, ['Green Street'], 'script'],
  ];
  k.m.paint(PAPER).relief(e, a, z, y, y + 1.25, 0.05);
  for (const [p, r, bg, lines, font] of rows) {
    if (bg === GREEN) { k.m.paint(GREEN); flat(k, e, a, z, y + p, y + r, 0.055); }
    if (!k.lod) k.signs.push({ text: lines[0], ...(lines.length > 1 ? { lines } : {}), ...(font ? { font } : {}), p: at(e, c, y + (p + r) / 2, 0.07),
      nx: e.nx, nz: e.nz, w: w - 0.06, h: r - p, fg: bg === GREEN ? PAPER.c : GREEN.c, bg: bg.c, serif: false, lit: false });
  }
}

function vents(k: MassSite) {
  if (k.lod) return;
  const b = k.model.base;
  k.m.paint(VENT);
  for (const [s, y] of [[4.6, 5.5], [5.6, 5.5], [4.5, 2.25]]) k.m.relief(east, s - 0.09, s + 0.09, b + y, b + y + 0.18, 0.07);
  k.m.paint(S(0x6a4a3c)).relief(east, 4.45, 4.6, b + 0.05, b + 0.2, 0.05);
  const g = ground(k, west, 1.2);
  k.m.paint(STEEL).relief(west, 0.6, 1.8, g + 1.1, g + 2.0, 0.18);
  k.m.relief(west, 1.15, 1.25, g - 0.2, g + 1.1, 0.1, true);
  k.m.paint(S(0xc4c8ca, SURF.glass));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) k.m.ebox(west, 0.7 + i * 0.38, 0.9 + i * 0.38, g + 1.22 + j * 0.4, g + 1.44 + j * 0.4, 0.18, 0.3);
}

function walk(k: MassSite) {
  if (k.lod) return;
  const e = north, n = 8, d = 1.3;
  k.m.paint(CONCRETE);
  const y = (s: number) => ground(k, e, s, 0.8) + 0.06;
  for (let i = 0; i < n; i++) {
    const a = -2 + ((e.len + 2) * i) / n, z = -2 + ((e.len + 2) * (i + 1)) / n, ya = y(a), yz = y(z);
    q(k, e, [[a, ya, -0.05], [z, yz, -0.05], [z, yz, d], [a, ya, d]], 0, 1, 0);
    k.m.wall(e, a, z, ya - 0.4, ya, a, ya, d, yz, yz - 0.4);
  }
}

function stoops(k: MassSite) {
  for (const d of k.doors) D.stoop(k, d, { width: 2.2, landing: 1.3, rails: 'none' });
}

export default {
  id: 'osm:way/245374999',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSign: true }); },
  draw(k) {
    stoops(k);
    if (k.mass.part !== 0) return;
    hood(k);
    if (k.lod > 1) return;
    sign(k); spouts(k); coolers(k); vents(k); walk(k);
  },
  collide: stoops,
} satisfies Site;
