
import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const dim = (f: Surf, t: number): Surf => ({ s: f.s, c: shade(f.c, t) });
type Q = [number, number];

function pen(k: MassSite, e: Edge) {
  const m = k.m, lod = k.col ? 2 : k.lod || (k.fine ? 0 : 1);
  const P = (s: number, y: number, o = 0): P3 => at(e, s, y, o);
  const quad = (p: P3[], ds: number, dy: number, dout: number) => m.faceTo(p, e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  const front = (a: number, b: number, y0: number, y1: number, o: number, dir = 1) => { if (b > a && y1 > y0) quad([P(a, y0, o), P(b, y0, o), P(b, y1, o), P(a, y1, o)], 0, 0, dir); };
  const flat = (a: number, b: number, y: number, o0: number, o1: number, dir = 1) => { if (b > a && o1 > o0) quad([P(a, y, o0), P(b, y, o0), P(b, y, o1), P(a, y, o1)], 0, dir, 0); };
  const side = (s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => { if (o1 > o0 && y1 > y0) quad([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], dir, 0, 0); };
  const box = (a: number, b: number, y0: number, y1: number, o0: number, o1: number, faces = 'flrtb') => {
    if (faces.includes('f')) front(a, b, y0, y1, o1);
    if (faces.includes('k')) front(a, b, y0, y1, o0, -1);
    if (faces.includes('l')) side(a, y0, y1, o0, o1, -1);
    if (faces.includes('r')) side(b, y0, y1, o0, o1, 1);
    if (faces.includes('t')) flat(a, b, y1, o0, o1);
    if (faces.includes('b')) flat(a, b, y0, o0, o1, -1);
  };
  const poly = (pts: Q[], o: number, dir = 1) => quad(pts.map(([s, y]) => P(s, y, o)), 0, 0, dir);
  const cheek = (s: number, sec: Q[], dir: number) => quad(sec.map(([o, y]) => P(s, y, o)), dir, 0, 0);
  const sweep = (a: number, b: number, sec: Q[], caps = true) => {
    for (let i = 0; i < sec.length - 1; i++) {
      const [o0, y0] = sec[i], [o1, y1] = sec[i + 1];
      quad([P(a, y0, o0), P(b, y0, o0), P(b, y1, o1), P(a, y1, o1)], 0, o0 - o1, y1 - y0);
    }
    if (caps) { cheek(a, sec, -1); cheek(b, sec, 1); }
  };
  const band = (inn: Q[], out: Q[], d: number, deep = !lod, o0 = 0) => {
    for (let i = 0; i < inn.length - 1; i++) {
      const a = inn[i], b = inn[i + 1], c = out[i + 1], f = out[i];
      poly([a, b, c, f], d);
      if (!deep) continue;
      const ds = (c[0] + f[0] - a[0] - b[0]) / 2, dy = (c[1] + f[1] - a[1] - b[1]) / 2;
      quad([P(a[0], a[1], o0), P(b[0], b[1], o0), P(b[0], b[1], d), P(a[0], a[1], d)], -ds, -dy, 0);
      quad([P(f[0], f[1], o0), P(c[0], c[1], o0), P(c[0], c[1], d), P(f[0], f[1], d)], ds, dy, 0);
    }
  };
  const use = (f: Surf) => { m.paint(f); return api; };
  const ground = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
  const api = { k, m, e, lod, P, quad, front, flat, side, box, poly, cheek, sweep, band, use, ground };
  return api;
}
type Pen = ReturnType<typeof pen>;

function plainly(m: MeshBuf, f: () => void) {
  const fac = m.facade, coarse = m.coarse;
  m.facade = null; m.coarse = false;
  try { f(); } finally { m.facade = fac; m.coarse = coarse; }
}
const facing = (k: MassSite, nx: number, nz: number, least = 0): Wall | undefined =>
  k.detail.walls.filter((w) => w.e.nx * nx + w.e.nz * nz > 0.9 && w.e.len >= least).sort((a, b) => b.e.len - a.e.len)[0];

const FRAME = plain(0x3a302a);
const MAROON = plain(0x6e4a40);
const GLASS = plain(0x2c3438, SURF.glass);
const WALK = plain(0xbdbab3, SURF.concrete);
const JOINT = plain(0x9c9992);
const SLAT = plain(0x6b4a38, SURF.wood);
const IRON = plain(0x2a2a2a);
const UNIT = plain(0xa9aaa8);
const FAN = plain(0x4a4b4c);
const LIFT = 0.06;

function pave(p: Pen, s0: number, s1: number, o0: number, end: (s: number) => number, lift = LIFT) {
  const step = [2, 4, 20][p.lod], ns = Math.ceil((s1 - s0) / step), no = Math.ceil((end((s0 + s1) / 2) - o0) / step);
  const G = (i: number, j: number): P3 => { const s = s0 + ((s1 - s0) * i) / ns, o = o0 + ((end(s) - o0) * j) / no; return p.P(s, p.ground(s, o) + lift, o); };
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) p.quad([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
}

function bench(p: Pen, c: number, o: number) {
  const y = p.ground(c, o + 0.3) + LIFT, a = c - 0.85, b = c + 0.85;
  if (p.k.col) { p.box(a, b, y - 0.2, y + 0.85, o, o + 0.55, 'flrt'); return; }
  if (p.lod > 1) return;
  p.use(SLAT);
  if (p.lod) { p.box(a, b, y + 0.38, y + 0.46, o + 0.05, o + 0.5, 'ft'); p.front(a, b, y + 0.55, y + 0.88, o + 0.05); return; }
  for (let i = 0; i < 3; i++) {
    p.box(a, b, y + 0.41, y + 0.46, o + 0.1 + i * 0.14, o + 0.21 + i * 0.14, 'flrt');
    p.box(a, b, y + 0.56 + i * 0.12, y + 0.65 + i * 0.12, o + 0.04, o + 0.08, 'fk');
  }
  p.use(IRON);
  for (const s of [a + 0.15, b - 0.15]) {
    p.box(s - 0.03, s + 0.03, y - 0.1, y + 0.41, o + 0.44, o + 0.5, 'flr');
    p.box(s - 0.03, s + 0.03, y - 0.1, y + 0.85, o, o + 0.05, 'flr');
    p.box(s - 0.03, s + 0.03, y + 0.36, y + 0.41, o, o + 0.5, 'lrb');
  }
}

function entry(k: MassSite, d: Door) {
  const e = d.wall.e, p = pen(k, e), L = e.len, c = d.s, y = d.ground + d.rise, top = k.top, wall = d.wall.style.wall;
  const hw = d.w / 2, side = 0.65, W = hw + side, head = y + d.h;
  p.use(wall);
  for (const [a, b] of [[0, 0.45], [L - 0.45, L]]) p.box(a, b, y - 0.6, top, 0, 0.9, 'flrt');
  bench(p, c - 3.25, 0.25); bench(p, c + 3.25, 0.25);
  const west = facing(k, -1, 0);
  if (west) bench(pen(k, west.e), west.e.len - 1.05, 0.3);
  if (k.col) return;
  p.use(MAROON);
  for (const [a, b] of [[-0.04, 0.49], [L - 0.49, L + 0.04]]) p.box(a, b, top - 0.14, top + 0.02, -0.02, 0.94, 'flrt');

  for (const q of [-1, 1]) {
    const a = q < 0 ? c - W : c + hw, b = a + side;
    p.use(FRAME).front(a, b, y - 0.1, head, 0.03);
    p.use(GLASS).front(a + 0.07, b - 0.07, y + 0.25, head - 0.08, 0.045);
    if (!p.lod) p.use(FRAME).box(q < 0 ? a - 0.04 : b - 0.06, q < 0 ? a + 0.06 : b + 0.04, y - 0.1, head, 0, 0.1, 'flr');
  }
  p.use(FRAME).box(c - W - 0.04, c + W + 0.04, head - 0.02, head + 0.08, 0, 0.1, p.lod ? 'f' : 'flrb');
  p.use(MAROON).box(c - W - 0.15, c + W + 0.15, head + 0.08, top - 0.16, 0, 0.14, p.lod ? 'f' : 'flrb');
  if (!p.lod) {
    p.use(plain(0xffe2b0, SURF.lamp));
    for (const q of [-1, 1]) p.box(c + q * (W + 0.5) - 0.08, c + q * (W + 0.5) + 0.08, head - 0.45, head - 0.15, 0, 0.1, 'flrtb');
  }

  const walk = (s: number) => { const x = e.a[0] + s; return -755.5 + ((x - 900.4) * 7.8) / 38.4 - 0.7 - e.a[1]; };
  const w0 = c - 3.4, w1 = c + 3.4;
  p.use(WALK);
  pave(p, 0.45, L - 0.45, 0, () => 1.6);
  pave(p, w0, w1, 1.6, walk);
  if (!p.lod) {
    p.use(JOINT);
    for (let o = 1.6; o < 10; o += 2.1) pave(p, w0, w1, o, () => o + 0.04, LIFT + 0.008);
    for (const s of [c - 1.15, c + 1.15]) pave(p, s - 0.02, s + 0.02, 0, walk, LIFT + 0.008);
  }

  if (p.lod > 1) return;
  const r = k.mass.y1;
  for (const [s, o] of [[5.6, -8.6], [8.6, -8.6], [2.4, -3.8], [5.6, -3.8], [8.6, -3.8]]) {
    p.use(UNIT).box(s - 0.45, s + 0.45, r, r + 0.6, o - 0.4, o + 0.4, 'fklrt');
    if (!p.lod) { p.use(FAN).flat(s - 0.28, s + 0.28, r + 0.61, o - 0.26, o + 0.26); p.use(plain(0x7d7e7c, SURF.louver)).front(s - 0.38, s + 0.38, r + 0.1, r + 0.5, o + 0.41); }
  }
}

function draw(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) plainly(k.m, () => entry(k, d));
  if (k.col) return;
  const walls = D.outerWalls(k);
  D.surround(k, D.windows(k, walls), { sill: { kind: 'stone', h: 0.1, d: 0.08 }, head: { kind: 'soldier', h: 0.2 }, casing: false, color: plain(0xcfc6b4, SURF.stone) });
}

export default {
  id: 'osm:way/651220134',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw,
  collide: draw,
} satisfies Site;
