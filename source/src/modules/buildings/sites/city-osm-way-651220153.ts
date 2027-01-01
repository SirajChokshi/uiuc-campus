
import { MODE, SURF, at, edgeAB, pt2, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const C = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = C(0xf7f8f6);
const SOFFIT = C(0xe4e6e4);
const SLAT = C(0xc6cdd2);
const LEAF = C(0xf1f1ed);
const LEAF_LINE = C(0xc4c6c4);
const BRASS = C(0x8a7a58);
const BLACK = C(0x1d1e20);
const LAMP = C(0xffdca8, SURF.lamp);
const AC_BODY = C(0xd6d2c8);
const AC_GRILLE = C(0x55534f, SURF.louver);
const STEP = C(0xb3a892, SURF.concrete);
const RISER = C(0xa39882, SURF.concrete);
const BRICK = C(0xa06a52, SURF.brick2);
const CAP = C(0xc2b49a, SURF.concrete);
const WALK = C(0xb0aa9e, SURF.concrete);
const GREEN = C(0x1f5a3c);

const F = 2.86, OVER = 0.5, PITCH = 1.4 / 5.15;
const A: [number, number, number] = [5.75, 10.1, 0.6];
const B: [number, number, number] = [10.1, 12.95, 0.9];
const E3: [number, number, number] = [12.95, 17.7, 0.55];
const HW = 0.95, LAND = 0.9, TREAD = 0.29;

const eastOf = (ws: Wall[]) => ws.find((w) => w.e.nx > 0.9 && w.e.len > 15);
const southOf = (ws: Wall[]) => ws.find((w) => w.e.nz > 0.9 && w.e.len > 8);
const flat = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => m.wall(e, a, b, lo, hi, a, lo, o);
const slab = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, lo: number, hi: number, o0: number, o1: number, g: number) => m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * g, 0, e.tz * g);
const solid = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o0: number, o1: number, open = 0) => { const [x, z] = pt2(e, (a + b) / 2, (o0 + o1) / 2); m.box(x, lo, z, b - a, hi - lo, o1 - o0, e.tx, e.tz, open); };
const ground = (k: MassSite, e: Edge, s: number, o: number) => k.groundY(...pt2(e, s, o));
const moved = (e: Edge, o: number) => (o ? edgeAB(pt2(e, 0, o), pt2(e, e.len, o)) : e);
const trim = (k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, d: number) => (k.lod ? flat(k.m, e, a, b, lo, hi, d) : k.m.relief(e, a, b, lo, hi, d));

const glass = (k: MassSite): Win => ({ ...k.detail.style.win, frame: 0xf4f4f2 });

function win(k: MassSite, e: Edge, s: number, floor: number) {
  const m = k.m, a = s - 0.42, b = s + 0.42, lo = floor + 0.62, hi = lo + 1.55, mid = (lo + hi) / 2, sh = 0.32;
  k.pane(e, a, b, lo, hi, 0.03, glass(k), MODE.punched);
  if (k.lod === 2) return;
  m.paint(WHITE);
  if (k.lod) { flat(m, e, a - sh, a, lo, hi, 0.03); flat(m, e, b, b + sh, lo, hi, 0.03); return; }
  m.paint(WHITE);
  flat(m, e, a, b, mid - 0.035, mid + 0.035, 0.042);
  m.relief(e, a - 0.05, b + 0.05, hi, hi + 0.06, 0.07, !k.close);
  m.relief(e, a - 0.05, b + 0.05, lo - 0.06, lo, 0.08);
  m.relief(e, a - 0.05, a, lo, hi, 0.065, true); m.relief(e, b, b + 0.05, lo, hi, 0.065, true);
  for (const p of [a - sh - 0.06, b + 0.06]) {
    m.paint(WHITE).relief(e, p, p + sh, lo, hi, 0.045, !k.close);
    if (k.close) { m.paint(SLAT); for (let y = lo + 0.12; y < hi - 0.1; y += 0.11) flat(m, e, p + 0.05, p + sh - 0.05, y, y + 0.025, 0.049); }
  }
}

function ac(k: MassSite, e: Edge, s: number, floor: number) {
  const m = k.m, lo = floor + 1.68, hi = lo + 0.4;
  if (k.lod === 2) return;
  m.paint(AC_BODY);
  if (k.lod) { flat(m, e, s - 0.32, s + 0.32, lo, hi, 0.3); return; }
  m.relief(e, s - 0.32, s + 0.32, lo, hi, 0.34);
  m.paint(AC_GRILLE); flat(m, e, s - 0.27, s + 0.12, lo + 0.05, hi - 0.05, 0.345);
  if (k.close) { cheek(m, e, s - 0.325, lo + 0.08, hi - 0.08, 0.08, 0.28, -1); cheek(m, e, s + 0.325, lo + 0.08, hi - 0.08, 0.08, 0.28, 1); }
}

function corner(k: MassSite, e: Edge, s: number, lo: number, hi: number, o: number, g: number) {
  const m = k.m, w = 0.11, t = 0.025, x = s + g * t, y = s - g * w;
  m.paint(WHITE);
  flat(m, e, Math.min(x, y), Math.max(x, y), lo, hi, o + t);
  if (!k.lod) cheek(m, e, x, lo, hi, o - w, o + t, g);
}

const lipOf = (k: MassSite, d: number) => k.mass.y1 - 0.1 - d * 0.12;

function bay(k: MassSite, e: Edge, [a, b, d]: [number, number, number], lo: number, hung: boolean, ends: [number, number]) {
  const m = k.m, top = k.mass.y1, lip = lipOf(k, d), under = lip - 0.24, out = d + 0.42, p = a - 0.3, q = b + 0.3;
  m.paint(k.detail.style.wall);
  flat(m, e, a, b, lo, under, d);
  cheek(m, e, a, lo, under, 0, d, -1); cheek(m, e, b, lo, under, 0, d, 1);
  if (hung) { m.paint(SOFFIT); slab(m, e, a, b, lo, 0, d, -1); }
  const r0 = -0.6, y0 = top - r0 * PITCH + 0.03;
  const ea = p + (ends[0] > d ? 0.3 : 0), eb = q - (ends[1] > d ? 0.3 : 0);
  m.paint(k.detail.style.roof).faceTo([at(e, ea, lip, out), at(e, eb, lip, out), at(e, eb, y0, r0), at(e, ea, y0, r0)], 0, 1, 0);
  m.paint(WHITE);
  flat(m, e, ea, eb, under, lip, out);
  if (k.lod === 2) return;
  for (const [s, g] of [[ea, -1], [eb, 1]]) m.faceTo([at(e, s, under, 0), at(e, s, under, out), at(e, s, lip, out), at(e, s, y0 + (lip - y0) * (-r0 / (out - r0)), 0)], e.tx * g, 0, e.tz * g);
  m.paint(SOFFIT); slab(m, e, ea, eb, under, 0, out, -1);
  if (!k.lod) {
    m.paint(WHITE);
    m.faceTo([at(e, ea, lip - 0.17, out), at(e, eb, lip - 0.17, out), at(e, eb, lip - 0.08, out + 0.1), at(e, ea, lip - 0.08, out + 0.1)], e.nx, 0, e.nz);
    flat(m, e, ea, eb, lip - 0.08, lip - 0.01, out + 0.1);
    slab(m, e, ea, eb, lip - 0.01, out, out + 0.1);
    for (const [s, g] of [[ea, -1], [eb, 1]]) m.faceTo([at(e, s, lip - 0.17, out), at(e, s, lip - 0.08, out + 0.1), at(e, s, lip - 0.01, out + 0.1), at(e, s, lip - 0.01, out)], e.tx * g, 0, e.tz * g);
  }
  if (ends[0] < d) corner(k, e, a, lo, under, d, -1);
  if (ends[1] < d) corner(k, e, b, lo, under, d, 1);
}

function spout(k: MassSite, e: Edge, s: number, top: number, feed: number, kick: number) {
  const m = k.m, g = ground(k, e, s, 0.3), o = 0.08;
  m.paint(WHITE);
  if (k.lod) { flat(m, e, s - 0.05, s + 0.05, g, top, o); return; }
  solid(m, e, s - 0.045, s + 0.045, g + 0.2, top - 0.35, o - 0.04, o + 0.04, 3);
  m.beam(at(e, s, top - 0.38, o), at(e, s, top - 0.05, feed), 0.085);
  m.beam(at(e, s, top - 0.08, feed), at(e, s, top + 0.12, feed), 0.085);
  m.beam(at(e, s, g + 0.23, o), at(e, s + kick, g + 0.08, o + 0.45), 0.085);
}

function lantern(m: MeshBuf, e: Edge, s: number, y: number) {
  m.paint(BLACK); flat(m, e, s - 0.07, s + 0.07, y - 0.05, y + 0.32, 0.02);
  m.relief(e, s - 0.11, s + 0.11, y + 0.27, y + 0.32, 0.27);
  solid(m, e, s - 0.07, s + 0.07, y - 0.04, y, 0.08, 0.22, 2);
  m.paint(LAMP); solid(m, e, s - 0.08, s + 0.08, y, y + 0.27, 0.07, 0.23, 3);
}

function door(k: MassSite, e: Edge, d: Door, glazed: boolean) {
  const m = k.m, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, h = d.h, f = 0.17, c = 0.13;
  m.paint(LEAF); flat(m, e, a, b, y, y + h, f);
  if (glazed) k.pane(e, a + 0.2, b - 0.2, y + 1.15, y + h - 0.2, f + 0.01, glass(k), MODE.punched);
  if (k.lod === 2) return;
  m.paint(WHITE);
  if (k.lod) { flat(m, e, a - c, b + c, y, y + h + c, f - 0.03); return; }
  m.relief(e, a - c, a + 0.005, y - 0.05, y + h, 0.21, !k.close); m.relief(e, b - 0.005, b + c, y - 0.05, y + h, 0.21, !k.close);
  m.relief(e, a - c, b + c, y + h - 0.005, y + h + c, 0.22);
  m.paint(BRASS); solid(m, e, b - 0.14, b - 0.08, y + 0.97, y + 1.03, f, f + 0.06);
  if (!k.close) return;
  flat(m, e, b - 0.135, b - 0.085, y + 1.1, y + 1.15, f + 0.005);
  m.paint(LEAF_LINE);
  const rows = glazed ? [[0.2, 0.85]] : [[0.22, 0.85], [1.1, h - 0.2]];
  for (const [l, u] of rows) {
    const p = a + 0.2, q = b - 0.2, t = 0.02, z = f + 0.005;
    flat(m, e, p, q, y + l, y + l + t, z); flat(m, e, p, q, y + u - t, y + u, z);
    flat(m, e, p, p + t, y + l, y + u, z); flat(m, e, q - t, q, y + l, y + u, z);
  }
}

function flight(k: MassSite, e: Edge, d: Door) {
  const o0 = B[2], o1 = o0 + LAND, top = d.ground + d.rise + 0.01;
  const n = Math.max(2, Math.round(d.rise / 0.16)), r = d.rise / n;
  return { a: d.s - HW, b: d.s + HW, o0, o1, top, n, r, end: o1 + (n - 1) * TREAD, foot: Math.min(d.ground, ground(k, e, d.s, o1 + 2)) - 0.5 };
}

function stair(k: MassSite, e: Edge, d: Door) {
  const m = k.m, { a, b, o0, o1, top, n, r, end, foot } = flight(k, e, d);
  if (k.lod) {
    m.paint(STEP);
    slab(m, e, a, b, top, o0, o1);
    m.faceTo([at(e, a, top, o1), at(e, b, top, o1), at(e, b, top - d.rise, end), at(e, a, top - d.rise, end)], 0, 1, 0);
    m.faceTo([at(e, a, foot, o0), at(e, a, foot, end), at(e, a, top - d.rise, end), at(e, a, top, o1), at(e, a, top, o0)], -e.tx, 0, -e.tz);
  } else {
    for (let i = 0; i < n; i++) {
      const y = top - i * r, p = i ? o1 + (i - 1) * TREAD : o0, q = o1 + i * TREAD;
      m.paint(STEP); slab(m, e, a, b, y, p, q);
      cheek(m, e, a, foot, y, p, q, -1);
      m.paint(RISER); flat(m, e, a, b, i === n - 1 ? foot : y - r, y, q);
    }
    m.paint(WHITE);
    const x = a + 0.08, H = 0.92, s0 = o0 + 0.08, s1 = end - 0.1;
    const Y = (o: number) => top - (Math.max(0, o - o1) / TREAD) * r;
    for (const h of [H, 0.1]) {
      m.beam(at(e, x, top + h, s0), at(e, x, top + h, o1), h === H ? 0.05 : 0.035);
      m.beam(at(e, x, top + h, o1), at(e, x, Y(s1) + h, s1), h === H ? 0.05 : 0.035);
    }
    for (const o of [o1 - 0.05, s1]) solid(m, e, x - 0.025, x + 0.025, Y(o) - 0.1, Y(o) + H, o - 0.025, o + 0.025, 1);
    const gap = k.close ? 0.13 : 0.26;
    for (let o = s0 + 0.1; o < s1 - 0.05; o += gap) solid(m, e, x - 0.012, x + 0.012, Y(o) + 0.1, Y(o) + H, o - 0.012, o + 0.012, 3);
  }
  const c0 = b, c1 = b + 0.36, hi = top + 0.95, lo = top - d.rise + 1.0, tip = end + 0.05;
  m.paint(BRICK);
  for (const [s, g] of [[c0, -1], [c1, 1]]) m.faceTo([at(e, s, foot, o0), at(e, s, foot, tip), at(e, s, lo, tip), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * g, 0, e.tz * g);
  flat(m, e, c0, c1, foot, lo, tip);
  const t = 0.13, w0 = c0 - 0.03, w1 = c1 + 0.03, w2 = tip + 0.03;
  m.paint(CAP);
  slab(m, e, w0, w1, hi + t, o0, o1);
  m.faceTo([at(e, w0, hi + t, o1), at(e, w1, hi + t, o1), at(e, w1, lo + t, w2), at(e, w0, lo + t, w2)], 0, 1, 0);
  if (k.lod < 2) {
    flat(m, e, w0, w1, lo, lo + t, w2);
    for (const [s, g] of [[w0, -1], [w1, 1]]) {
      cheek(m, e, s, hi, hi + t, o0, o1, g);
      m.faceTo([at(e, s, hi, o1), at(e, s, lo, w2), at(e, s, lo + t, w2), at(e, s, hi + t, o1)], e.tx * g, 0, e.tz * g);
    }
  }
}

function pave(k: MassSite, e: Edge, surf: Surf, st: [number, number, number][], lift: number) {
  const m = k.m.paint(surf);
  const P = (s: number, o: number, dy = 0) => at(e, s, ground(k, e, s, o) + lift + dy, o);
  for (let i = 0; i < st.length - 1; i++) {
    const [s, a, b] = st[i], [t, c, d] = st[i + 1];
    const n = k.lod ? 1 : Math.max(1, Math.ceil(Math.max(b - a, d - c) / 1.6));
    for (let j = 0; j < n; j++) {
      const L = (u: number, v: number, f: number) => u + (v - u) * f, f0 = j / n, f1 = (j + 1) / n;
      m.faceTo([P(s, L(a, b, f0)), P(t, L(c, d, f0)), P(t, L(c, d, f1)), P(s, L(a, b, f1))], 0, 1, 0);
    }
    if (!k.lod) {
      m.faceTo([P(s, b, -0.3), P(t, d, -0.3), P(t, d), P(s, b)], e.nx, 0, e.nz);
    }
  }
}

function grounds(k: MassSite, e: Edge, low: Door, high: Door) {
  const lift = k.lod ? 0.1 : 0.05, { a, b, end } = flight(k, e, high), out = end + 0.8;
  pave(k, e, WALK, [[low.s - 1.0, -0.02, 1.8], [a - 1.4, -0.02, 1.8], [a - 0.4, -0.02, out], [b + 0.5, -0.02, out]], lift);
}

function lampPost(k: MassSite, e: Edge, s: number, o: number) {
  const m = k.m, g = ground(k, e, s, o), [x, z] = pt2(e, s, o);
  m.paint(BLACK);
  m.cyl(x, g - 0.3, z, 0.05, 0.04, 2.05, k.lod ? 4 : 8, false);
  if (!k.lod) { m.cyl(x, g + 1.2, z, 0.065, 0.065, 0.08, 8); m.cyl(x, g + 1.72, z, 0.05, 0.1, 0.08, 6); }
  m.paint(LAMP).cyl(x, g + 1.8, z, 0.1, 0.15, 0.3, 6, false);
  m.paint(BLACK).cyl(x, g + 2.1, z, 0.18, 0.03, 0.16, 6);
  if (!k.lod) m.cyl(x, g + 2.26, z, 0.03, 0.005, 0.1, 4, false);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = eastOf(k.detail.walls), sw = southOf(k.detail.walls);
  if (!w || !sw) return;
  const low = k.doors.find((d) => d.wall === w && d.main), high = k.doors.find((d) => d.wall === w && !d.main);
  if (!low || !high) return;
  const m = k.m, e = w.e, g = sw.e, base = k.model.base, top = k.mass.y1, foot = base - 0.6;
  const hang = Math.max(base + 2.62, low.ground + low.h + 0.2);
  bay(k, e, A, hang, true, [0, B[2]]);
  bay(k, e, B, foot, false, [A[2], E3[2]]);
  bay(k, e, E3, foot, false, [B[2], 0]);

  const fa = moved(e, A[2]), fb = moved(e, B[2]), fc = moved(e, E3[2]);
  const floor = (i: number) => base + 0.12 + i * F;
  win(k, e, low.s + 1.65, low.ground - 0.25); ac(k, e, low.s + 2.85, low.ground - 0.12);
  for (const i of [1, 2]) { win(k, fa, low.s + 1.75, floor(i)); ac(k, fa, low.s + 2.95, floor(i)); }
  const sl = high.ground + high.rise + high.h + 1.55, sh = Math.min(sl + 2.1, lipOf(k, B[2]) - 0.9);
  k.pane(fb, high.s - 0.5, high.s + 0.5, sl, sh, 0.03, glass(k), MODE.punched);
  if (k.lod < 2) {
    m.paint(WHITE);
    trim(k, fb, high.s - 0.58, high.s + 0.58, sl - 0.08, sl, 0.08); trim(k, fb, high.s - 0.58, high.s + 0.58, sh, sh + 0.08, 0.07);
    trim(k, fb, high.s - 0.58, high.s - 0.5, sl, sh, 0.07); trim(k, fb, high.s + 0.5, high.s + 0.58, sl, sh, 0.07);
  }
  for (const i of [0, 1, 2]) {
    win(k, fc, 15.2, floor(i));
    if (i) ac(k, fc, 14.05, floor(i));
    win(k, e, 19.7, floor(i));
  }
  door(k, e, low, false);
  door(k, fb, high, true);
  stair(k, e, high);
  if (k.lod === 2) return;

  for (const q of k.detail.walls) { corner(k, q.e, 0, foot, top - 0.15, 0, -1); corner(k, q.e, q.e.len, foot, top - 0.15, 0, 1); }
  spout(k, e, A[0] - 0.14, top - OVER * PITCH - 0.25, OVER + 0.06, -0.3);
  spout(k, fc, E3[1] - 0.3, lipOf(k, E3[2]) - 0.25, 0.47, 0.2);
  grounds(k, e, low, high);
  lampPost(k, g, 4.6, 2.4);
  const ss = g.len / 2, sy = base + 2.75;
  m.paint(GREEN); trim(k, g, ss - 0.62, ss + 0.62, sy - 0.42, sy + 0.42, 0.04);
  if (k.lod) return;
  k.signs.push({ text: '506 W. Griggs St.', lines: ['506 W. Griggs St.', 'Studios & 1-bath'], p: at(g, ss, sy, 0.05), nx: g.nx, nz: g.nz, w: 1.16, h: 0.74, fg: 0xffffff, bg: GREEN.c, serif: false, lit: false });
  lantern(m, fb, high.s - high.w / 2 - 0.45, high.ground + high.rise + 1.8);
  m.paint(WHITE);
  m.relief(e, A[0] - 0.9, A[0] - 0.74, base + 2.5, base + 2.66, 0.06);
  m.relief(fa, A[0] + 0.6, A[0] + 0.76, floor(1) + 2.0, floor(1) + 2.16, 0.06);
}

function arrange(city: City, model: Model) {
  D.prepare(city, model, undefined, { doors: 'all', noSteps: true, noSign: true });
  const w = model.detail && eastOf(model.detail[0].walls);
  for (const d of model.doors ?? []) if (d.wall === w && !d.main) d.seat = B[2];
  for (const q of [w, model.detail && southOf(model.detail[0].walls)]) {
    if (!q) continue;
    q.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
    q.fit.bands.push({ s0: 5, s1: 5.2, y0: model.base - 3, y1: model.base - 2.9, depth: 0.35, surf: WALK });
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const w = eastOf(k.detail.walls), high = w && k.doors.find((d) => d.wall === w && !d.main);
  if (!w || !high) return;
  const m = k.m, e = w.e, { a, b, o0, o1, top, end, foot } = flight(k, e, high);
  for (const [p, q, d] of [B, E3]) solid(m, e, p, q, foot, k.mass.y1, 0, d, 1);
  solid(m, e, A[0], A[1], k.model.base + 2.7, k.mass.y1, 0, A[2], 0);
  slab(m, e, a, b, top, o0, o1);
  const ramp: P3[] = [at(e, a, top, o1), at(e, b, top, o1), at(e, b, top - high.rise, end + TREAD), at(e, a, top - high.rise, end + TREAD)];
  m.faceTo(ramp, 0, 1, 0);
  solid(m, e, b, b + 0.36, foot, top + 0.9, o0, end, 1);
}

export default { id: 'osm:way/651220153', keepCorrections: true, arrange, draw, collide } satisfies Site;
