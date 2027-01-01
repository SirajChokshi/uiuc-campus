import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const BRICK: Surf = { s: SURF.brick, c: 0xd08a70 };
const CAP: Surf = { s: SURF.plain, c: 0xb87058 };
const IRON: Surf = { s: SURF.plain, c: 0x242222 };
const GLOW: Surf = { s: SURF.lamp, c: 0xffe2b0 };
const STONE: Surf = { s: SURF.dressed, c: 0xb9ad98 };

function sconce(k: MassSite, e: Edge, s: number, y: number) {
  const { m } = k;
  if (k.lod) { m.paint(GLOW).wall(e, s - 0.1, s + 0.1, y, y + 0.42, 0, 0, 0.08); return; }
  m.paint(IRON).relief(e, s - 0.16, s + 0.16, y - 0.06, y + 0.52, 0.05);
  m.paint(GLOW).relief(e, s - 0.12, s + 0.12, y, y + 0.46, 0.16);
}

function gooseneck(k: MassSite, e: Edge, s: number, y: number) {
  const { m } = k;
  m.paint(IRON);
  m.relief(e, s - 0.07, s + 0.07, y - 0.1, y + 0.1, 0.04, true);
  m.beam(at(e, s, y, 0.02), at(e, s, y + 0.22, 0.12), 0.035);
  m.beam(at(e, s, y + 0.22, 0.12), at(e, s, y + 0.28, 0.35), 0.035);
  m.beam(at(e, s, y + 0.28, 0.35), at(e, s, y + 0.14, 0.55), 0.035);
  const [x, yy, z] = at(e, s, y, 0.56);
  m.cyl(x, yy, z, 0.17, 0.05, 0.15, 8);
  m.paint(GLOW).cyl(x, yy - 0.04, z, 0.1, 0.14, 0.05, 8, false);
}

function base(k: MassSite, e: Edge, a: number, b: number) {
  const { m, lod } = k, B = k.model.base, top = B + 1.1;
  m.paint(BRICK);
  if (lod === 2) { m.wall(e, a, b, B - 0.3, top, a, B, 0.08); return; }
  m.relief(e, a, b, B - 0.4, top - 0.12, 0.08);
  m.paint(CAP).relief(e, a, b, top - 0.12, top, 0.12);
  if (lod) return;
  m.paint({ s: SURF.plain, c: 0xc9b9a6 });
  for (let s = a + 0.09; s < b - 0.04; s += 0.09) m.wall(e, s, s + 0.012, top - 0.12, top, 0, 0, 0.125);
}

function endWall(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, B = k.model.base;
  const bays = (w.fit?.panels ?? []).filter((p) => p.win).sort((p, q) => p.s0 - q.s0);
  let s = 0;
  for (const p of bays) { base(k, e, s, p.s0); s = p.s1; }
  base(k, e, s, e.len);
  if (lod === 2 || !bays.length) return;
  sconce(k, e, bays[0].s0 - 0.7, B + 1.9);
  sconce(k, e, bays[bays.length - 1].s1 + 0.7, B + 1.9);
  if (bays.length > 1) sconce(k, e, (bays[0].s1 + bays[1].s0) / 2, B + 1.9);
  if (lod) return;
  for (const p of bays) {
    const y0 = p.base + p.win!.sill, y1 = y0 + p.win!.h;
    m.paint(IRON);
    for (let i = 0; i <= p.n; i++) { const x = p.a + i * p.bw; m.relief(e, x - 0.045, x + 0.045, y0, y1, 0.05); }
    for (const y of [y0, y1 - 0.6, y1]) m.relief(e, p.s0, p.s1, y - 0.045, y + 0.045, 0.05);
    for (const f of [0.17, 0.5, 0.83]) { const x = p.s0 + (p.s1 - p.s0) * f; gooseneck(k, e, x, B + 3.95); }
  }
}

function tower(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e, wall = k.detail.style.wall;
  const L = e.len, D = 4.72, y0 = k.mass.y1, y1 = k.top + 1.0, o = 0.02;
  m.paint(wall).ebox(e, -o, L + o, y0, y1, -D, o, 1);
  m.paint(STONE).ebox(e, -0.1, L + 0.1, y1, y1 + 0.16, -D - 0.1, 0.1, lod ? 1 : 0);
  if (lod === 2) return;
  m.paint(k.detail.style.roof).ebox(e, 0.25, L - 0.25, y1 + 0.16, y1 + 0.17, -D + 0.25, -0.25, 1);
  const south = edgeAB(pt2(e, 0, -D), pt2(e, 0, 0));
  const B = k.model.base;
  for (const f of [e, south]) {
    m.paint(STONE).relief(f, 0.55, f.len - 0.55, B + 2.95, B + 3.2, 0.08, !!lod);
    if (lod) continue;
    m.paint({ s: wall.s, c: shade(wall.c, 0.85) });
    const a = 0.7, b = f.len - 0.7, lo = B + 3.8, hi = y1 - 0.5;
    m.relief(f, a, b, lo, lo + 0.2, 0.07); m.relief(f, a, b, hi - 0.2, hi, 0.07);
    m.relief(f, a, a + 0.2, lo + 0.2, hi - 0.2, 0.07); m.relief(f, b - 0.2, b, lo + 0.2, hi - 0.2, 0.07);
  }
}

export default {
  id: 'osm:way/617099232',
  keepCorrections: true,
  draw(k) {
    const walls = k.detail.walls;
    const n = walls.find((q) => q.e.nz < -0.9 && q.e.len > 20);
    if (n) endWall(k, n);
    const t = walls.find((q) => q.front && q.e.len < 5);
    if (t) tower(k, t);
  },
} satisfies Site;
