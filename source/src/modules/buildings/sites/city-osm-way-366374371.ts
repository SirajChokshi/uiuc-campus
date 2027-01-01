import { SURF, at, edgeAB, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const BRICK = S(0x9a5440, SURF.brick), BRICK2 = S(0x8a4a38, SURF.brick), TRIM = S(0x6a302a, SURF.wood), ROOF = S(0x6f5a50, SURF.shingle);
const FRAME = S(0x3d3a2c), IRON = S(0x1c1c1e), RAIL = S(0x4a3a34, SURF.wood), PAVE = S(0x9c5c48, SURF.brick_painted), GLASS = S(0x2c3438, SURF.glass);
const DOORWOOD = S(0x6a3a2c, SURF.wood);
const WHITE = S(0xd8d8d0), DECK = S(0x9a8f7e, SURF.wood), LAMP = S(0xffc98a, SURF.lamp), DARK = S(0x3a3836);

const O: XZ = [1559.2, -893.8], L = Math.hypot(0.5, 16.7), VX = 0.5 / L, VZ = 16.7 / L;
const W = 16.3, E1 = 22.8, E2 = 29.4, H = 4.4, RISE = 2.8, G1 = E2 + 11.2, GV0 = 2.6, GV1 = 10.2;
type Q = [number, number, number];
const xz = (u: number, v: number): XZ => [O[0] + VZ * u + VX * v, O[1] - VX * u + VZ * v];

class Pen {
  m: MeshBuf; y: number; lod: number; k: MassSite;
  constructor(k: MassSite) { this.m = k.m; this.y = k.model.base; this.lod = k.lod; this.k = k; }
  p(u: number, v: number, h: number): P3 { const [x, z] = xz(u, v); return [x, this.y + h, z]; }
  g(u: number, v: number) { const [x, z] = xz(u, v); return this.k.groundY(x, z) - this.y; }
  box(u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, open = 1) {
    const [x, z] = xz((u0 + u1) / 2, (v0 + v1) / 2);
    this.m.box(x, this.y + h0, z, u1 - u0, h1 - h0, v1 - v0, VZ, -VX, open);
  }
  f(q: [number, number, number][], du: number, dh: number, dv: number) {
    this.m.faceTo(q.map(([u, v, h]) => this.p(u, v, h)), VZ * du + VX * dv, dh, -VX * du + VZ * dv);
  }
  beam(a: [number, number, number], b: [number, number, number], w: number) { this.m.beam(this.p(...a), this.p(...b), w); }
  strip(a: [number, number, number], b: [number, number, number], w: [number, number, number], du: number, dh: number, dv: number) {
    const o = (q: [number, number, number], s: number): [number, number, number] => [q[0] + w[0] * s, q[1] + w[1] * s, q[2] + w[2] * s];
    this.f([o(a, -0.5), o(b, -0.5), o(b, 0.5), o(a, 0.5)], du, dh, dv);
  }
  e(u0: number, v0: number, u1: number, v1: number) { return edgeAB(xz(u0, v0), xz(u1, v1)); }
}

const q4 = (m: MeshBuf, e: Edge, pts: [number, number, number][], ds = 0, dy = 0, dn = 1) =>
  m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dn, dy, e.tz * ds + e.nz * dn);

function arched(k: MassSite, e: Edge, c: number, w: number, y0: number, h: number) {
  const m = k.m, a = c - w / 2, b = c + w / 2, y1 = y0 + h, d = 0.035, rise = 0.1 + w * 0.06, n = 5, T = 0.22;
  const Y = (t: number) => y1 + rise * (1 - (2 * t - 1) ** 2);
  m.paint(GLASS);
  if (k.lod) { q4(m, e, [[a, y1, 0.03], [b, y1, 0.03], [c, y1 + rise, 0.03]]); return; }
  for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; m.wall(e, a + w * t0, a + w * t1, y1, Y(t0), 0, 0, 0.03, Y(t1)); }
  m.paint(BRICK2);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, s0 = a + w * t0, s1 = a + w * t1, o0 = s0 + (t0 - 0.5) * 0.3, o1 = s1 + (t1 - 0.5) * 0.3;
    q4(m, e, [[s0, Y(t0), d], [s1, Y(t1), d], [o1, Y(t1) + T, d], [o0, Y(t0) + T, d]]);
  }
  m.relief(e, a - 0.08, b + 0.08, y0 - 0.12, y0, 0.09);
  m.paint(FRAME);
  if (w < 1.4) m.relief(e, c - 0.04, c + 0.04, y0, y1 + rise, 0.06, true);
}

function chimney(P: Pen) {
  const m = P.m.paint(BRICK), c = 5.5, top = 8.0, sh = 3.5;
  const A = 1.15, B = 0.72;
  P.box(-0.75, 0.1, c - A, c + A, -0.5, sh, 3);
  P.box(-0.6, 0.6, c - B, c + B, sh + 0.6, top);
  P.f([[-0.75, c - A, sh], [-0.75, c + A, sh], [-0.6, c + B, sh + 0.6], [-0.6, c - B, sh + 0.6]], -1, 0.3, 0);
  P.f([[-0.75, c - A, sh], [0.1, c - A, sh], [0.6, c - B, sh + 0.6], [-0.6, c - B, sh + 0.6]], 0, 0.5, -1);
  P.f([[-0.75, c + A, sh], [0.1, c + A, sh], [0.6, c + B, sh + 0.6], [-0.6, c + B, sh + 0.6]], 0, 0.5, 1);
  if (P.lod > 1) return;
  m.paint(BRICK2);
  P.box(-0.66, 0.66, c - B - 0.06, c + B + 0.06, top - 0.7, top - 0.55, 0);
  P.box(-0.72, 0.72, c - B - 0.12, c + B + 0.12, top - 0.55, top - 0.12, 0);
  if (P.lod) return;
  m.paint(DARK);
  P.box(-0.3, 0.3, c - 0.3, c + 0.3, top + 0.3, top + 0.36, 0);
  for (const [u, v] of [[-0.25, c - 0.25], [0.25, c - 0.25], [-0.25, c + 0.25], [0.25, c + 0.25]]) P.box(u - 0.02, u + 0.02, v - 0.02, v + 0.02, top, top + 0.3, 3);
}

const roofH = (v: number) => H + RISE * (1 - Math.abs(v - W / 2) / (W / 2));

function front(P: Pen) {
  const k = P.k, m = P.m, e = P.e(0, 0, 0, W), g = P.y + 1.6;
  chimney(P);
  if (P.lod > 1) return;
  arched(k, e, 8.0, 1.2, g, 1.5);
  arched(k, e, 10.3, 1.2, g, 1.5);
  const r = -0.56, ov = 0.6, pitch = RISE / (W / 2);
  for (const [v0, v1] of [[-ov, W / 2], [W + ov, W / 2]]) {
    const h0 = H - ov * pitch, h1 = H + RISE, t = 0.4;
    m.paint(TRIM);
    P.f([[r, v0, h0 + 0.04], [r, v1, h1 + 0.04], [r, v1, h1 - t], [r, v0, h0 - t]], -1, 0, 0);
    if (!P.lod) {
      P.f([[r, v0, h0 - t], [r, v1, h1 - t], [0, v1, h1 - t], [0, v0, h0 - t]], 0, -1, 0);
      P.f([[r, v0, h0 + 0.04], [r, v1, h1 + 0.04], [-0.3, v1, h1 + 0.04], [-0.3, v0, h0 + 0.04]], 0, 1, 0);
      m.paint(S(shade(TRIM.c, 0.75)));
      P.f([[r - 0.04, v0, h0 + 0.06], [r - 0.04, v1, h1 + 0.06], [r - 0.04, v1, h1 - 0.08], [r - 0.04, v0, h0 - 0.08]], -1, 0, 0);
    }
  }
  for (const [v0, v1, sg] of [[-0.55, 1.6, 1], [W - 1.6, W + 0.55, -1]] as const) {
    const lo = H - 0.5, hi = H - 0.22;
    m.paint(TRIM); P.box(-0.5, 0.8, v0, v1, lo, hi, 2);
    const inner = sg > 0 ? v1 : v0, outer = sg > 0 ? v0 : v1;
    m.paint(ROOF);
    P.f([[-0.5, outer, hi], [-0.5, inner, hi], [0, inner, H + 0.12], [0, outer, H - 0.15]], -0.6, 1, 0);
    m.paint(TRIM); P.f([[-0.5, inner, hi], [0, inner, hi], [0, inner, H + 0.12]], 0, 0, sg);
  }
}

function crossRoof(P: Pen) {
  const m = P.m, R = P.k.model.detail![1]?.roof;
  if (!R) return;
  const [cx, cz] = xz(17.3, -2), top = R.heightAt(cx, cz) - P.y, half = 5.3, slope = (top - H) / half;
  if (slope <= 0.05) return;
  const tip = (top - H) / (RISE / (W / 2));
  m.paint(ROOF);
  P.f([[12, -0.05, H], [17.3, -0.05, top], [17.3, tip, top]], 0, 1, 0);
  P.f([[22.6, -0.05, H], [17.3, -0.05, top], [17.3, tip, top]], 0, 1, 0);
  if (P.lod) return;
  for (const v of [-2.8, -0.9]) {
    const u0 = 19.0, u1 = 20.2, h = (u: number) => top - (u - 17.3) * slope + 0.08;
    m.paint(S(0x30383c, SURF.glass)); P.f([[u0, v - 0.4, h(u0)], [u1, v - 0.4, h(u1)], [u1, v + 0.4, h(u1)], [u0, v + 0.4, h(u0)]], 0, 1, 0);
  }
  m.paint(S(0x9a9a96, SURF.metal));
  for (const [u, v] of [[20.6, 3.6], [21.8, 6.2]]) { const [x, z] = xz(u, v), y = P.y + roofH(v) - 0.3; m.cyl(x, y, z, 0.25, 0.25, 1.1, 6, false); m.cyl(x, y + 1.1, z, 0.4, 0.1, 0.3, 6, false); }
}

function sides(P: Pen) {
  const k = P.k, m = P.m;
  if (P.lod > 1) return;
  const e = P.e(0, W, E1, W);
  for (const [u, w] of [[2.4, 1.15], [5.8, 1.15], [9.2, 1.15], [13.6, 1.7], [18.4, 1.15]]) arched(k, e, u, w, P.y + 1.45, 1.75);
  m.paint(TRIM);
  for (const [v, s] of [[W + 0.54, 1], [-0.54, -1]]) {
    if (P.lod && s < 0) continue;
    const u1 = s > 0 ? E1 : 12, h = H - 0.54 * (RISE / (W / 2));
    P.f([[-0.5, v, h + 0.03], [u1, v, h + 0.03], [u1, v, h - 0.3], [-0.5, v, h - 0.3]], 0, 0, s);
    if (P.lod) continue;
    P.f([[0, v, h - 0.3], [u1, v, h - 0.3], [u1, v - s * 0.54, h - 0.3], [0, v - s * 0.54, h - 0.3]], 0, -1, 0);
    if (s > 0) P.f([[0, W + 0.03, h - 0.3], [u1, W + 0.03, h - 0.3], [u1, W + 0.03, h - 0.55], [0, W + 0.03, h - 0.55]], 0, 0, 1);
  }
  if (P.lod) return;
  m.paint(DARK);
  for (const u of [0.2]) P.box(u - 0.05, u + 0.05, W, W + 0.1, P.g(u, W) - 0.2, H - 0.45, 3);
}

function both(P: Pen, a: Q, b: Q, w: Q, du: number, dv: number) { P.strip(a, b, w, du, 0, dv); P.strip(a, b, w, -du, 0, -dv); }

function lantern(P: Pen, u: number, v: number) {
  const [x, z] = xz(u, v), y = P.y + P.g(u, v), m = P.m;
  m.paint(IRON).cyl(x, y - 0.3, z, 0.14, 0.1, 1.0, 6, true);
  m.cyl(x, y + 0.7, z, 0.07, 0.06, 2.6, 6, false);
  m.paint(LAMP).cyl(x, y + 3.3, z, 0.13, 0.22, 0.5, 6, false);
  m.paint(IRON).cyl(x, y + 3.8, z, 0.27, 0.02, 0.3, 6, false);
}

const BED = 16.95, IN = 17.25, START = -4.2, R0 = 1.6, O0 = 9, BAYEND = 20.0, BAYH = 3.3;
const lot = (u: number) => 19.72 + 0.017 * Math.max(0, u);

type Row = [number, number, number];
function rampLine(P: Pen): Row[] {
  const d = P.k.model.doors?.find((o) => o.main), floor = d ? d.ground + d.rise - P.y + 0.005 : 0.005;
  const cuts = P.lod && !P.k.col ? [START, 0, R0, O0, 16, E1] : [START, -2, 0, R0, 5.5, O0, 12, 15, 18.5, E1];
  return cuts.map((u) => {
    return [u, Math.max(floor, P.g(u, W + 0.3) + 0.05), Math.max(floor, P.g(u, lot(u) - 0.1) + 0.05)];
  });
}
const along = (L: Row[], u: number, v: number) => {
  let i = 1; while (i < L.length - 1 && u > L[i][0]) i++;
  const A = L[i - 1], B = L[i], t = (u - A[0]) / (B[0] - A[0]), w = (v - W - 0.3) / (lot(u) - W - 0.4);
  return A[1] + (B[1] - A[1]) * t + (A[2] - A[1] + (B[2] - B[1] - A[2] + A[1]) * t) * w;
};

function parapet(P: Pen, L: Row[], u0: number, u1: number, inner: (u: number) => number, solid: boolean) {
  const m = P.m, t = 0.55, rh = 0.65, th = 0.3, H0 = (u: number) => along(L, u, inner(u) + th / 2);
  const us = [u0, ...L.map((q) => q[0]).filter((u) => u > u0 + 0.01 && u < u1 - 0.01), u1];
  for (let i = 1; i < us.length; i++) {
    const a = us[i - 1], b = us[i], ha = H0(a), hb = H0(b), va = inner(a), vb = inner(b), ca = va + th / 2, cb = vb + th / 2;
    if (solid) { P.box(a, b, va, vb + th, -1.5, Math.min(ha, hb) + t + rh); continue; }
    m.paint(BRICK);
    for (const [o, s] of P.lod ? [[th, 1]] : [[0, -1], [th, 1]]) P.f([[a, va + o, ha - 1], [b, vb + o, hb - 1], [b, vb + o, hb + t], [a, va + o, ha + t]], 0, 0, s);
    P.f([[a, va, ha + t], [b, vb, hb + t], [b, vb + th, hb + t], [a, va + th, ha + t]], 0, 1, 0);
    m.paint(RAIL);
    if (P.lod) { both(P, [a, ca, ha + t + rh - 0.1], [b, cb, hb + t + rh - 0.1], [0, 0, 0.2], 0, 1); continue; }
    P.beam([a, ca, ha + t + rh], [b, cb, hb + t + rh], 0.11);
    both(P, [a, ca, ha + t + 0.1], [b, cb, hb + t + 0.1], [0, 0, 0.07], 0, 1);
    const n = Math.max(1, Math.round((b - a) / 0.42));
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n, u = a + (b - a) * f, c = ca + (cb - ca) * f, h = ha + (hb - ha) * f + t; both(P, [u, c, h + 0.1], [u, c, h + rh], [0.07, 0, 0], 0, 1); }
  }
  if (solid) return;
  m.paint(BRICK);
  for (const [u, s] of P.lod ? [] : [[u0, -1], [u1, 1]]) { const h = H0(u), v = inner(u); P.f([[u, v, h - 1], [u, v + th, h - 1], [u, v + th, h + t], [u, v, h + t]], s, 0, 0); }
  if (P.lod) return;
  m.paint(RAIL);
  const posts = Math.round((u1 - u0) / 4.2);
  for (let i = 0; i <= posts; i++) { const u = u0 + 0.1 + ((u1 - u0 - 0.2) * i) / posts, h = H0(u) + t, c = inner(u) + th / 2; P.box(u - 0.07, u + 0.07, c - 0.07, c + 0.07, h, h + rh + 0.18); }
}

function walk(P: Pen, solid: boolean) {
  P.m.paint(PAVE);
  const L = rampLine(P);
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1][0], b = L[i][0];
    const v0 = a < 0 ? 16.5 : a >= R0 && !P.lod && !solid ? IN - 0.05 : W, va = lot(a), vb = lot(b);
    const q = (u: number, v: number, dh = 0): Q => [u, v, along(L, u, v) + dh];
    if (solid && Math.max(along(L, a, 18.3) - P.g(a, 18.3), along(L, b, 18.3) - P.g(b, 18.3)) < 0.12) continue;
    P.f([q(a, v0), q(b, v0), q(b, vb), q(a, va)], 0, 1, 0);
    if (b <= O0 || solid) P.f([q(a, va, -0.8), q(b, vb, -0.8), q(b, vb), q(a, va)], 0, 0, 1);
  }
  parapet(P, L, R0, E1, () => BED, solid);
  if (!solid && !P.lod) {
    P.m.paint(S(0x4a3a2c, SURF.gravel));
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1][0], b = L[i][0];
      if (a >= R0) P.f([[a, W, along(L, a, IN) + 0.45], [b, W, along(L, b, IN) + 0.45], [b, BED, along(L, b, IN) + 0.45], [a, BED, along(L, a, IN) + 0.45]], 0, 1, 0);
    }
  }
  parapet(P, L, O0, E1, (u) => lot(u) - 0.3, solid);
  if (solid || P.lod) return;
  lantern(P, -1.0, 16.1);
  const bu = 15.2, by = along(L, bu, IN + 0.3);
  P.m.paint(IRON);
  P.box(bu - 0.7, bu + 0.7, IN + 0.08, IN + 0.48, by + 0.42, by + 0.47, 0);
  P.box(bu - 0.7, bu + 0.7, IN + 0.06, IN + 0.11, by + 0.62, by + 0.9, 0);
  for (const s of [-0.65, 0.65]) { P.box(bu + s - 0.03, bu + s + 0.03, IN + 0.06, IN + 0.11, by - 0.05, by + 0.62, 3); P.box(bu + s - 0.03, bu + s + 0.03, IN + 0.42, IN + 0.47, by - 0.05, by + 0.42, 3); }
}

const FU = -1.8, PIERS = [7.0, 9.6, 12.2, 14.8];
function garden(P: Pen, solid: boolean) {
  const m = P.m, g = (u: number, v: number) => P.g(u, v) + 0.07, v0 = PIERS[0], v1 = PIERS[PIERS.length - 1];
  if (solid) { P.box(FU - 0.1, FU + 0.1, v0, v1, 0, 2.9); P.box(FU, 0, v0 - 0.05, v0 + 0.05, 0, 2.9); P.box(FU, 0, v1 - 0.05, v1 + 0.05, 0, 2.9); return; }
  m.paint(PAVE);
  if (!P.lod) for (let i = 1; i < PIERS.length; i++) { const a = PIERS[i - 1], b = PIERS[i]; P.f([[FU, a, g(FU, a)], [0, a, g(0, a)], [0, b, g(0, b)], [FU, b, g(FU, b)]], 0, 1, 0); }
  m.paint(BRICK);
  for (const v of PIERS) P.box(FU - 0.22, FU + 0.22, v - 0.22, v + 0.22, g(FU, v) - 0.4, g(FU, v) + 1.25);
  const fence = (ua: number, va: number, ub: number, vb: number) => {
    const len = Math.hypot(ub - ua, vb - va), du = (ub - ua) / len, dv = (vb - va) / len, ha = g(ua, va), hb = g(ub, vb);
    m.paint(IRON);
    for (const h of P.lod ? [1.05] : [0.2, 1.05]) both(P, [ua, va, ha + h], [ub, vb, hb + h], [0, 0, P.lod ? 0.1 : 0.04], -dv, du);
    if (P.lod) return;
    const n = Math.round(len / 0.22);
    for (let i = 1; i < n; i++) { const f = i / n, u = ua + (ub - ua) * f, v = va + (vb - va) * f, h = ha + (hb - ha) * f; both(P, [u, v, h + 0.1], [u, v, h + 1.18], [du * 0.03, dv * 0.03, 0], -dv, du); }
  };
  if (P.lod) fence(FU, v0, FU, v1);
  else for (let i = 1; i < PIERS.length; i++) fence(FU, PIERS[i - 1] + 0.22, FU, PIERS[i] - 0.22);
  if (P.lod) return;
  fence(FU + 0.22, v0, -0.05, v0); fence(FU + 0.22, v1, -0.15, v1);
  m.paint(BRICK2);
  for (const v of PIERS) P.box(FU - 0.26, FU + 0.26, v - 0.26, v + 0.26, g(FU, v) + 1.25, g(FU, v) + 1.35, 0);
}

function entry(P: Pen) {
  const k = P.k, m = P.m, o = k.doors.find((d) => d.main);
  if (P.lod > 1) return;
  const ov = 0.4, fall = ov * (1.2 / 1.95), a = W + 0.3;
  m.paint(ROOF);
  P.f([[E1 + 0.02, a, BAYH + 0.02], [E1 + 0.02, BAYEND, BAYH + 0.02], [E1 - ov, BAYEND + ov, BAYH - fall + 0.02], [E1 - ov, a, BAYH - fall + 0.02]], -0.5, 1, 0);
  m.paint(TRIM);
  P.f([[E1 - ov, a, BAYH - fall + 0.03], [E1 - ov, BAYEND + ov, BAYH - fall + 0.03], [E1 - ov, BAYEND + ov, BAYH - fall - 0.2], [E1 - ov, a, BAYH - fall - 0.2]], -1, 0, 0);
  P.f([[E1 - ov, BAYEND + ov + 0.02, BAYH - fall + 0.03], [E1 + 4.3, BAYEND + ov + 0.02, BAYH - fall + 0.03], [E1 + 4.3, BAYEND + ov + 0.02, BAYH - fall - 0.2], [E1 - ov, BAYEND + ov + 0.02, BAYH - fall - 0.2]], 0, 0, 1);
  if (!P.lod) {
    P.f([[E1 - ov, a, BAYH - fall - 0.2], [E1 - ov, BAYEND + ov, BAYH - fall - 0.2], [E1, BAYEND, BAYH - fall - 0.2], [E1, a, BAYH - fall - 0.2]], 0, -1, 0);
    P.f([[E1, a, BAYH - fall - 0.2], [E1 - ov, a, BAYH - fall - 0.2], [E1 - ov, a, BAYH - fall], [E1, a, BAYH]], 0, 0, -1);
  }
  if (o) {
    const e = o.wall.e, y = o.ground + o.rise, l = o.s - o.w / 2, r = o.s + o.w / 2, t = y + o.h;
    m.paint(GLASS).wall(e, l, r, t + 0.1, t + 0.45, 0, 0, 0.04);
    m.paint(DOORWOOD);
    if (P.lod) m.wall(e, l, r, y, y + 0.65, 0, 0, 0.13);
    else {
      m.relief(e, l - 0.18, l, y, t + 0.55, 0.21); m.relief(e, r, r + 0.18, y, t + 0.55, 0.21);
      m.relief(e, l, r, t, t + 0.14, 0.2); m.relief(e, l - 0.24, r + 0.24, t + 0.45, t + 0.58, 0.25);
      const lw = o.w / 2;
      for (const p of [l, o.s]) {
        const q = p + lw;
        m.paint(DOORWOOD);
        m.wall(e, p, q, y, y + 0.65, 0, 0, 0.13); m.wall(e, p, q, t - 0.14, t, 0, 0, 0.13);
        m.wall(e, p, p + 0.14, y + 0.65, t - 0.14, 0, 0, 0.13); m.wall(e, q - 0.14, q, y + 0.65, t - 0.14, 0, 0, 0.13);
        m.paint(S(shade(DOORWOOD.c, 0.7))).wall(e, p + 0.14, q - 0.14, y + 0.15, y + 0.52, 0, 0, 0.135);
      }
      m.paint(S(0xb09050, SURF.metal));
      for (const s of [o.s - 0.07, o.s + 0.07]) m.ebox(e, s - 0.02, s + 0.02, y + 0.95, y + 1.15, 0.13, 0.18);
      for (const s of [l - 0.4, r + 0.45]) { m.paint(IRON).ebox(e, s - 0.13, s + 0.13, y + 2.1, y + 2.2, 0, 0.3); m.paint(LAMP).ebox(e, s - 0.1, s + 0.1, y + 1.78, y + 2.1, 0.04, 0.26); }
    }
  }
  if (!P.lod) {
    m.paint(IRON);
    const v = BAYEND + 0.25, u0 = 23.1, u1 = 26.3;
    P.strip([u0, v, 2.2], [u1, v, 2.2], [0, 0, 0.05], 0, 0, 1); P.strip([u0, v, 1.85], [u1, v, 1.85], [0, 0, 0.05], 0, 0, 1);
    for (let u = u0; u <= u1 + 0.01; u += 0.32) P.strip([u, v, 1.85], [u, v, 2.2], [0.04, 0, 0], 0, 0, 1);
    m.paint(TRIM); P.box(u0 - 0.1, u1 + 0.1, BAYEND, BAYEND + 0.3, 1.72, 1.85, 0);
  }
}

function greenhouse(P: Pen) {
  const m = P.m, R = P.k.detail.roof, mid = (GV0 + GV1) / 2, eave = P.k.mass.y1 - P.y, top = R.top - P.y, lift = 0.04;
  const n = P.lod > 1 ? 0 : P.lod ? 4 : 6;
  m.paint(WHITE);
  for (let i = 0; i <= n && n; i++) {
    const u = E2 + 0.1 + ((G1 - E2 - 0.15) * i) / n;
    for (const v of [GV0, GV1]) P.strip([u, v, eave + lift], [u, mid, top + lift], [0.1, 0, 0], 0, 1, 0);
  }
  if (P.lod > 1) return;
  P.strip([E2, mid, top + lift + 0.02], [G1, mid, top + lift + 0.02], [0, 0.2, 0], 0, 1, 0);
  for (const v of [GV0, GV1]) {
    const f = (t: number): [number, number] => [v + (mid - v) * t, eave + (top - eave) * t + lift];
    const [vv, hh] = f(0.5);
    P.strip([E2, vv, hh], [G1, vv, hh], [0, 0.1, 0], 0, 1, 0);
    if (!P.lod) P.box(E2, G1 + 0.05, v - 0.08, v + 0.08, eave - 0.12, eave + 0.06, 0);
  }
  if (!P.lod) for (const s of [-1, 1]) P.beam([G1 + 0.04, mid + (s * (GV1 - GV0)) / 2, eave], [G1 + 0.04, mid, top], 0.12);
}

const DK = -0.25, D0 = 34.2, D1 = G1 + 0.9, DV = 13.6;
function deck(P: Pen, solid: boolean) {
  const m = P.m.paint(DECK);
  P.box(D0, D1, GV1, DV, solid ? -3 : DK - 0.25, DK, solid ? 1 : 0);
  P.box(G1, D1, GV0, GV1, solid ? -3 : DK - 0.25, DK, solid ? 1 : 0);
  if (!solid && P.lod < 2) {
    m.paint(S(0x5e564c, SURF.wood));
    for (const [u, v] of [[D0 + 0.2, DV - 0.2], [(D0 + D1) / 2, DV - 0.2], [D1 - 0.2, DV - 0.2], [D1 - 0.2, GV1], [D1 - 0.2, GV0 + 0.2]]) P.box(u - 0.1, u + 0.1, v - 0.1, v + 0.1, -3, DK - 0.25, 3);
    m.paint(S(0x3a342e)); P.box(D0 + 0.5, D1 - 0.5, GV1, DV - 0.5, -3, DK - 0.25, 3);
  }
  if (solid) { P.box(D0, D1, DV - 0.1, DV, DK, DK + 1); P.box(D1 - 0.1, D1, GV0, DV, DK, DK + 1); return; }
  if (P.lod > 1) return;
  const rail = (u0: number, v0: number, u1: number, v1: number) => {
    const len = Math.hypot(u1 - u0, v1 - v0), du = (u1 - u0) / len, dv = (v1 - v0) / len, h = DK + 1.0;
    m.paint(S(0xa89f90, SURF.wood));
    if (P.lod) { for (const s of [1, -1]) P.strip([u0, v0, h], [u1, v1, h], [0, 0, 0.15], -dv * s, 0, du * s); return; }
    P.beam([u0, v0, h], [u1, v1, h], 0.1);
    const posts = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= posts; i++) { const u = u0 + ((u1 - u0) * i) / posts, v = v0 + ((v1 - v0) * i) / posts; P.box(u - 0.06, u + 0.06, v - 0.06, v + 0.06, DK, h + 0.08); }
    for (let t = 0.25; t < len; t += 0.7) for (const s of [1, -1]) P.strip([u0 + du * t, v0 + dv * t, DK + 0.1], [u0 + du * t, v0 + dv * t, h], [du * 0.06, dv * 0.06, 0], -dv * s, 0, du * s);
  };
  rail(D0 + 0.1, DV - 0.1, D1 - 0.1, DV - 0.1); rail(D1 - 0.1, DV - 0.1, D1 - 0.1, GV0 + 0.1); rail(D0 + 0.1, GV1 + 1.4, D0 + 0.1, DV - 0.1);
  if (P.lod) return;
  for (const u of [36.3, 39.6]) {
    const [x, z] = xz(u, 12.0), y = P.y + DK;
    m.paint(DARK).cyl(x, y, z, 0.05, 0.05, 2.3, 5, false); m.cyl(x, y + 0.72, z, 0.5, 0.5, 0.05, 8, true);
    m.paint(S(0xa8322a)).cyl(x, y + 2.1, z, 1.2, 0.05, 0.5, 8, false);
    for (let i = 0; i < 8; i++) { const A = (i / 8) * Math.PI * 2, B = ((i + 1) / 8) * Math.PI * 2; m.faceTo([[x + Math.cos(A) * 1.2, y + 2.1, z + Math.sin(A) * 1.2], [x + Math.cos(B) * 1.2, y + 2.1, z + Math.sin(B) * 1.2], [x, y + 2.6, z]], 0, -1, 0); }
  }
}

export default {
  id: 'osm:way/366374371',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw(k) {
    const P = new Pen(k);
    switch (k.mass.part) {
      case 0: front(P); crossRoof(P); sides(P); if (k.lod < 2) { walk(P, false); garden(P, false); } break;
      case 3: entry(P); break;
      case 4: greenhouse(P); deck(P, false); break;
    }
  },
  collide(k) {
    const P = new Pen(k);
    if (k.mass.part === 0) { P.box(-0.75, 0, 4.35, 6.65, -0.5, 4); walk(P, true); garden(P, true); }
    if (k.mass.part === 4) deck(P, true);
  },
} satisfies Site;
