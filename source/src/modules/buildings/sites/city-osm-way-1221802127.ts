import { at, edgeAB, pt2, shade, SURF, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const RED = 0xa63824;
const red = (k: number): Surf => ({ s: SURF.plain, c: shade(RED, k) });
const FRAME = { s: SURF.plain, c: 0x3a302c };
const BLIND = { s: SURF.plain, c: 0xc4c1b8 };
const GLASS = { s: SURF.glass, c: 0x2a3236 };
const CONC = { s: SURF.concrete, c: 0xb4aea2 };
const SLAT = { s: SURF.wood_slat, c: RED };

const face = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const side = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, sg: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * sg, 0, e.tz * sg);
function solid(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}

function boards(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, back = false) {
  const m = k.m;
  if (k.lod === 2) { m.paint(red(0.95)); face(k, e, s0, s1, y0, y1, o); return; }
  m.paint(SLAT); face(k, e, s0, s1, y0, y1, o);
  if (!back) return;
  m.paint(red(0.75));
  m.faceTo([at(e, s0, y0, o - 0.1), at(e, s1, y0, o - 0.1), at(e, s1, y1, o - 0.1), at(e, s0, y1, o - 0.1)], -e.nx, 0, -e.nz);
  if (k.lod) return;
  flat(k, e, s0, s1, y1, o - 0.1, o);
  side(k, e, s0, y0, y1, o - 0.1, o, -1); side(k, e, s1, y0, y1, o - 0.1, o, 1);
}

function slider(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, o: number, i: number) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  if (k.lod) { m.paint(BLIND); face(k, e, a, b, y, y + h, o); return; }
  m.paint(FRAME); face(k, e, a, b, y, y + h, o);
  for (let j = 0; j < 3; j++) {
    const u = a + (j * w) / 3 + 0.04, v = a + ((j + 1) * w) / 3 - 0.04;
    m.paint((i + j) % 4 === 3 ? GLASS : { s: SURF.plain, c: shade(BLIND.c, 0.85 + ((i + j) % 3) * 0.08) });
    face(k, e, u, v, y + 0.05, y + h - 0.05, o + 0.015);
  }
}

function balconies(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, base = k.model.base;
  (w.fit?.balconies ?? []).forEach((b, i) => {
    const { s0, s1, y, h, depth: d } = b, W = s1 - s0, n = W > 4 ? 2 : 1, c = (s0 + s1) / 2, low = y < base + 1;
    if (k.lod === 2) {
      if (!low) boards(k, e, s0, s1, y - 0.35, y + 1.15, 0.03);
      return;
    }
    m.paint(red(0.6)); face(k, e, s0, s1, y, y + h, -d + 0.04);
    if (!k.lod) {
      m.paint(red(0.5)); side(k, e, s0 + 0.02, y, y + h, -d, 0, 1); side(k, e, s1 - 0.02, y, y + h, -d, 0, -1);
      m.paint(red(0.45)); flat(k, e, s0, s1, y + h - 0.02, -d, 0, -1);
    }
    for (let j = 0; j < n; j++) slider(k, e, s0 + ((j + 0.5) * W) / n, y, W / n - 0.5, Math.min(2.1, h - 0.2), -d + 0.06, i * 2 + j);
    if (n === 2) {
      m.paint(red(0.55)); side(k, e, c, y, y + h, -d, -0.1, 1); side(k, e, c, y, y + h, -d, -0.1, -1);
      m.paint(red(1.0));
      if (k.lod) face(k, e, c - 0.1, c + 0.1, y + 1.15, y + h, 0.0);
      else solid(k, e, c - 0.09, c + 0.09, low ? y : y - 0.4, y + h, -0.22, 0.08, 3);
    }
    if (low) {
      if (e.nx > 0) boards(k, e, s0, s1, y, y + 1.15, -0.02);
      return;
    }
    boards(k, e, s0, s1, y - 0.4, y + 1.15, 0.05);
  });
  if (k.lod) return;
  for (const p of w.fit?.panels ?? []) {
    const v = p.win;
    if (!v) continue;
    const c = p.a + p.bw / 2;
    for (let i = 0; i < p.rows; i++) {
      const y0 = p.base + i * v.floorH + v.sill, lo = i ? y0 - v.floorH + v.h + 0.06 : p.y0;
      if (y0 - lo > 0.2) boards(k, e, p.s0 + 0.03, p.s1 - 0.03, lo, y0 - 0.06, 0.03);
      if (!k.lod) { m.paint(red(0.8)); m.relief(e, c - v.w / 2 - 0.05, c + v.w / 2 + 0.05, y0 - 0.06, y0, 0.07, true); }
    }
  }
}

function screens(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, L = e.len, o = 2.0;
  for (const [a, b] of [[0.2, 0.515], [0.565, 0.85]]) {
    const s0 = a * L, s1 = b * L, g = Math.min(k.groundY(...pt2(e, s0, o)), k.groundY(...pt2(e, s1, o))), top = k.model.base + 1.85;
    if (k.col) { m.ebox(e, s0, s1, g - 0.5, top, 0, o, 1); continue; }
    boards(k, e, s0, s1, g + 0.12, top, o, true);
    boards(k, edgeAB(pt2(e, s0, 0), pt2(e, s0, o - 0.1)), 0, o - 0.1, g + 0.12, top, 0, true);
    boards(k, edgeAB(pt2(e, s1, o - 0.1), pt2(e, s1, 0)), 0, o - 0.1, g + 0.12, top, 0, true);
    if (k.lod) continue;
    m.paint(red(0.7));
    const n = Math.round((s1 - s0) / 2.4);
    for (let i = 0; i <= n; i++) { const s = s0 + 0.06 + ((s1 - s0 - 0.12) * i) / n; solid(k, e, s - 0.06, s + 0.06, g - 0.5, top, o - 0.2, o - 0.1, 3); }
  }
}

function wall(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, o = 5.45, s0 = -1.0, s1 = e.len + 1.0, H = 0.45, n = k.lod ? 2 : 4, t = 0.3;
  const G = (s: number) => k.groundY(...pt2(e, s, o));
  const P = (s: number, y: number, d: number) => at(e, s, y, d);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, ga = G(a), gb = G(b), ta = ga + H, tb = gb + H;
    if (!k.col) m.paint(CONC);
    m.faceTo([P(a, ga - 0.6, o), P(b, gb - 0.6, o), P(b, tb, o), P(a, ta, o)], e.nx, 0, e.nz);
    m.faceTo([P(a, ga - 0.6, o - t), P(b, gb - 0.6, o - t), P(b, tb, o - t), P(a, ta, o - t)], -e.nx, 0, -e.nz);
    m.faceTo([P(a, ta, o - t), P(b, tb, o - t), P(b, tb, o), P(a, ta, o)], 0, 1, 0);
    if (i === 0) side(k, e, a, ga - 0.6, ta, o - t, o, -1);
    if (i === n - 1) side(k, e, b, gb - 0.6, tb, o - t, o, 1);
    if (!k.col && !k.lod) { m.paint({ s: SURF.plain, c: 0x77736b }); for (const f of [0.25, 0.75]) { const s = a + (b - a) * f, y = ta + (tb - ta) * f; face(k, e, s - 0.015, s + 0.015, y - 0.8, y, o + 0.01); } }
  }
}

function build(k: MassSite) {
  for (const w of k.detail.walls) {
    if (Math.abs(w.e.nx) < 0.9) continue;
    if (!k.col) balconies(k, w);
    if (w.e.nx < 0) { screens(k, w); if (k.lod < 2 || k.col) wall(k, w); }
  }
}

export default {
  id: 'osm:way/1221802127',
  keepCorrections: true,
  draw: build,
  collide: build,
} satisfies Site;
