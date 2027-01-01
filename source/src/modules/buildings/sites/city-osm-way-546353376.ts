import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STONE = paint(0xcbbfa8, SURF.dressed);
const HEAD = paint(0x3e3632);
const CORNICE = paint(0x3b3633, SURF.metal);

interface Opening { c: number; hw: number; y0: number; y1: number }
const openings = (w: Wall): Opening[] => (w.fit?.panels ?? []).filter((p) => p.win).map((p) => ({
  c: p.a + p.bw / 2, hw: p.win!.w / 2, y0: p.base + p.win!.sill, y1: p.base + p.win!.sill + p.win!.h,
}));

function face(k: MassSite, e: Edge, pts: [number, number][], o: number) {
  k.m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
}
function side(k: MassSite, e: Edge, p: [number, number], q: [number, number], o: number, cs: number, cy: number, d: number) {
  const ds = ((p[0] + q[0]) / 2 - cs) * d, dy = ((p[1] + q[1]) / 2 - cy) * d;
  k.m.faceTo([at(e, p[0], p[1], 0), at(e, q[0], q[1], 0), at(e, q[0], q[1], o), at(e, p[0], p[1], o)], e.tx * ds, dy, e.tz * ds);
}
const arc = (c: number, y: number, r: number, t: number, squash = 1): [number, number] => [c + Math.cos(t) * r, y + Math.sin(t) * r * squash];

function disc(k: MassSite, e: Edge, c: number, y: number, r: number, n: number, o: number, squash = 1) {
  face(k, e, Array.from({ length: n + 1 }, (_, i) => arc(c, y, r, (i / n) * Math.PI, squash)), o);
}
function ring(k: MassSite, e: Edge, c: number, y: number, r0: number, r1: number, n: number, o: number, squash = 1, deep = true) {
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI, t1 = ((i + 1) / n) * Math.PI;
    const a = arc(c, y, r0, t0, squash), b = arc(c, y, r0, t1, squash), A = arc(c, y, r1, t0, squash), B = arc(c, y, r1, t1, squash);
    face(k, e, [a, A, B, b], o);
    if (deep) { side(k, e, A, B, o, c, y, 1); side(k, e, a, b, o, c, y, -1); }
  }
}
const box = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) => (k.lod === 2 ? k.m.wall(e, a, b, y0, y1, a, y0, d) : k.m.relief(e, a, b, y0, y1, d, k.lod > 0));

function cornice(k: MassSite, e: Edge, a: number, b: number) {
  const t = k.top;
  k.m.paint(CORNICE);
  box(k, e, a, b, t - 0.75, t - 0.35, 0.12);
  if (k.lod < 2) box(k, e, a - 0.1, b + 0.1, t - 0.35, t - 0.2, 0.28);
  if (k.lod === 2) k.m.wall(e, a, b, t - 0.35, t + 0.08, a, t, 0.3);
  else k.m.ebox(e, a - 0.2, b + 0.2, t - 0.2, t + 0.08, -0.3, 0.42);
}

function north(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.model.base, brick = w.style.wall, near = k.lod === 0;
  const all = openings(w), up = all.filter((o) => o.y0 > y + 8).sort((p, q) => p.c - q.c), low = all.filter((o) => o.y0 <= y + 8);
  if (!up.length) return;
  const D = 0.3, foot = y + 4.75, crown = k.top - 0.75, n = [10, 6, 3][k.lod];
  const R = up[0].hw + 0.1;
  cornice(k, e, 0, e.len);
  m.paint(STONE);
  box(k, e, 0, e.len, crown - 0.28, crown - 0.08, D + 0.05);
  box(k, e, 0, e.len, foot, foot + 0.25, D + 0.08);
  m.paint(brick);
  let s = 0;
  for (const o of up) { box(k, e, s, o.c - R, foot + 0.25, crown - 0.28, D); s = o.c + R; }
  box(k, e, s, e.len, foot + 0.25, crown - 0.28, D);
  if (k.lod < 2) box(k, e, 0, e.len, crown - 0.08, crown, D);
  for (const o of up) {
    const lo = low.find((q) => Math.abs(q.c - o.c) < 0.3), spring = o.y1, T = 0.36;
    m.paint(brick);
    if (k.lod === 2) m.wall(e, o.c - R, o.c + R, spring, crown - 0.28, 0, 0, D);
    else for (let i = 0; i < n; i++) {
      const a = arc(o.c, spring, R, (i / n) * Math.PI), b = arc(o.c, spring, R, ((i + 1) / n) * Math.PI);
      face(k, e, [a, b, [b[0], crown - 0.28], [a[0], crown - 0.28]], D);
    }
    m.paint(HEAD); disc(k, e, o.c, spring, R, n, k.lod === 2 ? D + 0.03 : 0.03);
    if (k.lod < 2) m.wall(e, o.c - R, o.c - o.hw, foot + 0.25, spring, 0, 0, 0.03), m.wall(e, o.c + o.hw, o.c + R, foot + 0.25, spring, 0, 0, 0.03);
    m.paint(STONE);
    ring(k, e, o.c, spring, R, R + T, n, D + 0.06, 1, near);
    if (k.lod < 2) {
      box(k, e, o.c - R - T, o.c - R, spring - 0.45, spring, D + 0.06);
      box(k, e, o.c + R, o.c + R + T, spring - 0.45, spring, D + 0.06);
    }
    if (lo && k.lod < 2) {
      m.paint(HEAD);
      m.wall(e, o.c - R, o.c + R, lo.y1, o.y0, 0, 0, 0.03);
      if (k.lod < 2) m.wall(e, o.c - R, o.c + R, foot + 0.25, lo.y0, 0, 0, 0.03);
      if (near) {
        m.paint(paint(0x57483e)).relief(e, o.c - o.hw + 0.1, o.c + o.hw - 0.1, lo.y1 + 0.15, o.y0 - 0.15, 0.07);
        m.paint(STONE).relief(e, o.c - R, o.c + R, lo.y0 - 0.14, lo.y0, 0.16);
      }
    }
  }
}

function east(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.model.base, brick = w.style.wall, near = k.lod === 0, n = [10, 6, 3][k.lod];
  cornice(k, e, e.len - 1.3, e.len);
  m.paint(STONE); box(k, e, e.len - 0.9, e.len, k.top - 1.03, k.top - 0.83, 0.05);
  for (const o of openings(w)) {
    if (k.lod === 2) break;
    if (o.y0 > y + 8) {
      m.paint(HEAD); disc(k, e, o.c, o.y1, o.hw, n, 0.03);
      if (k.lod === 2) continue;
      m.paint({ s: brick.s, c: shade(brick.c, 1.12) }); ring(k, e, o.c, o.y1, o.hw, o.hw + 0.24, n, 0.07, 1, near);
      if (near) {
        m.paint({ s: brick.s, c: shade(brick.c, 0.92) }); ring(k, e, o.c, o.y1, o.hw + 0.24, o.hw + 0.46, n, 0.04);
        m.paint(paint(0x2e2a28)).relief(e, o.c - 0.2, o.c + 0.2, o.y1 + o.hw + 0.6, o.y1 + o.hw + 0.8, 0.04);
      }
    } else if (k.lod < 2) {
      m.paint(HEAD); disc(k, e, o.c, o.y1, o.hw, 6, 0.03, 0.3);
      m.paint({ s: brick.s, c: shade(brick.c, 1.12) }); ring(k, e, o.c, o.y1, o.hw, o.hw + 0.22, 6, 0.05, 0.4, near);
    }
  }
}

function chimney(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.model.base, c = 14.2, brick = w.style.wall;
  m.paint(brick);
  m.ebox(e, c - 0.6, c + 0.6, y + 3.5, y + 10.5, -0.2, 0.75, 3);
  m.ebox(e, c - 0.42, c + 0.42, y + 10.9, y + 14.6, -0.3, 0.55, 3);
  const q = (s0: number, s1: number, o0: number, o1: number, h: number): P3[] => [at(e, s0, h, o0), at(e, s1, h, o0), at(e, s1, h, o1), at(e, s0, h, o1)];
  const A = q(c - 0.6, c + 0.6, -0.2, 0.75, y + 10.5), B = q(c - 0.42, c + 0.42, -0.3, 0.55, y + 10.9);
  const mid = at(e, c, 0, 0.2);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.faceTo([A[i], A[j], B[j], B[i]], (A[i][0] + A[j][0]) / 2 - mid[0], 0.5, (A[i][2] + A[j][2]) / 2 - mid[2]);
  }
  m.paint({ s: brick.s, c: shade(brick.c, 0.8) }).ebox(e, c - 0.5, c + 0.5, y + 14.3, y + 14.5, -0.38, 0.63);
  m.paint(paint(0x6a645e, SURF.concrete)).ebox(e, c - 0.46, c + 0.46, y + 14.6, y + 14.75, -0.34, 0.59);
}

export default {
  id: 'osm:way/546353376',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    for (const w of k.detail.walls) {
      if (w.e.nz < -0.7) north(k, w);
      else if (w.e.nx > 0.7) east(k, w);
      else if (w.e.nz > 0.7) chimney(k, w);
    }
  },
} satisfies Site;
