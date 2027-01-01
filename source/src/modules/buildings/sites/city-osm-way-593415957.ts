import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const LAMP = P(0xffd9a0, SURF.lamp);


const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function reveal(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, t: number, d: number, surf: Surf) {
  const a = c - w / 2, b = c + w / 2;
  k.m.paint(surf);
  k.m.relief(e, a - t, a, y, y + h, d);
  k.m.relief(e, b, b + t, y, y + h, d);
  k.m.relief(e, a - t, b + t, y + h, y + h + t, d);
}


function eachWindow(w: Wall, f: (c: number, y: number, wd: number, h: number) => void) {
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) f(p.a + (i + 0.5) * p.bw, p.base + r * p.win.floorH + p.win.sill, p.win.w, p.win.h);
  }
}


function backing(k: MassSite, w: Wall) {
  if (k.lod === 2 || !w.fit?.panels.length) return;
  const e = w.e, gaps = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.3, o.s + o.w / 2 + 0.3]).concat(w.taken.map(([a, b]) => [a, b])).sort((a, b) => a[0] - b[0]);
  k.m.paint(w.style.wall);
  let s = 0.1;
  for (const [a, b] of [...gaps, [e.len - 0.1, e.len]]) { if (a - s > 3) k.m.wall(e, s, a, k.mass.y0, k.top - 0.1, s, 0, -0.4); s = Math.max(s, b); }
}


const DARK = P(0x3b3836, SURF.metal), EDGE = P(0x4a4541), UNDER = P(0x2e2b29), BROWN = P(0x5a4638);
const BLACK = P(0x262424, SURF.metal), KICK = P(0x8f8a84, SURF.metal), PIPE = P(0xa9aaa8, SURF.metal), BOX = P(0x8d8f8e, SURF.metal), STONE = P(0xcfc6b4, SURF.dressed);

function slab(k: MassSite, e: Edge, s0: number, s1: number, y: number, t: number, d: number, rise: number) {
  const m = k.m, Q = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  m.paint(DARK).faceTo([Q(s0, y + t + rise, 0), Q(s1, y + t + rise, 0), Q(s1, y + t, d), Q(s0, y + t, d)], e.nx * rise, 1, e.nz * rise);
  m.paint(EDGE).faceTo([Q(s0, y, d), Q(s1, y, d), Q(s1, y + t, d), Q(s0, y + t, d)], e.nx, 0, e.nz);
  m.paint(UNDER).faceTo([Q(s0, y + rise, 0), Q(s1, y + rise, 0), Q(s1, y, d), Q(s0, y, d)], 0, -1, 0);
  m.paint(EDGE);
  for (const [s, dir] of [[s0, -1], [s1, 1]]) m.faceTo([Q(s, y + rise, 0), Q(s, y, d), Q(s, y + t, d), Q(s, y + t + rise, 0)], e.tx * dir, 0, e.tz * dir);
}

function upper(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, wall: Surf) {
  reveal(k, e, c, y, w, h, 0.08, 0.1, P(shade(wall.c, 0.85), wall.s));
  k.m.paint(P(shade(wall.c, 1.1), wall.s)).relief(e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.1, y, 0.15);
}

function lower(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  reveal(k, e, c, y, w, h, 0.14, 0.1, BROWN);
  k.m.paint(BROWN).relief(e, c - w / 2 - 0.16, c + w / 2 + 0.16, y - 0.14, y, 0.14);
}

function corner(k: MassSite, e: Edge, a: number, b: number, y: number, lo: number, hi: number) {
  const c = (a + b) / 2, m = k.m;
  m.paint(KICK).relief(e, a, b, y + 0.55, lo, 0.06);
  m.paint(BLACK);
  for (const s of [a, c, b]) m.relief(e, s - 0.07, s + 0.07, y + 0.5, hi + 0.08, 0.12);
  for (const h of [y + 0.5, lo - 0.04, hi - 0.45, hi]) m.relief(e, a - 0.07, b + 0.07, h, h + 0.09, 0.12);
  m.paint(STONE).relief(e, a - 0.12, b + 0.1, y + 0.4, y + 0.5, 0.18);
}

function service(k: MassSite, e: Edge, X: (s: number) => number, y: number) {
  const m = k.m, o = 0.2;
  m.paint(PIPE);
  for (let i = 0; i < 3; i++) {
    const s = X(13.6 + i * 0.22), lo = y + 1.0 + i * 0.14, hi = y + 6.9 - i * 0.25;
    m.beam(at(e, s, lo, o), at(e, s, hi, o), 0.07);
    m.beam(at(e, s, lo, o), at(e, X(12.9), lo, o), 0.07);
    m.beam(at(e, s, hi, o), at(e, s, hi, 0), 0.07);
  }
  m.beam(at(e, X(10.7), y + 0.6, o), at(e, X(10.7), y + 5.2, o), 0.06);
  m.beam(at(e, X(10.7), y + 0.75, o), at(e, X(18.5), y + 0.75, o), 0.05);
  m.beam(at(e, X(0.6), y + 7.3, 0.06), at(e, X(13.4), y + 7.1, 0.06), 0.03);
  m.paint(BOX);
  m.ebox(e, X(10.2), X(11.3), y + 0.75, y + 1.35, 0.05, 0.3);
  m.ebox(e, X(10.6), X(11.1), y + 2.9, y + 3.4, 0.05, 0.28);
  m.paint(P(0xd8d8d4));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const s = X(10.4 + i * 0.35), h = y + 0.9 + j * 0.28; m.ebox(e, s - 0.09, s + 0.09, h - 0.09, h + 0.09, 0.3, 0.42); }
  m.paint(P(0xd8b030));
  const p = at(e, X(8.6), y, 0.7); m.cyl(p[0], y - 0.3, p[2], 0.08, 0.08, 1.4, 8);
}

export default {
  id: 'osm:way/593415957',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const east = facing(k, 1, 0), south = facing(k, 0, 1), y = k.mass.y0;
    if (!east || !south) return;
    const f = east.e, e = south.e, X = (s: number) => S(e, -1419 + s, 128.15);
    const over = Math.min(y + 4.5, Math.max(y + 3.2, ...(k.model.cover ?? []).filter((c) => -Math.sin(c.yaw) > 0.85 && c.top > c.bottom).map((c) => c.top - 0.08)));
    slab(k, f, 0.05, f.len - 0.05, over, 0.32, 2.3, 0);
    slab(k, f, 0.1, f.len - 0.1, y + 6.85, 0.35, 1.7, 0.6);
    if (k.lod === 2) return;
    backing(k, south);
    const shop = south.fit?.panels.find((p) => p.win && p.n === 2);
    if (shop?.win) corner(k, e, shop.a + 0.05, shop.a + 2 * shop.bw - 0.05, y, shop.base + shop.win.sill, shop.base + shop.win.sill + shop.win.h);
    if (k.lod) return;
    eachWindow(south, (c, b, w, h) => { if (b > y + 4) upper(k, e, c, b, w, h, south.style.wall); else if (h < 1.7) lower(k, e, c, b, w, h); });
    k.m.paint(STONE).relief(e, X(19.1), X(20.0), y + 7.3, y + 7.55, 0.03);
    k.m.relief(e, e.len - 0.8, e.len, y + 7.55, y + 7.72, 0.03);
    k.m.paint(LAMP);
    for (let s = 2; s < f.len - 1; s += 3.4) k.m.ebox(f, s - 0.15, s + 0.15, over - 0.03, over, 1.4, 1.7, 2);
    service(k, e, X, y);
  },
} satisfies Site;
