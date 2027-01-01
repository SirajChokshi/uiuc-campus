
import { MODE, SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as Kit from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const WALL = S(0xc2bdb4, SURF.stucco), CAP = S(0x6c7178), CAP2 = S(0x5a5e65), JOINT = S(0x9a958d), SOFFIT = S(0x3e3c3a);
const WHITE = S(0xefeeea), BLACK = S(0x222427), DARKSILL = S(0x3a3c3f);
const CONC = S(0xbdb6a8, SURF.concrete), APRON = S(0xb3ada2, SURF.concrete), IRON = S(0x1c1d1f), YELLOW = S(0xc2a556), GREEN = S(0x93b5a0, SURF.seam);
const BLOCKS = [0xa88f74, 0x9c846a, 0xb09a80, 0xa38a70, 0x96806a].map((c) => S(c, SURF.concrete));

const O: XZ = [1566.3, -971.2], L = Math.hypot(0.2, 10.4), VX = 0.2 / L, VZ = 10.4 / L;
const xz = (u: number, v: number): XZ => [O[0] + VZ * u + VX * v, O[1] - VX * u + VZ * v];
const E = (u0: number, v0: number, u1: number, v1: number) => edgeAB(xz(u0, v0), xz(u1, v1));
const B = 3.15, TOP = 5.05, LEN = 23.9, D = 10.4, DU = 6.8, RV = 9.6, VV = 11.5;
type Q = [number, number, number];
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function box(k: MassSite, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, open = 1) {
  const [x, z] = xz((u0 + u1) / 2, (v0 + v1) / 2);
  k.m.box(x, k.model.base + h0, z, u1 - u0, h1 - h0, v1 - v0, VZ, -VX, open);
}
const P = (k: MassSite, u: number, v: number, h: number): P3 => { const [x, z] = xz(u, v); return [x, k.model.base + h, z]; };
const gnd = (k: MassSite, u: number, v: number) => { const [x, z] = xz(u, v); return k.groundY(x, z) - k.model.base; };
const f = (k: MassSite, q: Q[], du: number, dh: number, dv: number) => k.m.faceTo(q.map(([u, v, h]) => P(k, u, v, h)), VZ * du + VX * dv, dh, -VX * du + VZ * dv);
const quad = (k: MassSite, e: Edge, p: Q[], ds: number, dy: number, dn: number) =>
  k.m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dn, dy, e.tz * ds + e.nz * dn);

function pane(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, frame: number, cols = 1) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const id = k.kit.id(`wc${w}|${h}|${cols}|${frame}`, { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows: 1, trim: frame, trimBits: 0, frame, frameW: 0.05, seed: 7, lit: 0.85, band: 0, glass: 0x2a3035, group: 1, shutter: 0, accent: 0, lift: 0.9, uneven: 0, slab: undefined });
  k.m.paint(S(frame), id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, 0.02);
}

function win(k: MassSite, e: Edge, s0: number, s1: number, h0: number, h1: number, fr: Surf, cols = 1, sill: Surf = fr, deep = 0.12) {
  const m = k.m, y0 = k.model.base + h0, y1 = k.model.base + h1, t = fr === WHITE ? 0.06 : 0.045;
  pane(k, e, s0, s1, y0, y1, fr.c, cols);
  if (k.lod) { m.paint(sill).wall(e, s0 - t, s1 + t, y0 - 0.08, y0, 0, 0, 0.04); return; }
  m.paint(fr);
  m.relief(e, s0 - t, s1 + t, y1 - 0.02, y1 + t, deep);
  m.relief(e, s0 - t, s0 + 0.02, y0, y1 - 0.02, deep);
  m.relief(e, s1 - 0.02, s1 + t, y0, y1 - 0.02, deep);
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; m.relief(e, s - 0.025, s + 0.025, y0, y1, 0.05); }
  m.paint(sill).relief(e, s0 - t - 0.02, s1 + t + 0.02, y0 - 0.07, y0 + 0.01, deep + 0.03);
}

const RING: [number, number][] = [[0, 0], [0, D], [5.2, D], [5.2, VV], [10.5, VV], [10.5, D], [LEN, D], [LEN, 0]];

function band(k: MassSite) {
  const m = k.m, y = k.model.base, n = RING.length;
  RING.forEach(([u, v], j) => {
    const [u2, v2] = RING[(j + 1) % n], e = E(u, v, u2, v2);
    const turn = (i: number) => { const a = RING[(i + n - 1) % n], b = RING[i % n], c = RING[(i + 1) % n]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0 ? 1 : -1; };
    const c0 = turn(j), c1 = turn(j + 1), west = j === 0;
    const o = west ? 0.04 : 0.12, x0 = (d: number) => -c0 * d, x1 = (d: number) => e.len + c1 * d;
    m.paint(WALL);
    if (k.lod) m.wall(e, x0(o), x1(o), y + B, y + TOP - 0.42, 0, 0, o);
    else {
      m.wall(e, x0(o), x1(o), y + B, y + TOP - 0.42, 0, 0, o);
      m.paint(SOFFIT); quad(k, e, [[x0(o), y + B - 0.01, -0.02], [x1(o), y + B - 0.01, -0.02], [x1(o), y + B - 0.01, o], [x0(o), y + B - 0.01, o]], 0, -1, 0);
      m.paint(JOINT);
      const cnt = Math.max(1, Math.round(e.len / 1.9));
      for (let i = 1; i < cnt; i++) { const s = (e.len * i) / cnt; m.wall(e, s - 0.012, s + 0.012, y + B, y + TOP - 0.42, 0, 0, o + 0.008); }
    }
    const c = o + 0.08;
    m.paint(CAP);
    if (k.lod) { m.wall(e, x0(c), x1(c), y + TOP - 0.42, y + TOP + 0.02, 0, 0, c); return; }
    const l = o + 0.04;
    m.paint(CAP2).ebox(e, x0(l), x1(l), y + TOP - 0.42, y + TOP - 0.24, -0.3, l, 2);
    m.paint(CAP).ebox(e, x0(c), x1(c), y + TOP - 0.24, y + TOP + 0.03, -0.3, c);
    m.paint(S(0x4c5056)).wall(e, x0(c), x1(c), y + TOP - 0.06, y + TOP - 0.04, 0, 0, c + 0.006);
  });
  m.paint(SOFFIT);
  f(k, [[0, RV, B - 0.02], [DU, RV, B - 0.02], [DU, D, B - 0.02], [0, D, B - 0.02]], 0, -1, 0);
  f(k, [[5.2, D, B - 0.02], [DU, D, B - 0.02], [DU, VV, B - 0.02], [5.2, VV, B - 0.02]], 0, -1, 0);
  if (k.lod) return;
  m.paint(S(0xffd9a0, SURF.lamp));
  for (const [u, v] of [[2.4, 10.0], [4.6, 10.0], [6.0, 10.9]]) box(k, u - 0.15, u + 0.15, v - 0.15, v + 0.15, B - 0.05, B - 0.02, 2);
  m.paint(S(0x8a5a48, SURF.brick)); box(k, 1.2, 1.8, 4.6, 5.2, 4.5, TOP + 0.35);
}

function leanto(k: MassSite) {
  const m = k.m, y = k.model.base, e = E(-2.4, 0.6, -2.4, RV), s = E(-2.4, RV, 0, RV), n = E(0, 0.6, -2.4, 0.6);
  const lo = 2.65, hi = 3.05, ov = 0.22, H = (u: number) => lo + ((hi - lo) * (u + 2.4)) / 2.4 + 0.06;
  const u0 = -2.4 - ov, v0 = 0.6 - ov, v1 = RV + ov, t = 0.2;
  m.paint(GREEN); f(k, [[u0, v0, H(u0)], [0, v0, H(0)], [0, v1, H(0)], [u0, v1, H(u0)]], -0.2, 1, 0);
  m.paint(CAP);
  f(k, [[u0, v0, H(u0) - t], [u0, v1, H(u0) - t], [u0, v1, H(u0)], [u0, v0, H(u0)]], -1, 0, 0);
  for (const [v, d] of [[v0, -1], [v1, 1]]) m.paint(d > 0 ? S(0x9a9ea3) : CAP), f(k, [[u0, v, H(u0) - t], [0, v, H(0) - t], [0, v, H(0)], [u0, v, H(u0)]], 0, 0, d);
  if (k.lod > 1) return;
  for (const c of [2.3, 6.6]) for (const d of [-0.66, 0.66]) win(k, e, c + d - 0.6, c + d + 0.6, 1.2, 2.42, WHITE, 2, WHITE, 0.07);
  win(k, s, 0.65, 1.75, 1.2, 2.42, WHITE, 2, WHITE, 0.07);
  win(k, n, 0.65, 1.75, 1.2, 2.42, WHITE, 2, WHITE, 0.07);
  if (k.lod) return;
  m.paint(S(0x8a8c8e)); f(k, [[u0, v0, H(u0) - t], [-2.4, v0, H(-2.4) - t], [-2.4, v1, H(-2.4) - t], [u0, v1, H(u0) - t]], 0, -1, 0);
  for (const [a, b] of [[v0, 0.6], [RV, v1]]) f(k, [[-2.4, a, H(-2.4) - t], [0, a, H(0) - t], [0, b, H(0) - t], [-2.4, b, H(-2.4) - t]], 0, -1, 0);
  m.paint(S(shade(GREEN.c, 0.85)));
  for (let v = v0 + 0.3; v < v1; v += 0.45) f(k, [[u0, v, H(u0) + 0.015], [0, v, H(0) + 0.015], [0, v + 0.04, H(0) + 0.015], [u0, v + 0.04, H(u0) + 0.015]], -0.2, 1, 0);
  m.paint(CAP).ebox(e, 0, e.len, y + hi - 0.05, y + hi + 0.14, -2.42, -2.34, 1);
  m.paint(S(0x968c84, SURF.brick_painted));
  m.relief(e, -0.08, e.len + 0.08, y + 1.0, y + 1.1, 0.08);
  m.relief(s, -0.08, s.len, y + 1.0, y + 1.1, 0.08); m.relief(n, 0, n.len + 0.08, y + 1.0, y + 1.1, 0.08);
  m.paint(CAP).ebox(s, s.len - 0.16, s.len - 0.07, y + 1.1, y + hi - 0.1, 0.01, 0.09, 3);
}

function lower(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, y = k.model.base, r = E(0, RV, DU, RV), v = E(DU, VV, 10.5, VV);
  const o = k.doors.find((d) => d.main), F = o ? o.ground + o.rise - y : 0.4;
  win(k, r, 2.2, 6.2, F + 0.55, B - 0.1, BLACK, 3, DARKSILL, 0.07);
  for (const c of [0.8, 1.9, 3.0]) win(k, v, c - 0.3, c + 0.3, F + 0.5, B - 0.1, BLACK, 1, DARKSILL, 0.07);
  win(k, E(10.5, D, LEN, D), 3.2, 5.8, 1.0, B - 0.1, BLACK, 3, DARKSILL, 0.07);
  win(k, E(LEN, D, LEN, 0), 5.9, 7.1, 1.2, 2.5, BLACK, 2, DARKSILL, 0.07);
  north(k);
  if (!o) return;
  const e = o.wall.e, a = 0.08, b = e.len - 0.08, d0 = o.s - o.w / 2 - 0.08, d1 = o.s + o.w / 2 + 0.08, hd = F + o.h + 0.06, top = B - 0.02;
  if (!k.lod) dropLamp(k, e, y + F, y + B);
  const fill = (s0: number, s1: number, h0: number, h1: number) => {
    if (s1 - s0 < 0.12 || h1 - h0 < 0.1) return;
    if (s1 - s0 < 0.25 || h1 - h0 < 0.2) { m.paint(BLACK).wall(e, s0, s1, y + h0, y + h1, 0, 0, 0.03); return; }
    pane(k, e, s0, s1, y + h0, y + h1, BLACK.c);
    if (k.lod) return;
    m.paint(BLACK);
    m.relief(e, s0, s0 + 0.06, y + h0, y + h1, 0.1); m.relief(e, s1 - 0.06, s1, y + h0, y + h1, 0.1);
    m.relief(e, s0, s1, y + h0, y + h0 + 0.08, 0.1, true); m.relief(e, s0, s1, y + h1 - 0.06, y + h1, 0.1);
  };
  fill(a, d0, F, hd); fill(d1, b, F, hd);
  fill(a, d0, hd, top); fill(d0, d1, hd, top); fill(d1, b, hd, top);
  if (k.lod) return;
  m.paint(BLACK).relief(r, 2.2, 6.2, y + B - 0.55, y + B - 0.5, 0.05);
}

function north(k: MassSite) {
  const m = k.m, y = k.model.base, n = E(LEN, 0, 0, 0);
  win(k, n, 6.0, 7.3, 0.95, 2.75, BLACK, 2, S(0x9a9c9e, SURF.metal), 0.07);
  m.paint(S(0x8e8a84, SURF.stucco)).wall(n, 11.0, 15.0, y + 0.8, y + B, 11, y, 0.015);
  m.paint(S(0x6f6c68, SURF.stucco)).wall(n, 11.0, 15.0, y + B - 0.3, y + B, 11, y, 0.02);
  win(k, n, 15.6, 21.6, 0.95, B - 0.1, BLACK, 4, DARKSILL, 0.07);
  const c = 15.5, sy = y + 3.95;
  m.paint(BLACK).ebox(n, c - 2.9, c + 2.9, sy - 0.45, sy + 0.45, 0.1, 0.3);
  k.signs.push({ text: 'Windy City', p: at(n, c - 1.15, sy, 0.33), nx: n.nx, nz: n.nz, w: 3.3, h: 0.6, fg: 0xf2f2f0, bg: BLACK.c, serif: false, lit: true });
  k.signs.push({ text: 'Express', p: at(n, c + 1.65, sy, 0.33), nx: n.nx, nz: n.nz, w: 2.3, h: 0.6, fg: 0xe0484c, bg: BLACK.c, serif: false, lit: true });
  if (k.lod) return;
  m.paint(WALL).relief(n, 10.7, 11.0, y + 0.8, y + B, 0.12);
  m.relief(n, 15.0, 15.3, y + 0.8, y + B, 0.12);
  m.paint(S(0x77746f, SURF.stucco)).wall(n, 11.0, 11.25, y + 0.8, y + B - 0.3, 11, y, 0.02);
  m.paint(BLACK);
  for (const s of [5.4, 9.4]) m.ebox(n, s - 0.1, s + 0.1, y + 2.75, y + 3.0, 0, 0.18);
}

function dropLamp(k: MassSite, e: Edge, y0: number, y1: number) {
  const { f: q, idx, c } = k.m;
  for (let i = k.m.ni - 3; i >= 0; i -= 3) {
    const v0 = idx[i] * 4, srf = c[v0 + 3], col = (c[v0] << 16) | (c[v0 + 1] << 8) | c[v0 + 2];
    if (!(srf === SURF.lamp || (srf === SURF.metal && col === 0x2e3033))) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const p = idx[i + j] * 10, dx = q[p] - e.a[0], dz = q[p + 2] - e.a[1], s = dx * e.tx + dz * e.tz, out = dx * e.nx + dz * e.nz;
      inside = s > -0.8 && s < e.len + 0.8 && out > -0.1 && out < 0.5 && q[p + 1] > y0 && q[p + 1] < y1;
    }
    if (inside) idx[i + 1] = idx[i + 2] = idx[i];
  }
}

function courses(k: MassSite, e: Edge, h0: number, h1: number, seed: number) {
  if (k.lod) return;
  const y = k.model.base;
  let i = seed;
  for (let r = 0, h = h1; h > h0 + 0.05; r++, h -= 0.15) for (let s = -(r % 2) * 0.2; s < e.len - 0.03; s += 0.4) {
    i++;
    k.m.paint(BLOCKS[Math.floor(rnd(i) * BLOCKS.length)]).wall(e, Math.max(0, s) + 0.01, Math.min(e.len, s + 0.4) - 0.01, y + h - 0.14, y + h, 0, 0, 0.012);
  }
}

function blocks(k: MassSite, u0: number, u1: number, v0: number, v1: number, top: number, seed: number) {
  k.m.paint(S(0x6f5e4e, SURF.concrete)); box(k, u0, u1, v0, v1, -1.2, top - 0.08, 3);
  if (k.lod) k.m.paint(BLOCKS[1]), box(k, u0 - 0.01, u1 + 0.01, v0 - 0.01, v1 + 0.01, -1.2, top - 0.08, 3);
  const g = gnd(k, (u0 + u1) / 2, v1) - 0.1;
  courses(k, E(u0, v1, u1, v1), g, top - 0.09, seed);
  courses(k, E(u0, v0, u0, v1), g, top - 0.09, seed + 50);
  courses(k, E(u1, v1, u1, v0), g, top - 0.09, seed + 90);
  k.m.paint(S(0xb5a088, SURF.concrete)); box(k, u0 - 0.03, u1 + 0.03, v0 - 0.03, v1 + 0.03, top - 0.08, top, 0);
}

function rail(k: MassSite, pts: Q[]) {
  const m = k.m.paint(IRON);
  for (let i = 0; i < pts.length - 1; i++) for (const h of k.lod ? [0.9] : [0.9, 0.48]) {
    const [a, b, c] = pts[i], [d, e, g] = pts[i + 1];
    m.beam(P(k, a, b, c + h), P(k, d, e, g + h), 0.05);
  }
  if (!k.lod) for (const [a, b, c] of pts) box(k, a - 0.025, a + 0.025, b - 0.025, b + 0.025, c - 0.1, c + 0.92, 3);
}

function walk(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o || k.lod > 1) return;
  const m = k.m, F = o.ground + o.rise - k.model.base;
  const U0 = 2.6, S0 = 2.6, S1 = 4.6, U3 = 14.5, V1 = 12.0, V2 = 12.5, T = 0.45;
  const G3 = Math.min(F, gnd(k, U3, 11.6) + 0.04);
  const h = (u: number) => (u > 10.5 ? F + ((G3 - F) * (u - 10.5)) / (U3 - 10.5) : F);
  const run = (a: number, b: number, va: number, vb: number) => {
    f(k, [[a, va, h(a)], [b, va, h(b)], [b, vb, h(b)], [a, vb, h(a)]], 0, 1, 0);
    f(k, [[a, vb, -1.2], [b, vb, -1.2], [b, vb, h(b)], [a, vb, h(a)]], 0, 0, 1);
  };
  m.paint(CONC);
  run(U0, S1, RV, V1); run(S1, DU, RV, V2); run(DU, 10.5, VV, V2); run(10.5, U3, D, V2);
  f(k, [[U0, RV, -1.2], [U0, V1, -1.2], [U0, V1, F], [U0, RV, F]], -1, 0, 0);
  f(k, [[S1, V1, -1.2], [S1, V2, -1.2], [S1, V2, F], [S1, V1, F]], -1, 0, 0);
  const g = gnd(k, (S0 + S1) / 2, V1 + 0.8), n = Math.max(2, Math.round((F - g) / 0.17)), rise = (F - g) / n;
  for (let i = 1; i < n; i++) box(k, S0, S1, V1, V1 + T * i, -1.2, F - rise * i);

  const kerb = (u: number) => 14.22 + 0.0118 * u;
  const lo = (q: Q): Q => [q[0], q[1], q[2] - 0.6];
  const pad = (u0: number, u1: number, v0: number, end0 = false, end1 = false) => {
    const row = (u: number): Q[] => {
      const K = kerb(u), g0 = gnd(k, u, K - 2.5), g1 = gnd(k, u, K - 1.0), T = (v: number) => g1 + ((g1 - g0) / 1.5) * (v - (K - 1.0));
      const m0 = Math.max(v0 + 0.2, K - 1.15);
      return [[u, v0, gnd(k, u, v0) + 0.05], [u, m0, T(m0) + 0.06], [u, K - 0.35, T(K - 0.35) + 0.13], [u, K + 0.03, T(K) + 0.172]];
    };
    const A = row(u0), C = row(u1);
    for (let r = 0; r < 3; r++) {
      f(k, [A[r], C[r], C[r + 1], A[r + 1]], 0, 1, 0);
      if (end0) f(k, [lo(A[r]), lo(A[r + 1]), A[r + 1], A[r]], -1, 0, 0);
      if (end1) f(k, [lo(C[r]), lo(C[r + 1]), C[r + 1], C[r]], 1, 0, 0);
    }
  };
  if (!k.col) {
    m.paint(APRON);
    pad(-0.4, U0, RV, true); pad(U0, S1, V1);
    const cuts = [S1, 8, 11, U3, 17.5, 20.7, LEN + 0.4];
    for (let i = 0; i < cuts.length - 1; i++) pad(cuts[i], cuts[i + 1], cuts[i] < U3 - 0.1 ? V2 + 0.3 : D, false, i === cuts.length - 2);
  }
  if (k.col) { box(k, S1, 11, V2, V2 + 0.35, -1.2, F + 0.9); return; }
  blocks(k, S1, S1 + 0.45, V2 - 0.4, V2 + 0.35, F - 0.06, 10);
  blocks(k, S1 + 0.45, 11, V2, V2 + 0.35, F + 0.2, 200);
  blocks(k, 11, 12.6, V2, V2 + 0.35, h(11.8) + 0.1, 400);
  rail(k, [[S1 - 0.12, V1 + T * (n - 1) + 0.25, g], [S1 - 0.12, V1 - 0.1, F], [S1 - 0.12, V1 - 0.8, F]]);
  rail(k, [[12.8, V2 - 0.1, h(12.8)], [U3 - 0.2, V2 - 0.1, h(U3 - 0.2)]]);
  if (k.lod) return;
  m.paint(YELLOW);
  for (let i = 0; i < n; i++) {
    const v = V1 + T * i, t = F - rise * i;
    f(k, [[S0, v + 0.008, t - rise], [S1, v + 0.008, t - rise], [S1, v + 0.008, t], [S0, v + 0.008, t]], 0, 0, 1);
    f(k, [[S0, v - 0.06, t + 0.006], [S1, v - 0.06, t + 0.006], [S1, v, t + 0.006], [S0, v, t + 0.006]], 0, 1, 0);
  }
  m.paint(S(0x9a948a));
  for (const [u, a, b] of [[4.0, RV, V1], [8.6, VV, V2], [10.5, VV, V2], [12.5, D, V2]])
    f(k, [[u, a, h(u) + 0.006], [u + 0.03, a, h(u + 0.03) + 0.006], [u + 0.03, b, h(u + 0.03) + 0.006], [u, b, h(u) + 0.006]], 0, 1, 0);
}

export default {
  id: 'osm:way/650907688',
  arrange(city, model, reg) { Kit.prepare(city, model, reg, { doors: 'main', noSteps: true, cornice: true }); },
  draw(k) {
    if (k.mass.part === 0) { band(k); lower(k); walk(k); }
    else if (k.mass.part === 2) leanto(k);
  },
  collide(k) { if (k.mass.part === 0) walk(k); },
} satisfies Site;
