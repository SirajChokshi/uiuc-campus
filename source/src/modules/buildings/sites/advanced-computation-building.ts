

import { SURF, material, mixc, type Surf, type XZ } from './_api.ts';
import {
  ALL, B, CONC, DARK, FIN, GLOW, L, R, T, accessPlate, door, hash, louvre, metal, pad, postSign, quiet, reader,
  sf, shell, takeOver, wallPack, type Kit, type Rect,
} from './_advanced-computation-building-kit.ts';

const SW = 431.0, SE = 433.4;
const H0 = 16, H1 = 10.8, PAR = 0.6, FOOT = -1.6;
const BAND0 = 12.6, BAND1 = 13.6, RECESS = 0.2;
const WEST: XZ[] = [[416.3, -565.9], [426.6, -565.9], [426.6, -570.8], [SW, -570.8], [SW, -568.3], [SE, -568.3], [SE, -570.8], [438.2, -570.8], [438.2, -564.9], [442.1, -564.9], [442.1, -562.2], [443, -562.2], [443, -547], [446, -547], [446, -536], [416.3, -536]];
const EAST: XZ[] = [[446, -536], [446, -547], [443, -547], [443, -562.2], [446.7, -562.2], [446.7, -565.2], [471.4, -565.2], [471.4, -536]];
const PENT: XZ[] = [[419.5, -561], [437.5, -561], [437.5, -551.5], [419.5, -551.5]];

const FR = metal(0x35373a), SPAN = sf(0x2c3033, SURF.metal), COPE = metal(0x5e5652), BASE = sf(0x9c978d, SURF.concrete);
const TINT = 0x34414a;
const brick = () => material('brick_blend', '#8f5e50', sf(0x8f5e50, SURF.brick));
const brick2 = () => sf(0x7c4a3e, SURF.brick);

function soldier(c: Kit, b: Surf, s0: number, s1: number, y: number, h = 0.22, o = 0.02) {
  if (!c.hi) return;
  c.use(b, 0.92).box(s0, s1, y, y + h, 0, o, 0);
  if (!c.close) return;
  const n = Math.max(1, Math.round((s1 - s0) / 0.075)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const t = hash(s0 + i, y), col = mixc(mixc(b.c, 0x5a3c34, t * 0.35), 0xa07a62, hash(i, y * 3) > 0.8 ? 0.3 : 0);
    c.use(sf(col)).front(s0 + i * w + 0.005, s0 + (i + 1) * w - 0.005, y + 0.008, y + h - 0.008, o + 0.004);
  }
}

function crown(c: Kit, s0: number, s1: number, y: number, b: Surf) {
  const t = y + PAR;
  if (c.lod > 1) return;
  c.use(b, 0.75).q([s0, y, -0.3], [s1, y, -0.3], [s1, t, -0.3], [s0, t, -0.3], [0, 0, -1]);
  c.use(COPE).run(s0 - 0.04, s1 + 0.04, [[0, t - 0.12], [0.04, t - 0.12], [0.04, t + 0.04], [-0.34, t + 0.02], [-0.34, t - 0.08]], false);
}

type Row = [number, number[], boolean?];
function curtain(c: Kit, r: Rect, rows: Row[], deep: number, reveal: Surf, sides = ALL) {
  const [a, b, y0, y1] = r, W = b - a, tot = rows.reduce((t, q) => t + q[0], 0), k = (y1 - y0) / tot;
  if (!c.hi) {
    const z = c.lod > 1 ? 0.04 : -deep;
    if (c.lod === 1) c.reveal(reveal, r, deep, sides);
    c.glass(a, b, y0, y1, z, { frame: FR.c, cols: Math.max(1, Math.round(W / 1.5)), rows: Math.max(1, Math.min(8, Math.round((y1 - y0) / 1.6))), tint: TINT, fw: 0.07, lit: 0.5 });
    return;
  }
  const z = -deep, g = c.g;
  c.reveal(reveal, r, deep + 0.01, sides);
  let y = y0;
  for (const [h0, cols, opaque] of rows) {
    const h = h0 * k, sum = cols.reduce((t, q) => t + q, 0);
    if (opaque) c.use(SPAN).front(a, b, y, y + h, z);
    let s = a;
    for (let i = 0; i < cols.length; i++) {
      const n = s + (cols[i] / sum) * W;
      if (!opaque) c.glass(s, n, y, y + h, z, { frame: FR.c, tint: TINT, lit: 0.5, fw: 0.02 });
      if (i) c.use(FR).post(s, 0.07, y, y + h, z + 0.07, z, 1, !c.close);
      s = n;
    }
    c.use(FR);
    if (y > y0) g.rail(y, 0.07, a, b, z + 0.075, z, 1, !c.close);
    y += h;
  }
  c.use(FR).frame(a, b, y0, y1, 0.07, z + 0.08, z, 1, sides);
}

const SIDE = { deep: 0.3, w: 1.8, h: 2.4 };
const doorR = (c: Kit, x: number, z: number, w = SIDE.w, h = SIDE.h): Rect => { const s = c.s(x, z), y = c.gy(s, 0.6) + 0.03; return [s - w / 2, s + w / 2, y, y + h]; };
function sideDoor(c: Kit, r: Rect, b: Surf, glass = true) {
  door(c, r, { glass, frame: FR, leaf: glass ? FR : sf(0x4a4542), reveal: b, deep: SIDE.deep, lite: !glass });
  pad(c, r[0] - 0.5, r[1] + 0.5, r[2], 1.8);
  wallPack(c, (r[0] + r[1]) / 2, r[3] + 0.6, DARK);
  reader(c, r[1] + 0.3, r[2] + 1.15);
  soldier(c, b, r[0] - 0.2, r[1] + 0.2, r[3]);
}
const cutOf = (c: Kit, holes: Rect[]) => (c.lod > 1 ? [] : holes.map((h): Rect => (h[2] < 1 ? [h[0], h[1], FOOT - 1, h[3]] : h)));

function plain(c: Kit, a: XZ, b: XZ, top: number, s: Surf, holes: Rect[] = [], from = FOOT, plinth = 0) {
  c.on(a, b);
  const cut = cutOf(c, holes);
  if (plinth) { c.wall(BASE, 0, c.len, from, plinth, cut); c.wall(s, 0, c.len, plinth, top + PAR, cut); }
  else c.wall(s, 0, c.len, from, top + PAR, cut);
  crown(c, 0, c.len, top, s);
}

const band = (s0: number, s1: number): Rect => [s0, s1, BAND0, BAND1];
function ribbon(c: Kit, r: Rect, b: Surf, abut = false) {
  const [a, e] = r, under = !abut, l = !abut && a < 0.01, rt = e > c.len - 0.01, d = c.lod > 1 ? 0 : RECESS;
  const sides = T | (under ? B : 0) | (l ? 0 : L) | (rt ? 0 : R);
  if (c.lod < 2) c.reveal(b, r, d + 0.01, sides);
  const g0 = l ? a + d : a, g1 = rt ? e - d : e, n = Math.max(1, Math.round((g1 - g0) / 1.5)), w = (g1 - g0) / n;
  if (!c.hi) c.glass(g0, g1, BAND0, BAND1, c.lod > 1 ? 0.04 : -d, { frame: FR.c, cols: Math.min(n, 8), rows: 1, tint: TINT, fw: 0.07, lit: 0.5 });
  else {
    for (let i = 0; i < n; i++) {
      c.glass(g0 + i * w, g0 + (i + 1) * w, BAND0, BAND1, -d, { frame: FR.c, tint: TINT, lit: 0.5, fw: 0.02 });
      if (i) c.use(FR).post(g0 + i * w, 0.07, BAND0, BAND1, -d + 0.07, -d, 1, !c.close);
    }
    c.use(FR).frame(g0, g1, BAND0, BAND1, 0.07, -d + 0.08, -d, 1, sides);
    if (l) c.use(FR).cube(d - 0.08, d + 0.04, BAND0, BAND1, -d - 0.04, -d + 0.08, 0);
  }
}

function bay(c: Kit, b: Surf) {
  c.on([426.6, -565.9], [416.3, -565.9]);
  const a = 1.5, e = 7.7, y0 = 1.9, y1 = BAND0;
  const main: Rect = [a, e, y0, y1], head = band(0, c.len);
  c.wall(b, 0, c.len, FOOT, H0 + PAR, cutOf(c, [main, head]));
  crown(c, 0, c.len, H0, b);
  const A = [0.55, 1.1, 1.1, 0.55], D = [1.65, 1.65];
  curtain(c, main, [[1.5, A], [2.6, D], [0.9, A], [0.5, A, true], [2.6, A], [1.4, [1.1, 1.1, 1.1]], [1.3, A]], RECESS, b, L | R | B);
  ribbon(c, head, b, true);
  if (c.lod < 2) for (const [p, q] of [[0, a], [e, c.len]]) c.reveal(b, [p, q, BAND0, BAND1], RECESS + 0.01, B);
  if (c.hi) c.use(FR).rail(y1, 0.08, a, e, -RECESS + 0.08, -RECESS);
  soldier(c, b, 0, c.len, BAND1, 0.3);
  soldier(c, b, a, e, y0 - 0.6, 0.6, 0.03);
  soldier(c, b, a, e, y0 - 0.85, 0.22);
  soldier(c, b, 0, a, y1 - 0.25);
  soldier(c, b, e, c.len, y1 - 0.25);
}

function entrance(c: Kit, b: Surf) {
  c.on([SE, -568.3], [SW, -568.3]);
  const W = SE - SW, y = c.gy(W / 2, 0.6) + 0.02, top = 14.8;
  c.wall(b, 0, W, top, H0 + PAR);
  c.wall(BASE, 0, W, FOOT, y);
  crown(c, 0, W, H0, b);
  if (c.lod < 2) c.reveal(b, [0, W, y, top], 0.27, L | R | T);
  door(c, [0.25, W - 0.25, y, y + 2.4], { glass: true, frame: FR, deep: 0.25 });
  c.use(FR).front(0, 0.25, y, y + 2.4, -0.22); c.g.front(W - 0.25, W, y, y + 2.4, -0.22);
  curtain(c, [0, W, y + 2.4, top], [[1.4, [1, 1]], [2.6, [1]], [0.8, [1], true], [0.8, [1]], [3.4, [1]], [0.8, [1], true], [2.6, [1]]], 0.25, b, B);
  const cy = y + 3.2;
  c.light(W / 2, cy - 0.6, 1.3, 2, 9);
  if (c.lod < 2) {
    const g = c.use(FR);
    g.cube(0.05, W - 0.05, cy, cy + 0.12, -0.2, 2.9, 0);
    for (const s of [0.05, W - 0.2]) g.cube(s, s + 0.15, cy - 0.25, cy + 0.15, -0.2, 2.9, 0);
    g.cube(0.05, W - 0.05, cy - 0.25, cy + 0.15, 2.8, 2.95, 0);
    if (c.hi) {
      for (const o of [0.8, 1.8]) g.cube(0.2, W - 0.2, cy - 0.15, cy, o, o + 0.1, 0);
      c.use(GLOW); for (const o of [0.4, 2.3]) c.flat(W / 2 - 0.3, W / 2 + 0.3, o, o + 0.2, cy - 0.01, -1);
    }
  }
  c.turned(W, 0, -1, () => { accessPlate(c, 0.7, y + 1.5); reader(c, 0.7, y + 1.1); });
}

function generator(c: Kit) {
  c.on([471.4, -536], [471.4, -565.2]);
  const a = 8, b = 20.5, o0 = 2.2, o1 = 5.2, y = Math.max(c.gy(a, 3.7), c.gy(b, 3.7)) + 0.3, t = y + 3.6;
  if (c.col) { c.solid(a - 0.3, b + 0.3, FOOT, t, o0 - 0.3, o1 + 0.3); return; }
  const TAN = sf(0xc9bda0);
  if (c.lod > 1) { c.use(TAN).cube(a, b, FOOT, t, o0, o1, 0); return; }
  c.use(CONC).cube(a - 0.4, b + 0.4, FOOT, y, o0 - 0.4, o1 + 0.4, 0.02);
  const g = c.use(sf(0x3a3a38), 1, FIN.enamel);
  g.cube(a + 0.1, b - 0.1, y, y + 0.7, o0 + 0.1, o1 - 0.1, 0);
  c.use(TAN, 1, FIN.enamel).cube(a, b, y + 0.7, t, o0, o1, 0.03);
  c.use(sf(0x55585a, SURF.louver));
  g.front(a + 0.3, a + 2.6, y + 1.0, t - 0.3, o1 + 0.01); g.front(b - 2.2, b - 0.3, y + 1.0, t - 0.3, o1 + 0.01);
  g.q([a + 0.3, y + 1, o0 - 0.01], [a + 2.6, y + 1, o0 - 0.01], [a + 2.6, t - 0.3, o0 - 0.01], [a + 0.3, t - 0.3, o0 - 0.01], [0, 0, -1]);
  c.side(a - 0.01, o0 + 0.3, o1 - 0.3, y + 1, t - 0.3, -1); c.side(b + 0.01, o0 + 0.3, o1 - 0.3, y + 1, t - 0.3, 1);
  c.use(metal(0x6d6f70), 1, FIN.zinc);
  g.cyl(a + 5, 3.7, t, t + 0.9, 0.2, 10); g.cyl(a + 5, 3.7, t + 0.9, t + 1.0, 0.28, 10);
  if (c.hi) {
    for (let s = a + 3.2; s < b - 3; s += 1.6) {
      c.use(TAN, 0.6).frame(s, s + 1.2, y + 0.9, t - 0.5, 0.025, o1 + 0.008, o1, 1, ALL, 0.025, false);
      c.use(DARK).box(s + 1.0, s + 1.05, y + 1.8, y + 2.0, o1, o1 + 0.04, 0);
    }
    c.use(sf(0x222222)).front(a + 3.3, a + 4.3, t - 0.42, t - 0.2, o1 + 0.01);
    c.use(metal(0x8e9294), 1, FIN.zinc);
    g.box(a + 6, a + 7, y + 2.6, y + 2.9, 0, o0, 0);
    g.box(a + 6.1, a + 6.9, 0, y + 2.6, 0, 0.2, 0);
    for (let i = 0; i < 3; i++) g.tube([[a + 8 + i * 0.15, y + 0.4, o0], [a + 8 + i * 0.15, y + 0.4, 0.3], [a + 8 + i * 0.15, 3.2, 0.3], [a + 8 + i * 0.15, 3.2, 0]], 0.04, 6, false);
  }
}

function roofGear(c: Kit) {
  const P = sf(0xd4d4cf, SURF.panel), top = 19.6;
  for (let i = 0; i < 4; i++) {
    c.on(PENT[(i + 1) % 4], PENT[i]);
    c.wall(P, 0, c.len, H0, top);
    if (c.lod < 2) {
      c.use(COPE).run(-0.04, c.len + 0.04, [[0, top - 0.15], [0.04, top - 0.15], [0.04, top + 0.05], [-0.3, top + 0.05]], false);
      if (c.len > 12) for (const s of [4, 9, 14]) louvre(c, s, H0 + 1.9, 3.2, 2.0, sf(0xa9aaa6));
      else louvre(c, c.len / 2, H0 + 1.9, 4, 2.0, sf(0xa9aaa6));
    }
  }
}

function sign(c: Kit) {
  c.on([SE, -570.8], [SW, -570.8]);
  postSign(c, ['ADVANCED COMPUTATION', 'BUILDING'], '1011 W. Springfield Avenue', -1.6, 3.4, 1.9);
}

function build(c: Kit) {
  const b = brick(), b2 = brick2();
  bay(c, b); entrance(c, b);
  for (const i of [1, 2, 3, 5, 6, 7, 8, 9, 10]) plain(c, WEST[(i + 1) % 16], WEST[i], H0, b);
  for (const [i, r] of [[11, band(0.6, 14.6)], [12, null], [13, band(0, 10.4)]] as [number, Rect | null][]) {
    plain(c, WEST[i + 1], WEST[i], H0, b, r ? [r] : [], H1 - 0.1);
    if (r) ribbon(c, r, b);
  }
  c.on([438.2, -570.8], [SE, -570.8]);
  if (c.hi) { c.use(sf(0xdddddd)).box(3.9, 4.05, 5.6, 5.75, 0, 0.2); }

  c.on([416.3, -565.9], [416.3, -536]);
  {
    const d1 = doorR(c, 416.3, -549.5), d2 = doorR(c, 416.3, -537.9), r = band(0, c.len);
    plain(c, [416.3, -565.9], [416.3, -536], H0, b, [d1, d2, r]);
    sideDoor(c, d1, b); sideDoor(c, d2, b);
    ribbon(c, r, b);
  }
  c.on([416.3, -536], [446, -536]);
  {
    const d = doorR(c, 441.4, -536), r = band(0, c.len);
    plain(c, [416.3, -536], [446, -536], H0, b, [d, r]);
    sideDoor(c, d, b);
    ribbon(c, r, b);
  }
  plain(c, [446, -536], [471.4, -536], H1, b2, [], FOOT, 0.6);
  c.on([471.4, -536], [471.4, -565.2]);
  {
    const d1 = doorR(c, 471.4, -538.2), d2 = doorR(c, 471.4, -562.8);
    plain(c, [471.4, -536], [471.4, -565.2], H1, b2, [d1, d2], FOOT, 0.6);
    sideDoor(c, d1, b2, false); sideDoor(c, d2, b2); c.light(d2[0] + 0.9, d2[3] + 0.3);
    if (c.hi) { c.use(sf(0xd8d8d4)).tube([[5, 0.5, 0.12], [5, 4.5, 0.12], [5, 4.5, 0]], 0.06, 8, false); }
  }
  plain(c, [471.4, -565.2], [446.7, -565.2], H1, b2, [], FOOT, 0.6);
  if (c.hi) { c.use(b2, 0.8); for (const s of [6, 12, 18]) c.g.front(s - 0.03, s + 0.03, 0.6, H1 + PAR - 0.12, 0.008); }
  plain(c, [446.7, -565.2], [446.7, -562.2], H1, b2, [], FOOT, 0.6);
  plain(c, [446.7, -562.2], [443, -562.2], H1, b2, [], FOOT, 0.6);
  generator(c); roofGear(c); sign(c);
}

export default shell('osm:way/142439009', {
  style(st, { index }) {
    quiet(st); st.parapet = 0; st.wall = index === 1 ? brick2() : brick(); st.trim = { ...COPE };
    st.deck = sf(index === 1 ? 0x4a4a4c : 0xcfcbc2, SURF.membrane); st.roof = { ...st.deck };
  },
  arrange(_city, model) { takeOver(model, (old) => old, (o) => (o.main ? undefined : SIDE)); },
  draw: build, bare: true,
  collide(c) { generator(c); sign(c); },
});
