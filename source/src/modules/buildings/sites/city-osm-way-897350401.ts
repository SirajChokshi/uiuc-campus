import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const RED: Surf = { s: SURF.plain, c: 0x8a2c2c };
const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const DARK: Surf = { s: SURF.plain, c: 0x3c3a38 };
const ROOF: Surf = { s: SURF.shingle, c: 0x3e4248 };
const DEP = 2.7, RISE = 0.8, CLEAR = 2.25, BEAM = 0.42, LIFT = 0.9, OVER = 0.4, N = 4, TREAD = 0.3;
const MID = 4.95, SA = 0.35, SB = 2.55;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, d);
function box(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}

function skirt(k: MassSite, e: Edge, s0: number, s1: number, g: number, y: number) {
  const m = k.m, band = y - 0.24, lo = g + 0.06, hi = band - 0.08, a = s0 + 0.1, b = s1 - 0.1, h = hi - lo;
  m.paint(RED); quad(k, e, s0, s1, band, y, 0.02);
  m.paint(WHITE); quad(k, e, s0, s1, g - 0.6, band, 0.02);
  if (k.lod) return;
  m.paint(DARK); quad(k, e, a, b, lo, hi, 0.03);
  m.paint(WHITE);
  const t = 0.06;
  for (let s = a - h; s < b; s += 0.24) for (const dir of [1, -1]) {
    const u0 = Math.max(0, a - s), u1 = Math.min(h, b - s - t);
    if (u1 - u0 < 0.05) continue;
    const Y = (u: number) => (dir > 0 ? lo + u : hi - u), d = dir > 0 ? 0.04 : 0.045;
    m.faceTo([at(e, s + u0, Y(u0), d), at(e, s + u0 + t, Y(u0), d), at(e, s + u1 + t, Y(u1), d), at(e, s + u1, Y(u1), d)], e.nx, 0, e.nz);
  }
}

function rail(k: MassSite, e: Edge, s0: number, o0: number, y0: number, s1: number, o1: number, y1: number) {
  const m = k.m, P = (t: number, h: number) => at(e, s0 + (s1 - s0) * t, y0 + (y1 - y0) * t + h, o0 + (o1 - o0) * t);
  const [ax, az] = pt2(e, s0, o0), [bx, bz] = pt2(e, s1, o1), len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  const both = (p: P3[]) => { m.faceTo(p, -uz, 0, ux); m.faceTo(p, uz, 0, -ux); };
  if (k.col) { both([P(0, 0), P(1, 0), P(1, 0.9), P(0, 0.9)]); return; }
  m.paint(WHITE);
  m.beam(P(0, 0.85), P(1, 0.85), 0.09);
  m.beam(P(0, 0.15), P(1, 0.15), 0.06);
  const step = k.lod ? 1.5 : 0.13, n = Math.round(len / step), w = (k.lod ? 0.06 : 0.022) / len;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; both([P(t - w, 0.15), P(t + w, 0.15), P(t + w, 0.85), P(t - w, 0.85)]); }
}

function porch(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const m = k.m, e = o.wall.e, L = e.len, g = o.ground, y = g + o.rise, ceil = y + CLEAR, top = ceil + BEAM, r = o.rise / N, out = DEP - 0.2;
  const foot = DEP + (N - 1) * TREAD, posts = [0.18, MID, L - 0.18];
  m.paint(RED); box(k, e, 0, L, g - 0.6, y, 0, DEP, 1);
  if (k.lod === 2 && !k.col) m.faceTo([at(e, SA, y, DEP), at(e, SB, y, DEP), at(e, SB, g, foot), at(e, SA, g, foot)], 0, 1, 0);
  else for (let i = 1; i < N; i++) box(k, e, SA, SB, g - 0.6, y - i * r, DEP + (i - 1) * TREAD, DEP + i * TREAD, 1);
  if (k.lod < 2 || k.col) {
    rail(k, e, SB + 0.1, out, y, MID, out, y); rail(k, e, MID, out, y, L - 0.18, out, y);
    rail(k, e, 0.18, 0, y, 0.18, out, y); rail(k, e, L - 0.18, 0, y, L - 0.18, out, y);
    for (const s of [SA, SB + 0.1]) rail(k, e, s, out, y, s, foot - 0.15, g + r);
  }
  if (k.col) { for (const s of posts) box(k, e, s - 0.15, s + 0.15, y, ceil, out - 0.15, out + 0.15, 3); return; }

  const a = -OVER, b = L + OVER, d = DEP + OVER, run = 2.5;
  const A = at(e, a, top, d), B = at(e, b, top, d), C = at(e, b, top, 0), F = at(e, a, top, 0), G = at(e, a + run, top + LIFT, 0), H = at(e, b - run, top + LIFT, 0);
  m.paint(ROOF);
  m.faceTo([A, B, H, G], e.nx * 0.2, 1, e.nz * 0.2); m.faceTo([B, C, H], e.tx * 0.2, 1, e.tz * 0.2); m.faceTo([F, A, G], -e.tx * 0.2, 1, -e.tz * 0.2);
  m.paint(WHITE);
  box(k, e, a, b, top - 0.14, top, 0, d, 2);
  if (k.lod === 2) { for (const s of posts) quad(k, e, s - 0.15, s + 0.15, y, ceil, out); return; }
  box(k, e, 0, L, ceil, top - 0.14, 0, DEP, 2);
  if (!k.lod) {
    box(k, e, -0.05, L + 0.05, top - 0.22, top - 0.14, 0, DEP + 0.05, 2);
    m.paint({ s: SURF.plain, c: 0xcfcbc2 });
    for (let s = 0.12; s < L; s += 0.12) quad(k, e, s, s + 0.012, ceil + 0.03, top - 0.22, DEP + 0.005);
    const [lx, lz] = pt2(e, o.s + 0.75, 0.9), ly = ceil - 0.5;
    m.paint({ s: SURF.metal, c: 0x2a2a2a }).cyl(lx, ly + 0.3, lz, 0.012, 0.012, 0.2, 4, false);
    m.cyl(lx, ly + 0.24, lz, 0.12, 0.03, 0.08, 6);
    m.paint({ s: SURF.lamp, c: 0xe8d8b0 }).cyl(lx, ly, lz, 0.06, 0.09, 0.24, 6);
  }

  const f = edgeAB(pt2(e, 0, DEP), pt2(e, L, DEP));
  skirt(k, f, SB + 0.2, MID - 0.22, g, y); skirt(k, f, MID + 0.22, L - 0.4, g, y);
  skirt(k, edgeAB(pt2(e, 0, 0), pt2(e, 0, DEP)), 0, DEP - 0.4, g, y);
  skirt(k, edgeAB(pt2(e, L, DEP), pt2(e, L, 0)), 0.4, DEP, g, y);

  m.paint(WHITE);
  for (const s of posts) {
    box(k, e, s - 0.22, s + 0.22, g - 0.6, y + 0.95, out - 0.22, out + 0.24, 1);
    box(k, e, s - 0.11, s + 0.11, y + 0.95, ceil, out - 0.11, out + 0.11, 3);
    if (!k.lod) { box(k, e, s - 0.26, s + 0.26, y + 0.95, y + 1.02, out - 0.26, out + 0.28); box(k, e, s - 0.15, s + 0.15, ceil - 0.1, ceil, out - 0.15, out + 0.15, 2); }
  }
  for (const s of [SA, SB + 0.1]) box(k, e, s - 0.1, s + 0.1, g - 0.6, y + 0.95, out - 0.1, out + 0.24, 1);
  for (const s of [SA, SB + 0.1]) box(k, e, s - 0.1, s + 0.1, g - 0.6, g + r + 0.95, foot - 0.25, foot - 0.05, 1);

  const n = k.lod ? 2 : 5, [fx, fz] = pt2(e, (SA + SB) / 2, foot), end = 766.5;
  const W = (dx: number, i: number): P3 => { const z = fz + ((end - fz) * i) / n; return [fx + dx, k.groundY(fx + dx, z) + 0.07, z]; };
  m.paint({ s: SURF.concrete, c: 0xa8a49c });
  for (let i = 0; i < n; i++) m.faceTo([W(-0.9, i), W(0.9, i), W(0.9, i + 1), W(-0.9, i + 1)], 0, 1, 0);
}

export default {
  id: 'osm:way/897350401',
  keepCorrections: true,
  arrange(city, model, reg) {
    for (const o of model.doors ?? []) o.rise = RISE;
    D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true });
  },
  draw: porch,
  collide: porch,
} satisfies Site;
