import { at, edgeAB, pt2, SURF, type Edge, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CREAM = { s: SURF.plain, c: 0xe8dfc8 };
const STONE = { s: SURF.dressed, c: 0xcfc6b0 };
const CONC = { s: SURF.concrete, c: 0xa39e94 };
const IRON = { s: SURF.metal, c: 0x2a2a2a };
const PALE = { s: SURF.stucco, c: 0xd8d0bc };
const PIER = 0.55, TREAD = 0.3;

function solid(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}

function porches(k: MassSite) {
  const m = k.m, brick = k.detail.style.wall;
  for (const o of k.doors) {
    const e = o.wall.e, [px, pz] = pt2(e, o.s, 1);
    const q = k.model.masses.find((q) => q.kind === 'porch' && px > q.box.minX && px < q.box.maxX && pz > q.box.minZ && pz < q.box.maxZ);
    if (!q) continue;
    const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, off = (x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
    const A = along(q.box.minX, q.box.minZ), B = along(q.box.maxX, q.box.maxZ);
    const s0 = Math.min(A, B), s1 = Math.max(A, B), d = Math.max(off(q.box.minX, q.box.minZ), off(q.box.maxX, q.box.maxZ));
    const g = o.ground, y = g + o.rise, top = q.y1 - 0.15;
    const side = e.nx > 0.9, f = side ? edgeAB(pt2(e, s1, d), pt2(e, s1, 0)) : e, fd = side ? 0 : d, fc = side ? 1.3 : o.s;
    const l = fc - 0.7, r = fc + 0.7;
    const n = Math.max(2, Math.round(o.rise / 0.17)), rise = o.rise / n, out = fd + (n - 1) * TREAD;
    const walls: [number, number, number, number][] = side
      ? [[s0 + PIER, s1 - PIER, d - 0.3, d], [s0, s0 + 0.3, 0, d - PIER], [s1 - 0.3, s1, 0, d - r]]
      : [[s0 + PIER, l, d - 0.3, d], [r, s1 - PIER, d - 0.3, d], [s0, s0 + 0.3, 0, d - PIER], [s1 - 0.3, s1, 0, d - PIER]];
    const piers = [s0, s1 - PIER];
    if (k.col) {
      m.ebox(e, s0, s1, g - 1, y, 0, d, 1);
      for (const [a, b, u, v] of walls) if (b > a) m.ebox(e, a, b, y, y + 0.85, u, v, 1);
      for (const a of piers) m.ebox(e, a, a + PIER, y, top, d - PIER, d, 1);
      m.faceTo([at(f, l, y, fd), at(f, r, y, fd), at(f, r, g, out + TREAD), at(f, l, g, out + TREAD)], 0, 1, 0);
      continue;
    }
    m.paint(brick);
    solid(k, e, s0 - 0.01, s1 + 0.01, g - 1, y, 0, d + 0.01);
    for (const a of piers) solid(k, e, a, a + PIER, y, top, d - PIER, d, 3);
    if (k.lod === 2) continue;
    m.paint(CONC).faceTo([at(e, s0, y + 0.01, 0), at(e, s1, y + 0.01, 0), at(e, s1, y + 0.01, d), at(e, s0, y + 0.01, d)], 0, 1, 0);
    if (k.lod) m.faceTo([at(f, l, y, fd), at(f, r, y, fd), at(f, r, g, out), at(f, l, g, out)], 0, 1, 0);
    else for (let i = 1; i < n; i++) m.ebox(f, l, r, g - 1, y - i * rise, fd + (i - 1) * TREAD, fd + i * TREAD, 1);
    for (const [a, b, u, v] of walls) {
      if (b - a < 0.05) continue;
      m.paint(brick); solid(k, e, a, b, y, y + 0.8, u, v, 3);
      if (!k.lod) m.paint(STONE); else continue;
      solid(k, e, a - 0.03, b + 0.03, y + 0.8, y + 0.88, Math.max(0, u - 0.03), v + 0.03, 0);
    }
    m.paint(CREAM);
    solid(k, e, s0 - 0.05, s1 + 0.05, top - 0.22, top + 0.16, d - 0.4, d + 0.05, 2);
    if (k.lod) continue;
    for (const a of [s0 - 0.05, s1 - 0.35]) solid(k, e, a, a + 0.4, top - 0.22, top + 0.16, 0, d - 0.4, 2);
    m.paint(STONE);
    for (const a of piers) solid(k, e, a - 0.05, a + PIER + 0.05, top - 0.32, top - 0.22, d - PIER - 0.05, d + 0.05, 2);
    m.paint(IRON);
    for (const s of [l + 0.06, r - 0.06]) {
      const p: P3 = at(f, s, y + 0.9, fd), t: P3 = at(f, s, g + rise + 0.9, out - 0.1);
      m.beam(p, t, 0.04); m.beam(t, [t[0], g + rise, t[2]], 0.04); m.beam(p, [p[0], y, p[2]], 0.04);
    }
  }
}

function extras(k: MassSite) {
  const m = k.m, b = k.model.base;
  m.paint(PALE).box(797.9, b + 8.5, 549.4, 0.9, 2.8, 0.9, 1, 0, 1);
  if (k.lod < 2) m.paint(STONE).box(797.9, b + 11.3, 549.4, 1.1, 0.15, 1.1, 1, 0, 0);
  for (const o of k.doors) D.entrance(k, o, { kind: 'casing', color: CREAM, width: 0.12 });
  if (!k.lod) D.casing(k, D.windows(k, [...D.wallsFacing(k, 'N'), ...D.wallsFacing(k, 'S')]), { width: 0.1, d: 0.05, color: CREAM });
}

export default {
  id: 'osm:way/406509778',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', noSign: true, noSteps: true });
    model.inWay = () => true;
  },
  draw(k) { if (k.mass.part === 0) { porches(k); extras(k); } },
  collide(k) { if (k.mass.part === 0) porches(k); },
} satisfies Site;
