

import type { Mesh } from '../../mesh.ts';
import { Line, clamp, dist, inRing, lerp, noise, rng, segX, smooth } from '../../util.ts';
import { RIM, SHORE, surface, type Copy, type Creek, type Finish, type Kit, type Run, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';

const FRONT: Record<string, XZ[]> = {
  A: [[-29.00,-422.40],[-28.09,-422.81],[-27.18,-423.22],[-26.27,-423.63],[-25.36,-424.06],[-24.46,-424.50],[-23.58,-424.97],[-22.69,-425.43],[-21.80,-425.88],[-20.90,-426.31],[-20.00,-426.74],[-19.09,-427.16],[-18.16,-427.54],[-17.21,-427.85],[-16.25,-428.11],[-15.27,-428.31],[-14.28,-428.46],[-13.28,-428.56],[-12.28,-428.60],[-11.28,-428.58],[-10.29,-428.49],[-9.30,-428.32],[-8.33,-428.10],[-7.37,-427.82],[-6.42,-427.49],[-5.50,-427.10],[-4.62,-426.64],[-3.79,-426.08],[-3.03,-425.43],[-2.36,-424.69],[-1.79,-423.87],[-1.30,-423.00],[-0.89,-422.09],[-0.58,-421.14],[-0.31,-420.17],[-0.05,-419.21],[0.00,-419.00]],
  B: [[-29.00,-421.40],[-28.06,-421.75],[-27.13,-422.10],[-26.19,-422.46],[-25.27,-422.83],[-24.35,-423.23],[-23.45,-423.67],[-22.55,-424.10],[-21.64,-424.51],[-20.72,-424.90],[-19.79,-425.27],[-18.84,-425.59],[-17.87,-425.85],[-16.90,-426.08],[-15.92,-426.27],[-14.93,-426.43],[-13.94,-426.53],[-12.94,-426.57],[-11.94,-426.53],[-10.94,-426.43],[-9.95,-426.28],[-8.98,-426.07],[-8.01,-425.81],[-7.06,-425.50],[-6.13,-425.13],[-5.22,-424.71],[-4.35,-424.22],[-3.53,-423.66],[-2.79,-422.99],[-2.17,-422.20],[-1.71,-421.32],[-1.41,-420.36],[-1.22,-419.38],[-1.13,-418.39],[-1.10,-417.39],[-1.10,-416.39],[-1.10,-415.39],[-1.10,-414.39],[-1.10,-413.39],[-1.10,-412.39],[-1.10,-411.39],[-1.10,-410.39],[-1.10,-409.39],[-1.10,-408.39],[-1.10,-408.00]],
  C: [[-29.00,-420.40],[-28.04,-420.69],[-27.08,-420.97],[-26.13,-421.27],[-25.18,-421.57],[-24.23,-421.91],[-23.30,-422.28],[-22.37,-422.64],[-21.44,-423.01],[-20.51,-423.37],[-19.57,-423.71],[-18.61,-424.00],[-17.64,-424.23],[-16.66,-424.43],[-15.68,-424.61],[-14.69,-424.75],[-13.69,-424.84],[-12.69,-424.86],[-11.69,-424.81],[-10.70,-424.68],[-9.72,-424.47],[-8.77,-424.19],[-7.84,-423.80],[-6.98,-423.31],[-6.18,-422.71],[-5.44,-422.04],[-4.76,-421.30],[-4.19,-420.48],[-3.72,-419.60],[-3.37,-418.66],[-3.17,-417.68],[-3.06,-416.69],[-3.02,-415.69],[-3.00,-414.69],[-3.00,-413.69],[-3.00,-412.69],[-3.00,-411.69],[-3.00,-410.69],[-3.00,-409.69],[-3.00,-408.69],[-3.00,-408.00]],
  D: [[-29.00,-419.40],[-28.02,-419.62],[-27.05,-419.84],[-26.07,-420.06],[-25.10,-420.29],[-24.13,-420.54],[-23.17,-420.82],[-22.22,-421.13],[-21.28,-421.46],[-20.34,-421.81],[-19.39,-422.13],[-18.43,-422.39],[-17.45,-422.61],[-16.47,-422.80],[-15.48,-422.95],[-14.49,-423.08],[-13.49,-423.16],[-12.50,-423.15],[-11.50,-423.06],[-10.52,-422.88],[-9.55,-422.62],[-8.63,-422.23],[-7.78,-421.70],[-7.01,-421.07],[-6.33,-420.33],[-5.79,-419.50],[-5.39,-418.58],[-5.15,-417.61],[-5.02,-416.62],[-4.94,-415.62],[-4.91,-414.62],[-4.90,-413.62],[-4.90,-412.62],[-4.90,-411.62],[-4.90,-410.62],[-4.90,-409.62],[-4.90,-408.62],[-4.90,-408.00]],
  E: [[-31.00,-428.60],[-30.13,-429.10],[-29.27,-429.60],[-28.40,-430.10],[-27.54,-430.60],[-26.68,-431.12],[-25.83,-431.64],[-24.98,-432.18],[-24.14,-432.72],[-23.31,-433.27],[-22.47,-433.81],[-21.59,-434.28],[-20.69,-434.73],[-19.78,-435.14],[-18.86,-435.52],[-17.92,-435.89],[-16.99,-436.23],[-16.05,-436.57],[-15.10,-436.89],[-14.14,-437.19],[-13.19,-437.48],[-12.22,-437.75],[-11.26,-438.03],[-10.31,-438.32],[-9.36,-438.63],[-8.42,-438.99],[-7.56,-439.49],[-6.84,-440.18],[-6.26,-440.99],[-5.77,-441.86],[-5.35,-442.77],[-4.95,-443.69],[-4.57,-444.61],[-4.19,-445.54],[-4.00,-446.00]],
  G: [[-31.50,-429.60],[-30.72,-430.22],[-29.94,-430.85],[-29.16,-431.47],[-28.37,-432.10],[-27.59,-432.72],[-26.78,-433.30],[-25.93,-433.83],[-25.06,-434.32],[-24.17,-434.78],[-23.28,-435.23],[-22.37,-435.66],[-21.47,-436.08],[-20.55,-436.48],[-19.63,-436.86],[-18.70,-437.23],[-17.76,-437.57],[-16.81,-437.90],[-15.87,-438.22],[-14.92,-438.54],[-13.96,-438.83],[-13.01,-439.13],[-12.08,-439.49],[-11.21,-439.99],[-10.46,-440.64],[-9.82,-441.42],[-9.28,-442.25],[-8.78,-443.12],[-8.34,-444.02],[-7.92,-444.93],[-7.52,-445.84],[-7.11,-446.75],[-7.00,-447.00]],
};


const ROCK = 'rockface';
const TONES = [0xfff4e2, 0xf4eee2, 0xffe9cc, 0xe9e4da, 0xfff0d8, 0xf2eee8, 0xfffaf0, 0xfbeedd];
const WET = 0xc4c8a8;
type V = number[];

function quad(k: Kit, p: V[], n: V[], uv: number[][], sh: number[], tint: number) {
  const a = p[0], b = p[1], c = p[2], d = p[3];
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (Math.abs(cx) + Math.abs(cy) + Math.abs(cz) < 1e-8) return;
  const i = k.n;
  let facing = 0;
  for (let j = 0; j < 4; j++) {
    k.shade(tint, sh[j]);
    const m = n[j], l = Math.hypot(m[0], m[1], m[2]) || 1;
    facing += cx * m[0] + cy * m[1] + cz * m[2];
    k.v(p[j][0], p[j][1], p[j][2], m[0] / l, m[1] / l, m[2] / l, uv[j][0], uv[j][1]);
  }
  if (facing >= 0) k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else k.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
}

function facet(k: Kit, p: V[], soft: V, mix: number, uv: number[][], sh: number[], tint: number) {
  const a = p[0], b = p[1], c = p[2], d = p[3];
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-8) return;
  const g = (nx * soft[0] + ny * soft[1] + nz * soft[2] < 0 ? -1 : 1) / l;
  nx *= g; ny *= g; nz *= g;
  const n = [lerp(nx, soft[0], mix), lerp(ny, soft[1], mix), lerp(nz, soft[2], mix)];
  quad(k, p, [n, n, n, n], uv, sh, tint);
}

interface Stone { x: number; z: number; dx: number; dz: number; ox: number; oz: number; len: number; y0: number; y1: number; depth: number; out: number; cap: boolean; k: number; tint: number; rich: boolean; lean: number }

function stone(k: Kit, s: Stone, R: () => number) {
  const { len, y0, y1 } = s, h = y1 - y0, half = len / 2, back = -s.depth;
  const P = (u: number, y: number, w: number): V => [s.x + s.dx * u + s.ox * w, y + s.lean * u, s.z + s.dz * u + s.oz * w];
  const N = (u: number, y: number, w: number): V => [s.dx * u + s.ox * w, y, s.dz * u + s.oz * w];
  k.paint(ROCK, s.tint, s.k, 0.1 + R() * 0.3);
  k.u0 = R() * 7; k.v0 = R() * 7;
  const tilt = (R() - 0.5) * (s.cap ? 0.012 : 0.03), skew = (R() - 0.5) * 0.07;
  const cutL = Math.min(len * 0.25, 0.02 + R() * (s.cap ? 0.14 : 0.05)), cutR = Math.min(len * 0.25, 0.02 + R() * (s.cap ? 0.14 : 0.05));
  const side = s.cap ? 0.12 : 0.09;
  const U = [-half, -half + cutL], W = [s.out - skew / 2 - side, s.out - skew / 2];
  const mids = !s.rich ? 0 : len > (s.cap ? 1.1 : 1.5) ? 2 : len > 0.6 ? 1 : 0;
  for (let i = 1; i <= mids; i++) {
    const t = (i + (R() - 0.5) * 0.6) / (mids + 1);
    U.push(-half + cutL + t * (len - cutL - cutR)); W.push(s.out + skew * (t - 0.5) + (R() - 0.3) * 0.06);
  }
  U.push(half - cutR, half); W.push(s.out + skew / 2, s.out + skew / 2 - side);
  const n = U.length;
  const T = U.map((u) => y1 + tilt * (u / len) - R() * (s.cap ? 0.006 : 0.016));
  const B = U.map((u) => y0 + tilt * (u / len) + R() * 0.012);
  const chip = U.map(() => Math.min(h * 0.35, 0.012 + R() * R() * 0.06));
  const bulge = U.map(() => (R() - 0.5) * 0.035);
  const lo = s.k * 0.68, hi = s.k, up = [0, 1, 0];
  const topK = s.k * (s.cap ? 1.1 : 1.0), backK = s.k * (s.cap ? 1.05 : 0.6);
  const lip: V[] = [];
  for (let i = 0; i < n - 1; i++) {
    const j = i + 1, end = i === 0 ? -1 : j === n - 1 ? 1 : 0, dim = end ? 0.8 : 1;
    const ua = U[i] - (i === 0 ? 0.08 : 0), ub = U[j] + (j === n - 1 ? 0.08 : 0);
    const b0 = P(U[i], B[i], W[i] + bulge[i]), b1 = P(U[j], B[j], W[j] + bulge[j]);
    const t0 = P(U[i], T[i] - chip[i], W[i] - bulge[i]), t1 = P(U[j], T[j] - chip[j], W[j] - bulge[j]);
    facet(k, [b0, b1, t1, t0], N(end * 0.7, 0, 1), 0.35, [[ua, 0], [ub, 0], [ub, h], [ua, h]], [lo * dim, lo * dim, hi * dim, hi * dim], s.tint);
    const c0 = P(U[i], T[i], W[i] - chip[i] * 1.2 - 0.01), c1 = P(U[j], T[j], W[j] - chip[j] * 1.2 - 0.01);
    if (!i) lip.push(c0);
    lip.push(c1);
    facet(k, [t0, t1, c1, c0], N(end * 0.5, 0.8, 0.6), 0.4, [[ua, h], [ub, h], [ub, h + 0.04], [ua, h + 0.04]], [hi, hi, topK * 1.06, topK * 1.06], s.tint);
    if (!s.cap && !end) facet(k, [c0, c1, P(U[j], T[j], back), P(U[i], T[i], back)], up, 0.7, [[U[i], -W[i]], [U[j], -W[j]], [U[j], -back], [U[i], -back]], [topK, topK, backK, backK], s.tint);
  }
  if (s.cap) {
    const r0 = P(-half + R() * 0.07, T[0], back + R() * 0.08), r1 = P(half - R() * 0.07, T[n - 1], back + R() * 0.08);
    const mid = P((R() - 0.5) * len * 0.3, (T[0] + T[n - 1]) / 2 + 0.005, back * 0.5);
    const ring = [...lip, r1, r0], i0 = k.n;
    k.shade(s.tint, topK);
    k.v(mid[0], mid[1], mid[2], 0, 1, 0, mid[0], mid[2]);
    for (const q of ring) { k.shade(s.tint, backK); k.v(q[0], q[1], q[2], 0, 1, 0, q[0], q[2]); }
    for (let i = 0; i < ring.length; i++) k.up(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % ring.length));
    const dn = (q: V) => [q[0], q[1] - 0.2, q[2]];
    const sides: [V, V, V][] = [[lip[0], r0, N(-1, 0, 0)], [lip[n - 1], r1, N(1, 0, 0)], [r0, r1, N(0, 0, -1)]];
    for (const [a, b, m] of sides) facet(k, [dn(a), dn(b), b, a], m, 0.8, [[0, 0], [0.6, 0], [0.6, 0.2], [0, 0.2]], [s.k * 0.45, s.k * 0.45, s.k * 0.85, s.k * 0.85], s.tint);
  }
  k.u0 = k.v0 = 0;
}

interface Wall { line: Line; side: number; top: (s: number) => number; foot: (s: number) => number; depth: (s: number) => number; water: (s: number) => number; seed: number; bare?: boolean; plain?: boolean }

function frameOn(w: Wall, s: number) {
  const L = w.line.len, a = w.line.pt(Math.max(0, s - 0.45)), b = w.line.pt(Math.min(L, s + 0.45)), l = dist(a, b) || 1;
  const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, c = w.line.pt(s);
  return { x: c[0], z: c[1], dx, dz, ox: -dz * w.side, oz: dx * w.side };
}

const CAP = 0.2;
const INSET = 0.1;

function layWall(o: Sink, w: Wall, rich: boolean) {
  const R = rng(w.seed), L = w.line.len;
  let top = -Infinity, bot = Infinity;
  for (let s = 0; s < L + 0.5; s += 0.5) { const q = Math.min(s, L); top = Math.max(top, w.top(q)); bot = Math.min(bot, w.foot(q)); }
  const light = (s: number, y: number, f: number, t: number) => lerp(0.6, 1, clamp((y - w.water(s)) / 0.8, 0, 1)) * lerp(0.85, 1.12, clamp((y - f) / clamp(t - f, 0.3, 1), 0, 1));
  const tone = (s: number, y: number) => (y - w.water(s) < 0.4 ? WET : TONES[Math.floor(R() * TONES.length)]);
  const fine = rich && !w.plain;
  for (let s = w.bare ? L : 0; s < L - 0.05;) {
    let len = 0.8 + R() * 1.0;
    if (L - s - len < 0.5) len = L - s;
    const m = s + len / 2, t = w.top(m), f = w.foot(m);
    if (t - f > 0.05) {
      const fr = frameOn(w, m), lean = clamp((w.top(s + len) - w.top(s)) / len, -0.3, 0.3);
      stone(o.fine(fr.x, fr.z), { ...fr, len: len - 0.015, y0: t - CAP - R() * 0.04, y1: t + 0.025 + (R() - 0.5) * 0.014, depth: w.depth(m) * (w.plain ? 1 : 0.88 + R() * 0.24), out: 0.04 + R() * 0.05, cap: true, k: light(m, t, f, t) * (0.95 + R() * 0.18), tint: tone(m, t), rich: fine, lean }, R);
    }
    s += len;
  }
  let y = top - CAP + 0.01;
  while (y > bot - 0.02) {
    const ch = (fine ? 0.17 : 0.24) + R() ** 1.3 * (fine ? 0.16 : 0.1), y0 = y - ch;
    for (let s = -R() * 0.6; s < L - 0.05;) {
      const len = (fine ? 0.6 : 1.0) + R() ** 1.2 * 1.3, a = Math.max(0, s), b = Math.min(L, s + len);
      s += len;
      if (b - a < 0.14) continue;
      const m = (a + b) / 2, t = w.top(m) - CAP + 0.02, f = w.foot(m) - 0.06;
      const hi = Math.min(y, Math.max(t, w.top(a) - CAP, w.top(b) - CAP)), lo = Math.max(y0, f);
      if (hi - lo < 0.05 || t < lo) continue;
      const fr = frameOn(w, m), k = o.fine(fr.x, fr.z), batter = w.plain ? 0 : Math.min(0.14, Math.max(0, t - y) * 0.1);
      const put = (p: number, q: number, out: number) => stone(k, { ...fr, len: b - a - 0.012, y0: p, y1: q + 0.006, depth: INSET + 0.08, out, cap: false, k: light(m, p, f, t) * (0.86 + R() * 0.26), tint: tone(m, p), rich: fine, lean: 0 }, R);
      const out = batter + R() * (w.plain ? 0.04 : 0.08) - 0.01;
      if (fine && hi - lo > 0.26 && R() < 0.2) { const mid = lo + (hi - lo) * (0.4 + R() * 0.2); put(lo, mid, out); put(mid, hi, out - 0.025); }
      else put(lo, hi, out);
    }
    y = y0;
  }
}

function core(o: Sink, w: Wall) {
  const k = o.mid, L = w.line.len, step = o.lod ? 5 : 2, n = Math.max(1, Math.ceil(L / step));
  const dark = o.near ? 0.45 : 1.05, tint = o.near ? 0xe0d8c8 : 0xf2e6cc;
  const P = (s: number, d: number, y: number) => { const p = w.line.pt(s, -d * w.side); return [p[0], y, p[1]]; };
  for (let i = 0; i < n; i++) {
    const a = (L * i) / n, b = (L * (i + 1)) / n, ta = w.top(a), tb = w.top(b), fa = w.foot(a), fb = w.foot(b);
    if (ta - fa < 0.03 && tb - fb < 0.03) continue;
    const fr = frameOn(w, (a + b) / 2), N = [fr.ox, 0.05, fr.oz], drop = o.near ? 0.06 : -0.01, inset = o.near ? INSET : 0;
    const wet = clamp((fa - w.water(a)) / 0.8, 0, 1), lo = dark * lerp(0.55, 0.8, wet);
    k.paint(o.near ? ROCK : 'stone', tint, 1, 0.3);
    const A = P(a, inset, fa - 0.25), B = P(b, inset, fb - 0.25), C = P(b, inset, tb - drop), D = P(a, inset, ta - drop);
    quad(k, [A, B, C, D], [N, N, N, N], [[a, fa], [b, fb], [b, tb], [a, ta]], [lo, lo, dark, dark], tint);
    if (w.bare) continue;
    k.paint(ROCK, 0xfff2dc, 1, 0.2);
    const E = P(b, w.depth(b) * 0.85, tb - drop), F = P(a, w.depth(a) * 0.85, ta - drop), U = [0, 1, 0], tk = o.near ? 0.55 : 1.15;
    quad(o.flat.paint(ROCK, 0xfff2dc, 1, 0.2), [D, C, E, F], [U, U, U, U], [D, C, E, F].map((q) => [q[0], q[2]]), [tk, tk, tk, tk], 0xfff2dc);
    if (!o.lod) for (const [s, e, t, f] of [[a, -1, ta, fa], [b, 1, tb, fb]]) {
      if ((e < 0 && i) || (e > 0 && i < n - 1)) continue;
      const m = [fr.dx * e, 0, fr.dz * e];
      quad(k, [P(s, inset, f - 0.25), P(s, w.depth(s) * 0.85, f - 0.25), P(s, w.depth(s) * 0.85, t - drop), P(s, inset, t - drop)], [m, m, m, m], [[0, f], [0.5, f], [0.5, t], [0, t]], [0.6, 0.6, 0.9, 0.9], 0xfff2dc);
    }
  }
}

function drawWall(o: Sink, w: Wall) {
  core(o, w);
  if (o.near) layWall(o, w, o.quality === 'ultra' || o.quality === 'high');
}


type Cover = 'shelf' | 'bed' | 'lawn' | 'top';
const COVER: Record<Cover, Finish> = {
  shelf: { layer: 'turf', ground: 'grass', tint: 0xe4f4d0 },
  bed: { layer: 'turf', ground: 'grass', tint: 0xd8f0c4 },
  lawn: { layer: 'turf', ground: 'grass' },
  top: { layer: 'turf', ground: 'grass' },
};
const MUD: Finish = { layer: 'earth', ground: 'dirt', k: 0.85 };
const LIP = 0.75;

interface Edge { line: XZ[] | null; f: number; cover: Cover; depth: number }

interface Rib {
  ax: number; az: number; ux: number; uz: number; len: number;
  s: number; o0: number;
  water: number;
  d: number[];
  y0: number[]; y1: number[];
  loose: number;
  shut: number[];
  wet: boolean; lip: number;
  end: number;
}
interface Bank { edges: Edge[]; ribs: Rib[]; side: number; k: number; beyond: (x: number, z: number) => number; inner: boolean }

const on = (r: Rib, d: number): XZ => [r.ax + r.ux * d, r.az + r.uz * d];
const back = (r: Rib, k: number) => (k + 1 < r.d.length ? r.d[k + 1] : r.len);

function rib(a: XZ, b: XZ, s: number, o0: number, water: number): Rib {
  const l = dist(a, b);
  return { ax: a[0], az: a[1], ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, len: l, s, o0, water, d: [], y0: [], y1: [], loose: 0, shut: [], wet: o0 === 0, lip: LIP, end: NaN };
}

function cross(r: Rib, line: XZ[]) {
  let best = Infinity;
  const a = on(r, -6), b = on(r, r.len + 4);
  for (let i = 0; i + 1 < line.length; i++) { const x = segX(a, b, line[i], line[i + 1]); if (x) best = Math.min(best, x[0] * (r.len + 10) - 6); }
  return best;
}

const lawn = (B: Bank, r: Rib, d: number) => lerp(r.y0[0], B.beyond(...on(r, r.len)), clamp((d - r.d[0] - 0.5) / (r.len - r.d[0] - 0.5), 0, 1));

function surf(B: Bank, r: Rib, k: number, d: number) {
  const y = raw(B, r, k, d), f = r.shut[k];
  if (!f) return y;
  const a = r.d[k], w = Math.max(1e-4, back(r, k) - a);
  return y + f * (1 - clamp((d - a) / w, 0, 1));
}
function shut(B: Bank, r: Rib, k: number, m: number) {
  if (m <= 0 || back(r, k) - r.d[k] <= 0.04) return;
  for (let j = k - 1; j >= 0; j--) if (r.d[j + 1] - r.d[j] > 0.04) { r.shut[k] = (surf(B, r, j, r.d[j + 1]) - raw(B, r, k, r.d[k])) * m; return; }
}
function raw(B: Bank, r: Rib, k: number, d: number) {
  const y = tier(B, r, k, d);
  if (B.k !== 1 || r.loose <= 0) return y;
  const g = k === r.d.length - 1 ? lerp(B.beyond(...on(r, d)), r.end, smooth(r.d[k], r.len, d)) : B.beyond(...on(r, d));
  const h = lerp(y, g, r.loose);
  return r.o0 > 0 ? lerp(r.y0[0], h, smooth(0, 3, d)) : h;
}
function tier(B: Bank, r: Rib, k: number, d: number) {
  const a = r.d[k], b = back(r, k), e = B.edges[k];
  if (e.cover === 'lawn' && r.loose > 0 && B.k === 0) return lerp(lerp(r.y0[k], r.y1[k], clamp((d - a) / Math.max(1e-4, b - a), 0, 1)), lawn(B, r, d), r.loose);
  if (e.cover === 'top') {
    const p = on(r, d), g = B.inner ? r.end : B.beyond(p[0], p[1]), lip = Math.min(LIP, (b - a) * 0.5);
    const u = clamp((d - a - lip) / Math.max(0.2, b - a - lip), 0, 1);
    const y = lerp(r.y0[k], g, B.k === 0 ? u * 0.8 + smooth(0, 1, u) * 0.2 : smooth(0, 1, u));
    return r.loose > 0 && B.k === 0 ? lerp(y, lawn(B, r, d), r.loose) : y;
  }
  if (e.cover === 'shelf') {
    const lip = Math.min(r.lip, (b - a) * 0.5);
    if (r.wet && d - a < lip) return lerp(r.water - 0.02, r.y0[k], smooth(0, lip, d - a));
    return lerp(r.y0[k], r.y1[k], clamp((d - a - lip) / Math.max(0.2, b - a - lip), 0, 1));
  }
  return lerp(r.y0[k], r.y1[k], b - a > 1e-4 ? clamp((d - a) / (b - a), 0, 1) : 0);
}

function rowsOf(B: Bank, e: Edge, far: boolean) {
  if (e.cover === 'top') return B.inner ? 2 : far ? 2 : 6;
  if (e.cover === 'shelf') return far ? 3 : 6;
  return !far && e.cover === 'lawn' ? 3 : !far && e.cover === 'bed' ? 2 : 1;
}
const rowAt = (e: Edge, r: Rib, k: number, j: number, n: number) => {
  const a = r.d[k], w = back(r, k) - a;
  if ((e.cover === 'shelf' || e.cover === 'top') && j > 0 && j < n) { const lip = Math.min(w * 0.5, e.cover === 'shelf' ? r.lip : LIP); return a + lip + ((w - lip) * (j - 1)) / (n - 1); }
  return a + (w * j) / n;
};

const PAD = -1.5;
const EDGE_Z = -409.6;

function build(c: Creek) {
  const run = c.run, L = run.len;
  const centre = (s: number, o = 0): XZ => { const p = run.at(s, o); return [p[0], p[2]]; };
  const along = (k: number, ctrl: [number, XZ][], extra: [number, XZ][] = []) => {
    const g = k ? 1 : -1, ribs: Rib[] = [];
    const list = [...ctrl.map(([s, b]) => ({ a: centre(s), b, s, o0: 0 })), ...extra.map(([o, b]) => ({ a: centre(L, o * g), b, s: L, o0: o }))];
    for (let i = 0; i + 1 < list.length; i++) {
      const A = list[i], B = list[i + 1], n = Math.max(1, Math.round(Math.max(dist(A.a, B.a), dist(A.b, B.b)) / (k ? 1.2 : 1.0)));
      for (let j = 0; j < n; j++) {
        const t = j / n, s = lerp(A.s, B.s, t), o0 = lerp(A.o0, B.o0, t);
        ribs.push(rib(centre(s, o0 * g), [lerp(A.b[0], B.b[0], t), lerp(A.b[1], B.b[1], t)], s, o0, run.water(s)));
      }
    }
    const Z = list[list.length - 1];
    ribs.push(rib(Z.a, Z.b, Z.s, Z.o0, run.water(Z.s)));
    return ribs;
  };

  const q0 = run.secs[0].st, west = centre(0, 9.5);
  const rim: XZ[] = [west, [-23.6, -416], [-23.6, EDGE_Z], [-6.4, EDGE_Z]];
  const plateau = (x: number, z: number) => {
    const g = c.grade(x, z);
    const fromSeam = (x - q0.x) * q0.nz - (z - q0.z) * q0.nx;
    const w = smooth(0.5, 5, fromSeam) * smooth(0, 2.4, x + 23.6) * smooth(0, lerp(1.0, 5, smooth(-14, -10, x)), EDGE_Z - z) * smooth(0.5, -4.5, x);
    return lerp(g, PAD, w);
  };

  const south: Bank = {
    k: 1, side: -1, beyond: plateau, inner: true,
    edges: [
      { line: null, f: 0, cover: 'shelf', depth: 0 },
      { line: FRONT.A, f: 1.15, cover: 'bed', depth: 0.6 },
      { line: FRONT.B, f: 1, cover: 'bed', depth: 0.6 },
      { line: FRONT.C, f: 1, cover: 'bed', depth: 0.6 },
      { line: FRONT.D, f: 1.05, cover: 'top', depth: 0.7 },
    ],
    ribs: along(1, [[0, west], [5, [-19.8, -420.4]], [10, [-16.2, -421.4]], [15, [-12.4, -421.8]], [20, [-9.6, -421.2]], [24, [-8.2, -420.2]], [L, [-7.2, -419.0]]],
      [[4, [-6.9, -418.4]], [7.5, [-6.6, -417.5]], [11, [-6.4, -416.2]], [16, [-6.4, -414.2]], [21, [-6.4, -412.0]], [(EDGE_Z - run.secs[run.secs.length - 1].st.z) / run.secs[run.secs.length - 1].st.nz, [-6.4, EDGE_Z]]]),
  };
  const north: Bank = {
    k: 0, side: 1, beyond: (x, z) => c.grade(x, z), inner: false,
    edges: [
      { line: null, f: 0.8, cover: 'lawn', depth: 0.55 },
      { line: FRONT.E, f: 1, cover: 'lawn', depth: 0.6 },
      { line: FRONT.G, f: 1, cover: 'top', depth: 0.6 },
    ],
    ribs: along(0, [[0, centre(0, -9.5)], [6, centre(6, -12)], [12, centre(12, -13)], [16, [-15.5, -445]], [21, [-9, -447]], [24.5, [-4.5, -447.5]], [L, centre(L, -11.8)]]),
  };
  for (const r of north.ribs) {
    const min = run.section(r.s).halves[0].o[RIM] + 0.3;
    for (let d = 6; d < r.len; d += 0.25) { const p = on(r, d); if (c.onWay(p[0], p[1], 0.6)) { r.len = Math.max(min, d - 0.3); break; } }
  }

  shapeSouth(c, south);
  shapeNorth(c, north);
  for (const B of [south, north]) {
    straighten(B);
    for (const r of B.ribs) for (let k = 1; k < B.edges.length; k++) {
      const e = k === 1 ? 21.3 : 18.3;
      shut(B, r, k, B.k ? smooth(0.3, 0.6, r.loose) : smooth(e + 1.0, e + 2.4, r.s));
    }
    ground(c, B);
  }
  overlook(c, south, rim);
  stepsOut(c, north);
  for (const e of [0, 1] as const) if (run.ends[e].closed) closeEnd(c, run, e);
  const spots: XZ[][] = [[[-24.5, -439.2]], [[-4.2, -411.4]]];
  c.trees((t) => {
    const k = onTiers(north, t.x, t.z) ? 0 : inPad(t.x, t.z, 0.8) || onTiers(south, t.x, t.z) ? 1 : -1;
    if (k < 0) return;
    const to = spots[k].shift();
    if (to) t.move(to[0], to[1]); else t.remove();
  });
}

function onTiers(B: Bank, x: number, z: number) {
  const n = B.edges.length - 1;
  for (let i = 0; i + 1 < B.ribs.length; i++) {
    const A = B.ribs[i], Z = B.ribs[i + 1];
    if (inRing([on(A, A.d[0] - 0.5), on(Z, Z.d[0] - 0.5), on(Z, Z.d[n] + 1), on(A, A.d[n] + 1)], x, z)) return true;
  }
  return false;
}

const blur = (v: number[], m: number) => v.map((_, i) => { let t = 0, w = 0; for (let j = -m; j <= m; j++) { const q = v[clamp(i + j, 0, v.length - 1)], e = m + 1 - Math.abs(j); t += q * e; w += e; } return t / w; });
const shoreAt = (run: Run, s: number, k: number) => run.section(s).halves[k].o[SHORE];

function share(B: Bank, r: Rib, base: number, top: number, from: number) {
  const n = B.edges.length, w = B.edges.map((e, k) => (k < from ? 0 : e.f * (k === n - 1 ? 1 : smooth(0.1, 1.0, back(r, k) - r.d[k]))));
  const total = w.reduce((t, v) => t + v, 0) || 1;
  let acc = 0;
  for (let k = from; k < n; k++) { acc += w[k]; r.y0[k] = lerp(base, top, acc / total); }
}
function soften(B: Bank) {
  for (let k = 0; k < B.edges.length; k++) { const v = blur(B.ribs.map((r) => r.y0[k]), B.k ? 2 : 1); B.ribs.forEach((r, i) => { r.y0[k] = k ? Math.max(v[i], r.y0[k - 1]) : v[i]; }); }
}

function shapeSouth(c: Creek, B: Bank) {
  const run = c.run, n = B.edges.length, ribs = B.ribs, L = run.len;
  const open0 = run.sAt('x', -12), open1 = run.sAt('x', -7);
  const h0 = run.secs[0].halves[1], h1 = run.secs[run.secs.length - 1].halves[1];
  for (const r of ribs) {
    const sh = shoreAt(run, r.s, 1), q = run.section(r.s).st, across = Math.max(0.2, r.ux * q.nx + r.uz * q.nz);
    const shore = Math.max(0, (sh - r.o0) / across);
    r.wet = r.o0 <= sh + 1e-6; r.lip = r.wet ? Math.min(2.5, LIP / across) : 0.01;
    r.d = B.edges.map((e) => (e.line ? cross(r, e.line) : shore));
    for (let k = 1; k < n; k++) r.d[k] = clamp(r.d[k] === Infinity ? r.d[k - 1] : r.d[k], r.d[k - 1], r.len - 1);
    if (r.o0 === 0) r.d[1] = lerp(r.d[0], r.d[1], smooth(open0, open1, r.s));
    if (r.s > L - 8 && r.d[2] - r.d[1] < 0.5) r.d[1] = r.d[2];
    if (r.o0 > 0) r.d[1] = r.d[2];
    for (let k = 2; k < n; k++) r.d[k] = Math.max(r.d[k], r.d[k - 1]);
    const w = smooth(0.4, 7, r.s);
    if (w < 1) [h0.o[SHORE], h0.o[SHORE], h0.o[SHORE], h0.o[5], h0.o[7]].forEach((d, k) => { r.d[k] = lerp(d, r.d[k], w); });
  }
  const dry = (r: Rib) => r.o0 > h1.o[5] - 1.5;
  for (const r of ribs) {
    const open = smooth(0, 1.5, r.d[1] - r.d[0] + r.o0);
    const top = B.beyond(...on(r, r.d[n - 1] + 0.8));
    r.y0[0] = r.water + 0.6;
    share(B, r, lerp(r.water, r.water + 0.6, open), top, 1);
    if (r.o0 > 0) {
      const sink = smooth(EDGE_Z - 1, EDGE_Z - 6.5, on(r, r.d[2])[1]);
      for (let k = 1; k < n; k++) r.y0[k] = lerp(B.beyond(...on(r, r.d[k])), r.y0[k], sink);
      r.loose = 1 - sink;
    }
  }
  soften(B);
  for (const r of ribs) {
    for (let k = 0; k < n; k++) {
      const w = back(r, k) - r.d[k], room = k + 1 < n ? Math.max(0, r.y0[k + 1] - r.y0[k]) : 0;
      r.y1[k] = r.y0[k] + Math.min(room * 0.4, 0.03 * w);
    }
    const w = smooth(0.4, 7, r.s);
    if (w < 1) [h0.y[3], h0.y[3], h0.y[3], h0.y[6], h0.y[RIM]].forEach((y, k) => { r.y0[k] = lerp(y, r.y0[k], w); r.y1[k] = lerp(y, r.y1[k], w); });
    const east = smooth(L - 5, L, r.s);
    r.y0[0] = lerp(r.y0[0], h1.y[3], east); r.y1[0] = lerp(r.y1[0], h1.y[5], east);
    if (dry(r)) {
      const t = smooth(h1.o[5] - 1.5, h1.o[5] + 1.5, r.o0), g = c.grade(...on(r, 0));
      r.y0[0] = lerp(r.y0[0], g, t);
      r.y1[0] = lerp(r.y1[0], Math.max(g, r.y0[2] - 0.75 * (1 - r.loose)), t);
    }
    if (r.d[2] - r.d[1] < 0.05) r.y0[1] = r.y1[1] = r.y1[0];
  }
}

function shapeNorth(c: Creek, B: Bank) {
  const run = c.run, n = B.edges.length, ribs = B.ribs, L = run.len;
  const h0 = run.secs[0].halves[0], h1 = run.secs[run.secs.length - 1].halves[0];
  const e1 = 21.3, e2 = 18.3, last = [0, 5.2, 7];
  for (const r of ribs) {
    r.d = B.edges.map((e, k) => {
      if (!e.line) return shoreAt(run, r.s, 0);
      const v = r.s > (k === 1 ? e1 : e2) + 2.6 ? Infinity : cross(r, e.line);
      if (v < Infinity) last[k] = Math.min(v, r.len - 1.5);
      return last[k];
    });
    for (let k = 1; k < n; k++) r.d[k] = clamp(r.d[k], r.d[k - 1], r.len - 1.5);
    const w = smooth(0.4, 6, r.s);
    if (w < 1) [h0.o[SHORE], h0.o[5], h0.o[7]].forEach((d, k) => { r.d[k] = lerp(d, r.d[k], w); });
  }
  const tops = blur(ribs.map((r) => c.grade(...on(r, r.len))), 4);
  ribs.forEach((r, i) => {
    const top = Math.max(r.water + 2.4, Math.min(tops[i] + 0.15, c.grade(...on(r, Math.min(r.d[2], 7))) + 0.8));
    share(B, r, r.water, top, 0);
    const f2 = smooth(e2 + 1.0, e2 + 2.4, r.s), f1 = smooth(e1 + 1.0, e1 + 2.4, r.s), low = r.water + 0.5;
    r.y0[2] = lerp(r.y0[2], r.y0[1], f2);
    for (let k = 0; k < n; k++) r.y0[k] = lerp(r.y0[k], low, f1);
    r.loose = smooth(e1 + 1.2, e1 + 3.2, r.s);
  });
  soften(B);
  for (const r of ribs) {
    for (let k = 0; k < n; k++) r.y1[k] = r.y0[k] + (k + 1 < n ? Math.min(Math.max(0, r.y0[k + 1] - r.y0[k]) * 0.3, 0.05 * (back(r, k) - r.d[k])) : 0);
    const w = smooth(0.4, 6, r.s);
    if (w < 1) [h0.y[3], h0.y[6], h0.y[RIM]].forEach((y, k) => { r.y0[k] = lerp(y, r.y0[k], w); r.y1[k] = lerp(y, r.y1[k], w); });
    const east = smooth(L - 3, L, r.s);
    if (east > 0) for (let k = 0; k < n; k++) { r.y0[k] = lerp(r.y0[k], h1.y[3], east); r.y1[k] = lerp(r.y1[k], h1.y[3], east); }
  }
}

function straighten(B: Bank) {
  const ribs = B.ribs, n = B.edges.length, cuts = cutsOf(ribs);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const A = ribs[cuts[i]], Z = ribs[cuts[i + 1]];
    for (let j = cuts[i] + 1; j < cuts[i + 1]; j++) {
      const r = ribs[j], f = r.o0 > 0 && !r.wet && !A.wet ? 0 : cross(r, [on(A, A.d[0]), on(Z, Z.d[0])]), b = cross(r, [on(A, A.len), on(Z, Z.len)]);
      if (b < Infinity) r.len = b;
      if (f < Infinity) { r.d[0] = Math.max(0, f); for (let k = 1; k < n; k++) r.d[k] = Math.max(r.d[k], r.d[k - 1]); }
    }
    if (!B.inner) continue;
    const a = on(A, A.len), z = on(Z, Z.len), ya = B.beyond(...a), yz = B.beyond(...z);
    for (let j = cuts[i]; j <= cuts[i + 1]; j++) ribs[j].end = lerp(ya, yz, dist(a, on(ribs[j], ribs[j].len)) / (dist(a, z) || 1));
  }
}
function cutsOf(ribs: Rib[]) {
  const n = ribs.length - 1, turn = ribs.findIndex((r) => !r.wet), stops = turn > 0 ? [0, turn, n] : [0, n], out = [0];
  for (let s = 0; s + 1 < stops.length; s++) {
    const len = stops[s + 1] - stops[s], m = Math.max(1, Math.round(len / 3));
    for (let i = 1; i <= m; i++) out.push(stops[s] + Math.round((i * len) / m));
  }
  return out;
}

function below(c: Creek, B: Bank, r: Rib, k: number) {
  for (let j = k - 1; j >= 0; j--) if (r.d[j + 1] - r.d[j] > 0.04) return surf(B, r, j, r.d[j + 1]);
  return r.wet ? r.water - 0.35 : c.grade(...on(r, -0.3));
}
const carries = (r: Rib, k: number) => back(r, k) - r.d[k] > 0.04;

function sampler(ss: number[], v: number[]) {
  return (s: number) => {
    let i = 0;
    while (i < ss.length - 2 && ss[i + 1] < s) i++;
    return lerp(v[i], v[i + 1], clamp((s - ss[i]) / (ss[i + 1] - ss[i] || 1), 0, 1));
  };
}

function wallsOf(c: Creek, B: Bank): Wall[] {
  const out: Wall[] = [];
  B.edges.forEach((e, k) => {
    if (e.cover === 'shelf') return;
    let run: { p: XZ; t: number; f: number; d: number; w: number }[] = [];
    const flush = () => {
      if (run.length > 1) {
        const line = new Line(run.map((q) => q.p)), ss = Array.from(line.s);
        if (line.len > 0.8) out.push({ line, side: B.side, top: sampler(ss, run.map((q) => q.t)), foot: sampler(ss, run.map((q) => q.f)), depth: sampler(ss, run.map((q) => q.d)), water: sampler(ss, run.map((q) => q.w)), seed: 100 * B.k + k * 7 + out.length });
      }
      run = [];
    };
    B.ribs.forEach((r, i) => {
      const t = surf(B, r, k, r.d[k]), f = below(c, B, r, k), p = on(r, r.d[k]);
      const live = carries(r, k) && t - f > 0.12 && !(B.k && r.loose >= 0.6);
      const q = { p, t, f: Math.min(f, t), d: Math.min(e.depth, Math.max(0.3, back(r, k) - r.d[k])), w: r.water };
      const last = run[run.length - 1];
      if (live) {
        if (!last && i > 0) { const o = B.ribs[i - 1], g = surf(B, o, k, o.d[k]); run.push({ p: on(o, o.d[k]), t: g, f: g - 0.02, d: 0.4, w: o.water }); }
        if (!last || dist(last.p, p) > 0.15) run.push(q);
      } else if (last) {
        if (dist(last.p, p) > 0.15) run.push({ ...q, f: t - 0.02 });
        flush();
      }
    });
    flush();
  });
  return out;
}

interface Soup { pos: number[]; idx: number[] }
function addQuad(m: Soup, a: V, b: V, c: V, d: V) {
  const i = m.pos.length / 3;
  m.pos.push(...a, ...b, ...c, ...d);
  m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
const P3 = (r: Rib, d: number, y: number): V => [r.ax + r.ux * d, y, r.az + r.uz * d];

function sheet(o: Sink, grid: V[][], f: (i: number, j: number) => Finish, shade: (i: number, j: number) => number = () => 1, skip: (i: number, j: number) => boolean = () => false) {
  const g = o.world.g, R = grid.length, C = grid[0].length, ids = new Map<string, number>(), tags = new Map<Finish, number>();
  const vert = (i: number, j: number, fin: Finish) => {
    let tag = tags.get(fin); if (tag === undefined) tags.set(fin, (tag = tags.size));
    const key = `${i},${j},${tag}`, had = ids.get(key);
    if (had !== undefined) return had;
    const p = grid[i][j], l = grid[Math.max(0, i - 1)][j], r = grid[Math.min(R - 1, i + 1)][j], u = grid[i][Math.max(0, j - 1)], v = grid[i][Math.min(C - 1, j + 1)];
    const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = v[0] - u[0], by = v[1] - u[1], bz = v[2] - u[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-6 || ny / len < 0.5) { nx = 0; ny = 1; nz = 0; } else { nx /= len; ny /= len; nz /= len; }
    const s: Mesh = surface(o, fin, p[0], p[2], shade(i, j));
    const id = s.v(p[0], p[1], p[2], nx, ny, nz, p[0], p[2]);
    ids.set(key, id);
    return id;
  };
  for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) {
    if (skip(i, j)) continue;
    const fin = f(i, j), a = vert(i, j, fin), b = vert(i + 1, j, fin), c = vert(i + 1, j + 1, fin), d = vert(i, j + 1, fin);
    g.up(a, b, c); g.up(a, c, d);
  }
}
function seal(o: Sink, a: V, b: V, c: V, d: V) {
  const g = surface(o, COVER.lawn, a[0], a[2], 0.95);
  const i = [a, b, c, d].map((p) => g.v(p[0], p[1], p[2], 0, 1, 0, p[0], p[2]));
  g.idx.push(i[0], i[1], i[2], i[0], i[2], i[3], i[0], i[2], i[1], i[0], i[3], i[2]);
}
const every = (n: number, stride: number) => { const out: number[] = []; for (let i = 0; i < n - 1; i += stride) out.push(i); out.push(n - 1); return out; };

function ground(c: Creek, B: Bank) {
  const ribs = B.ribs, n = B.edges.length;
  const cuts = cutsOf(ribs);
  for (let q = 0; q + 1 < cuts.length; q++) {
    const m: Soup = { pos: [], idx: [] };
    for (let i = cuts[q]; i < cuts[q + 1]; i++) {
      const A = ribs[i], Z = ribs[i + 1];
      for (let k = 0; k < n; k++) {
        const e = B.edges[k], rows = rowsOf(B, e, false);
        if (back(A, k) - A.d[k] < 1e-3 && back(Z, k) - Z.d[k] < 1e-3) continue;
        const fa = below(c, B, A, k), fz = below(c, B, Z, k), ta = surf(B, A, k, A.d[k]), tz = surf(B, Z, k, Z.d[k]);
        if (e.cover !== 'shelf' && Math.max(ta - fa, tz - fz) > 0.05) addQuad(m, P3(A, A.d[k], fa), P3(Z, Z.d[k], fz), P3(Z, Z.d[k], tz), P3(A, A.d[k], ta));
        for (let j = 0; j < rows; j++) {
          const a0 = rowAt(e, A, k, j, rows), a1 = rowAt(e, A, k, j + 1, rows), z0 = rowAt(e, Z, k, j, rows), z1 = rowAt(e, Z, k, j + 1, rows);
          addQuad(m, P3(A, a0, surf(B, A, k, a0)), P3(Z, z0, surf(B, Z, k, z0)), P3(Z, z1, surf(B, Z, k, z1)), P3(A, a1, surf(B, A, k, a1)));
        }
      }
    }
    const A = ribs[cuts[q]], Z = ribs[cuts[q + 1]];
    const ring: XZ[] = [on(A, A.d[0]), on(Z, Z.d[0]), on(Z, Z.len), on(A, A.len)];
    c.reshape({ ring, pos: m.pos, idx: m.idx, finish: null, edge: null, key: 'grass', cutPaths: true });
    c.clearPlants(ring);
  }
  const skirt: V[][] = [], joins: [XZ, XZ, number][][] = [];
  const edge = (pts: [XZ, XZ, number][]) => {
    if (pts.length > 1) joins.push(pts);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, o, y] = pts[i], [p2, o2, y2] = pts[i + 1], g = c.ground(...o), g2 = c.ground(...o2);
      if (Math.max(Math.abs(g - y), Math.abs(g2 - y2)) < 0.02) continue;
      const s = y + y2 > g + g2 ? 1 : -1, l = dist(p, o) || 1;
      skirt.push([[p[0], Math.min(g, y) - 0.3, p[1]], [p2[0], Math.min(g2, y2) - 0.3, p2[1]], [p2[0], Math.max(g2, y2), p2[1]], [p[0], Math.max(g, y), p[1]], [((o[0] - p[0]) / l) * s, 0, ((o[1] - p[1]) / l) * s]]);
    }
  };
  for (const [i, sg] of [[0, -1], [ribs.length - 1, 1]]) {
    const r = ribs[i], ox = -r.uz * B.side * sg, oz = r.ux * B.side * sg;
    const pts: [XZ, XZ, number][] = [];
    for (let k = 0; k < n; k++) if (carries(r, k)) for (let j = 0, m = rowsOf(B, B.edges[k], false); j <= m; j++) for (const d of [clamp(rowAt(B.edges[k], r, k, j, m), r.d[k] + 0.01, back(r, k) - 0.01)]) { const p = on(r, d); pts.push([p, [p[0] + ox * 0.3, p[1] + oz * 0.3], surf(B, r, k, d)]); }
    edge(pts);
  }
  edge(ribs.filter((r) => r.o0 > 0 && r.d[0] === 0).map((r): [XZ, XZ, number] => { const k = r.d.findIndex((_, j) => carries(r, j)); return [on(r, 0), on(r, -0.3), surf(B, r, k, 0)]; }));
  const sk: Soup = { pos: [], idx: [] };
  for (const q of skirt) addQuad(sk, q[0], q[1], q[2], q[3]);
  c.mesh(sk.pos, sk.idx, false);

  const walls = wallsOf(c, B);
  const mid = on(ribs[ribs.length >> 1], 6);
  c.draw(mid[0], mid[1], (o) => {
    const far = o.lod > 0, I = far ? cutsOf(ribs) : every(ribs.length, 1);
    for (let k = 0; k < n; k++) {
      const e = B.edges[k], rows = rowsOf(B, e, far);
      const grid = I.map((i) => { const r = ribs[i]; return Array.from({ length: rows + 1 }, (_, j) => { const d = rowAt(e, r, k, j, rows); return P3(r, d, surf(B, r, k, d) - (e.cover !== 'shelf' && j === 0 && surf(B, r, k, d) - below(c, B, r, k) > 0.3 ? 0.04 : 0)); }); });
      if (k > 0) for (let i = 0; i + 1 < I.length; i++) {
        const A = ribs[I[i]], Z = ribs[I[i + 1]];
        if (!carries(A, k) && !carries(Z, k)) continue;
        const fa = below(c, B, A, k), fz = below(c, B, Z, k), ta = grid[i][0][1], tz = grid[i + 1][0][1];
        if (far && Math.max(Math.abs(ta - fa), Math.abs(tz - fz)) < 0.03) continue;
        if (Math.min(ta - fa, tz - fz) > 0.3 && carries(A, k) && carries(Z, k) && A.loose < 0.3 && Z.loose < 0.3) continue;
        seal(o, P3(A, A.d[k], Math.min(fa, ta) - 0.1), P3(Z, Z.d[k], Math.min(fz, tz) - 0.1), P3(Z, Z.d[k], Math.max(fz, tz)), P3(A, A.d[k], Math.max(fa, ta)));
      }
      sheet(o, grid, (i, j) => (e.cover !== 'shelf' ? COVER[e.cover] : j === 0 && ribs[I[i]].wet && ribs[I[i + 1]].wet ? MUD : ribs[I[i]].o0 > 9.5 ? COVER.lawn : COVER.shelf),
        (i, j) => { const r = ribs[I[i]], d = back(r, k); return (e.cover === 'bed' || e.cover === 'lawn') && j === rows && surf(B, r, k + 1, d) - surf(B, r, k, d) > 0.2 ? 0.9 : 1; },
        (i) => { const A = ribs[I[i]], Z = ribs[I[i + 1]]; return back(A, k) - A.d[k] < 1e-3 && back(Z, k) - Z.d[k] < 1e-3; });
      if (e.cover === 'top' && !B.inner && !far) {
        sheet(o, I.map((i, t) => { const r = ribs[i], p = on(r, r.len - 0.2), q = on(r, r.len + 0.5); return [[p[0], grid[t][rows][1] + 0.01, p[1]], [q[0], c.grade(q[0], q[1]) - 0.04, q[1]]]; }), () => COVER.top);
      }
      if (e.cover === 'shelf') {
        const J = I.filter((i) => ribs[i].wet);
        sheet(o, J.map((i) => { const r = ribs[i]; return [P3(r, Math.max(r.o0 > 0 ? 0 : -9, r.d[0] - 1.6 * r.lip), r.water - 0.5), P3(r, r.d[0], r.water - 0.02)]; }), () => MUD,
          undefined, (i) => back(ribs[J[i]], 0) - ribs[J[i]].d[0] < 0.05 && back(ribs[J[i + 1]], 0) - ribs[J[i + 1]].d[0] < 0.05);
      }
    }
    for (const w of walls) drawWall(o, w);
    if (!far) {
      for (const [a, b, cc, d] of skirt) seal(o, a, b, cc, d);
      for (const J of joins) sheet(o, J.map(([p, q, y]) => {
        const g = c.ground(...q), near = Math.abs(g - y) < 0.25, at = (t: number, h: number): V => [lerp(p[0], q[0], t), h, lerp(p[1], q[1], t)];
        const out = c.ground(lerp(p[0], q[0], 1.6), lerp(p[1], q[1], 1.6));
        return [at(-0.8, y - 0.03), at(0, (near ? Math.max(y, g) : y) + 0.015), at(1.6, (Math.abs(out - y) < 0.3 ? out : y) - 0.03)];
      }), () => COVER.lawn);
    }
  });
  plant(c, B);
}


type Plant = { kind: Copy['kind']; x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw?: number; color?: number };

function stations(B: Bank, k: number, gap: number, min: number, at = 0.5) {
  const out: { r: Rib; d: number; w: number; yaw: number }[] = [], e = B.edges[k];
  let acc = gap * 0.5, prev: XZ | null = null;
  for (let i = 1; i < B.ribs.length - 1; i++) {
    const r = B.ribs[i], a = r.d[k] + e.depth + 0.2, b = back(r, k), w = b - a;
    if (w < min || (B.k && r.loose > 0.4)) { prev = null; continue; }
    const d = a + w * at, p = on(r, d);
    if (prev) acc += dist(prev, p);
    prev = p;
    if (acc < gap) continue;
    acc = 0;
    const A = on(B.ribs[i - 1], B.ribs[i - 1].d[k]), Z = on(B.ribs[i + 1], B.ribs[i + 1].d[k]);
    out.push({ r, d, w, yaw: Math.atan2(-(Z[1] - A[1]), Z[0] - A[0]) });
  }
  return out;
}

function plant(c: Creek, B: Bank) {
  const R = c.rng(`plant${B.k}`), out: Plant[] = [];
  const add = (kind: Copy['kind'], r: Rib, k: number, d: number, w: number, h = w, dep = w, yaw?: number, color?: number) => {
    const p = on(r, d);
    out.push({ kind, x: p[0], y: surf(B, r, k, d) - 0.03, z: p[1], sx: w, sy: h, sz: dep, yaw, color });
  };
  B.edges.forEach((e, k) => {
    if (e.cover === 'bed') {
      for (const q of stations(B, k, 1.9, 0.4)) {
        add('cover', q.r, k, q.d, 1.15, 1.6 + R() * 0.8, clamp((q.w - 0.4) / 2.6, 0.18, 0.8), q.yaw);
        const p = on(q.r, q.d), m = noise(p[0] / 4.5, p[1] / 4.5, 40 + k);
        if (m > 0.55) add('hosta', q.r, k, q.d + (R() - 0.3) * q.w * 0.3, 0.7 + R() * 0.3, 0.55 + R() * 0.2);
        else if (m < 0.45 || R() < 0.4) add('fountain', q.r, k, q.d + (R() - 0.5) * q.w * 0.3, 0.8 + R() * 0.4, 0.38 + R() * 0.15);
      }
      for (const q of stations(B, k, 9, 0.6, 0)) if (R() < 0.7) add('trail', q.r, k, q.r.d[k] + 0.5, 0.8, 0.6, 0.8);
    } else if (e.cover === 'shelf') {
      for (const [at, gap] of [[0.35, 1.5], [0.62, 1.6], [0.88, 2.0]]) for (const q of stations(B, k, gap, 1.6, at)) {
        if (q.r.o0 > 9) continue;
        const d = q.d + (R() - 0.5) * 0.6, p = on(q.r, d), m = noise(p[0] / 4, p[1] / 4, 31);
        if (m > 0.6) add('reed', q.r, k, d, 1.3, 0.6 + R() * 0.15);
        else if (m < 0.3 && R() < 0.5) add('drift_cone', q.r, k, d, 0.9, 0.9, 0.9, undefined, 0xc8a434);
        else add('fountain', q.r, k, d, 1.3 + R() * 0.3, 0.7 + R() * 0.25);
      }
    } else if (e.cover === 'lawn') {
      for (const q of stations(B, k, 2.5, 0.5, 0.92)) if (q.r.loose < 0.3 && R() < 0.45) add('fountain', q.r, k, q.d, 0.45 + R() * 0.25, 0.3 + R() * 0.15);
    }
  });
  c.copies(out.slice(0, B.k ? 90 : 10));
}

function closeEnd(c: Creek, run: Run, e: 0 | 1) {
  const q = run.secs[e ? run.secs.length - 1 : 0], into = e ? -1 : 1;
  const dx = q.st.nz * into, dz = -q.st.nx * into;
  const at = (o: number): XZ => [q.st.x + q.st.nx * o, q.st.z + q.st.nz * o];
  const l = q.halves[0].o[SHORE] + 0.3, r = q.halves[1].o[SHORE] + 0.3;
  const line = new Line([at(-l), at(r)]);
  const [, , ux, uz] = line.at(0), side = -uz * dx + ux * dz > 0 ? 1 : -1;
  const top = (s: number) => { const p = line.pt(s); return Math.max(q.level + 0.6, c.grade(p[0] - dx * 0.5, p[1] - dz * 0.5)) + 0.1; };
  const w: Wall = { line, side, top, foot: () => q.level - 0.35, depth: () => 0.7, water: () => q.level, seed: 900 + e };
  run.ownEnd(e);
  c.draw(q.st.x, q.st.z, (o) => drawWall(o, w));
}

function stepsOut(c: Creek, B: Bank) {
  const r = B.ribs.reduce((a, b) => (Math.abs(b.s - (c.run.len - 2.2)) < Math.abs(a.s - (c.run.len - 2.2)) ? b : a));
  const top = r.y0[0], lo = r.water - 0.3;
  const steps = [1, 2].map((i) => { const p = on(r, r.d[0] - 0.25 - (2 - i) * 0.5); return { x: p[0], z: p[1], y: lerp(lo, top, i / 3) }; });
  for (const q of steps) {
    const ring: XZ[] = [[-0.8, -0.27], [0.8, -0.27], [0.8, 0.3], [-0.8, 0.3]].map(([u, w]): XZ => [q.x + r.uz * u + r.ux * w, q.z - r.ux * u + r.uz * w]);
    c.platform(ring, q.y);
  }
  c.draw(steps[0].x, steps[0].z, (o) => {
    if (o.lod) return;
    const R = rng(77), k = o.near ? o.fine(steps[0].x, steps[0].z) : o.mid;
    for (const q of steps) {
      const dx = r.uz, dz = -r.ux;
      for (const [u, len] of [[-0.42, 0.8], [0.4, 0.84]]) stone(k, { x: q.x + dx * u - r.ux * 0.25, z: q.z + dz * u - r.uz * 0.25, dx, dz, ox: -r.ux, oz: -r.uz, len, y0: q.y - 0.9, y1: q.y, depth: 0.6, out: 0.02, cap: true, k: 0.95, tint: 0xd8d4bc, rich: o.near, lean: 0 }, R);
    }
  });
}


const PAVING: [number, number, number, number][] = [
  [-16.5, -413.3, -13.85, EDGE_Z],
  [-16.1, EDGE_Z, -13.9, -409.0],
  [-20.75, -413.4, -16.5, -410.6],
  [-16.5, -417.05, -8.6, -413.3],
  [-15.6, -418.9, -8.35, -417.05],
  [-13.75, -420.1, -10.15, -418.9],
  [-8.6, -417.05, -7.75, -415.3],
];
const inPad = (x: number, z: number, m = 0) => PAVING.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m);

const SEAT: XZ[] = [[-16.5, -409.9], [-16.5, -410.6], [-20.75, -410.6], [-20.75, -413.4], [-16.5, -413.4], [-16.5, -417.05], [-15.6, -417.05], [-15.6, -418.9], [-13.75, -418.9], [-13.75, -420.1], [-10.15, -420.1], [-10.15, -418.9], [-8.35, -418.9], [-8.35, -417.05], [-7.75, -417.05], [-7.75, -415.3], [-8.6, -415.3], [-8.6, -413.3], [-13.85, -413.3], [-13.85, -410.2], [-9, -410.2]];
const SEAT_SOUTH: XZ[][] = [[[-16.5, -404.2], [-16.5, -406.0], [-17.6, -406.0], [-17.6, -408.0], [-16.5, -408.0], [-16.5, -409.9]]];

function overlook(c: Creek, B: Bank, rim: XZ[]) {
  const hub: XZ = [-14.5, -415.5], cuts = cutsOf(B.ribs);
  const loop: XZ[] = cuts.map((i) => on(B.ribs[i], B.ribs[i].len));
  const outer = rim.slice().reverse();
  for (let i = 0; i + 1 < outer.length; i++) {
    const a = outer[i], b = outer[i + 1], m = Math.max(1, Math.round(dist(a, b) / 2.5));
    for (let j = 1; j < m + (i + 2 < outer.length ? 1 : 0); j++) loop.push([lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)]);
  }
  loop.push(loop[0]);
  const rings = (fr: number[]) => loop.map((p) => fr.map((t) => { const x = lerp(hub[0], p[0], t), z = lerp(hub[1], p[1], t); return [x, B.beyond(x, z), z]; }));
  const grid = rings([0, 0.35, 0.6, 0.78, 0.9, 1]);
  for (let i = 0; i + 1 < loop.length; i++) {
    const m: Soup = { pos: [], idx: [] };
    for (let j = 0; j + 1 < grid[i].length; j++) addQuad(m, grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
    c.reshape({ ring: [hub, loop[i], loop[i + 1]], pos: m.pos, idx: m.idx, finish: null, edge: null, key: 'grass', cutPaths: true });
  }
  c.clearPlants(loop.slice(0, -1));
  const far = rings([0, 0.78, 1]);

  c.remove(...c.find('uiuc-wall:-12.9_-419.5'), ...c.find('uiuc-wall:-11.5_-406.6'));
  const walls: Wall[] = [];
  const H = 0.48, T = 0.5;
  for (const pts of [SEAT, ...SEAT_SOUTH]) for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], l = dist(a, b), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, ext = T / 2;
    const A: XZ = [a[0] - ux * ext, a[1] - uz * ext], Z: XZ = [b[0] + ux * ext, b[1] + uz * ext];
    const g0 = c.ground(...a), g1 = c.ground(...b), lo = Math.min(g0, g1), top = Math.max(g0, g1) + H;
    const base: V3[] = [[a[0], lo, a[1]], [b[0], lo, b[1]]];
    c.wall(base, top - lo, T);
    for (const side of [1, -1]) {
      const off = (p: XZ): XZ => [p[0] - uz * side * T / 2, p[1] + ux * side * T / 2];
      walls.push({ line: new Line([off(A), off(Z)]), side, top: () => top, foot: () => lo - 0.1, depth: () => (side > 0 ? T : 0.12), water: () => -100, seed: 500 + walls.length, plain: true, bare: side < 0 });
    }
  }

  const benches: [number, number, number, number][] = [[-19.9, -412, 1, 0], [-15.7, -415.2, 1, 0], [-11.95, -419.35, 0, 1]];
  for (const [x, z, fx, fz] of benches) c.box(x, c.ground(x, z), z, 1.8, 0.85, 0.6, Math.atan2(fx, fz));

  c.draw(-14, -416, (o) => {
    sheet(o, o.lod ? far : grid, () => COVER.top);
    const g = surface(o, { layer: 'concrete', ground: 'sidewalk' }, -14, -416);
    g.bias = 3;
    for (const [x0, z0, x1, z1] of PAVING) {
      const nx = Math.max(1, Math.ceil((x1 - x0) / (o.lod ? 9 : 1.6))), nz = Math.max(1, Math.ceil((z1 - z0) / (o.lod ? 9 : 1.2)));
      const v = (i: number, j: number) => { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz); return g.v(x, c.ground(x, Math.min(z, EDGE_Z - 0.02)) + 0.03, z, 0, 1, 0, x, z); };
      const ids = Array.from({ length: nx + 1 }, (_, i) => Array.from({ length: nz + 1 }, (_, j) => v(i, j)));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { g.up(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1]); g.up(ids[i][j], ids[i + 1][j + 1], ids[i][j + 1]); }
    }
    for (const w of walls) drawWall(o, w);
    if (!o.lod) for (const [x, z, fx, fz] of benches) bench(o.mid, x, c.ground(x, z) + 0.02, z, Math.atan2(fx, fz));
  });

  const out: Plant[] = [];
  const put = (kind: Copy['kind'], x: number, z: number, s: number, color?: number) => out.push({ kind, x, y: c.ground(x, z) - 0.04, z, sx: s, sy: s, sz: s, color });
  put('viburnum', -18.4, -419.4, 0.8); put('yew', -17.6, -414.6, 0.75); put('hydrangea', -20.2, -415.0, 0.8, 0xbcbeae);
  put('privet', -9.2, -412.3, 0.7); put('boxwood', -10.9, -411.9, 0.8); put('hydrangea', -12.6, -412.2, 0.7, 0xa4b0d4);
  put('drift_salvia', -17.4, -420.4, 0.9, 0x6a6290); put('drift_salvia', -8.0, -419.6, 0.8, 0x72689a); put('drift_cone', -21.9, -412.2, 1, 0xc8a434);
  put('hosta', -15.0, -420.4, 1); put('hosta', -9.3, -420.3, 1); put('fern', -21.6, -416.6, 1.1);
  for (const [x, z] of [[-18.4, -416.6], [-21.6, -416.0], [-16.6, -420.6], [-12, -421.3], [-7.0, -417.6], [-9.0, -411.8]]) out.push({ kind: 'cover', x, y: c.ground(x, z) - 0.02, z, sx: 0.9, sy: 1.4, sz: 0.6, yaw: 0 });
  c.copies(out);
}

function bench(k: Kit, x: number, y: number, z: number, yaw: number) {
  k.frame(x, y, z, yaw);
  k.paint('painted', 0x26292a, 1, 0.2);
  for (const s of [-0.75, 0.75]) {
    k.box(s, 0, 0.2, 0.06, 0.42, 0.06); k.box(s, 0, -0.22, 0.06, 0.85, 0.06);
    k.box(s, 0.38, 0, 0.06, 0.05, 0.5); k.box(s, 0.62, 0, 0.07, 0.04, 0.48); k.box(s, 0.42, 0.2, 0.05, 0.2, 0.05);
  }
  k.paint('timber', 0xd8b088, 1, 0.3);
  for (let i = 0; i < 4; i++) k.box(0, 0.43, -0.17 + i * 0.12, 1.8, 0.04, 0.1, true);
  for (let i = 0; i < 3; i++) k.box(0, 0.54 + i * 0.12, -0.18, 1.8, 0.1, 0.035, true);
  k.frame(0, 0, 0, 0);
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  blend: 4,
  exits: false,
  guards: false,
  banks: [
    { side: 'left', mode: 'lowered', profile: { edge: 'stone', shape: [[0, 0.5, true], [0.4, 0.5]] } },
    { side: 'right', mode: 'lowered', profile: { edge: 'stone', shape: [[0, 0.6, true], [0.4, 0.6]] } },
    { side: 'right', mode: 'lowered', from: 17, profile: { edge: 'natural', shape: [[0.7, 0.6], [1, 0.6]] } },
  ],
  water: { depth: 0.45, speed: 0.2, rough: 0.1 },
  build(c) { if (c.mode === 'lowered') build(c); },
};
