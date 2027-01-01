
import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe9e6df }, REVEAL: Surf = { s: SURF.plain, c: 0xc4c0b8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd2cec5 }, JOINT: Surf = { s: SURF.plain, c: 0xbdb9b0 }, LAMP: Surf = { s: SURF.lamp, c: 0xffe2b4 };
const BRONZE: Surf = { s: SURF.plain, c: 0x2f2b29 }, STEEL: Surf = { s: SURF.metal, c: 0xa4a8aa }, DARK: Surf = { s: SURF.plain, c: 0x3a3d40 };

const DEEP_N = 1.5, DEEP_E = 1.8, THICK = 0.6, END = 0.56, RISE = 1.7;

const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.find((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9);
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function side(k: MassSite, a: XZ, b: XZ, y0: number, y1: number, nx: number, nz: number) {
  k.m.faceTo([P(a, y0), P(b, y0), P(b, y1), P(a, y1)], nx, 0, nz);
}
const level = (k: MassSite, r: XZ[], y: number, up: number) => k.m.faceTo(r.map((p) => P(p, y)), 0, up, 0);

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
  const m = k.m;
  m.wall(e, s0, s1, y0, y1, s0, y0, o1);
  if (!(skip & 2)) m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  if (!(skip & 1)) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
  if (!(skip & 4)) m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  if (!(skip & 8)) m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
}

function canopy(k: MassSite, E: Edge, N: Edge) {
  const m = k.m, hi = k.mass.y1 + 0.02, lo = k.mass.y1 - THICK;
  const inner = -0.05;
  const ring = (g: number): XZ[] => [
    pt2(E, -END - g, inner), pt2(E, -END - g, DEEP_E + g), pt2(E, E.len + DEEP_N + g, DEEP_E + g),
    pt2(N, N.len + END + g, DEEP_N + g), pt2(N, N.len + END + g, inner), pt2(E, E.len - inner, inner),
  ];
  const dirs: XZ[] = [[-E.tx, -E.tz], [E.nx, E.nz], [N.nx, N.nz], [N.tx, N.tz], [-N.nx, -N.nz], [-E.nx, -E.nz]];
  const band = (g: number, y0: number, y1: number) => {
    const r = ring(g);
    for (let i = 0; i < 4; i++) side(k, r[i], r[i + 1], y0, y1, dirs[i][0], dirs[i][1]);
    side(k, r[4], pt2(N, N.len, inner), y0, y1, dirs[4][0], dirs[4][1]);
    side(k, pt2(E, 0, inner), r[0], y0, y1, dirs[5][0], dirs[5][1]);
  };
  const slab = (g: number, y: number, up: number) => {
    const r = ring(g);
    level(k, [r[0], r[1], r[2], r[5]], y, up);
    level(k, [r[5], r[2], r[3], r[4]], y, up);
  };

  m.paint(WHITE);
  slab(0, hi, 1);
  band(0, lo, hi);
  const lines = [[lo + 0.12, lo + 0.16], [hi - 0.16, hi - 0.12]];
  if (!k.lod) {
    m.paint(REVEAL);
    for (const [g0, g1] of lines) band(0.012, g0, g1);
  }
  m.paint(SOFFIT);
  slab(0, lo, -1);
  for (const [e, s0, s1, skip] of [[E, -END, -END + 0.6, 8], [N, N.len + END - 0.6, N.len + END, 4]] as [Edge, number, number, number][]) {
    m.paint(WHITE);
    block(k, e, s0, s1, lo, hi, -0.75, inner, skip | 1);
    m.faceTo([at(e, s0, lo, -0.75), at(e, s1, lo, -0.75), at(e, s1, hi, -0.75), at(e, s0, hi, -0.75)], -e.nx, 0, -e.nz);
    m.paint(SOFFIT);
    m.faceTo([at(e, s0, lo, -0.75), at(e, s1, lo, -0.75), at(e, s1, lo, inner), at(e, s0, lo, inner)], 0, -1, 0);
    if (k.lod) continue;
    const out = skip === 8 ? s0 - 0.012 : s1 + 0.012, sg = skip === 8 ? -1 : 1;
    m.paint(REVEAL);
    for (const [g0, g1] of lines) m.faceTo([at(e, out, g0, -0.75), at(e, out, g0, inner), at(e, out, g1, inner), at(e, out, g1, -0.75)], e.tx * sg, 0, e.tz * sg);
  }
  if (k.lod) return;

  for (const [e, deep, n] of [[N, DEEP_N, 8], [E, DEEP_E, 4]] as [Edge, number, number][]) {
    for (const s of D.spaced(0, e.len, e.len / n)) {
      const [x, z] = pt2(e, s, deep * 0.55);
      m.paint(LAMP).cyl(x, lo - 0.02, z, 0.11, 0.11, 0.02, 8, false);
      const disc: P3[] = [];
      for (let i = 0; i < 8; i++) disc.push([x + Math.cos(i * 0.7854) * 0.11, lo - 0.02, z + Math.sin(i * 0.7854) * 0.11]);
      m.faceTo(disc, 0, -1, 0);
    }
    if (!k.close) continue;
    m.paint(JOINT);
    for (const s of D.spaced(0, e.len, 1.4)) {
      m.wall(e, s - 0.008, s + 0.008, lo + 0.16, hi - 0.16, 0, 0, deep + 0.01);
      level(k, [pt2(e, s - 0.01, 0.1), pt2(e, s + 0.01, 0.1), pt2(e, s + 0.01, deep - 0.06), pt2(e, s - 0.01, deep - 0.02)], lo - 0.01, -1);
    }
  }
}

function piers(k: MassSite, w: Wall) {
  if (k.lod > 1) return;
  const ws = D.windows(k, w).sort((a, b) => a.s0 - b.s0);
  if (!ws.length) return;
  const m = k.m, e = w.e, top = k.mass.y1 - THICK, foot = Math.min(k.mass.y0, k.mass.foot) - 0.3;
  const spans: [number, number][] = [[0, ws[0].s0 - 0.12]];
  for (let i = 1; i < ws.length; i++) spans.push([ws[i - 1].s1 + 0.12, ws[i].s0 - 0.12]);
  spans.push([ws[ws.length - 1].s1 + 0.12, e.len]);
  const d = 0.2;
  m.paint(w.style.wall);
  for (const [a, b] of spans) {
    if (b - a < 0.3) continue;
    if (k.lod) { m.wall(e, a, b, foot, top, a, foot, d); continue; }
    block(k, e, a, b, foot, top, 0, d, 3);
  }
  if (k.lod) return;
  if (e.nx > 0.9) block(k, e, e.len, e.len + d, foot, top, 0, d, 7);
  for (const o of ws) {
    m.paint({ s: w.style.wall.s, c: shade(w.style.wall.c, 0.9) });
    block(k, e, o.s0 - 0.12, o.s1 + 0.12, o.y1 + 0.03, top, 0, d, 14);
    m.paint(BRONZE);
    block(k, e, o.s0 - 0.12, o.s1 + 0.12, o.y1 - 0.02, o.y1 + 0.03, 0, d + 0.01, 14);
  }
}

function wallLamp(k: MassSite, w: Wall) {
  if (k.lod) return;
  const m = k.m, e = w.e, s = e.len - 1.3, y = k.mass.y1 - 0.95;
  m.paint(BRONZE);
  block(k, e, s - 0.11, s + 0.11, y, y + 0.22, 0, 0.16, 1);
  m.paint(LAMP);
  m.faceTo([at(e, s - 0.11, y, 0), at(e, s + 0.11, y, 0), at(e, s + 0.11, y, 0.16), at(e, s - 0.11, y, 0.16)], 0, -1, 0);
}

function roofGear(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, y = k.mass.y1 + RISE, n = k.lod ? 5 : 10;
  for (const z of [-976.6, -975.6]) {
    m.paint(STEEL).cyl(948.6, y, z, 0.13, 0.13, 0.75, n, !!k.lod);
    if (k.lod) continue;
    m.paint(DARK).cyl(948.6, y, z, 0.24, 0.16, 0.15, n, false);
    m.paint(STEEL).cyl(948.6, y + 0.8, z, 0.24, 0.03, 0.16, n, false);
    m.paint(DARK).cyl(948.6, y + 0.74, z, 0.1, 0.1, 0.07, 6, false);
  }
}

export default {
  id: 'osm:way/651220221',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const E = facing(k, 1, 0), N = facing(k, 0, -1), S = facing(k, 0, 1), W = facing(k, -1, 0);
    if (!E || !N) return;
    canopy(k, E.e, N.e);
    piers(k, N);
    piers(k, E);
    D.sill(k, D.windows(k, [N, E]), { kind: 'brick', h: 0.16, d: 0.14, ext: 0.06 });
    if (S && !k.lod) D.sill(k, D.windows(k, S), { kind: 'brick', h: 0.16, d: 0.08, ext: 0.06 });
    if (W) wallLamp(k, W);
    roofGear(k);
  },
} satisfies Site;
