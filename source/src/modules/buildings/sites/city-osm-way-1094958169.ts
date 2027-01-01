import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const CREAM: Surf = { s: SURF.stucco, c: 0xe6dcc6 };
const TAUPE: Surf = { s: SURF.stucco, c: 0xbcae94 };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x5a5e5c };
const TRIM: Surf = { s: SURF.plain, c: 0xe2d9c4 };
const STONE: Surf = { s: SURF.block, c: 0xbdb5a6 };
const CAP: Surf = { s: SURF.plain, c: 0xd2cbbd };
const TEAL: Surf = { s: SURF.plain, c: 0x2f7f78 };
const INK: Surf = { s: SURF.plain, c: 0x243634 };

const W1 = edgeAB([-1543, 1682], [-1544.1, 1691.5]), W2 = edgeAB([-1545.2, 1691.3], [-1549.3, 1726]), W3 = edgeAB([-1548.1, 1726.1], [-1550.8, 1749]);
const S1 = edgeAB([-1550.8, 1749], [-1541.6, 1750.1]);
const D = 2.2, S2 = 2.6, EAVE = 4.5;


function inset(k: MassSite, e: Edge, s0: number, s1: number, y: number, rise: number) {
  if (k.lod === 2) return;
  const half = (s1 - s0) / 2, c = s0 + half, band = 0.4, slope = rise / half, h = half - band / slope - band * 0.6;
  k.m.paint(TAUPE).faceTo([at(e, c - h, y + 0.05, 0.06), at(e, c + h, y + 0.05, 0.06), at(e, c, y + 0.05 + h * slope, 0.06)], e.nx, 0, e.nz);
}

function arm(k: MassSite, e: Edge, y: number, rise: number, meet: number, pitch: number) {
  const { m } = k, L = e.len, c = L / 2, ov = 0.25, drop = (ov * rise) / c, P = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  m.paint(CREAM).faceTo([P(0, y - 0.05, 0), P(L, y - 0.05, 0), P(c, y + rise, 0)], e.nx, 0, e.nz);
  inset(k, e, 0, L, y, rise);
  for (const g of [-1, 1]) {
    const s = c + g * (c + ov), lo = y - drop + 0.05, hi = y + rise + 0.05, edge = c + g * c;
    const roof = [P(s, lo, ov), P(c, hi, ov), P(c, hi, -Math.min(meet, rise / pitch + 0.1)), P(edge, y + 0.05, -0.1), P(s, lo, -0.1)];
    m.paint(SHINGLE).faceTo(roof, e.tx * g * rise, c, e.tz * g * rise);
    if (k.lod === 2) continue;
    const dn = (p: P3): P3 => [p[0], p[1] - 0.22, p[2]];
    m.paint(TRIM).faceTo([roof[0], roof[1], dn(roof[1]), dn(roof[0])], e.nx, 0, e.nz);
    if (k.lod === 0) m.faceTo([dn(roof[0]), dn(roof[1]), dn(P(c, hi, 0)), dn(P(s, lo, 0))], -e.tx * g * rise, -c, -e.tz * g * rise);
  }
}

function gables(k: MassSite) {
  for (const { end } of k.detail.gables ?? []) {
    const { e, s0, s1, base, top } = end, rise = top - base;
    if (e.nx > 0.5 || e.nz < -0.5) continue;
    inset(k, e, s0, s1, base, rise);
    if (k.mass.part === 1) arm(k, edgeAB(pt(W1, 0, -5.4), pt(W1, 0, D)), base, rise - 0.05, (s1 - s0) / 2, rise / ((s1 - s0) / 2));
    if (k.mass.part === 8) arm(k, edgeAB(pt(S1, -D, S2 - 8.4), pt(S1, -D, S2)), base, 1.9, (s1 - s0) / 2, rise / ((s1 - s0) / 2));
  }
}
const pt = (e: Edge, s: number, o: number): [number, number] => { const [x, , z] = at(e, s, 0, o); return [x, z]; };

function bases(k: MassSite) {
  for (const c of k.model.columns ?? []) {
    const e = c.wall.e, w = c.r * 2 + 0.14;
    for (const s of c.at) {
      const [x, , z] = at(e, s, 0, c.out), g = k.groundY(x, z);
      k.m.paint(STONE).box(x, g - 0.3, z, w, 1.05, w, e.tx, e.tz, k.lod ? 1 : 3);
      if (k.lod) continue;
      k.m.paint(CAP).box(x, g + 0.75, z, w + 0.06, 0.08, w + 0.06, e.tx, e.tz);
      k.m.box(x, c.y0 + c.h - 0.14, z, w, 0.14, w, e.tx, e.tz, 2);
    }
  }
}

function tiles(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9 && q.e.a[1] > 1725);
  if (!w) return;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win?.mode) continue;
    const c = p.a + p.bw / 2, s0 = c - p.win.w / 2, s1 = c + p.win.w / 2, y1 = p.base + p.win.sill, y0 = k.model.base + 0.15;
    k.m.paint(TEAL).relief(w.e, s0, s1, y0, y1, 0.04, true);
    if (!k.close) continue;
    const rows = 5, t = (y1 - y0) / rows, cols = Math.round((s1 - s0) / t), u = (s1 - s0) / cols;
    k.m.paint(INK);
    for (let i = 0; i < cols; i++) for (let j = i % 2; j < rows; j += 2) k.m.wall(w.e, s0 + i * u, s0 + (i + 1) * u, y0 + j * t, y0 + (j + 1) * t, 0, 0, 0.05);
  }
}

function letters(k: MassSite) {
  const y = k.model.base + EAVE - 0.6, bare = { depth: 0.06, layers: 3, markColor: 0xe9e6df, shadow: 0x73706a };
  const put = (text: string, s: number, w: number, h: number, fg: number, font?: string) =>
    k.signs.push({ text, p: at(W3, s, y, D + 0.1), nx: W3.nx, nz: W3.nz, w, h, fg, bg: CREAM.c, serif: false, lit: true, font, bare });
  put('Old Time', 8.3, 2.3, 0.85, 0x1a7480, 'script');
  put('MEAT & DELI SHOPPE', 12.4, 5.8, 0.72, 0x128a90);
  k.signs.push({ text: 'Old Time MEAT & DELI SHOPPE', lines: ['Old Time MEAT', '& DELI SHOPPE'], p: at(S1, (S1.len - D) / 2, k.model.base + EAVE + 0.725, S2 + 0.24), nx: S1.nx, nz: S1.nz, w: 3.6, h: 1.35, fg: 0x174f36, bg: 0xf2f2ee, serif: false, lit: true });
}

function cabinets(k: MassSite) {
  const b = k.model.base, c = (S1.len - D) / 2, m = b + EAVE + 0.725;
  k.m.paint({ s: SURF.plain, c: 0x222426 }).ebox(S1, c - 1.88, c + 1.88, m - 0.75, m + 0.75, 0, 0.22);
  if (k.lod) k.m.paint({ s: SURF.plain, c: 0xf2f2ee }).wall(S1, c - 1.8, c + 1.8, m - 0.675, m + 0.675, 0, 0, 0.23);
  else k.m.ebox(W2, 6.02, 9.98, b + 3.42, b + 4.53, D, D + 0.27);
}

export default {
  id: 'osm:way/1094958169',
  keepCorrections: true,
  draw(k) {
    gables(k);
    if (k.index !== 0 || k.lod === 2) return;
    bases(k);
    tiles(k);
    cabinets(k);
    if (k.lod === 0) letters(k);
  },
} satisfies Site;
