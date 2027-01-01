import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const FRONT = edgeAB([-245.6, -1063.1], [-251.3, -1051.2]);
const POOL: [number, number][] = [[-259.2, -1056.7], [-264.3, -1060.5], [-262.1, -1063.8], [-264.3, -1065.4], [-254.3, -1079.8], [-251.1, -1077.7], [-258.3, -1067.6], [-253.7, -1064.6]];
const PAVE: Surf = { s: SURF.concrete, c: 0xb8b2a8 };
const PALE: Surf = { s: SURF.dressed, c: 0xd6d1c7 };
const DARK: Surf = { s: SURF.metal, c: 0x55585b };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9c9c };

const P0 = 2.55, P1 = 4.25, OUT = 0.55, BRICK = 2.85;

function deckTop(k: MassSite) {
  const hs = POOL.map(([x, z]) => k.groundY(x, z)).sort((p, q) => p - q);
  const level = hs[7] - hs[0] < 1.2 ? hs[4] + 0.06 : NaN;
  const h = [0, 0.5, 1].map((t) => {
    const g = k.groundY(-253.7 - 5.5 * t, -1064.6 + 7.9 * t);
    return (Number.isNaN(level) ? g + 0.08 : Math.max(level, g + 0.04)) + 0.1;
  });
  return (s: number) => { const t = Math.min(1, Math.max(0, s / 14.6)) * 2, i = t < 1 ? 0 : 1; return h[i] + (h[i + 1] - h[i]) * (t - i); };
}

function deck(k: MassSite) {
  const e = FRONT, m = k.m, top = deckTop(k), a = 2.0, b = 11.8, mid = 3.1;
  const reach = (s: number) => 5.07 + 0.163 * s + 0.1;
  const wall = (s: number) => { const [x, , z] = at(e, s, 0, 0.5); return Math.max(k.groundY(x, z) + 0.1, top(s) - 0.06); };
  const P = (s: number, o: number, dy = 0): P3 => {
    const g = wall(s);
    return at(e, s, g + ((top(s) - 0.012 - g) * o) / reach(s) + dy, o);
  };
  const skirt = (p: P3, q: P3, dx: number, dz: number) => m.faceTo([p, q, [q[0], q[1] - 0.5, q[2]], [p[0], p[1] - 0.5, p[2]]], dx, 0, dz);
  const cols = [a, 4.45, 6.9, 9.35, b];
  m.paint(PAVE);
  for (let i = 0; i < cols.length - 1; i++) {
    const s0 = cols[i], s1 = cols[i + 1];
    m.faceTo([P(s0, 0), P(s1, 0), P(s1, mid), P(s0, mid)], 0, 1, 0);
    m.faceTo([P(s0, mid), P(s1, mid), P(s1, reach(s1)), P(s0, reach(s0))], 0, 1, 0);
    skirt(P(s0, reach(s0)), P(s1, reach(s1)), e.nx, e.nz);
  }
  for (const [s0, s1, g] of [[a, 0, -1], [b, 14.6, 1]]) {
    m.faceTo([P(s0, mid), P(s1, mid), P(s1, reach(s1)), P(s0, reach(s0))], 0, 1, 0);
    skirt(P(s0, 0), P(s0, mid), e.tx * g, e.tz * g);
    skirt(P(s0, mid), P(s1, mid), -e.nx, -e.nz);
    skirt(P(s1, mid), P(s1, reach(s1)), e.tx * g, e.tz * g);
    skirt(P(s0, reach(s0)), P(s1, reach(s1)), e.nx, e.nz);
  }
  const y = wall(6.9) + 0.005;
  m.faceTo([at(e, 5.9, y, 0.05), at(e, 7.9, y, 0.05), at(e, 7.9, y, -1.6), at(e, 5.9, y, -1.6)], 0, 1, 0);
  if (k.lod > 0) return;
  m.paint({ s: PAVE.s, c: shade(PAVE.c, 0.75) });
  for (const s of cols) m.faceTo([P(s, s === a || s === b ? mid : 0, 0.01), P(s + 0.03, s === a || s === b ? mid : 0, 0.01), P(s + 0.03, reach(s), 0.01), P(s, reach(s), 0.01)], 0, 1, 0);
  for (let i = 0; i < cols.length - 1; i++) m.faceTo([P(cols[i], mid, 0.01), P(cols[i + 1], mid, 0.01), P(cols[i + 1], mid + 0.03, 0.01), P(cols[i], mid + 0.03, 0.01)], 0, 1, 0);
}

function pier(k: MassSite) {
  const e = FRONT, m = k.m, y = k.model.base, st = k.detail.style, top = y + 6.9;
  m.paint(st.plinth).ebox(e, P0, P1, y - 0.3, y + BRICK, -1.6, OUT, 3);
  m.paint(st.wall).ebox(e, P0, P1, y + BRICK, top, -1.6, OUT, 1);
  if (k.lod === 2) return;
  m.paint(PALE).ebox(e, P0 - 0.04, P1 + 0.04, y + BRICK, y + BRICK + 0.2, 0, OUT + 0.04);
  m.ebox(e, P0 - 0.05, P1 + 0.05, top, top + 0.12, -1.65, OUT + 0.05);
  const c = (P0 + P1) / 2;
  m.paint(PALE).ebox(e, c - 0.6, c + 0.6, y + 0.15, y + 1.25, OUT, OUT + 0.04);
  m.paint({ s: SURF.plain, c: 0x2a2624 }).wall(e, c - 0.42, c + 0.42, y + 0.4, y + 1.0, 0, 0, OUT + 0.05);
  if (k.lod === 0) m.paint(PALE).ebox(e, c - 0.7, c + 0.7, y + 0.1, y + 0.4, OUT, OUT + 0.3);
}

function fittings(k: MassSite, e: Edge) {
  const m = k.m, y = k.model.base + 0.15;
  m.paint(PALE).relief(e, 8.35, 9.55, y - 0.1, y + 2.3, 0.08);
  m.paint(DARK).wall(e, 8.45, 9.45, y - 0.05, y + 2.2, 0, 0, 0.09);
  if (k.lod > 0) return;
  m.paint(STEEL).relief(e, 9.25, 9.4, y + 1.0, y + 1.05, 0.13);
  m.paint({ s: SURF.louver, c: 0x8c8a86 }).relief(e, 4.75, 5.45, y + 0.25, y + 0.75, 0.08);
  m.paint({ s: SURF.lamp, c: 0xffd9a0 });
  for (const s of [5.7, 8.1]) m.relief(e, s - 0.06, s + 0.06, y + 1.9, y + 2.15, 0.14);
}

export default {
  id: 'overture:-244_-1056',
  keepCorrections: true,
  draw(k) {
    deck(k);
    pier(k);
    if (k.lod < 2) fittings(k, FRONT);
  },
  collide(k) { k.m.ebox(FRONT, P0, P1, k.model.base - 0.3, k.model.base + 6.9, -1.6, OUT); },
} satisfies Site;
