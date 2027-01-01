
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1f1ec };
const SOFT: Surf = { s: SURF.plain, c: 0xd9d9d2 };
const GREY: Surf = { s: SURF.plain, c: 0x8c9496 };
const DECK: Surf = { s: SURF.wood, c: 0x8f857b };
const GLASS: Surf = { s: SURF.glass, c: 0x2c383e };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a49b };
const LATTICE: Surf = { s: SURF.plain, c: 0x4a4640 };

const W0 = edgeAB([1361.6, -659], [1361.6, -653.4]);
const N0 = edgeAB([1366.8, -659], [1361.6, -659]);
const S0 = edgeAB([1361.6, -653.4], [1366.8, -653.4]);
const S1 = edgeAB([1366.8, -650.2], [1372.6, -650.2]);
const N1 = edgeAB([1372.6, -660], [1366.8, -660]);
const W1 = edgeAB([1366.8, -653.4], [1366.8, -650.2]);
const E1 = edgeAB([1372.6, -650.2], [1372.6, -652.8]);
const N2 = edgeAB([1377.6, -658], [1372.6, -658]);
const E2 = edgeAB([1377.6, -652.8], [1377.6, -658]);
const S3 = edgeAB([1372.6, -651.2], [1377.6, -651.2]);
const S4 = edgeAB([1363.6, -651], [1366.8, -651]);
const F = edgeAB([1363.6, -653.4], [1363.6, -651]);
const FW = 2.4, PD = 2.0, RUN = 1.5, SA = 0.55, SB = 1.85;

function arrange(_c: unknown, model: Model) {
  const o = model.doors?.find((d) => d.main);
  if (!o) return;
  o.rise = Math.max(0.3, model.base + 1.0 - o.ground);
  o.depth = 0;
  model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 1, hd: 1 }];
}

type K = MassSite;
type Q = [number, number];
const quad = (k: K, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, 0, 0, o);
const both = (k: K, p: P3[], x: number, y: number, z: number) => { k.m.faceTo(p, x, y, z); k.m.faceTo(p, -x, -y, -z); };
const poly = (k: K, e: Edge, q: Q[], o: number, two = false) => { const p = q.map(([s, y]) => at(e, s, y, o)); if (two) both(k, p, e.nx, 0, e.nz); else k.m.faceTo(p, e.nx, 0, e.nz); };
const slab = (k: K, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
function strip(k: K, e: Edge, a: Q, b: Q, w: number, o: number, two = false) {
  const ds = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(ds, dy) || 1, ns = (-dy / l) * w / 2, ny = (ds / l) * w / 2;
  poly(k, e, [[a[0] + ns, a[1] + ny], [b[0] + ns, b[1] + ny], [b[0] - ns, b[1] - ny], [a[0] - ns, a[1] - ny]], o, two);
}
function piece(k: K, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) quad(k, e, s0, s1, y0, y1, Math.min(d, 0.06)); else k.m.relief(e, s0, s1, y0, y1, d);
}
const pane = (k: K, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  k.pane(e, s0, s1, y0, y1, o, { ...k.detail.style.win, frame: WHITE.c } as Win, MODE.punched);

function sash(k: K, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  pane(k, e, s0, s1, y0, y1, o);
  if (!k.lod) { const m = (y0 + y1) / 2; k.m.paint(WHITE); quad(k, e, s0, s1, m - 0.03, m + 0.03, o + 0.015); }
}

function hood(k: K, e: Edge, a: number, z: number, y0: number, y1: number, peak = true) {
  if (k.lod === 2) return;
  const b = k.m, c = (a + z) / 2, t = 0.13;
  b.paint(WHITE);
  piece(k, e, a - t, a, y0, y1, 0.07); piece(k, e, z, z + t, y0, y1, 0.07);
  piece(k, e, a - t - 0.04, z + t + 0.04, y0 - 0.1, y0, 0.12);
  piece(k, e, a - t, z + t, y1, y1 + 0.16, 0.07);
  if (!k.lod) {
    for (const [p, q] of [[a - t, a], [z, z + t]]) b.relief(e, p, q, y0 - 0.26, y0 - 0.1, 0.06, true);
    b.relief(e, a - t - 0.07, z + t + 0.07, y1 + 0.16, y1 + 0.22, 0.15);
  }
  if (!peak) return;
  const h = y1 + 0.2, r = (z - a) / 2 + t + 0.07, up = 0.38;
  poly(k, e, [[c - r, h], [c + r, h], [c, h + up]], k.lod ? 0.07 : 0.1);
  if (k.lod) return;
  b.paint(GREY); poly(k, e, [[c - r * 0.6, h + 0.07], [c + r * 0.6, h + 0.07], [c, h + up - 0.1]], 0.115);
  b.paint(WHITE);
  for (const d of [-1, 1]) b.faceTo([at(e, c + d * (r + 0.04), h - 0.02, 0.18), at(e, c, h + up + 0.04, 0.18), at(e, c, h + up + 0.04, 0), at(e, c + d * (r + 0.04), h - 0.02, 0)], e.tx * d, 1.5, e.tz * d);
}

function gableWin(k: K, e: Edge, y0: number, h = 1.85, w = 0.85) {
  const c = e.len / 2;
  sash(k, e, c - w / 2, c + w / 2, y0, y0 + h, 0.03);
  hood(k, e, c - w / 2, c + w / 2, y0, y0 + h);
}

function diamond(k: K, e: Edge, c: number, y: number, r = 0.42) {
  if (k.lod === 2) return;
  const d = (q: number): Q[] => [[c - q, y], [c, y - q], [c + q, y], [c, y + q]];
  k.m.paint(WHITE); poly(k, e, d(r), 0.05);
  if (!k.lod) for (const [s, v] of d(r * 0.95)) { const m = 0.09; poly(k, e, [[s - m, v - m], [s + m, v - m], [s + m, v + m], [s - m, v + m]], 0.055); }
  k.m.paint(GLASS); poly(k, e, d(r * 0.66), 0.075);
  if (!k.lod) { k.m.paint(WHITE); const q = r * 0.33; strip(k, e, [c - q, y - q], [c + q, y + q], 0.035, 0.09); strip(k, e, [c - q, y + q], [c + q, y - q], 0.035, 0.09); }
}

function cellar(k: K, e: Edge, c: number, o = 0) {
  if (k.lod) return;
  const y = k.model.base;
  k.m.paint(WHITE); quad(k, e, c - 0.4, c + 0.4, y + 0.3, y + 0.8, o + 0.08);
  k.m.paint(GLASS); quad(k, e, c - 0.33, c + 0.33, y + 0.36, y + 0.74, o + 0.1);
}

function corner(k: K, e: Edge, s: number, top = k.mass.y1, y = k.model.base + 1.15) {
  if (k.lod) return;
  const a = s ? s - 0.17 : -0.03, z = s ? s + 0.03 : 0.17;
  k.m.paint(WHITE).relief(e, a, z, y, top, 0.035, true);
}

function purlins(k: K, e: Edge, rise: number, out = 0.65) {
  if (k.lod) return;
  const y = k.mass.y1, c = e.len / 2;
  k.m.paint(WHITE);
  for (const f of [0.15, 0.45, 0.75]) for (const d of [-1, 1]) {
    const s = c + d * c * (1 - f), h = y + rise * f - 0.32;
    k.m.ebox(e, s - 0.06, s + 0.06, h, h + 0.24, 0, out, 2);
  }
  k.m.ebox(e, c - 0.06, c + 0.06, y + rise - 0.36, y + rise - 0.1, 0, out, 2);
}

function bay(k: K, e: Edge) {
  const b = k.m, y = k.model.base, c = e.len / 2, hw = 1.45, dep = 0.8, ch = 0.6, lo = y + 0.95, hi = y + 4.05;
  const ring = (g: number): [number, number][] => [[c - hw - g, 0], [c - hw + ch - g * 0.4, dep + g], [c + hw - ch + g * 0.4, dep + g], [c + hw + g, 0]];
  const P = (q: [number, number], h: number) => at(e, q[0], h, q[1]);
  const R = ring(0), brick = k.detail.style.plinth;
  const sides = [0, 1, 2].map((i) => edgeAB(pt2(e, ...R[i]), pt2(e, ...R[i + 1])));
  if (k.col) { for (const f of sides) quad(k, f, 0, f.len, y - 0.5, hi, 0); return; }
  for (const f of sides) {
    b.paint(brick); quad(k, f, 0, f.len, y - 0.6, lo, 0);
    b.paint(WHITE); quad(k, f, 0, f.len, lo, hi, 0);
    const m = f.len > 1.2 ? 0.22 : 0.16;
    sash(k, f, m, f.len - m, lo + 0.65, hi - 0.4, 0.02);
    if (!k.lod) {
      b.paint(GREY); quad(k, f, m, f.len - m, lo + 0.25, lo + 0.5, 0.015);
      b.paint(WHITE); quad(k, f, m + 0.06, f.len - m - 0.06, lo + 0.3, lo + 0.45, 0.025);
      b.relief(f, m - 0.05, f.len - m + 0.05, lo + 0.57, lo + 0.65, 0.08, true);
    }
  }
  cellar(k, sides[1], sides[1].len / 2, -0.06);
  const T = ring(0.14), U = ring(0.2), I = ring(-0.35);
  for (let i = 0; i < 3; i++) {
    const f = sides[i];
    b.paint(WHITE);
    if (k.lod < 2) {
      b.faceTo([P(T[i], hi - 0.22), P(T[i + 1], hi - 0.22), P(T[i + 1], hi), P(T[i], hi)], f.nx, 0, f.nz);
      b.faceTo([P(R[i], hi - 0.22), P(R[i + 1], hi - 0.22), P(T[i + 1], hi - 0.22), P(T[i], hi - 0.22)], 0, -1, 0);
    }
    if (!k.lod) b.faceTo([P(U[i], hi - 0.08), P(U[i + 1], hi - 0.08), P(U[i + 1], hi + 0.02), P(U[i], hi + 0.02)], f.nx, 0, f.nz);
    b.paint(k.detail.style.roof).faceTo([P(U[i], hi), P(U[i + 1], hi), P(I[i + 1], hi + 0.28), P(I[i], hi + 0.28)], f.nx, 2, f.nz);
  }
  b.faceTo(I.map((q) => P(q, hi + 0.28)), 0, 1, 0);
}

function rail(k: K, e: Edge, s0: number, s1: number, y: number, o: number) {
  if (k.lod === 2) return;
  const b = k.m.paint(WHITE);
  b.ebox(e, s0, s1, y + 0.82, y + 0.9, o - 0.05, o + 0.05);
  b.ebox(e, s0, s1, y + 0.1, y + 0.16, o - 0.03, o + 0.03);
  const n = Math.round((s1 - s0) / (k.lod ? 0.4 : 0.14));
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; poly(k, e, [[s - 0.025, y + 0.16], [s + 0.025, y + 0.16], [s + 0.025, y + 0.82], [s - 0.025, y + 0.82]], o, true); }
}

function frieze(k: K, f: Edge, s0: number, s1: number, top: number, o: number) {
  const b = k.m.paint(WHITE), lo = top - 0.6;
  if (k.lod) strip(k, f, [s0, lo], [s1, lo], 0.07, o, true); else b.ebox(f, s0, s1, lo - 0.04, lo + 0.04, o - 0.04, o + 0.04);
  if (!k.lod) for (let i = 1; i < 5; i++) { const s = s0 + ((s1 - s0) * i) / 5; b.ebox(f, s - 0.03, s + 0.03, lo, top - 0.2, o - 0.03, o + 0.03, 3); }
  for (const [s, d] of [[s0, 1], [s1, -1]]) {
    const R = 0.55, m = k.lod ? 2 : 5, y = lo - 0.04;
    const p = (j: number): Q => { const a = (j / m) * Math.PI / 2; return [s + d * (R - R * Math.cos(a)), y - R + R * Math.sin(a)]; };
    for (let i = 0; i < m; i++) poly(k, f, [[s, y], p(i), p(i + 1)], o, true);
    if (!k.lod) {
      b.paint(GREY);
      const cs = s + d * 0.14, cy = y - 0.14;
      poly(k, f, [[cs - 0.06, cy], [cs, cy - 0.06], [cs + 0.06, cy], [cs, cy + 0.06]], o + 0.01);
      b.faceTo([at(f, cs - 0.06, cy, o - 0.01), at(f, cs, cy - 0.06, o - 0.01), at(f, cs + 0.06, cy, o - 0.01), at(f, cs, cy + 0.06, o - 0.01)], -f.nx, 0, -f.nz);
      b.paint(WHITE);
    }
  }
}

function porch(k: K) {
  const d = k.doors[0];
  if (!d) return;
  const b = k.m, e = F, y = d.ground + d.rise, g = d.ground, base = k.model.base, lod = k.lod;
  const st = k.detail.style, top = base + 3.95, c = FW / 2, rise = 1.05, ov = 0.35, kk = rise / c, front = PD + 0.4, back = -3.2;
  const po = PD - 0.15, posts = [0.3, FW - 0.15];
  const [fx, fz] = pt2(e, c, PD + RUN), foot = k.groundY(fx, fz);
  if (k.col) {
    b.ebox(e, 0, FW, g - 0.5, y, 0, PD, 1);
    b.faceTo([at(e, SA, y, PD), at(e, SB, y, PD), at(e, SB, foot, PD + RUN), at(e, SA, foot, PD + RUN)], e.nx, 1, e.nz);
    b.ebox(e, FW - 0.2, FW - 0.1, y, y + 0.9, 0, PD, 1);
    b.ebox(e, 0, SA, y, y + 0.9, po - 0.05, po + 0.05, 1); b.ebox(e, SB, FW, y, y + 0.9, po - 0.05, po + 0.05, 1);
    return;
  }
  const side = edgeAB(pt2(e, FW, PD), pt2(e, FW, 0));
  b.paint(WHITE).ebox(e, 0, FW, g - 0.6, y - 0.04, 0, PD, 3);
  if (lod < 2) {
    b.paint(DECK).ebox(e, 0, FW + 0.03, y - 0.1, y + 0.01, 0, PD + 0.03, 1);
    for (const [f, a, z] of [[side, 0.2, PD - 0.2], [e, 0.1, SA - 0.05], [e, SB + 0.05, FW - 0.15]] as [Edge, number, number][]) {
      const o = f === e ? PD + 0.01 : 0.01, l0 = g + 0.08, l1 = y - 0.28;
      b.paint(LATTICE); quad(k, f, a, z, l0, l1, o);
      if (lod || z - a < 0.5) continue;
      b.paint(WHITE);
      const h = l1 - l0;
      for (let s = a; s + h <= z + 0.01; s += 0.2) { strip(k, f, [s, l0], [s + h, l1], 0.035, o + 0.01); strip(k, f, [s, l1], [s + h, l0], 0.035, o + 0.012); }
    }
  }
  const n = 5, tr = RUN / (n - 1 + 1);
  if (lod) {
    b.paint(DECK).faceTo([at(e, SA, y, PD), at(e, SB, y, PD), at(e, SB, foot + 0.05, PD + RUN), at(e, SA, foot + 0.05, PD + RUN)], e.nx, 1, e.nz);
  } else for (let i = 1; i < n; i++) {
    const t = y - ((y - foot) * i) / n, o0 = PD + (i - 1) * tr;
    b.paint(WHITE).ebox(e, SA, SB, foot - 0.4, t - 0.05, o0, o0 + tr, 3);
    b.paint(DECK).ebox(e, SA - 0.02, SB + 0.02, t - 0.05, t, o0, o0 + tr + 0.03, 1);
  }
  b.paint(WALK);
  const W = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.07, z]; };
  const segs = lod ? [PD + 1, 1363.6 - 1353.2] : [PD + 1, 5, 6.5, 8, 9.5, 1363.6 - 1353.2];
  for (let i = 0; i < segs.length - 1; i++) b.faceTo([W(SA, segs[i]), W(SB, segs[i]), W(SB, segs[i + 1]), W(SA, segs[i + 1])], 0, 1, 0);

  for (const s of posts) {
    b.paint(WHITE).ebox(e, s - 0.1, s + 0.1, y, top, po - 0.1, po + 0.1, 3);
    if (lod) continue;
    b.ebox(e, s - 0.14, s + 0.14, y, y + 0.3, po - 0.14, po + 0.14, 1);
    b.ebox(e, s - 0.15, s + 0.15, top - 0.3, top - 0.2, po - 0.15, po + 0.15);
    b.paint(GREY).ebox(e, s - 0.125, s + 0.125, top - 1.3, top - 1.15, po - 0.125, po + 0.125);
  }
  const lo = top - ov * kk + 0.05, hi = top + rise + 0.05;
  const R = (s: number, h: number, o: number) => at(e, s, h, o);
  for (const q of [-1, 1]) {
    const s = c + q * (c + ov), face = (dy: number) => [R(s, lo + dy, front), R(c, hi + dy, front), R(c, hi + dy, back), R(s, lo + dy, back)];
    b.paint(st.roof).faceTo(face(0), e.tx * q, 1, e.tz * q);
    if (lod === 2) continue;
    b.paint(SOFT).faceTo(face(-0.1), -e.tx * q, -1, -e.tz * q);
    b.paint(WHITE);
    poly(k, e, [[s, lo + 0.02], [c, hi + 0.02], [c, hi - 0.2], [s, lo - 0.2]], front + 0.01, true);
    if (q > 0) b.faceTo([R(s, lo, front), R(s, lo, back), R(s, lo - 0.18, back), R(s, lo - 0.18, front)], e.tx, 0, e.tz);
  }
  b.paint(st.wall); poly(k, e, [[0, top - 0.02], [FW, top - 0.02], [c, hi - 0.05]], 0.005);
  if (lod === 2) return;
  b.paint(WHITE);
  b.ebox(e, posts[0], posts[1], top - 0.22, top, po - 0.09, po + 0.09);
  b.ebox(e, posts[1] - 0.09, posts[1] + 0.09, top - 0.22, top, 0, po);
  b.ebox(e, posts[0] - 0.09, posts[0] + 0.09, top - 0.22, top, 0, po);
  slab(k, e, 0, FW, top, 0, po, -1);

  const rs = edgeAB(pt2(e, posts[1], po), pt2(e, posts[1], 0));
  rail(k, rs, 0.1, po, y, 0);
  b.paint(WHITE);
  for (const s of [SA, SB]) {
    const o1 = PD + RUN - 0.15, t0 = at(e, s, y + 0.86, po), t1 = at(e, s, foot + 1.05, o1);
    b.beam(t0, t1, 0.08);
    b.ebox(e, s - 0.07, s + 0.07, foot - 0.3, foot + 1.15, o1 - 0.07, o1 + 0.07, 1);
    b.ebox(e, s - 0.06, s + 0.06, y, y + 0.95, po - 0.06, po + 0.06, 1);
    if (!lod) for (let i = 1; i < 9; i++) {
      const u = i / 9, o = po + (o1 - po) * u, h = y + 0.86 + (foot + 1.05 - y - 0.86) * u;
      both(k, [at(e, s, h - 0.85, o - 0.025), at(e, s, h - 0.85, o + 0.025), at(e, s, h, o + 0.025), at(e, s, h, o - 0.025)], e.tx, 0, e.tz);
    }
  }
  const tr0 = front - 0.08, ry = (s: number) => hi - Math.abs(s - c) * kk - 0.12, tie = top + 0.42, hw = 0.55;
  const bar = (a: Q, z: Q, w: number) => { if (lod) strip(k, e, a, z, w, tr0, true); else b.beam(at(e, a[0], a[1], tr0), at(e, z[0], z[1], tr0), w); };
  bar([c - hw, tie], [c + hw, tie], 0.09);
  bar([c, hi - 0.1], [c, tie - 0.22], 0.09);
  for (const q of [-1, 1]) {
    const s = c + q * hw;
    bar([s, ry(s)], [s, top - 0.25], 0.09);
    bar([s, top - 0.05], [c + q * (c + 0.1), top - 0.05], 0.09);
    if (!lod) {
      bar([s, top], [c + q * 0.95, ry(c + q * 0.95)], 0.06);
      b.paint(GREY); poly(k, e, [[s + q * 0.12, top + 0.04], [s + q * 0.4, top + 0.04], [s + q * 0.12, top + 0.26]], tr0 - 0.03, true); b.paint(WHITE);
    }
  }
  frieze(k, e, posts[0] + 0.1, posts[1] - 0.1, top, po);
  frieze(k, rs, 0.1, po, top, 0);
  const hy = y + d.h + 0.12, a = d.s - d.w / 2, z = d.s + d.w / 2;
  b.paint(WHITE);
  piece(k, e, a - 0.14, a, y, hy, 0.2); piece(k, e, z, z + 0.14, y, hy, 0.2);
  piece(k, e, a - 0.14, z + 0.14, hy - 0.12, top, 0.1);
  b.paint(GLASS);
  for (let i = 0; i < 3; i++) { const w = (z - a) / 3; quad(k, e, a + i * w + 0.04, a + (i + 1) * w - 0.04, hy + 0.02, Math.max(hy + 0.2, top - 0.3), lod ? 0.08 : 0.12); }
}

function draw(k: K) {
  const y = k.model.base, part = k.mass.part;
  if (part === 0) bay(k, W0);
  if (part === 1) bay(k, S1);
  if (part === 4) porch(k);
  if (k.col) return;
  for (const q of D.windows(k, D.outerWalls(k))) {
    hood(k, q.wall.e, q.s0, q.s1, q.y0, q.y1, part < 2);
    cellar(k, q.wall.e, q.s);
  }
  switch (part) {
    case 0:
      gableWin(k, W0, y + 4.5); diamond(k, W0, W0.len / 2, y + 7.5, 0.38); purlins(k, W0, 3.6);
      corner(k, W0, 0); corner(k, W0, W0.len); corner(k, N0, N0.len); corner(k, S0, 0);
      diamond(k, N0, 1.3, y + 4.2, 0.38);
      break;
    case 1:
      for (const e of [S1, N1]) {
        gableWin(k, e, y + 4.5); diamond(k, e, e.len / 2, y + 7.5, 0.38); purlins(k, e, 3.7);
        corner(k, e, 0); corner(k, e, e.len);
      }
      diamond(k, W1, 2.25, y + 4.6, 0.38); corner(k, W1, W1.len);
      diamond(k, E1, 1.0, y + 4.7, 0.34); corner(k, E1, 0);
      if (!k.lod) {
        k.m.paint(WHITE); piece(k, N1, 4.0, 4.6, y + 2.3, y + 2.95, 0.06);
        k.m.paint(GLASS); quad(k, N1, 4.1, 4.5, y + 2.4, y + 2.85, 0.08);
      }
      cellar(k, N1, 1.4);
      break;
    case 2:
      gableWin(k, E2, y + 4.4, 1.3, 0.7); purlins(k, E2, 2.9, 0.5);
      diamond(k, N2, 4.3, y + 3.7, 0.34);
      corner(k, N2, 0); corner(k, E2, E2.len); corner(k, E2, 0);
      break;
    case 3:
      if (!k.lod) { k.m.paint(WHITE); for (const s of [0.1, 1.7, 3.3, 4.9]) k.m.relief(S3, s - 0.1, s + 0.1, y + 0.9, k.mass.y1, 0.08); k.m.relief(S3, 0, S3.len, k.mass.y1 - 0.25, k.mass.y1, 0.1); }
      break;
    case 4:
      if (!k.lod) { k.m.paint({ s: WHITE.s, c: shade(WHITE.c, 0.97) }).relief(S4, 0, S4.len, k.mass.y1 - 0.2, k.mass.y1, 0.05); corner(k, S4, 0); }
      break;
  }
}

export default { id: 'osm:way/402079666', keepCorrections: true, arrange, draw, collide: draw } satisfies Site;
