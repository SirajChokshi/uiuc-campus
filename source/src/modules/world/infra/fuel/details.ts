
import { capOf } from '../kit.ts';
import type { Kit } from '../kit.ts';
import type { Pens } from './pens.ts';
import { SIZE } from '../../fuel/look.ts';
import type { Fixture, Look } from '../../fuel/look.ts';
import type { SignAd } from '../../storefronts/fuel-island-data.ts';
import { adPanel } from '../../storefronts/fuel-island-models.ts';

type V = number[];
type P2 = number[];

const WHITE = 0xeeede8, PAPER = 0xf4f1e8, BLACK = 0x1b1c1e, RUBBER = 0x26272a, CHAR = 0x3a3d41;
const GREY = 0x8d9196, ALU = 0xc4c8cc, CHROME = 0xdfe2e5, BRASS = 0xc9a24a, RED = 0xc8261e, GREEN = 0x2f9e4a;
const AMBER = 0xffb020, ICE_BLUE = 0x1d5fae, ICE_PALE = 0x9cc8ec, ICE_MID = 0x4f93d6;
const LPG_BLUE = 0x1f4f9a, FLUID = 0x2a62b8, SPONGE = 0xd9a531;

const LIFT = 0.005;
const TAU = Math.PI * 2;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const W = (k: Kit, p: V): V => k.P(p[0], p[1], p[2]);
const D = (k: Kit, n: V): V => [n[0] * k.cs + n[2] * k.sn, n[1], -n[0] * k.sn + n[2] * k.cs];

const ch = (c: number, s: number) => (c >> s) & 255;
const blend = (a: number, b: number, t: number) => [16, 8, 0].reduce((o, s) => o | (Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s), 0);
const luma = (c: number) => (0.3 * ch(c, 16) + 0.59 * ch(c, 8) + 0.11 * ch(c, 0)) / 255;
const inkOn = (c: number) => (luma(c) > 0.62 ? BLACK : WHITE);

function paint(k: Kit, layer: string, c: number, b = 1, wear = 0.1): Kit {
  const lit = layer === 'lamp' || layer === 'beacon';
  return k.paint(layer, c, b, lit ? (wear === 1 ? 1 : 0) : layer === 'glass' ? 0 : Math.min(wear, 0.28));
}

function quad(k: Kit, a: V, b: V, c: V, d: V, n: V) {
  const m = D(k, n);
  k.faceTo(W(k, a), W(k, b), W(k, c), W(k, d), m[0], m[1], m[2]);
}

function vert(k: Kit, p: V, n: V, u: number, v: number) {
  const q = W(k, p), m = D(k, n);
  return k.v(q[0], q[1], q[2], m[0], m[1], m[2], u, v);
}
function join(k: Kit, a: number, b: number, c: number, d: number) {
  const P = k.pos, N = k.nor;
  const ux = P[c * 3] - P[a * 3], uy = P[c * 3 + 1] - P[a * 3 + 1], uz = P[c * 3 + 2] - P[a * 3 + 2];
  const vx = P[d * 3] - P[b * 3], vy = P[d * 3 + 1] - P[b * 3 + 1], vz = P[d * 3 + 2] - P[b * 3 + 2];
  const s = (uy * vz - uz * vy) * (N[a * 3] + N[c * 3]) + (uz * vx - ux * vz) * (N[a * 3 + 1] + N[c * 3 + 1]) + (ux * vy - uy * vx) * (N[a * 3 + 2] + N[c * 3 + 2]);
  const same = (i: number, j: number) => P[i * 3] === P[j * 3] && P[i * 3 + 1] === P[j * 3 + 1] && P[i * 3 + 2] === P[j * 3 + 2];
  const t1 = !same(a, b) && !same(b, c) && !same(a, c), t2 = !same(a, c) && !same(c, d) && !same(a, d);
  if (s >= 0) { if (t1) k.idx.push(a, b, c); if (t2) k.idx.push(a, c, d); }
  else { if (t1) k.idx.push(a, c, b); if (t2) k.idx.push(a, d, c); }
}

function box(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0, bottom = false) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = Math.abs(x1 - x0), h = y1 - y0, d = Math.abs(z1 - z0);
  if (r > 0) k.bevel(x, y0, z, w, h, d, r, bottom);
  else k.block(k.P(x, y0 + h / 2, z), [k.cs, 0, -k.sn], [0, 1, 0], [k.sn, 0, k.cs], w / 2, h / 2, d / 2, 0, bottom);
}
function obox(k: Kit, c: V, X: V, Y: V, hx: number, hy: number, hz: number, r = 0) {
  const x = norm(X), y = norm(Y), z = cross(x, y);
  k.block(W(k, c), D(k, x), D(k, y), D(k, z), hx, hy, hz, r, true);
}
function rod(k: Kit, a: V, b: V, r: number, seg = 6, r1 = r) { k.tube(W(k, a), W(k, b), r, seg, r1); }
function pipe(k: Kit, path: V[], r: number, seg = 6, caps = false) { k.pipe(path.map((p) => W(k, p)), r, seg, caps); }

function curve(pts: V[], per: number): V[] {
  const out: V[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t2 + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function profileNormals(pr: P2[]): [number[], number[], number][] {
  const E = pr.slice(1).map((q, i) => { const dx = q[0] - pr[i][0], dy = q[1] - pr[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l, l]; });
  const sm = (a: number[], b?: number[]) => {
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.62) return a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l];
  };
  return E.map((e, i) => [sm(e, E[i - 1]), sm(e, E[i + 1]), e[2]]);
}

function turn(k: Kit, c: V, axis: V, outline: number[][], seg = 12, tint?: number, a0 = 0) {
  const A = norm(axis), X = norm(cross(Math.abs(A[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], A)), Y = cross(A, X);
  let run = 0;
  profileNormals(outline).forEach(([n0, n1, l], i) => {
    const i0 = k.n;
    for (let s = 0; s <= seg; s++) {
      const an = a0 + (s / seg) * TAU, R = add(X.map((e) => e * Math.cos(an)), Y, Math.sin(an));
      for (const j of [0, 1]) {
        const o = outline[i + j], n = j ? n1 : n0;
        if (tint !== undefined) k.shade(tint, o[2] ?? 1);
        vert(k, add(add(c, A, o[1]), R, o[0]), add(R.map((e) => e * n[0]), A, n[1]), an * 0.15, run + j * l);
      }
    }
    for (let s = 0; s < seg; s++) { const a = i0 + s * 2; join(k, a, a + 2, a + 3, a + 1); }
    run += l;
  });
  if (tint !== undefined) k.shade(tint, 1);
}
const lathe = (k: Kit, x: number, y: number, z: number, outline: number[][], seg = 16, tint?: number) => turn(k, [x, y, z], [0, 1, 0], outline, seg, tint);

function shell(k: Kit, x: number, z: number, hx: number, hz: number, r: number, rings: number[][], seg = 3, cap = 1, tint?: number) {
  const lim = Math.min(hx, hz) * 0.98;
  const ring = (inset: number) => {
    const ax = hx - inset, az = hz - inset, rr = clamp(r - Math.max(0, inset) * 0.6, 0.004, Math.min(ax, az, lim));
    const out: number[][] = [];
    for (let q = 0; q < 4; q++) for (let s = 0; s <= seg; s++) {
      const an = ((q + s / seg) / 4) * TAU, ca = Math.cos(an), sa = Math.sin(an);
      out.push([x + (q === 0 || q === 3 ? 1 : -1) * (ax - rr) + ca * rr, z + (q < 2 ? 1 : -1) * (az - rr) + sa * rr, ca, sa]);
    }
    return out;
  };
  const R = rings.map((g) => ring(g[1])), m = R[0].length;
  const U = [0];
  for (let i = 1; i <= m; i++) U.push(U[i - 1] + Math.hypot(R[0][i % m][0] - R[0][i - 1][0], R[0][i % m][1] - R[0][i - 1][1]));
  let run = 0;
  profileNormals(rings.map((g) => [-g[1], g[0]])).forEach(([n0, n1, l], i) => {
    const i0 = k.n;
    for (let s = 0; s <= m; s++) for (const j of [0, 1]) {
      const p = R[i + j][s % m], n = j ? n1 : n0, g = rings[i + j];
      if (tint !== undefined) k.shade(tint, g[2] ?? 1);
      vert(k, [p[0], g[0], p[1]], [p[2] * n[0], n[1], p[3] * n[0]], U[s], run + j * l);
    }
    for (let s = 0; s < m; s++) { const a = i0 + s * 2; join(k, a, a + 2, a + 3, a + 1); }
    run += l;
  });
  const lid = (i: number, up: number) => {
    const g = rings[i];
    if (tint !== undefined) k.shade(tint, g[2] ?? 1);
    const c = vert(k, [x, g[0], z], [0, up, 0], x, z);
    for (const p of R[i]) vert(k, [p[0], g[0], p[1]], [0, up, 0], p[0], p[1]);
    for (let s = 0; s < m; s++) {
      const a = c + 1 + s, b = c + 1 + ((s + 1) % m);
      if (up > 0) k.idx.push(c, b, a); else k.idx.push(c, a, b);
    }
  };
  if (cap & 1) lid(rings.length - 1, 1);
  if (cap & 2) lid(0, -1);
  if (tint !== undefined) k.shade(tint, 1);
}

 
interface Face { c: V; U: V; V: V; N: V }
const face = (c: V, N: V, up: V = [0, 1, 0]): Face => { const n = norm(N), U = norm(cross(up, n)); return { c, U, V: cross(n, U), N: n }; };
const front = (z: number, x = 0, y = 0) => face([x, y, z], [0, 0, 1]);
const back = (z: number, x = 0, y = 0) => face([x, y, z], [0, 0, -1]);
const side = (x: number, s: number, z = 0, y = 0) => face([x, y, z], [s, 0, 0]);
const at = (f: Face, u: number, v: number, o = 0): V => [0, 1, 2].map((i) => f.c[i] + f.U[i] * u + f.V[i] * v + f.N[i] * o);
const moved = (f: Face, u: number, v: number, o = 0): Face => ({ ...f, c: at(f, u, v, o) });

function rect(k: Kit, f: Face, u0: number, v0: number, u1: number, v1: number, o = LIFT) {
  const a = vert(k, at(f, u0, v0, o), f.N, u0, v0);
  vert(k, at(f, u1, v0, o), f.N, u1, v0); vert(k, at(f, u1, v1, o), f.N, u1, v1); vert(k, at(f, u0, v1, o), f.N, u0, v1);
  k.idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
}
function shape(k: Kit, f: Face, pts: P2[], o = LIFT) {
  const i0 = k.n;
  for (const [u, v] of pts) vert(k, at(f, u, v, o), f.N, u, v);
  for (const [a, b, c] of capOf(pts)) k.idx.push(i0 + a, i0 + b, i0 + c);
}
function disc(k: Kit, f: Face, u: number, v: number, r: number, seg = 16, o = LIFT) {
  const i0 = k.n;
  vert(k, at(f, u, v, o), f.N, u, v);
  for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, x = u + Math.cos(a) * r, y = v + Math.sin(a) * r; vert(k, at(f, x, y, o), f.N, x, y); }
  for (let i = 0; i < seg; i++) k.idx.push(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % seg));
}
function annulus(k: Kit, f: Face, u: number, v: number, r0: number, r1: number, seg = 16, o = LIFT, a0 = 0, a1 = TAU) {
  const i0 = k.n;
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg, ca = Math.cos(a), sa = Math.sin(a);
    vert(k, at(f, u + ca * r0, v + sa * r0, o), f.N, ca * r0, sa * r0);
    vert(k, at(f, u + ca * r1, v + sa * r1, o), f.N, ca * r1, sa * r1);
  }
  for (let i = 0; i < seg; i++) { const a = i0 + i * 2; k.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
}
function rrect(u0: number, v0: number, u1: number, v1: number, r: number, seg = 2): P2[] {
  if (r <= 0 || seg <= 0) return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const out: P2[] = [];
  [[u1 - r, v0 + r], [u1 - r, v1 - r], [u0 + r, v1 - r], [u0 + r, v0 + r]].forEach(([x, y], q) => {
    for (let i = 0; i <= seg; i++) { const a = ((q - 1 + i / seg) / 4) * TAU; out.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  });
  return out;
}
const area = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

function walls(k: Kit, f: Face, pts: P2[], o0: number, o1: number, inward = false, top: P2[] = pts) {
  const s = (area(pts) > 0 ? 1 : -1) * (inward ? -1 : 1);
  pts.forEach((a, i) => {
    const j = (i + 1) % pts.length, b = pts[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l < 1e-6) return;
    const n = add(add(f.N.map((e) => e * (top === pts ? 0 : 0.8)), f.U, (s * dy) / l), f.V, (-s * dx) / l);
    quad(k, at(f, a[0], a[1], o0), at(f, b[0], b[1], o0), at(f, top[j][0], top[j][1], o1), at(f, top[i][0], top[i][1], o1), n);
  });
}
function band(k: Kit, f: Face, outer: P2[], inner: P2[], o: number, o1 = o) {
  outer.forEach((a, i) => {
    const j = (i + 1) % outer.length;
    quad(k, at(f, a[0], a[1], o), at(f, outer[j][0], outer[j][1], o), at(f, inner[j][0], inner[j][1], o1), at(f, inner[i][0], inner[i][1], o1), f.N);
  });
}
function slab(k: Kit, f: Face, u0: number, v0: number, u1: number, v1: number, d: number, bev = 0, r = 0, o = 0, seg = 2) {
  const A = rrect(u0, v0, u1, v1, r, seg);
  if (bev > 0) {
    const B = rrect(u0 + bev, v0 + bev, u1 - bev, v1 - bev, r > 0 ? Math.max(r - bev, r * 0.4) : 0, seg);
    walls(k, f, A, o, o + d - bev);
    walls(k, f, A, o + d - bev, o + d, false, B);
    shape(k, f, B, o + d);
  } else { walls(k, f, A, o, o + d); shape(k, f, A, o + d); }
}
function bezel(k: Kit, f: Face, u0: number, v0: number, u1: number, v1: number, t: number, d: number, r = 0, o = 0, seg = 2) {
  const A = rrect(u0 - t, v0 - t, u1 + t, v1 + t, r > 0 ? r + t : 0, seg), B = rrect(u0, v0, u1, v1, r, seg);
  walls(k, f, A, o, o + d);
  band(k, f, A, B, o + d);
  walls(k, f, B, o, o + d, true);
}
function knob(k: Kit, f: Face, u: number, v: number, r: number, d: number, seg = 10, o = 0) {
  turn(k, at(f, u, v, o), f.N, [[r, 0], [r, d * 0.7], [r * 0.8, d], [0, d]], seg);
}
function vent(base: Kit, f: Face, u0: number, v0: number, u1: number, v1: number, n: number, layer: string, c: number, k: Kit | undefined = base) {
  paint(base, 'matte', BLACK, 1, 0);
  rect(base, f, u0, v0, u1, v1);
  if (!k) return;
  paint(k, layer, c, 0.9);
  const h = (v1 - v0) / n;
  for (let i = 0; i < n; i++) {
    const v = v0 + i * h;
    quad(k, at(f, u0, v + h * 0.15, 0.016), at(f, u1, v + h * 0.15, 0.016), at(f, u1, v + h, 0.006), at(f, u0, v + h, 0.006), add(f.N, f.V, 0.5));
  }
}

function stroke(k: Kit, f: Face, pts: P2[], t: number, o: number) {
  const m = pts.length;
  const dir = (i: number) => { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const edge = pts.map((p, i) => {
    const d0 = dir(Math.max(0, i - 1)), d1 = dir(Math.min(m - 2, i));
    let nx = -(d0[1] + d1[1]), ny = d0[0] + d1[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const s = (t / 2) / Math.max(0.6, -nx * d1[1] + ny * d1[0]);
    return [at(f, p[0] - nx * s, p[1] - ny * s, o), at(f, p[0] + nx * s, p[1] + ny * s, o)];
  });
  for (let i = 0; i < m - 1; i++) quad(k, edge[i][0], edge[i + 1][0], edge[i + 1][1], edge[i][1], f.N);
}

 
interface Nib {
  t: number; w: number;
  r(x0: number, y0: number, x1: number, y1: number): void;
  q(...xy: number[]): void;
  s(x0: number, y0: number, x1: number, y1: number, wd?: number): void;
  a(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): void;
}
const bowl = (n: Nib, y0: number, y1: number, w = n.w) => {
  const ry = (y1 - y0) / 2, rx = Math.min(w - n.t, ry * 1.15), cx = w - rx;
  n.r(n.t, y1 - n.t * 0.9, cx, y1); n.r(n.t, y0, cx, y0 + n.t * 0.9); n.a(cx, y0 + ry, rx, ry, -90, 90);
};
const stem = (n: Nib, x = 0) => n.r(x, 0, x + n.t, 1);
const GLYPHS: Record<string, [number, (n: Nib) => void]> = {
  A: [0.86, (n) => { const d = n.t * 1.08, m = n.w / 2 - d / 2; n.s(0, 0, m - 0.02, 1, d); n.s(n.w - d, 0, m + 0.02, 1, d); n.r(m - 0.02, 0.8, m + d + 0.02, 1); n.r(0.2, 0.2, n.w - 0.2, 0.2 + n.t * 0.85); }],
  B: [0.74, (n) => { stem(n); bowl(n, 0.42, 1, n.w - 0.05); bowl(n, 0, 0.6); }],
  C: [0.8, (n) => n.a(n.w * 0.56, 0.5, n.w * 0.56, 0.5, 38, 322)],
  D: [0.8, (n) => { stem(n); bowl(n, 0, 1); }],
  E: [0.64, (n) => { const b = n.t * 0.9; n.q(0, 0, n.w, 0, n.w, b, n.t, b, n.t, 0.5 - b / 2, n.w - 0.06, 0.5 - b / 2, n.w - 0.06, 0.5 + b / 2, n.t, 0.5 + b / 2, n.t, 1 - b, n.w, 1 - b, n.w, 1, 0, 1); }],
  F: [0.62, (n) => { const b = n.t * 0.9; n.q(0, 0, n.t, 0, n.t, 0.48 - b / 2, n.w - 0.06, 0.48 - b / 2, n.w - 0.06, 0.48 + b / 2, n.t, 0.48 + b / 2, n.t, 1 - b, n.w, 1 - b, n.w, 1, 0, 1); }],
  G: [0.86, (n) => { n.a(n.w / 2, 0.5, n.w / 2, 0.5, 40, 360); n.r(n.w / 2 + 0.02, 0.38, n.w, 0.38 + n.t * 0.85); n.r(n.w - n.t, 0.38, n.w, 0.5); }],
  H: [0.78, (n) => { stem(n); stem(n, n.w - n.t); n.r(n.t, 0.5 - n.t * 0.45, n.w - n.t, 0.5 + n.t * 0.45); }],
  I: [0, (n) => stem(n)],
  J: [0.6, (n) => { n.r(n.w - n.t, 0.32, n.w, 1); n.a(n.w / 2, 0.32, n.w / 2, 0.32, 180, 360); }],
  K: [0.8, (n) => { const d = n.t * 1.2; stem(n); n.q(n.w - d, 1, n.t - 0.02, 0.55, n.t - 0.02, 0.3, n.w - d - 0.02, 0, n.w + 0.02, 0, n.t + d * 0.75, 0.56, n.w, 1); }],
  L: [0.6, (n) => n.q(0, 0, n.w, 0, n.w, n.t * 0.9, n.t, n.t * 0.9, n.t, 1, 0, 1)],
  M: [1.0, (n) => { const d = n.t * 0.95, m = n.w / 2 - d / 2; stem(n); stem(n, n.w - n.t); n.s(m, 0.1, 0.02, 1, d); n.s(m, 0.1, n.w - d - 0.02, 1, d); }],
  N: [0.82, (n) => { stem(n); stem(n, n.w - n.t); n.s(n.w - n.t * 1.15, 0, 0, 1, n.t * 1.15); }],
  O: [0.92, (n) => n.a(n.w / 2, 0.5, n.w / 2, 0.5, 0, 360)],
  P: [0.72, (n) => { stem(n); bowl(n, 0.36, 1); }],
  Q: [0.92, (n) => { n.a(n.w / 2, 0.5, n.w / 2, 0.5, 0, 360); n.s(n.w - n.t * 1.2, -0.04, n.w * 0.5, 0.3, n.t * 1.2); }],
  R: [0.76, (n) => { stem(n); bowl(n, 0.38, 1, n.w - 0.04); n.s(n.w - n.t * 1.15, 0, n.w * 0.36, 0.45, n.t * 1.15); }],
  S: [0.72, (n) => { const rx = n.w / 2, ry = 0.25 + n.t * 0.22; n.a(rx, 1 - ry, rx - 0.02, ry, 20, 270); n.a(rx, ry, rx, ry, -160, 90); }],
  T: [0.7, (n) => { const b = 1 - n.t * 0.9, m = n.w / 2; n.q(m - n.t / 2, 0, m + n.t / 2, 0, m + n.t / 2, b, n.w, b, n.w, 1, 0, 1, 0, b, m - n.t / 2, b); }],
  U: [0.78, (n) => { n.r(0, 0.38, n.t, 1); n.r(n.w - n.t, 0.38, n.w, 1); n.a(n.w / 2, 0.38, n.w / 2, 0.38, 180, 360); }],
  V: [0.84, (n) => { const d = n.t * 1.1, m = n.w / 2 - d / 2; n.s(m, 0, 0, 1, d); n.s(m, 0, n.w - d, 1, d); }],
  W: [1.2, (n) => { const d = n.t * 1.05, a = n.w * 0.27 - d / 2, b = n.w * 0.73 - d / 2, m = n.w / 2 - d / 2; n.s(a, 0, 0, 1, d); n.s(a, 0, m, 1, d); n.s(b, 0, m, 1, d); n.s(b, 0, n.w - d, 1, d); }],
  X: [0.82, (n) => { const d = n.t * 1.15; n.s(0, 0, n.w - d, 1, d); n.s(n.w - d, 0, 0, 1, d); }],
  Y: [0.82, (n) => { const m = n.w / 2 - n.t / 2; n.r(m, 0, m + n.t, 0.45); n.s(m, 0.42, 0, 1, n.t * 1.1); n.s(m - n.t * 0.1, 0.42, n.w - n.t * 1.1, 1, n.t * 1.1); }],
  Z: [0.7, (n) => { const b = n.t * 0.9; n.r(0, 0, n.w, b); n.r(0.03, 1 - b, n.w, 1); n.s(0, b, n.w - n.t * 1.3, 1 - b, n.t * 1.3); }],
  '0': [0.68, (n) => n.a(n.w / 2, 0.5, n.w / 2, 0.5, 0, 360)],
  '1': [0.45, (n) => { stem(n, n.w - n.t); n.q(0, 0.66, n.w - n.t, 0.78, n.w - n.t, 1, 0, 0.66 + n.t * 0.8); }],
  '2': [0.66, (n) => { n.a(n.w / 2, 0.7, n.w / 2, 0.3, -40, 180); n.s(0, n.t * 0.9, n.w - n.t * 1.4, 0.56, n.t * 1.25); n.r(0, 0, n.w, n.t * 0.9); }],
  '3': [0.66, (n) => { const ry = 0.25 + n.t * 0.22; n.a(n.w * 0.45, 1 - ry, n.w * 0.5, ry, -90, 150); n.a(n.w * 0.45, ry, n.w * 0.55, ry, -150, 90); n.r(n.w * 0.28, 0.5 - n.t * 0.45, n.w * 0.45, 0.5 + n.t * 0.45); }],
  '4': [0.72, (n) => { stem(n, n.w - n.t - 0.1); n.r(0, 0.22, n.w, 0.22 + n.t * 0.85); n.s(0, 0.22 + n.t * 0.85, n.w - n.t - 0.1, 1, n.t); }],
  '5': [0.66, (n) => { n.r(0.05, 1 - n.t * 0.9, n.w - 0.03, 1); n.r(0.05, 0.45, 0.05 + n.t, 1); n.a(n.w * 0.45, 0.33, n.w * 0.55, 0.33, -150, 130); }],
  '6': [0.68, (n) => { n.a(n.w / 2, 0.33, n.w / 2, 0.33, 0, 360); n.a(n.w * 0.55, 0.4, n.w * 0.55, 0.6, 60, 180); n.r(0, 0.33, n.t, 0.4); }],
  '7': [0.64, (n) => { n.r(0, 1 - n.t * 0.9, n.w, 1); n.s(n.w * 0.15, 0, n.w - n.t * 1.15, 1 - n.t * 0.9, n.t * 1.15); }],
  '8': [0.7, (n) => { const ry = 0.25 + n.t * 0.22; n.a(n.w / 2, 1 - ry, n.w / 2 - 0.04, ry, 0, 360); n.a(n.w / 2, ry, n.w / 2, ry, 0, 360); }],
  '9': [0.68, (n) => { n.a(n.w / 2, 0.67, n.w / 2, 0.33, 0, 360); n.a(n.w * 0.45, 0.6, n.w * 0.55, 0.6, 240, 360); n.r(n.w - n.t, 0.6, n.w, 0.67); }],
  '-': [0.4, (n) => n.r(0, 0.42, n.w, 0.42 + n.t * 0.8)],
  '.': [0, (n) => n.r(0, 0, n.t, n.t)],
  "'": [0, (n) => n.r(0, 0.62, n.t, 1)],
  '"': [0.52, (n) => { n.r(0, 0.62, n.t, 1); n.r(n.w - n.t, 0.62, n.w, 1); }],
};
const TRACK = 0.13;
const advance = (c: string, wt: number) => (GLYPHS[c] ? (GLYPHS[c][0] || wt) + TRACK : 0.32);

function textWidth(s: string, h: number, wt = 0.2) {
  let w = 0;
  for (const c of s.toUpperCase()) w += advance(c, wt);
  return Math.max(0, w - TRACK) * h;
}
function text(k: Kit, f: Face, s: string, u: number, v: number, h: number, maxW = 1e9, o = LIFT, wt = 0.2, res = 12) {
  h = Math.min(h, (h * maxW) / (textWidth(s, h, wt) || 1));
  let x = u - textWidth(s, h, wt) / 2;
  const y = v - h / 2;
  for (const c of s.toUpperCase()) {
    const g = GLYPHS[c];
    if (g) {
      const X = (a: number) => x + a * h, Y = (b: number) => y + b * h, t = wt;
      const q = (...xy: number[]) => { const pts: P2[] = []; for (let i = 0; i < xy.length; i += 2) pts.push([X(xy[i]), Y(xy[i + 1])]); shape(k, f, pts, o); };
      g[1]({
        t, w: g[0] || wt, q,
        r: (x0, y0, x1, y1) => rect(k, f, X(x0), Y(y0), X(x1), Y(y1), o),
        s: (x0, y0, x1, y1, wd = t) => q(x0, y0, x0 + wd, y0, x1 + wd, y1, x1, y1),
        a: (cx, cy, rx, ry, a0, a1) => {
          const n = Math.max(2, Math.ceil(((a1 - a0) / 360) * res)), i0 = k.n, ix = Math.max(0.02, rx - t), iy = Math.max(0.02, ry - t * 0.9);
          for (let i = 0; i <= n; i++) {
            const an = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180, ca = Math.cos(an), sa = Math.sin(an);
            vert(k, at(f, X(cx + ca * ix), Y(cy + sa * iy), o), f.N, ca, sa);
            vert(k, at(f, X(cx + ca * rx), Y(cy + sa * ry), o), f.N, ca, sa);
          }
          for (let i = 0; i < n; i++) { const a = i0 + i * 2; k.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
        },
      });
    }
    x += advance(c, wt) * h;
  }
}

const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g' };
const digit = (k: Kit, f: Face, c: string, u: number, v: number, w: number, h: number, o: number, fine: boolean) => digitSegs(k, f, SEG[c] ?? '', u, v, w, h, o, fine);
function digitSegs(k: Kit, f: Face, on: string, u: number, v: number, w: number, h: number, o: number, fine = true) {
  const t = w * (fine ? 0.2 : 0.22), e = t / 2, g = fine ? t * 0.12 : 0, sl = fine ? 0.08 : 0;
  const P = (x: number, y: number): P2 => [u + x + (y - h / 2) * sl, v + y];
  const L = e, R = w - e, B = e, M = h / 2, T = h - e;
  const S: Record<string, number[]> = { a: [L, T, R, T], b: [R, M, R, T], c: [R, B, R, M], d: [L, B, R, B], e: [L, B, L, M], f: [L, M, L, T], g: [L, M, R, M] };
  if (!fine) {
    S.R = [R, B, R, T]; S.L = [L, B, L, T];
    let m = on;
    if (m.includes('b') && m.includes('c')) m = m.replace('b', 'R').replace('c', '');
    if (m.includes('e') && m.includes('f')) m = m.replace('e', 'L').replace('f', '');
    for (const s of m) {
      const [x0, y0, x1, y1] = S[s], hz = y0 === y1, g2 = hz ? -e : e;
      rect(k, f, u + x0 - g2, v + y0 - e, u + x1 + g2, v + y1 + e, o);
    }
    return;
  }
  for (const s of on) {
    const [x0, y0, x1, y1] = S[s], hz = y0 === y1;
    const pts = hz
      ? [P(x0 + g, y0), P(x0 + g + e, y0 - e), P(x1 - g - e, y0 - e), P(x1 - g, y0), P(x1 - g - e, y0 + e), P(x0 + g + e, y0 + e)]
      : [P(x0, y0 + g), P(x0 + e, y0 + g + e), P(x0 + e, y1 - g - e), P(x0, y1 - g), P(x0 - e, y1 - g - e), P(x0 - e, y0 + g + e)];
    const i0 = k.n;
    for (const [a, b] of pts) vert(k, at(f, a, b, o), f.N, a, b);
    for (let i = 1; i < 5; i++) k.idx.push(i0, i0 + i, i0 + i + 1);
  }
}

function mark(k: Kit, f: Face, letter: string, u: number, v: number, r: number, discC: number, inkC: number, layer: string, o: number, seg: number, gap = LIFT) {
  paint(k, layer, discC, 1, 1);
  disc(k, f, u, v, r, seg, o);
  paint(k, layer, inkC, 1, 1);
  const L = letter.trim().charAt(0).toUpperCase();
  if (L === 'K') {
    const P = (x: number, y: number): P2 => [u + x * r, v + y * r];
    rect(k, f, u - 0.46 * r, v - 0.56 * r, u - 0.14 * r, v + 0.56 * r, o + gap);
    const rim = (x: number, y: number) => { const l = Math.hypot(x, y); return P((x / l) * 1.03, (y / l) * 1.03); };
    shape(k, f, [P(0.22, 0.56), P(-0.14, 0.1), rim(0.5, -0.88), rim(0.63, -0.79), rim(0.75, -0.68), P(0.21, 0.1), P(0.58, 0.56)], o + gap);
  } else text(k, f, L, u, v, r * 1.1, r * 1.2, o + gap, 0.24, seg > 16 ? 20 : 8);
}

function print(k: Kit, f: Face, u0: number, v: number, w: number, n: number, pitch: number, o: number) {
  for (let i = 0; i < n; i++) rect(k, f, u0, v - i * pitch, u0 + w * [1, 0.82, 0.93, 0.6, 0.88][i % 5], v - i * pitch + pitch * 0.45, o);
}

function bin(p: Pens, look: Look) {
  const { d, h } = SIZE.bin, c = look.bin, k = p.solid, q = p.trim, f = p.fine;
  const dim = luma(c) < 0.3, trimC = dim ? blend(c, GREY, 0.2) : blend(c, BLACK, 0.6), fitC = dim ? blend(c, BLACK, 0.6) : CHAR;
  const cx = -0.07, hx = 0.218, hz = d / 2 - 0.04, bx = 0.226, lid = 0.84;
  if (p.lod) {
    paint(k, 'matte', c).box(cx, 0, 0, hx * 2, lid, hz * 2);
    paint(k, 'matte', trimC).box(cx, lid, 0, hx * 2 - 0.03, 0.12, hz * 2 - 0.03);
    paint(k, 'matte', dim ? 0x6a6e73 : CHAR).box(bx, 0.46, 0, 0.14, 0.22, 0.3);
    paint(q, 'matte', BLACK);
    for (const s of [1, -1]) rect(q, s > 0 ? front(hz, cx) : back(-hz, cx), -0.13, 0.5, 0.13, 0.65, 0.01);
    paint(q, 'matte', FLUID);
    rect(q, face([bx, 0.68, 0], [0, 1, 0], [0, 0, -1]), -0.055, -0.13, 0.055, 0.13, 0.01);
    return;
  }
  paint(k, 'matte', trimC, 0.8, 0.2);
  shell(k, cx, 0, hx - 0.01, hz - 0.01, 0.04, [[0, -0.006], [0.05, -0.006], [0.06, 0.006]], 2, 0);
  paint(k, 'matte', c, 1, 0.12);
  shell(k, cx, 0, hx, hz, 0.05, [[0.055, 0, 0.7], [0.3, 0, 0.95], [lid - 0.06, 0, 1], [lid, 0, 0.75]], 3, 0, c);
  paint(k, 'matte', trimC, 1, 0.1);
  shell(k, cx, 0, hx + 0.008, hz + 0.008, 0.058, [[lid - 0.005, 0.012, 0.6], [lid + 0.005, 0, 0.9], [lid + 0.05, 0, 1], [lid + 0.095, 0.018, 1], [lid + 0.13, 0.055, 1.05], [lid + 0.145, 0.11, 1.05]], 3, 1, trimC);

  for (const s of [1, -1]) {
    const F = s > 0 ? front(hz, cx) : back(-hz, cx);
    paint(q, 'matte', trimC, 0.9);
    bezel(q, F, -0.13, 0.49, 0.13, 0.64, 0.022, 0.024, 0.02);
    paint(q, 'matte', BLACK, 1, 0);
    shape(q, F, rrect(-0.13, 0.49, 0.13, 0.64, 0.02));
    paint(q, 'matte', dim ? 0x55585c : CHAR, 0.75);
    quad(q, at(F, -0.112, 0.52, 0.01), at(F, 0.112, 0.52, 0.01), at(F, 0.112, 0.628, 0.016), at(F, -0.112, 0.628, 0.016), F.N);
    paint(q, 'matte', fitC, 1);
    slab(q, F, -0.14, 0.715, 0.14, 0.825, 0.03, 0.008, 0.015);
    paint(q, 'matte', BLACK, 1, 0);
    rect(q, F, -0.1, 0.727, 0.1, 0.745, 0.035);
    paint(q, 'matte', PAPER, 1, 0.05);
    quad(q, at(F, -0.08, 0.738, 0.039), at(F, 0.08, 0.738, 0.039), at(F, 0.08, 0.712, 0.039), at(F, -0.08, 0.712, 0.039), F.N);
    quad(q, at(F, -0.08, 0.712, 0.039), at(F, 0.08, 0.712, 0.039), at(F, 0.076, 0.676, 0.02), at(F, -0.076, 0.684, 0.02), add(F.N, F.V, -0.3));
    paint(q, 'matte', c, 0.4);
    rect(q, F, -0.145, 0.1, 0.145, 0.445);
    paint(q, 'matte', c, 1, 0.12);
    slab(q, F, -0.138, 0.107, 0.138, 0.438, 0.012, 0.004);
    if (look.ring) mark(q, F, look.ring, 0, 0.29, 0.075, look.fascia, inkOn(look.fascia), 'matte', 0.017, 16);
    else { paint(q, 'matte', look.accent); rect(q, F, -0.115, 0.34, 0.115, 0.38, 0.017); }
    if (f) {
      paint(f, 'glass', 0xffffff);
      rect(f, F, -0.09, 0.765, 0.09, 0.805, 0.035);
      paint(f, 'matte', PAPER, 0.5, 0);
      rect(f, F, -0.08, 0.77, 0.08, 0.788, 0.039);
      paint(f, 'steel', CHROME);
      knob(f, F, 0.108, 0.405, 0.012, 0.008, 8, 0.012);
      paint(f, 'matte', dim ? BLACK : GREY, 0.9);
      text(f, F, 'PUSH', 0, 0.575, 0.03, 0.16, 0.021, 0.18, 8);
      paint(f, 'matte', trimC, 0.7);
      for (const y of [0.15, 0.35]) slab(f, F, -0.152, y, -0.136, y + 0.05, 0.016);
    }
  }
  if (f) {
    const S = side(cx - hx, -1);
    paint(f, 'matte', c, 0.92);
    for (const u of [-0.09, 0, 0.09]) slab(f, S, u - 0.012, 0.14, u + 0.012, 0.76, 0.008, 0.004);
  }

  const bw = 0.07, bd = 0.17, y0 = 0.46, y1 = 0.68;
  const bk = dim ? 0x6a6e73 : CHAR;
  paint(k, 'matte', bk, 1, 0.15);
  shell(k, bx, 0, bw, bd, 0.03, [[y0, 0.02, 0.7], [y0 + 0.015, 0.015, 0.85], [y1 - 0.03, 0.004, 1], [y1 - 0.025, 0, 1], [y1, 0, 1], [y1, 0.01, 1], [y1 - 0.06, 0.014, 0.6]], 2, 2, bk);
  paint(q, 'matte', FLUID, 1, 0);
  shell(q, bx, 0, bw, bd, 0.03, [[y1 - 0.05, 0.012], [y1 - 0.045, 0.012]], 2, 1);
  paint(q, 'steel', ALU);
  box(q, cx + hx - 0.01, y0 + 0.04, -0.1, bx - bw + 0.02, y1 - 0.04, 0.1);
  const a: V = [bx, y0 + 0.04, -0.05], b: V = [bx - 0.012, h - 0.07, 0.03];
  paint(q, 'matte', 0x2b2d30);
  rod(q, a, b, 0.013, 8);
  paint(q, 'matte', look.accent);
  turn(q, mix(a, b, 0.52), sub(b, a), [[0.013, 0], [0.017, 0.01], [0.017, 0.12], [0.013, 0.13]], 8);
  const ax = norm(sub(b, a)), X = norm(cross(ax, norm(cross([0.9, 0, 0.42], ax)))), Z = cross(X, ax);
  paint(q, 'matte', 0x2b2d30);
  obox(q, b, X, ax, 0.016, 0.016, 0.1, 0.005);
  paint(q, 'matte', SPONGE, 1, 0.1);
  obox(q, add(b, ax, 0.03), X, ax, 0.019, 0.016, 0.098);
  paint(q, 'matte', RUBBER);
  obox(q, add(b, X, 0.024), X, ax, 0.01, 0.003, 0.1);
  if (f) {
    paint(f, 'matte', 0x3b3a30);
    for (let i = -4; i <= 4; i++) obox(f, add(add(b, ax, 0.03), Z, i * 0.02), X, ax, 0.02, 0.017, 0.002);
    paint(f, 'matte', bk, 0.8);
    box(f, cx + hx - 0.005, 0.4, -0.13, bx + 0.05, 0.43, 0.13, 0.006, true);
  }
}

function coinBox(q: Kit, f: Kit | undefined, F: Face, u: number, v: number, o: number, readout: string) {
  paint(q, 'steel', ALU, 1, 0.05);
  slab(q, F, u - 0.06, v - 0.09, u + 0.06, v + 0.09, 0.012, 0.004, 0, o);
  const G = moved(F, u, v, o + 0.012);
  paint(q, 'matte', BLACK, 1, 0);
  rect(q, G, -0.045, 0.03, 0.045, 0.075);
  paint(q, 'beacon', AMBER);
  [...readout].forEach((c, i) => digit(q, G, c, -0.03 + i * 0.034, 0.036, 0.022, 0.033, LIFT * 2, false));
  paint(q, 'steel', CHROME);
  slab(q, G, -0.045, -0.05, -0.01, 0.015, 0.012);
  paint(q, 'matte', BLACK, 1, 0);
  rect(q, G, -0.031, -0.035, -0.024, 0.0, 0.012 + LIFT);
  paint(q, 'matte', GREEN, 1, 0);
  knob(q, G, 0.025, -0.018, 0.016, 0.012, 10);
  if (f) {
    paint(f, 'matte', BLACK, 1, 0);
    rect(f, G, -0.04, -0.078, -0.012, -0.06);
    rect(f, G, 0.008, -0.072, 0.042, -0.064);
    paint(f, 'steel', GREY);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) disc(f, G, a * 0.052, b * 0.082, 0.003, 6);
  }
}

function air(p: Pens, look: Look) {
  const c = look.air, k = p.solid, q = p.trim, f = p.fine, ink = inkOn(c), dark = blend(c, BLACK, 0.45);
  const hx = 0.2, hz = 0.13, zc = -0.07, y0 = 0.96, y1 = 1.68;
  if (p.lod) {
    paint(k, 'painted', dark).box(0, 0, zc, 0.13, y0, 0.13);
    paint(k, 'painted', c).box(0, y0, zc, hx * 2, y1 - y0, hz * 2);
    paint(q, 'matte', ink);
    rect(q, front(zc + hz), -0.14, 1.45, 0.14, 1.58, 0.01);
    paint(q, 'matte', ALU);
    rect(q, front(zc + hz), -0.12, 1.06, 0.12, 1.38, 0.01);
    paint(q, 'matte', RUBBER);
    annulus(q, front(0.1), 0, 0.6, 0.11, 0.17, 8, 0);
    annulus(q, back(0.1), 0, 0.6, 0.11, 0.17, 8, 0);
    return;
  }
  paint(k, 'concrete', 0xffffff, 1, 0.25);
  box(k, -0.2, 0, zc - 0.17, 0.2, 0.06, zc + 0.2, 0.015);
  paint(k, 'steel', GREY);
  box(k, -0.12, 0.06, zc - 0.12, 0.12, 0.075, zc + 0.12);
  paint(k, 'painted', dark, 1, 0.15);
  shell(k, 0, zc, 0.065, 0.065, 0.015, [[0.07, 0, 0.7], [0.3, 0, 1], [y0 - 0.08, 0, 1], [y0 + 0.01, 0, 0.6]], 1, 0, dark);
  paint(k, 'painted', c, 1, 0.1);
  shell(k, 0, zc, hx, hz, 0.035, [[y0, 0.02, 0.7], [y0 + 0.02, 0, 0.85], [y1 - 0.08, 0, 1], [y1 - 0.035, 0.015, 1], [y1 - 0.008, 0.045, 1.05], [y1, 0.08, 1.05]], 2, 3, c);
  const F = front(zc + hz);
  paint(q, 'matte', ink, 1, 0.05);
  text(q, F, 'AIR', 0, 1.515, 0.13, 0.3, LIFT, 0.25, 16);
  paint(q, 'matte', CHAR);
  slab(q, F, -0.15, 1.02, 0.15, 1.42, 0.01, 0, 0.015, 0, 1);
  const G = moved(F, 0, 0, 0.01);
  coinBox(q, f, G, 0.065, 1.2, 0, '32');
  const gu = -0.075, gv = 1.33;
  paint(q, 'steel', CHROME);
  turn(q, at(G, gu, gv), G.N, [[0.052, 0], [0.052, 0.018], [0.044, 0.022]], 14);
  paint(q, 'matte', PAPER, 1, 0);
  disc(q, G, gu, gv, 0.046, 14, 0.016);
  paint(q, 'matte', RED, 1, 0);
  stroke(q, G, [[gu, gv], [gu + 0.022, gv + 0.026]], 0.007, 0.021);
  paint(q, 'matte', WHITE, 1, 0);
  rect(q, G, -0.13, 1.06, -0.02, 1.25);
  paint(q, 'matte', RED, 1, 0);
  rect(q, G, -0.122, 1.21, -0.028, 1.24, LIFT * 2);
  paint(q, 'matte', GREY, 0.7, 0);
  print(q, G, -0.122, 1.185, 0.094, f ? 0 : 3, 0.035, LIFT * 2);
  const hy = 0.82, hzz = zc + 0.065;
  paint(q, 'steel', ALU);
  box(q, -0.035, hy - 0.04, hzz, 0.035, hy + 0.04, hzz + 0.01);
  pipe(q, [[0, hy, hzz], [0, hy, hzz + 0.15], [0, hy + 0.015, hzz + 0.175], [0, hy + 0.06, hzz + 0.185]], 0.012, 6, true);
  const loops = 3, per = 18, coil: V[] = [];
  for (let i = 0; i <= loops * per; i++) {
    const t = i / per, a = t * TAU + Math.PI * 0.5, dn = (1 - Math.cos(a)) / 2;
    const wob = 0.035 * Math.sin(t * 2.1), rx = 0.17 + wob * 0.5, ry = 0.26 + wob;
    coil.push([Math.sin(a) * rx * (0.7 + 0.4 * dn) + wob * dn, hy + 0.026 - ry * 2 * dn, hzz + 0.03 + t * 0.036]);
  }
  const s0 = coil[0], e0 = coil[coil.length - 1];
  const lead = curve([[0.13, y0 + 0.01, zc + 0.06], [0.15, y0 - 0.1, zc + 0.12], add(s0, norm(sub(s0, coil[1])), 0.1), s0], 3);
  const tail = curve([e0, add(e0, [0.05, -0.08, 0.02]), [0.235, e0[1] - 0.2, e0[2] + 0.03]], 3);
  paint(q, 'matte', RUBBER, 1, 0.05);
  pipe(q, [...lead, ...coil.slice(1), ...tail.slice(1)], 0.013, 5);
  const e = tail[tail.length - 1];
  paint(q, 'steel', BRASS);
  turn(q, e, [0, -1, 0], [[0.017, -0.01], [0.017, 0.04], [0.011, 0.05], [0.011, 0.11], [0, 0.11]], 8);
  turn(q, add(e, [0, -0.1, 0]), [0, 0, 1], [[0.014, -0.01], [0.014, 0.03], [0, 0.03]], 6);
  turn(q, [0.13, y0, zc + 0.06], [0, -1, 0], [[0.02, -0.005], [0.02, 0.03], [0.013, 0.04]], 8);
  for (const s of [1, -1]) vent(q, side(s * hx, s, zc), -0.07, 1.08, 0.07, 1.26, f ? 7 : 3, 'painted', c, f ?? q);
  if (f) {
    print(paint(f, 'matte', GREY, 0.7, 0), G, -0.122, 1.19, 0.094, 8, 0.015, LIFT * 2);
    paint(f, 'matte', BLACK, 1, 0);
    for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.25 - i * 0.1875); stroke(f, G, [[gu + Math.cos(a) * 0.032, gv + Math.sin(a) * 0.032], [gu + Math.cos(a) * 0.04, gv + Math.sin(a) * 0.04]], 0.004, 0.021); }
    paint(f, 'matte', WHITE, 1, 0);
    text(f, G, 'PSI', 0.065, 1.345, 0.04, 0.11, LIFT, 0.2, 10);
    paint(f, 'steel', GREY);
    for (const a of [-1, 1]) for (const b of [-1, 1]) lathe(f, a * 0.095, 0.075, zc + b * 0.095, [[0.012, 0], [0.012, 0.015], [0, 0.015]], 6);
    const B = back(zc - hz);
    paint(f, 'matte', dark);
    rect(f, B, -0.14, 1.03, 0.14, 1.56);
    paint(f, 'painted', c, 0.95);
    slab(f, B, -0.134, 1.036, 0.134, 1.554, 0.012);
    paint(f, 'steel', CHROME);
    knob(f, B, 0.1, 1.3, 0.012, 0.01, 8, 0.012);
    paint(f, 'matte', ink, 1, 0);
    text(f, B, 'AIR', 0, 1.45, 0.09, 0.22, 0.012 + LIFT, 0.24, 12);
    paint(f, 'matte', RUBBER, 1, 0.05);
    const extra: V[] = [];
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU, dn = (1 - Math.cos(a)) / 2; extra.push([Math.sin(a) * 0.16 * (0.7 + 0.4 * dn) - 0.03 * dn, hy + 0.026 - 0.56 * dn, hzz + 0.085 + 0.02 * dn]); }
    pipe(f, extra, 0.012, 5);
  }
}

function ice(p: Pens) {
  const { w, d, h } = SIZE.ice, k = p.solid, q = p.trim, f = p.fine;
  const hx = w / 2 - 0.02, zb = -d / 2 + 0.02, zf = d / 2 - 0.1, zc = (zb + zf) / 2, hz = (zf - zb) / 2, top = h - 0.06;
  const F = front(zf);
  if (p.lod) {
    paint(k, 'painted', WHITE).box(0, 0, zc, hx * 2, top, hz * 2);
    paint(q, 'matte', ICE_BLUE);
    rect(q, F, -hx + 0.06, 1.36, hx - 0.06, 1.78, 0.012);
    for (const s of [-1, 1]) rect(q, F, s * 0.52 - 0.4, 0.3, s * 0.52 + 0.4, 0.55, 0.012);
    paint(q, 'matte', WHITE);
    text(q, F, 'ICE', 0, 1.57, 0.32, 1, 0.024, 0.24, 8);
    return;
  }
  paint(k, 'painted', CHAR, 1, 0.2);
  box(k, -hx + 0.04, 0, zb + 0.04, hx - 0.04, 0.1, zf - 0.05);
  paint(k, 'painted', WHITE, 1, 0.1);
  shell(k, 0, zc, hx, hz, 0.03, [[0.08, 0.01, 0.7], [0.09, 0, 0.8], [0.4, 0, 1], [top, 0, 1]], 2, 2, WHITE);
  paint(k, 'painted', 0xdfe2e4, 1, 0.15);
  shell(k, 0, zc + 0.015, hx + 0.018, hz + 0.03, 0.035, [[top - 0.02, 0.01, 0.6], [top - 0.01, 0, 0.95], [top + 0.03, 0, 1], [h - 0.005, 0.03, 1]], 2, 3, 0xdfe2e4);
  paint(q, 'painted', ICE_BLUE, 1, 0.05);
  slab(q, F, -hx + 0.05, 1.36, hx - 0.05, 1.79, 0.02, 0.008);
  const H = moved(F, 0, 0, 0.02);
  paint(q, 'matte', ICE_MID, 1, 0);
  shape(q, H, [[-hx + 0.07, 1.38], [hx - 0.07, 1.38], [hx - 0.07, 1.5], [0.7, 1.44], [0.2, 1.47], [-0.4, 1.42], [-hx + 0.07, 1.48]]);
  paint(q, 'matte', blend(ICE_BLUE, BLACK, 0.5), 1, 0);
  text(q, H, 'ICE', 0.018, 1.56, 0.34, 1.1, LIFT * 2, 0.25, 20);
  paint(q, 'matte', WHITE, 1, 0);
  text(q, H, 'ICE', 0, 1.575, 0.34, 1.1, LIFT * 3, 0.25, 20);
  for (const s of [-1, 1]) {
    paint(q, 'matte', ICE_PALE, 1, 0);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + Math.PI / 2, x = Math.cos(a) * 0.12, y = Math.sin(a) * 0.12; stroke(q, H, [[s * 0.78 - x, 1.575 - y], [s * 0.78 + x, 1.575 + y]], 0.022, LIFT * 2); }
    if (f) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 2, m = [s * 0.78 + Math.cos(a) * 0.07, 1.575 + Math.sin(a) * 0.07];
      stroke(paint(f, 'matte', ICE_PALE, 1, 0), H, [[m[0] + Math.cos(a - 0.8) * 0.045, m[1] + Math.sin(a - 0.8) * 0.045], m, [m[0] + Math.cos(a + 0.8) * 0.045, m[1] + Math.sin(a + 0.8) * 0.045]], 0.014, LIFT * 2);
    }
  }
  for (const s of [-1, 1]) {
    const u = s * 0.535, u0 = u - 0.5, u1 = u + 0.5, v0 = 0.2, v1 = 1.3;
    paint(q, 'matte', RUBBER);
    rect(q, F, u0 - 0.015, v0 - 0.015, u1 + 0.015, v1 + 0.015);
    paint(k, 'painted', WHITE, 1, 0.08);
    slab(k, F, u0, v0, u1, v1, 0.045, 0.015, 0.03, 0, 1);
    const G = moved(F, u, 0, 0.045);
    paint(q, 'matte', ICE_BLUE, 1, 0.05);
    const wave: P2[] = [[-0.44, 0.26], [0.44, 0.26]];
    for (let i = 8; i >= 0; i--) { const x = -0.44 + i * 0.11; wave.push([x, 0.5 + 0.06 * Math.sin((x + u) * 5)]); }
    shape(q, G, wave);
    paint(q, 'matte', ICE_PALE, 1, 0.05);
    const wave2: P2[] = [];
    for (let i = 0; i <= 8; i++) { const x = -0.44 + i * 0.11; wave2.push([x, 0.5 + 0.06 * Math.sin((x + u) * 5)]); }
    for (let i = 8; i >= 0; i--) { const x = -0.44 + i * 0.11; wave2.push([x, 0.6 + 0.07 * Math.sin((x + u) * 5 + 1)]); }
    shape(q, G, wave2);
    paint(q, 'matte', WHITE, 1, 0);
    text(q, G, s < 0 ? 'COLD' : 'ICE', 0, 0.35, 0.11, 0.7, LIFT * 2, 0.22);
    for (const [x0, y, r] of [[-0.17, 0.9, 0.13], [0.1, 1.06, 0.09], [0.2, 0.78, 0.075]]) {
      const x = x0 * -s, e = r * 0.87, P = (m: number, n: number): P2 => [x + m, y + n];
      shape(paint(q, 'matte', 0xcfe6f8, 1, 0), G, [P(0, r), P(-e, r / 2), P(0, 0), P(e, r / 2)]);
      shape(paint(q, 'matte', ICE_MID, 1, 0), G, [P(-e, r / 2), P(-e, -r / 2), P(0, -r), P(0, 0)]);
      shape(paint(q, 'matte', ICE_PALE, 1, 0), G, [P(0, 0), P(0, -r), P(e, -r / 2), P(e, r / 2)]);
      if (f) shape(paint(f, 'matte', WHITE, 0.9, 0), G, [P(-e * 0.8, r * 0.25), P(-e * 0.8, -r * 0.3), P(-e * 0.62, -r * 0.4), P(-e * 0.62, r * 0.15)], LIFT * 2);
    }
    const hu = -s * 0.4;
    paint(q, 'steel', CHROME, 1, 0.05);
    pipe(q, curve([at(G, hu, 0.68, 0), at(G, hu, 0.7, 0.035), at(G, hu, 0.76, 0.04), at(G, hu, 0.94, 0.04), at(G, hu, 1.0, 0.035), at(G, hu, 1.02, 0)], 2), 0.012, 6);
    paint(q, 'steel', ALU);
    for (const y of [0.36, 1.06]) {
      const hxp = u + s * 0.505;
      turn(q, [hxp, y, zf + 0.03], [0, 1, 0], [[0, 0], [0.013, 0], [0.013, 0.1], [0, 0.1]], 6);
      box(q, hxp - s * 0.07, y + 0.015, zf + 0.03, hxp, y + 0.085, zf + 0.052, 0, true);
    }
    const S = side(s * hx, s, zc);
    paint(q, 'matte', ICE_BLUE, 1, 0.05);
    rect(q, S, -hz + 0.05, 1.36, hz - 0.05, 1.79);
    paint(q, 'matte', WHITE, 1, 0);
    text(q, S, 'ICE', 0, 1.575, 0.2, 0.55, LIFT * 2, 0.24);
    vent(q, S, -0.24, 0.2, 0.24, 0.5, f ? 9 : 4, 'painted', WHITE, f ?? q);
    if (f) {
      paint(f, 'matte', ICE_PALE, 1, 0.05);
      rect(f, S, -hz + 0.05, 0.62, hz - 0.05, 0.7);
      paint(f, 'matte', ICE_BLUE, 1, 0.05);
      rect(f, S, -hz + 0.05, 0.72, hz - 0.05, 0.75);
    }
  }
  if (f) {
    paint(f, 'steel', ALU);
    box(f, -0.07, 1.12, zf + 0.045, 0.07, 1.17, zf + 0.058);
    paint(f, 'steel', BRASS);
    box(f, -0.025, 1.07, zf + 0.058, 0.025, 1.115, zf + 0.078, 0.004, true);
    paint(f, 'steel', CHROME);
    pipe(f, curve([[-0.015, 1.11, zf + 0.068], [-0.015, 1.14, zf + 0.068], [0, 1.15, zf + 0.068], [0.015, 1.14, zf + 0.068], [0.015, 1.11, zf + 0.068]], 2), 0.005, 4);
    const B = back(zb);
    vent(f, B, -0.8, 0.25, 0.8, 0.9, 12, 'steel', GREY);
    paint(f, 'matte', GREY);
    print(f, B, 0.5, 1.5, 0.3, 5, 0.03, LIFT);
  }
}

 
function collar(k: Kit, x: number, y: number, z: number, seg: number) {
  const a0 = -Math.PI / 2 + 0.75, a1 = a0 + TAU - 1.5, r = 0.09;
  for (const inward of [false, true]) {
    const i0 = k.n, s = inward ? -1 : 1, rr = inward ? r - 0.006 : r;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, n: V = [Math.cos(a), 0, -Math.sin(a)], m = n.map((e) => e * s);
      vert(k, add([x, y, z], n, rr), m, a * r, 0); vert(k, add([x, y + 0.1, z], n, rr + 0.004), m, a * r, 0.1);
    }
    for (let i = 0; i < seg; i++) { const a = i0 + i * 2; join(k, a, a + 2, a + 3, a + 1); }
  }
}

function propane(p: Pens) {
  const { w, d, h } = SIZE.propane, k = p.solid, q = p.trim, f = p.fine;
  const hx = w / 2 - 0.03, hz = d / 2 - 0.05, top = 1.44, frame = 0xe4e6e6, t = 0.04;
  const F = front(hz);
  if (p.lod) {
    paint(k, 'painted', 0xa4a6a6).box(0, 0, 0, hx * 2 - 0.08, top, hz * 2 - 0.08);
    paint(k, 'painted', frame).box(0, top, 0, hx * 2, 0.04, hz * 2);
    paint(k, 'painted', LPG_BLUE).box(0, top + 0.04, hz - 0.02, hx * 2, h - top - 0.05, 0.04);
    paint(q, 'matte', WHITE);
    rect(q, F, -0.6, top + 0.14, 0.6, top + 0.26, 0.012);
    paint(q, 'matte', frame);
    for (const s of [1, -1]) { const G = s > 0 ? F : back(-hz); rect(q, G, -hx, 0.72, hx, 0.77, 0); rect(q, G, -0.02, 0, 0.02, top, 0.005); }
    return;
  }
  paint(k, 'painted', frame, 1, 0.15);
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(k, a * (hx - t / 2) - t / 2, 0, b * (hz - t / 2) - t / 2, a * (hx - t / 2) + t / 2, top, b * (hz - t / 2) + t / 2);
  for (const y of [0.06, 0.72]) {
    for (const b of [-1, 1]) box(k, -hx + t, y, b * (hz - t / 2) - t / 2, hx - t, y + t, b * (hz - t / 2) + t / 2, 0, true);
    for (const a of [-1, 1]) box(k, a * (hx - t / 2) - t / 2, y, -hz + t, a * (hx - t / 2) + t / 2, y + t, hz - t);
  }
  box(k, -hx - 0.01, top - 0.03, -hz - 0.01, hx + 0.01, top + 0.03, hz + 0.01, 0, true);
  box(k, -0.025, 0.1, hz - 0.035, 0.025, top - 0.03, hz - 0.005);
  paint(k, 'steel', 0x6f7377, 0.8, 0.2);
  for (const y of [0.08, 0.74]) box(k, -hx + t, y, -hz + t, hx - t, y + 0.02, hz - t, 0, true);
  paint(k, 'painted', 0x9a9ea2, 0.75, 0.2);
  box(k, -hx + t, 0.1, -hz + 0.01, hx - t, top - 0.03, -hz + 0.03);
  paint(k, 'painted', LPG_BLUE, 1, 0.1);
  box(k, -hx, top + 0.03, hz - 0.05, hx, h - 0.01, hz + 0.01, 0.01);
  const H = front(hz + 0.01);
  paint(q, 'matte', WHITE, 1, 0);
  text(q, H, 'PROPANE', 0, top + 0.205, 0.18, 1.55, LIFT, 0.23, 12);
  paint(q, 'matte', 0xf2a01e, 1, 0);
  rect(q, H, -hx + 0.05, top + 0.06, hx - 0.05, top + 0.085);
  paint(k, 'painted', frame, 0.9, 0.15);
  for (const s of [-1, 1]) k.beam([s * 0.6, top + 0.03, hz - 0.4], [s * 0.6, top + 0.28, hz - 0.05], 0.03);

  const spots: V[] = [];
  [0.1, 0.76].forEach((y, r) => [-0.62, -0.21, 0.21, 0.62].forEach((x, i) => { if (r || i < 3) spots.push([x, y, 0.17]); }));
  spots.forEach(([x, y, z], i) => {
    const c = i % 2 ? 0xd6d4cc : 0xe8e6e0;
    paint(k, 'painted', c, 1, 0.15);
    lathe(k, x, y, z, [[0.1, 0, 0.6], [0.1, 0.035, 0.7], [0.15, 0.1, 0.95], [0.15, 0.29, 1], [0.125, 0.355, 1.05], [0.05, 0.395, 1]], 10, c);
    paint(k, 'painted', c, 0.85, 0.15);
    collar(k, x, y + 0.365, z, 5);
  });
  paint(k, 'painted', 0xb8b6b0, 0.65, 0.2);
  for (const y of [0.1, 0.76]) for (const x of [-0.42, 0, 0.42]) lathe(k, x, y, -0.18, [[0.14, 0], [0.15, 0.3], [0.08, 0.4]], 7);

  const bars = (K: Kit, G: Face, half: number, n: number, m: number, th: number) => {
    for (let i = 1; i < n; i++) { const u = -half + (2 * half * i) / n; rect(K, G, u - th, 0.1, u + th, top - 0.03, 0); }
    for (let i = 1; i < m; i++) { const v = 0.1 + ((top - 0.13) * i) / m; rect(K, G, -half, v - th, half, v + th, 0.001); }
  };
  const faces: [Face, number][] = [[front(hz - 0.02), hx - t], [side(hx - 0.02, 1), hz - t], [side(-hx + 0.02, -1), hz - t]];
  paint(q, 'painted', 0xc9ccce, 1, 0.1);
  for (const [G, half] of faces) bars(q, G, half, Math.round(half * 10), 6, 0.005);
  paint(q, 'matte', WHITE, 1, 0.05);
  slab(q, F, -0.62, 1.0, -0.22, 1.26, 0.008, 0, 0, -0.02);
  paint(q, 'matte', RED, 1, 0);
  rect(q, F, -0.6, 1.17, -0.24, 1.24, -0.007);
  if (!f) print(paint(q, 'matte', CHAR, 1, 0), F, -0.58, 1.12, 0.32, 3, 0.04, -0.007);
  paint(q, 'steel', ALU);
  box(q, -0.08, 0.8, hz - 0.005, 0.08, 0.86, hz + 0.01, 0, true);
  paint(q, 'steel', BRASS);
  box(q, 0.02, 0.75, hz + 0.01, 0.07, 0.8, hz + 0.03, 0, true);
  if (f) {
    paint(f, 'steel', 0xb0b4b8, 1, 0.1);
    for (const [G, half] of faces) bars(f, moved(G, 0, 0, -0.004), half, Math.round(half * 30), 20, 0.0025);
    paint(f, 'matte', WHITE, 1, 0);
    text(f, F, 'DANGER', -0.42, 1.205, 0.045, 0.32, -0.002, 0.2, 8);
    paint(f, 'matte', BLACK, 1, 0);
    text(f, F, 'NO SMOKING', -0.42, 1.12, 0.035, 0.34, -0.007, 0.2, 8);
    print(f, F, -0.58, 1.07, 0.32, 3, 0.022, -0.007);
    spots.forEach(([x, y, z], i) => {
      paint(f, 'steel', BRASS);
      lathe(f, x, y + 0.39, z, [[0.02, 0], [0.02, 0.05]], 6);
      turn(f, [x, y + 0.42, z], [0, 0, 1], [[0.016, 0], [0.016, 0.05], [0, 0.05]], 6);
      paint(f, 'matte', CHAR);
      lathe(f, x, y + 0.44, z, [[0.02, 0], [0.038, 0.004], [0.038, 0.016], [0, 0.016]], 8);
      paint(f, 'painted', 0xc8c6c0, 0.9);
      lathe(f, x, y, z, [[0.15, 0.195], [0.155, 0.205], [0.15, 0.215]], 10);
      paint(f, 'matte', i % 2 ? LPG_BLUE : 0x3c7fc4, 1, 0);
      for (let j = 1; j < 4; j++) {
        const P = (m: number, yy: number): V => { const a = (m / 10) * TAU; return [x - Math.cos(a) * 0.155, y + yy, z + Math.sin(a) * 0.155]; };
        const am = ((j + 0.5) / 10) * TAU;
        quad(f, P(j, 0.225), P(j + 1, 0.225), P(j + 1, 0.28), P(j, 0.28), [-Math.cos(am), 0, Math.sin(am)]);
      }
    });
    paint(f, 'steel', ALU);
    for (const s of [-1, 1]) for (const y of [0.3, 1.15]) rod(f, [s * (hx - t), y, hz], [s * (hx - t), y + 0.1, hz], 0.012, 6);
    paint(f, 'steel', CHROME);
    pipe(f, curve([[0.03, 0.8, hz + 0.02], [0.03, 0.83, hz + 0.02], [0.045, 0.84, hz + 0.02], [0.06, 0.83, hz + 0.02], [0.06, 0.8, hz + 0.02]], 2), 0.005, 4);
  }
}

function vacuum(p: Pens, look: Look) {
  const k = p.solid, q = p.trim, f = p.fine, c = look.air, ink = inkOn(c), zc = -0.07, R = 0.19;
  if (p.lod) {
    paint(k, 'steel', ALU).cyl(0, 0, zc, R, R, 1.2, 8, false);
    paint(k, 'painted', c).cyl(0, 1.2, zc, R + 0.02, 0.1, 0.4, 8, true);
    paint(q, 'matte', CHAR).box(0, 0.95, zc + R + 0.03, 0.18, 0.24, 0.08);
    paint(q, 'matte', RUBBER);
    rect(q, front(zc), 0.2, 0.3, 0.27, 1.3, 0);
    rect(q, back(zc), -0.27, 0.3, -0.2, 1.3, 0);
    return;
  }
  paint(k, 'painted', CHAR, 1, 0.2);
  lathe(k, 0, 0, zc, [[R + 0.03, 0], [R + 0.03, 0.03], [R - 0.01, 0.06], [R - 0.01, 0.1]], 16);
  paint(k, 'steel', ALU, 1, 0.1);
  lathe(k, 0, 0, zc, [[R, 0.09, 0.7], [R, 0.4, 1], [R, 1.22, 0.85]], 20, ALU);
  paint(k, 'painted', c, 1, 0.1);
  lathe(k, 0, 0, zc, [[R + 0.005, 0.6], [R + 0.005, 0.8]], 20);
  paint(k, 'painted', ink, 1, 0.1);
  lathe(k, 0, 0, zc, [[R + 0.005, 0.56], [R + 0.005, 0.585]], 20);
  paint(k, 'painted', CHAR, 1, 0.1);
  lathe(k, 0, 0, zc, [[R - 0.01, 1.21], [R + 0.025, 1.22], [R + 0.025, 1.27], [R + 0.015, 1.28]], 20);
  paint(k, 'painted', c, 1, 0.1);
  lathe(k, 0, 0, zc, [[R + 0.015, 1.28, 0.9], [R + 0.015, 1.5, 1], [R - 0.005, 1.6, 1.05], [R - 0.06, 1.68, 1.08], [0.06, 1.72, 1.1], [0, 1.725, 1.1]], 20, c);
  paint(q, 'matte', ink, 1, 0.05);
  const word = 'VAC', th = 0.11, rr = R + 0.015 + 0.006;
  let arc = -textWidth(word, th, 0.24) / 2;
  for (const ch1 of word) {
    const cw = textWidth(ch1, th, 0.24), a = (arc + cw / 2) / rr, n: V = [Math.sin(a), 0, Math.cos(a)];
    text(q, face(add([0, 1.4, zc], n, rr), n), ch1, 0, 0, th, 1, 0, 0.24, 14);
    arc += cw + TRACK * th;
  }
  paint(k, 'painted', CHAR, 1, 0.1);
  box(k, -0.085, 0.9, zc + R - 0.04, 0.085, 1.16, zc + R + 0.06, 0.012, true);
  coinBox(q, f, front(zc + R + 0.06), 0, 1.03, 0, '04');
  const inlet: V = [R - 0.01, 1.08, zc];
  paint(q, 'matte', CHAR);
  turn(q, inlet, [1, 0, 0], [[0.05, -0.01], [0.05, 0.02], [0.035, 0.04]], 10);
  const hol: V = [-0.13, 0.86, zc + 0.2];
  const path = curve([[R + 0.02, 1.08, zc], [0.255, 1.0, zc + 0.01], [0.26, 0.6, zc + 0.06], [0.24, 0.25, zc + 0.16], [0.12, 0.14, zc + 0.27], [-0.04, 0.2, zc + 0.3], [-0.12, 0.45, zc + 0.25], [-0.13, 0.72, zc + 0.2]], 4);
  paint(q, 'matte', RUBBER, 1, 0.05);
  pipe(q, path, 0.026, 7);
  paint(q, 'matte', 0x45484c);
  turn(q, [-0.13, 0.71, zc + 0.2], [0, 1, 0], [[0.028, 0], [0.028, 0.06], [0.022, 0.08], [0.016, 0.3], [0, 0.3]], 8);
  paint(q, 'steel', ALU);
  box(q, hol[0] - 0.02, hol[1] - 0.02, zc + 0.1, hol[0] + 0.02, hol[1] + 0.02, hol[2], 0, true);
  lathe(q, hol[0], hol[1] - 0.02, hol[2], [[0.03, 0], [0.03, 0.04]], 8);
  if (f) {
    paint(f, 'matte', 0x34363a, 1, 0);
    for (let i = 1; i < path.length - 1; i++) {
      const a = mix(path[i], path[i + 1], 0.2), b = mix(path[i], path[i + 1], 0.55);
      rod(f, a, b, 0.0285, 7);
    }
    paint(f, 'steel', CHROME);
    for (const a of [2.2, 3.9, 5.4]) {
      const n: V = [Math.cos(a), 0, Math.sin(a)], L = face(add([0, 1.2, zc], n, R), n);
      slab(f, L, -0.02, -0.08, 0.02, 0.03, 0.03, 0.005);
    }
    paint(f, 'matte', BLACK, 1, 0);
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 1.5 + (i - 4.5) * (TAU / 20) + TAU / 40, n: V = [Math.cos(a), 0, Math.sin(a)];
      for (const y of [1.36, 1.4, 1.44]) rect(f, face(add([0, 0, zc], n, R + 0.013), n), -0.022, y, 0.022, y + 0.018, 0.004);
    }
    const B = face([0, 0, zc - R], [0, 0, -1]);
    paint(f, 'steel', GREY);
    slab(f, B, -0.08, 0.2, 0.08, 0.5, 0.03, 0.005, 0, -0.022);
    paint(f, 'matte', BLACK);
    knob(f, B, 0, 0.45, 0.015, 0.015, 8, 0.008);
  }
}

export function fixture(p: Pens, look: Look, kind: Fixture): void {
  const pens = p.lod ? { solid: p.solid, trim: p.trim, lod: p.lod } : p;
  switch (kind) {
    case 'bin': return bin(pens, look);
    case 'air': return air(pens, look);
    case 'ice': return ice(pens);
    case 'propane': return propane(pens);
    case 'vacuum': return vacuum(pens, look);
    default: { const never: never = kind; return never; }
  }
}

 
function parsePrice(s: string) {
  const m = /(\d*)(?:[.,](\d*))?/.exec(String(s).replace(/[^\d.,]/g, ''))!;
  const whole = m[1] || '', frac = m[2];
  if (frac === undefined) return { ds: whole.slice(0, 4), pt: -1, tenth: '9' };
  return { ds: (whole + frac.slice(0, 2)).slice(0, 4), pt: whole.length, tenth: frac[2] ?? '9' };
}

type SignSpec = { height: number; width: number; monument: boolean; prices: string[]; ad?: SignAd };
export function signLayout(o: SignSpec) {
  const H = Math.max(1, o.height), Wd = Math.max(0.6, o.width), hx = Wd / 2;
  const prices = (o.prices ?? []).slice(0, 6).map(parsePrice), n = prices.length;
  const hz = clamp(Wd * 0.09, 0.14, 0.24), rim = clamp(Wd * 0.035, 0.04, 0.1);
  const support = o.monument ? clamp(H * 0.2, 0.3, 0.9) : H * 0.3;
  const room = H - Math.min(support, H * 0.35), gapY = o.monument || !n ? 0 : rim;
  const ad = o.ad && !o.monument && n ? Wd * 0.55 : 0;
  const wantB = Wd * (o.monument ? 0.6 : 0.8), wantR = Wd * 0.42, fixed = (n ? rim * 2 + gapY : 0) + (ad ? rim * 3 : 0);
  const fit = Math.min(o.monument ? 1.6 : 1, (room - fixed) / (wantB + wantR * n + ad));
  const brandH = wantB * fit, rowH = wantR * fit;
  const brandY = H - brandH, rowsTop = brandY - gapY, rowsH = n ? rowH * n + rim * 2 : 0, rowsY = rowsTop - rowsH;
  const adTop = rowsY - gapY, foot = ad ? adTop - ad * fit - rim * 2 : n ? rowsY : brandY;
  const pw = clamp(Wd * 0.09, 0.1, 0.3), px = hx - pw / 2 - 0.1;
  return { H, Wd, hx, prices, n, hz, rim, rowH, brandY, rowsTop, rowsY, adTop, foot, pw, px };
}

export function priceSign(p: Pens, look: Look, o: SignSpec): void {
  const k = p.solid, q = p.trim, far = p.lod > 0, f = far ? undefined : p.fine, had = k.idx.length + q.idx.length;
  const { H, Wd, hx, prices, n, hz, rim, rowH, brandY, rowsTop, rowsY, foot, pw, px } = signLayout(o);
  const body = look.column, ink = inkOn(look.fascia);

  if (o.monument) {
    const stone = look.baseKind === 'stone', layer = stone ? 'tinted' : 'brick', tint = stone ? look.columnBase : 0xffffff;
    const bh = foot - 0.08, bd = 0.27;
    paint(k, layer, tint, 1, 0.2);
    box(k, -hx + 0.03, -0.4, -bd, hx - 0.03, bh, bd);
    paint(k, 'precast', 0xffffff, 1.15, 0.15);
    box(k, -hx, bh, -0.3, hx, foot, 0.3, far ? 0 : 0.015, true);
    if (f) {
      paint(f, 'precast', 0xffffff, 1.05, 0.2);
      box(f, -hx + 0.015, -0.4, -bd - 0.015, hx - 0.015, 0.12, bd + 0.015, 0.01);
      if (stone) {
        paint(f, 'tinted', tint, 0.6, 0.2);
        const chh = Math.max(0.2, bh / 8), bw = Math.max(0.45, Wd / 8);
        for (let y = 0.12 + chh, r = 0; y < bh - 0.05; y += chh, r++) for (const G of [front(bd), back(-bd)]) {
          rect(f, G, -hx + 0.03, y, hx - 0.03, y + 0.012);
          for (let u = -hx + bw * (r % 2 ? 1 : 0.5); u < hx - 0.1; u += bw) rect(f, G, u, y - chh + 0.012, u + 0.012, y);
        }
      }
    }
  } else {
    for (const s of [-1, 1]) {
      paint(k, 'painted', body, 1, 0.15);
      box(k, s * px - pw / 2, -0.4, -pw * 0.4, s * px + pw / 2, brandY + 0.05, pw * 0.4);
      if (far) continue;
      const cw = Math.min(pw / 2 + 0.08, hx - px), cd = Math.min(0.3, pw * 0.4 + 0.1);
      paint(k, 'concrete', 0xffffff, 1, 0.25);
      box(k, s * px - cw, -0.4, -cd, s * px + cw, 0.25, cd, 0.02);
      if (f) {
        paint(f, 'steel', GREY);
        box(f, s * px - pw / 2 - 0.04, 0.25, -pw * 0.4 - 0.04, s * px + pw / 2 + 0.04, 0.27, pw * 0.4 + 0.04);
        for (const a of [-1, 1]) for (const b of [-1, 1]) lathe(f, s * px + a * (pw / 2 + 0.02), 0.27, b * (pw * 0.4 + 0.02), [[0.012, 0], [0.012, 0.02], [0, 0.02]], 6);
      }
    }
  }

  const iw = hx - rim, bev = far ? 0 : 0.02;
  paint(k, 'painted', body, 1, 0.1);
  box(k, -hx, brandY, -hz, hx, H, hz, bev, true);
  if (n) box(k, -hx, rowsY, -hz + (far ? 0 : 0.01), hx, rowsTop, hz - (far ? 0 : 0.01), bev, true);

  const lift = far ? 0.02 : LIFT;
  const segs = (c: string) => { const m = SEG[c] ?? ''; return (m.length - (m.includes('b') && m.includes('c') ? 1 : 0) - (m.includes('e') && m.includes('f') ? 1 : 0)) * 4; };
  const cost = (r: { ds: string; pt: number }) => [...r.ds].reduce((a, c) => a + segs(c), r.pt > 0 ? 4 : 0);
  const total = prices.reduce((s, r) => s + r.ds.length, 0), fancy = total <= 15;
  const rz = hz - (far ? 0 : 0.01);

  for (const s of [1, -1]) {
    const F = s > 0 ? front(hz) : back(-hz);
    const v0 = brandY + rim, v1 = H - rim, sh = (v1 - v0) * 0.11;
    let m0 = v0, m1 = v1;
    paint(q, 'lamp', look.fascia, 1, 1);
    rect(q, F, -iw, v0, iw, v1, lift);
    if (look.stripeAt !== 'none') {
      paint(q, 'lamp', look.stripe, 1, 1);
      if (look.stripeAt === 'bottom') { rect(q, F, -iw, v0, iw, v0 + sh, lift * 2); m0 = v0 + sh; if (!far) { paint(q, 'lamp', ink, 1, 1); rect(q, F, -iw, v0 + sh, iw, v0 + sh * 1.3, lift * 2); m0 = v0 + sh * 1.3; } }
      else if (look.stripeAt === 'top') { rect(q, F, -iw, v1 - sh, iw, v1, lift * 2); m1 = v1 - sh; if (!far) { paint(q, 'lamp', ink, 1, 1); rect(q, F, -iw, v1 - sh * 1.3, iw, v1 - sh, lift * 2); m1 = v1 - sh * 1.3; } }
      else if (!look.ring) { const m = (v0 + v1) / 2; rect(q, F, -iw, m - sh, iw, m + sh, lift * 2); }
      else { rect(q, F, -iw, v0, iw, v0 + sh * 0.6, lift * 2); rect(q, F, -iw, v1 - sh * 0.6, iw, v1, lift * 2); m0 = v0 + sh * 0.6; m1 = v1 - sh * 0.6; }
    }
    if (look.ring) {
      const r = Math.min(iw, (m1 - m0) / 2) * 0.82;
      mark(q, F, look.ring, 0, (m0 + m1) / 2, r, ink, look.fascia, 'lamp', lift * 2, far ? 10 : 40, lift);
    }
    if (!far) { paint(q, 'painted', body, 0.95); bezel(q, F, -iw, v0, iw, v1, rim * 0.6, 0.03); }
    if (n && far) { paint(q, 'matte', BLACK, 1, 0); rect(q, F, -iw, rowsY + rim, iw, rowsTop - rim, lift); }
  }
  if (!n) return;
  if (o.ad && foot < rowsY) adPanel(p, look, o.ad, signLayout(o));
  const left = 400 - (k.idx.length + q.idx.length - had) / 3, need = prices.reduce((a, r) => a + cost(r), 0);
  const tenths = need + prices.reduce((a, r) => a + segs(r.tenth), 0) <= left, stubs = need + n * 4 <= left;
  for (const s of [1, -1]) {
    const G = s > 0 ? front(rz) : back(-rz);
    let budget = left - (stubs ? 0 : n * 4);
    prices.forEach((r, i) => {
      const top = rowsTop - rim - i * rowH, bot = top - rowH, pad = rowH * 0.04;
      const lab = far ? 0 : rowH * 0.11, a0 = bot + pad, a1 = top - pad - lab;
      if (!far) {
        paint(q, 'matte', 0x121315, 1, 0);
        rect(q, G, -iw, a0, iw, a1);
        paint(q, 'painted', body, 0.95);
        bezel(q, G, -iw, a0, iw, a1, Math.min(pad, rim * 0.5), 0.025);
        const sc = i % 3 === 1 ? look.stripe : i % 3 === 2 ? blend(look.fascia, BLACK, 0.5) : look.fascia;
        paint(q, 'lamp', sc, 1, 1);
        rect(q, G, -iw, a1 + pad, iw, top - pad * 0.5);
      }
      budget -= cost(r);
      if (far && !stubs && budget < 0) { paint(q, 'beacon', look.digits, 1, 1); rect(q, G, -iw * 0.7, bot + rowH * 0.3, iw * 0.7, top - rowH * 0.3, lift * 2); return; }
      const nd = Math.max(1, r.ds.length), units = nd * 1.28 + (r.pt > 0 ? 0.22 : 0) + 0.95;
      const dh = Math.min((a1 - a0) * (far ? 0.74 : 0.8), (iw * 1.84) / (units * 0.56)), dw = dh * 0.56;
      const x0 = (-units * dw) / 2 + dw * 0.08, y = (a0 + a1) / 2 - dh / 2, o2 = lift * 2;
      let x = x0;
      [...r.ds].forEach((c, j) => {
        paint(q, 'beacon', look.digits, 1, 1);
        if (j === r.pt && j > 0) { rect(q, G, x - dw * 0.12, y, x + dw * 0.08, y + dw * 0.2, o2); x += dw * 0.22; }
        digit(q, G, c, x, y, dw, dh, o2, !far && fancy);
        if (f && fancy) digitSegs(paint(f, 'matte', blend(look.digits, 0x121315, 0.86), 1, 0), G, [...'abcdefg'].filter((g) => !SEG[c].includes(g)).join(''), x, y, dw, dh, o2);
        x += dw * 1.28;
      });
      paint(q, 'beacon', look.digits, 1, 1);
      const fh = dh * 0.4, fw = fh * 0.6;
      if (far) { if (tenths) digit(q, G, r.tenth, x, y + dh - fh, fw, fh, o2, false); else if (stubs) rect(q, G, x, y + dh - fh, x + fw, y + dh, o2); return; }
      x += dw * 0.12;
      digit(q, G, r.tenth, x + fw * 0.15, y + dh - fh, fw, fh, o2, fancy);
      rect(q, G, x - fw * 0.1, y + dh * 0.49, x + fw * 1.4, y + dh * 0.53, o2);
      rect(q, G, x - fw * 0.05, y, x + fw * 0.15, y + fh, o2);
      digit(q, G, '0', x + fw * 0.4, y, fw * 0.9, fh, o2, false);
    });
  }
}

export function canopyLight(p: Pens): void {
  const k = p.trim;
  const sq = (r: number, y: number): V[] => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
  const ring = (A: V[], B: V[], down: number, out: number) => {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, m = mix(A[i], A[j], 0.5);
      quad(k, A[i], A[j], B[j], B[i], [m[0] * out * 4, -down, m[2] * out * 4]);
    }
  };
  const A = sq(0.25, 0);
  if (p.lod) {
    const E = sq(0.2, -0.04);
    paint(k, 'lamp', 0xfff3e2, 0.9);
    ring(A, E, 0.6, 1);
    quad(k, E[0], E[1], E[2], E[3], [0, -1, 0]);
    return;
  }
  const B = sq(0.25, -0.03), C = sq(0.24, -0.04), E = sq(0.205, -0.04), L = sq(0.18, -0.022);
  paint(k, 'painted', 0xd9dad8, 1, 0.05);
  ring(A, B, 0, 1); ring(B, C, 1, 1); ring(C, E, 1, 0);
  paint(k, 'lamp', 0xfff0dc, 0.7);
  ring(E, L, 0.8, -1);
  paint(k, 'lamp', 0xfff6ea, 1.2);
  quad(k, L[0], L[1], L[2], L[3], [0, -1, 0]);
}

export { annulus, back, bezel, blend, box, disc, front, moved, paint, print, rect, shape, shell, stroke, text, textWidth };
export type { Face };
