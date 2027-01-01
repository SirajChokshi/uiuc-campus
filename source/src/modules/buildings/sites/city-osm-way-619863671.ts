import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const paint = (c: number): Surf => ({ s: SURF.plain, c });
const WHITE = paint(0xf1f2f2);
const BLACK = paint(0x15171a);
const WALL = paint(0x2c66c0);
const BLUE = paint(0x3a78cc);
const ORANGE = paint(0xe8742a);
const INK = paint(0x1f5fae);
const DARK = paint(0x1d2329);
const PAVING: Surf = { s: SURF.concrete, c: 0xa9a49b };
const RAINBOW = [0x2f8fd8, 0x3aa655, 0x9cc63a, 0xf2d22e, 0xf08a24, 0xe0302a, 0xc22a6a].map(paint);

const FRONT = edgeAB([-521.3, -996.4], [-503.6, -996.6]);
const ENTRY = edgeAB([-521.44, -1006.2], [-521.33, -998.2]);
const GLASS = 0.29, SKIN = 0.63, FACE = 0.63, BAND = 2.6;
const CORNER = 9.8 + SKIN;

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, a: number, b: number, k: number) =>
  m.faceTo([at(e, s, y0, a), at(e, s, y0, b), at(e, s, y1, b), at(e, s, y1, a)], e.tx * k, 0, e.tz * k);
const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, a: number, b: number, up: number) =>
  m.faceTo([at(e, s0, y, a), at(e, s1, y, a), at(e, s1, y, b), at(e, s0, y, b)], 0, up, 0);

function skin(k: MassSite) {
  const { m } = k, b = k.model.base, lo = b - 0.5, mid = b + BAND, top = k.top, lite = k.lod > 0;
  const left = -SKIN - 0.01;
  m.paint(WALL);
  quad(m, FRONT, left, 1.3, lo, mid, SKIN);
  quad(m, FRONT, 8.6, 10.61, lo, mid, SKIN);
  quad(m, FRONT, 15.64, 17.72, lo, mid, SKIN);
  quad(m, FRONT, 10.61, 15.64, lo, b + 0.9, SKIN);
  cheek(m, FRONT, 17.72, lo, mid, -0.1, SKIN, 1);
  cheek(m, FRONT, 10.61, b + 0.9, mid, 0.27, SKIN, 1);
  cheek(m, FRONT, 15.64, b + 0.9, mid, 0.27, SKIN, -1);
  if (!lite) slab(m, FRONT, 10.61, 15.64, b + 0.9, 0.27, SKIN, 1);
  quad(m, ENTRY, -0.02, 0.4, lo, mid, SKIN);
  quad(m, ENTRY, 3.86, 5.55, lo, mid, SKIN);
  quad(m, ENTRY, 6.75, CORNER, lo, mid, SKIN);
  cheek(m, ENTRY, -0.02, lo, mid, -0.1, SKIN, -1);
  cheek(m, ENTRY, 5.55, lo, mid, 0.12, SKIN, 1);
  cheek(m, ENTRY, 6.75, lo, mid, 0.12, SKIN, -1);

  m.paint(WHITE);
  const end = 9.8 + FACE;
  quad(m, FRONT, -FACE - 0.01, 17.72, mid, top, FACE);
  quad(m, ENTRY, -0.02, end, mid, top, FACE);
  cheek(m, FRONT, 17.72, mid, top, -0.1, FACE, 1);
  cheek(m, ENTRY, -0.02, mid, top, -0.1, FACE, -1);
  slab(m, FRONT, -FACE - 0.01, 17.72, top, -0.3, FACE, 1);
  slab(m, ENTRY, -0.02, end, top, -0.3, FACE, 1);
  if (!lite) { slab(m, FRONT, 1.3, 15.64, mid, 0.25, FACE, -1); slab(m, ENTRY, 0.4, 6.75, mid, 0.1, FACE, -1); }
}

const BARE = { depth: 0.01, layers: 1, markColor: 0xe9e6df, shadow: 0x777777 };
const letter = (k: MassSite, e: Edge, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number) =>
  k.signs.push({ text, p: at(e, s, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit: false, bare: BARE });

function front(k: MassSite) {
  const { m, lod } = k, e = FRONT, b = k.model.base, O = SKIN, G = 0.44;
  const s0 = 2.1, s1 = 7.05, c = (s0 + s1) / 2, hw = (s1 - s0) / 2, sill = b + 0.5, rise = 2.05, top = b + BAND;
  const n = lod ? 10 : 20;
  const A = (i: number) => { const t = Math.PI * (1 - i / n); return [c + hw * Math.cos(t), sill + rise * Math.sin(t)]; };
  quad(m.paint({ s: SURF.glass, c: 0x3a434b }), e, s0, s1, sill, b + 0.92, G);
  m.paint(WHITE);
  for (let i = 0; i < n; i++) {
    const [a, ya] = A(i), [d, yd] = A(i + 1);
    m.faceTo([at(e, a, ya, O), at(e, d, yd, O), at(e, d, top, O), at(e, a, top, O)], e.nx, 0, e.nz);
    if (!lod) m.faceTo([at(e, a, ya, 0.27), at(e, d, yd, 0.27), at(e, d, yd, O), at(e, a, ya, O)], e.tx * (ya - yd), -(d - a), e.tz * (ya - yd));
  }
  quad(m, e, 1.3, s0, b - 0.5, top, O);
  quad(m, e, s1, 8.6, b - 0.5, top, O);
  quad(m, e, s0, s1, b - 0.5, sill, O);
  if (!lod) slab(m, e, s0, s1, sill, G, O, 1);
  const w = 1.5;
  for (const x of [3.07, 4.57, 6.08]) quad(m, e, x - 0.05, x + 0.05, sill, top, G + 0.03);

  quad(m.paint(ORANGE), e, s0, s1, b + 1.2, b + 1.32, G + 0.015);
  quad(m, e, 10.61, 15.64, b + 0.9, b + 1.1, GLASS);
  quad(m.paint(INK), e, 10.61, 15.64, b + 1.1, b + 1.4, GLASS);
  if (lod) return;
  quad(m, e, c + w + 0.12, c + 2 * w, b + 1.32, b + 2.2, G + 0.015);
  quad(m.paint(paint(0x8d9299)), e, c - w + 0.12, c - 0.12, b + 1.32, b + 2.3, G + 0.015);
  quad(m.paint(paint(0x3d4a3a)), e, c + 0.12, c + w - 0.12, b + 1.32, b + 2.3, G + 0.015);
  quad(m.paint(paint(0xd8c23a)), e, c + 0.3, c + w - 0.3, b + 1.55, b + 1.9, G + 0.02);
  m.paint(WHITE);
  for (const s of [11.3, 14.6]) quad(m, e, s - 0.4, s + 0.4, b + 1.45, b + 1.8, GLASS);
}

function hoods(k: MassSite) {
  const { m } = k, e = FRONT, b = k.model.base;
  for (const [a0, d0] of [[1.68, 7.47], [10.73, 15.52]]) {
    const a = a0 - 0.03, d = d0 + 0.03, hi = b + 3.35, lip = b + 2.48, lo = b + 2.02, o0 = FACE - 0.01, o1 = 1.55;
    m.paint(BLACK).faceTo([at(e, a, hi, o0), at(e, d, hi, o0), at(e, d, lip, o1), at(e, a, lip, o1)], e.nx, 1, e.nz);
    for (const [s, g] of [[a, -1], [d, 1]]) m.faceTo([at(e, s, lo, o0), at(e, s, hi, o0), at(e, s, lip, o1), at(e, s, lo, o1)], e.tx * g, 0, e.tz * g);
    quad(m, e, a, d, lo, lip, o1);
    if (k.lod) continue;
    slab(m, e, a, d, lo, SKIN, o1, -1);
    letter(k, e, 'EASTERN Engineering', (a + d) / 2 + 0.4, (lo + lip) / 2, o1 + 0.03, 3.6, 0.44, 0xffffff, BLACK.c);
  }
}

function entry(k: MassSite) {
  const { m, lod } = k, e = ENTRY, b = k.model.base, s0 = 0.4, s1 = 3.86, n = lod ? 1 : 6, O = 0.43;
  const lo = b - 0.1, top = b + BAND;
  const y = (s: number, j: number) => (j ? b + 0.1 + j * 0.24 + 0.14 * Math.sin(s * 1.5) : lo - 0.3);
  quad(m.paint(DARK), e, s0, s1, b + 1.5, top, O - 0.005);
  RAINBOW.forEach((col, i) => {
    m.paint(col);
    for (let j = 0; j < n; j++) {
      const a = s0 + ((s1 - s0) * j) / n, d = s0 + ((s1 - s0) * (j + 1)) / n;
      m.faceTo([at(e, a, y(a, i), O), at(e, d, y(d, i), O), at(e, d, y(d, i + 1), O), at(e, a, y(a, i + 1), O)], e.nx, 0, e.nz);
    }
  });
  m.paint(WHITE);
  const bar = (a: number, d: number, p: number, q: number) => quad(m, e, a, d, p, q, O + 0.02);
  bar(2.09, 2.17, lo - 0.3, top);
  if (!lod) {
    bar(s0, s0 + 0.07, lo - 0.3, top); bar(s1 - 0.07, s1, lo - 0.3, top);
    bar(s0, s1, lo - 0.3, lo + 0.08); bar(s0, s1, top - 0.08, top); bar(s0, s1, b + 1.25, b + 1.31);
  }
  cheek(m.paint(WALL), e, s0, lo - 0.3, top, O, SKIN, 1);
  cheek(m, e, s1, lo - 0.3, top, O, SKIN, -1);

  const cs = 3.0, cy = b + 3.4, seg = lod ? 5 : 10, disc = (r: number, from: number, to: number) => {
    for (let i = 0; i < seg; i++) {
      const p = from + ((to - from) * i) / seg, q = from + ((to - from) * (i + 1)) / seg;
      m.faceTo([at(e, cs, cy, FACE + 0.02), at(e, cs + r * Math.cos(p), cy + r * Math.sin(p), FACE + 0.02), at(e, cs + r * Math.cos(q), cy + r * Math.sin(q), FACE + 0.02)], e.nx, 0, e.nz);
    }
  };
  m.paint(BLUE); disc(0.42, 0, Math.PI);
  m.paint(BLACK); disc(0.42, Math.PI, 2 * Math.PI);
  if (lod) return;
  m.paint(WHITE);
  for (const dy of [-0.16, 0.08]) quad(m, e, cs - 0.18, cs + 0.36, cy + dy, cy + dy + 0.08, FACE + 0.03);
  letter(k, e, 'EASTERN', 4.75, cy + 0.17, FACE + 0.03, 2.4, 0.5, 0x151515, WHITE.c);
  letter(k, e, 'Engineering', 4.75, cy - 0.25, FACE + 0.03, 2.2, 0.36, 0x2f5f9a, WHITE.c);
}

function paving(k: MassSite) {
  const m = k.m.paint(PAVING), x0 = -536, x1 = -521.2, z0 = -1007.6, z1 = -995.5, n = k.lod ? 1 : 5;
  const P = (i: number, j: number, up = 0.06): P3 => { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * j) / n; return [x, k.groundY(x, z) + up, z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  for (let j = 0; j < n; j++) m.faceTo([P(0, j), P(0, j + 1), P(0, j + 1, -0.3), P(0, j, -0.3)], -1, 0, 0);
  for (let i = 0; i < n; i++) m.faceTo([P(i, n), P(i + 1, n), P(i + 1, n, -0.3), P(i, n, -0.3)], 0, 0, 1);
}

function bollards(k: MassSite) {
  k.m.paint(paint(0x8a5a48));
  for (const s of [0.2, 1.8, 3.4]) {
    const [x, z] = pt2(ENTRY, s, 1.6), g = k.groundY(x, z);
    k.m.cyl(x, g - 0.2, z, 0.13, 0.13, 1.2, k.lod ? 5 : 8);
  }
}

export default {
  id: 'osm:way/619863671',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0 || k.lod > 1) return;
    skin(k); front(k); hoods(k); entry(k); paving(k); bollards(k);
  },
  collide(k) {
    if (k.index === 0) bollards(k);
  },
} satisfies Site;
