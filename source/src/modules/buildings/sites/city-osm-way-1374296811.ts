import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
const BLACK = plain(0x1d1e20), STEEL = plain(0xa8acae), WHITE = plain(0xe6e5e0), BOARD = plain(0x262a2e);
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };
const TOP = 3.1, DEEP = 3.0;

const gnd = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, 0, 0, o);
const level = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const across = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);

function bollard(k: MassSite, e: Edge, s: number, o: number) {
  const [x, z] = pt2(e, s, o);
  k.m.paint(WHITE).cyl(x, k.groundY(x, z) - 0.2, z, 0.1, 0.1, 1.25, k.lod || k.col ? 5 : 8);
}

function walkEnd(k: MassSite, e: Edge, s0: number, s1: number, inner: number, win: Win) {
  const b = k.model.base, g = gnd(k, e, (s0 + s1) / 2, 0.2), y = Math.max(b + 0.02, g + 0.07), dir = inner === s0 ? 1 : -1;
  const outer = dir > 0 ? s1 : s0, m = k.m;
  m.paint({ s: SURF.concrete, c: 0xb8b4ac });
  level(k, e, s0, s1, y, -DEEP, 0, 1);
  const lip = Math.min(1.2, 0.3 + (y - g) * 4), lo = gnd(k, e, (s0 + s1) / 2, lip) - 0.02;
  m.faceTo([at(e, s0, y, 0), at(e, s1, y, 0), at(e, s1, lo, lip), at(e, s0, lo, lip)], 0, 1, 0);
  for (const [s, d] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, g - 0.3, 0), at(e, s, lo - 0.3, lip), at(e, s, lo, lip), at(e, s, y, 0)], e.tx * d, 0, e.tz * d);
  const A = pt2(e, inner, -0.3), B = pt2(e, inner, -DEEP + 0.15);
  let c = edgeAB(A, B);
  if ((c.nx * e.tx + c.nz * e.tz) * dir < 0) c = edgeAB(B, A);
  k.pane(c, 0, c.len, y + 0.12, b + 2.75, 0.03, win, MODE.store);
  m.paint(BLACK);
  flat(k, c, 0, c.len, y, y + 0.12, 0.04);
  flat(k, c, 0, c.len, b + 2.75, b + 2.9, 0.04);
  m.paint(BLACK);
  flat(k, e, s0, s1, y, b + TOP, -DEEP + 0.02);
  k.pane(e, s0 + 0.1, s1 - 0.1, y + 0.12, b + 2.75, -DEEP + 0.05, win, MODE.store);
  m.paint(plain(0xa9a7a3));
  across(k, e, outer - dir * 0.02, y, b + TOP, -DEEP, -0.6, -dir);
  m.paint(plain(0x8a8884));
  level(k, e, s0, s1, b + TOP - 0.03, -DEEP, 0, -1);
  const p0 = dir > 0 ? outer - 0.06 : 0.005, p1 = dir > 0 ? e.len - 0.005 : outer + 0.06;
  m.paint({ s: SURF.stucco, c: WHITE.c }).ebox(e, p0, p1, g - 0.3, b + 1.05, -0.62, 0.05, 1);
  if (k.lod) return;
  m.paint(BLACK);
  for (const t of [0, c.len / 2 - 0.03, c.len - 0.06]) m.relief(c, t, t + 0.06, y + 0.12, b + 2.75, 0.06, true);
  m.paint(LAMP);
  const mid = (s0 + s1) / 2;
  level(k, e, mid - 0.2, mid + 0.2, b + TOP - 0.05, -1.2, -0.8, -1);
}

function coffee(k: MassSite, w: Wall) {
  const e = w.e, p = w.fit?.panels.find((q) => q.win?.mode && q.s0 < 10), { m } = k;
  const d = w.fit?.panels.find((q) => q.win?.mode && q.s0 > 10);
  if (d?.win) {
    const c = d.a + d.bw / 2, h = d.win.w / 2, y0 = d.base + d.win.sill;
    m.paint(BLACK).relief(e, c - h, c + h, y0 - 0.1, y0 + 0.25, 0.05, true);
    if (!k.lod) {
      flat(k, e, c - h + 0.08, c + h - 0.08, y0 + 2.0, y0 + 2.07, 0.03);
      m.paint(STEEL).ebox(e, c + 0.1, c + 0.14, y0 + 0.9, y0 + 1.4, 0.05, 0.1);
    }
  }
  if (!p?.win) return;
  const c = p.a + p.bw / 2, h = p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
  m.paint(BLACK).ebox(e, c - 0.45, c + 0.45, y0 - 0.3, y0, 0, 0.3, 0);
  const a = c - h - 1.75, z = c - h - 0.15, t = y1 - 0.15;
  m.ebox(e, a, z, y0, t, 0, 0.12);
  m.paint(BOARD); flat(k, e, a + 0.06, z - 0.06, y0 + 0.06, t - 0.06, 0.13);
  if (k.lod) return;
  m.paint(STEEL).ebox(e, c - 0.48, c + 0.48, y0, y0 + 0.04, 0, 0.34);
  m.paint(BLACK); flat(k, e, c - h + 0.1, c + h - 0.1, y1 - 0.45, y1 - 0.39, 0.03);
  const col = (z - a - 0.2) / 3;
  [0x8a5a3c, 0xc89a6a, 0x6f8a4a].forEach((tone, i) => {
    const x = a + 0.1 + col * (i + 0.5), yy = t - 0.52;
    m.paint(plain(tone)).faceTo([at(e, x - 0.08, yy, 0.14), at(e, x + 0.08, yy, 0.14), at(e, x + 0.11, yy + 0.3, 0.14), at(e, x - 0.11, yy + 0.3, 0.14)], e.nx, 0, e.nz);
    m.paint(plain(0xe8e2d6)); flat(k, e, x - 0.12, x + 0.12, yy + 0.3, yy + 0.35, 0.14);
    m.paint(plain(0xc9a45c)); flat(k, e, x - 0.18, x + 0.18, yy - 0.12, yy - 0.08, 0.14);
    m.paint(plain(0xa8a49c));
    for (let j = 0; j < 6; j++) flat(k, e, x - 0.2, x + 0.2 - ((i + j) % 3) * 0.07, yy - 0.22 - j * 0.09, yy - 0.195 - j * 0.09, 0.14);
  });
}

function awning(k: MassSite, e: Edge) {
  const b = k.model.base, c = e.len * 0.66, s0 = c - 1.35, s1 = c + 1.35, hi = b + 3.2, lo = b + 2.4, lip = lo - 0.15, o = 1.5;
  const P = (s: number, y: number, d: number): P3 => at(e, s, y, d);
  const m = k.m.paint(plain(0x222326));
  m.faceTo([P(s0, hi, 0), P(s1, hi, 0), P(s1, lo, o), P(s0, lo, o)], e.nx, 2, e.nz);
  flat(k, e, s0, s1, lip, lo, o);
  for (const [s, g] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, hi, 0), P(s, lo, o), P(s, lip, o), P(s, lip, 0)], e.tx * g, 0, e.tz * g);
  m.paint(plain(0x151517));
  level(k, e, s0, s1, lip + 0.02, 0, o, -1);
}

function apron(k: MassSite, e: Edge) {
  const m = k.m.paint({ s: SURF.membrane, c: 0x74736f }), n = k.lod ? 3 : 8;
  const P = (i: number, o: number, up: number): P3 => { const s = -0.3 + ((e.len + 0.6) * i) / n; return at(e, s, gnd(k, e, s, o) + up, o); };
  for (let i = 0; i < n; i++) {
    m.faceTo([P(i, 0, 0.05), P(i + 1, 0, 0.05), P(i + 1, 1.0, 0.03), P(i, 1.0, 0.03)], 0, 1, 0);
    m.faceTo([P(i, 1.0, 0.03), P(i + 1, 1.0, 0.03), P(i + 1, 1.8, -0.06), P(i, 1.8, -0.06)], 0, 1, 0);
  }
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  const S = k.detail.walls.find((w) => w.e.nz > 0.9);
  if (!S) return;
  const posts: [Edge, number][] = [[S.e, S.e.len - 3.1], [S.e, S.e.len - 0.3]];
  if (k.col) { for (const [e, s] of posts) bollard(k, e, s, 0.5); return; }
  if (k.lod === 2) return;
  const win = { ...k.detail.style.win, frame: BLACK.c };
  for (const [e, s] of posts) bollard(k, e, s, 0.5);
  apron(k, S.e);
  walkEnd(k, S.e, S.e.len - 2.8, S.e.len - 0.6, S.e.len - 2.8, win);
  coffee(k, S);
  awning(k, S.e);
}

export default { id: 'osm:way/1374296811', keepCorrections: true, draw: build, collide: build } satisfies Site;
