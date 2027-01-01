
import { clipMesh } from '../../cuts/clip.ts';
import { overlap, type Cell } from '../../cuts/shape.ts';
import { Kit, type V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { Mesh } from '../../mesh.ts';
import { Line, bbox, clamp, dedupe, hash2, hashStr, lerp, miters, rng, smooth } from '../../util.ts';
import type { Creek, Run as CreekRun, V3 } from '../build.ts';
import { FOOT, RIM, SHORE, SIDES, soft, type Half, type Section } from '../course.ts';
import { budgetOf } from '../cost.ts';
import { climbable, exitAt, exitFloor, planExits, type Exit } from '../escape.ts';
import { onHalf, point } from '../field.ts';
import { drawn, quad, surface } from '../lining.ts';
import type { Reshape } from '../patch.ts';
import type { EdgeKind, Finish, Side, XZ } from '../types.ts';
import { creekAsFinish, creekLook, creekShade, creekFinish, creekMat, creekPaint, creekPiece, creekRows, creekTone, type CreekMat, type CreekMatRef, type CreekStreak, type CreekTone, type CreekWeather } from './ext-materials.ts';

export type WallHeight = number | ((s: number, x: number, z: number) => number);
export type WallStyle = 'split' | 'outcrop' | 'ashlar' | 'block' | 'dressed' | 'brick' | 'board' | 'panel' | 'concrete' | 'sheet';

export interface WallSpec {
  path: XZ[] | V3[];
  style: WallStyle;
  bottom: WallHeight;
  top: WallHeight;
  side?: 1 | -1;
  water?: WallHeight;
  depth?: number;
  back?: WallHeight;
  twoSided?: boolean;
  ends?: boolean | [boolean, boolean];
  mat?: CreekMatRef;
  capMat?: CreekMatRef;
  cap?: boolean;
  course?: number;
  unit?: number;
  batter?: number;
  rough?: number;
  datum?: number;
  stepped?: boolean;
  piers?: number;
  weeps?: number;
  recess?: boolean;
  wale?: number | number[];
  bands?: WallBand[];
  gaps?: [number, number][];
  range?: [number, number];
  detail?: 0 | 1 | 2;
  budget?: number;
  closeOnly?: boolean;
  weather?: Partial<CreekWeather>;
  bury?: number;
  seed?: number;
  run?: WallHeight;
  flush?: boolean;
  taper?: number | [number, number];
  capH?: number;
  overhang?: number;
  pierW?: number;
  pierUp?: number;
}

export interface WallBand { y: WallHeight; h?: number; out?: number; mat?: CreekMatRef }

export interface WallInfo {
  length: number;
  depth: number;
  at(s: number, d: number, y: number): V;
  out(s: number): XZ;
  top(s: number): number;
  bottom(s: number): number;
  crest(step?: number, d?: number): V[];
  spans: [number, number][];
  crests(step?: number, d?: number): V[][];
  footprint(): XZ[];
  solid(): { pos: number[]; idx: number[] };
  tris: number;
}


class Run {
  L: Line; M: XZ[]; side: number; corners: number[] = [];
  constructor(path: XZ[] | V3[], side: number) {
    const p = dedupe((path as number[][]).map((q) => (q.length > 2 ? [q[0], q[2]] : [q[0], q[1]]) as XZ), 0.02);
    this.L = new Line(p.length > 1 ? p : [[0, 0], [0.01, 0]]);
    this.side = side;
    this.M = miters(this.L.p, 1.8).map((m) => [m[0] * side, m[1] * side] as XZ);
    const q = this.L.p;
    for (let i = 1; i < q.length - 1; i++) {
      const a = [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]], b = [q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]];
      if ((a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1])) || 1) < 0.94) this.corners.push(this.L.s[i]);
    }
  }
  get len() { return this.L.len; }
  at(s: number, d: number, y: number): V {
    const L = this.L, i = L.seg(s), l = L.s[i + 1] - L.s[i] || 1, t = (s - L.s[i]) / l, a = L.p[i], b = L.p[i + 1], m = this.M[i], n = this.M[i + 1], c = clamp(t, 0, 1);
    return [lerp(a[0], b[0], t) + lerp(m[0], n[0], c) * d, y, lerp(a[1], b[1], t) + lerp(m[1], n[1], c) * d];
  }
  dir(s: number): [number, number, number, number] { const [, , dx, dz] = this.L.at(s); return [dx, dz, -dz * this.side, dx * this.side]; }
  cuts(a: number, b: number, step: number, extra: number[] = []): number[] {
    const keep = [a, b], S = this.L.s;
    let last = a;
    for (let i = this.L.seg(a) + 1; i < S.length && S[i] < b - 0.02; i++) {
      if (S[i] <= a + 0.02) continue;
      if (step >= 8 && S[i] - last < step * 0.75 && b - S[i] > 0.5 && !this.corners.includes(S[i])) continue;
      keep.push(S[i]); last = S[i];
    }
    for (const e of extra) if (e > a + 0.02 && e < b - 0.02 && !keep.some((q) => Math.abs(q - e) < 0.02)) keep.push(e);
    keep.sort((p, q) => p - q);
    const out = [a];
    for (let i = 1; i < keep.length; i++) {
      const l = keep[i] - keep[i - 1], n = Math.max(1, Math.ceil(l / step - 1e-6));
      for (let j = 1; j <= n; j++) out.push(keep[i - 1] + (l * j) / n);
    }
    return out;
  }
}

const tone: CreekTone = { r: 1, g: 1, b: 1, wear: 0 };

class Pen {
  k: Kit; R: Run; w: CreekWeather; m: CreekMat; u0 = 0; v0 = 0; flip = false;
  at: ((s: number) => void) | null = null;
  constructor(k: Kit, R: Run, w: CreekWeather, m: CreekMat, at: ((s: number) => void) | null = null) { this.k = k; this.R = R; this.w = w; this.m = m; this.at = at; this.use(m); }
  use(m: CreekMatRef, u0 = 0, v0 = 0) { this.m = creekMat(m); this.u0 = u0; this.v0 = v0; creekPaint(this.k, this.m); return this; }
  v(s: number, d: number, y: number, ns: number, ny: number, nd: number, sh = 1, ref = s) {
    const p = this.R.at(s, d, y), [dx, dz, ox, oz] = this.R.dir(ref), l = Math.hypot(ns, ny, nd) || 1;
    const nx = (dx * ns + ox * nd) / l, nz = (dz * ns + oz * nd) / l, Y = ny / l;
    let u: number, w: number;
    if (Math.abs(Y) > 0.75) { u = s; w = d; } else if (Math.abs(ns) > Math.abs(nd)) { u = d; w = y; } else { u = s * this.R.side; w = y; }
    if (this.flip) [u, w] = [w, u];
    if (this.at) this.at(s);
    const k = this.k, i = k.v(p[0], y, p[2], nx, Y, nz, u + this.u0, w + this.v0), c = i * 4;
    const o = creekTone(this.w, p[0], y, p[2], nx, Y, nz, this.m.family, tone);
    k.col[c] = Math.min(255, k.c[0] * o.r * sh); k.col[c + 1] = Math.min(255, k.c[1] * o.g * sh); k.col[c + 2] = Math.min(255, k.c[2] * o.b * sh);
    k.col[c + 3] = k.layer * 8 + Math.min(7, k.bias + Math.round(o.wear * 7));
    return i;
  }
  q(a: number, b: number, c: number, d: number) {
    const P = this.k.pos, N = this.k.nor, A = a * 3, B = b * 3, C = c * 3, D = d * 3;
    const ux = P[C] - P[A], uy = P[C + 1] - P[A + 1], uz = P[C + 2] - P[A + 2], vx = P[D] - P[B], vy = P[D + 1] - P[B + 1], vz = P[D + 2] - P[B + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-14) return;
    const f = nx * (N[A] + N[C]) + ny * (N[A + 1] + N[C + 1]) + nz * (N[A + 2] + N[C + 2]);
    if (f >= 0) { this.t(a, b, c); this.t(a, c, d); } else { this.t(a, d, c); this.t(a, c, b); }
  }
  t(a: number, b: number, c: number) {
    const P = this.k.pos, N = this.k.nor, A = a * 3, B = b * 3, C = c * 3;
    const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
    const f = (uy * vz - uz * vy) * (N[A] + N[B] + N[C]) + (uz * vx - ux * vz) * (N[A + 1] + N[B + 1] + N[C + 1]) + (ux * vy - uy * vx) * (N[A + 2] + N[B + 2] + N[C + 2]);
    if (f > 1e-7) this.k.idx.push(a, b, c);
  }
  f(p: number[][], ns: number, ny: number, nd: number, ref = (p[0][0] + p[2][0]) / 2) {
    const i = p.map((e) => this.v(e[0], e[1], e[2], ns, ny, nd, e[3] ?? 1, ref));
    this.q(i[0], i[1], i[2], i[3]);
  }
  face(ss: number[], lo: (s: number) => number, hi: (s: number) => number, d: (s: number, y: number) => number, detail: number, out = 1, sh = 1, marks: number[] = []) {
    if (ss.length < 2) return;
    let a = Infinity, b = -Infinity;
    for (const s of ss) { a = Math.min(a, lo(s)); b = Math.max(b, hi(s)); }
    if (b - a < 0.005) return;
    const mid = this.R.at((ss[0] + ss[ss.length - 1]) / 2, 0, 0);
    if (this.at) this.at((ss[0] + ss[ss.length - 1]) / 2);
    let rows = creekRows(a, b, this.w, mid[0], mid[2], detail).slice(1, -1);
    if (marks.length) rows = [...marks.filter((y) => y > a + 0.05 && y < b - 0.05), ...rows].filter((y, i, all) => i < marks.length ? true : !marks.some((m) => Math.abs(m - y) < 0.1)).sort((p, q) => p - q);
    const R = rows.length + 2;
    let prev: number[] | null = null;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i], l = lo(s), h = Math.max(l, hi(s)), ref = i === ss.length - 1 ? s - 1e-3 : s + 1e-3;
      const ys = [l, ...rows.map((y) => clamp(y, l, h)), h];
      const col = (r: number) => ys.map((y) => this.v(s, d(s, y), y, 0, 0, out, sh, r));
      const cur = col(i ? s - 1e-3 : ref);
      if (prev) for (let j = 0; j < R - 1; j++) this.q(prev[j], cur[j], cur[j + 1], prev[j + 1]);
      prev = i < ss.length - 1 && i > 0 && this.R.corners.some((c) => Math.abs(c - s) < 1e-6) ? col(ref) : cur;
    }
  }
  sweep(ss: number[], sec: (s: number) => number[][], caps: [boolean, boolean] = [false, false]) {
    if (ss.length < 2) return;
    const S = ss.map(sec), n = S[0].length;
    for (let j = 0; j < n - 1; j++) {
      let prev: number[] | null = null;
      for (let i = 0; i < ss.length; i++) {
        const p = S[i][j], q = S[i][j + 1], dd = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dd, dy);
        const nd = l > 1e-6 ? dy / l : 1, ny = l > 1e-6 ? -dd / l : 0;
        const pair = (r: number) => [this.v(ss[i], p[0], p[1], 0, ny, nd, p[2] ?? 1, r), this.v(ss[i], q[0], q[1], 0, ny, nd, q[2] ?? 1, r)];
        const cur = pair(i ? ss[i] - 1e-3 : ss[i] + 1e-3);
        if (prev) this.q(prev[0], cur[0], cur[1], prev[1]);
        prev = i > 0 && i < ss.length - 1 && this.R.corners.some((c) => Math.abs(c - ss[i]) < 1e-6) ? pair(ss[i] + 1e-3) : cur;
      }
    }
    for (const e of [0, 1]) if (caps[e]) {
      const i = e ? ss.length - 1 : 0, s = ss[i], ref = e ? s - 1e-3 : s + 1e-3;
      const pts = S[i].map((p) => this.v(s, p[0], p[1], e ? 1 : -1, 0, 0, 0.95, ref));
      this.fan(pts);
    }
  }
  fan(ids: number[]) {
    const P = this.k.pos, N = this.k.nor, a = ids[0];
    for (let i = 1; i < ids.length - 1; i++) {
      const b = ids[i], c = ids[i + 1];
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-16) continue;
      if (nx * N[a * 3] + ny * N[a * 3 + 1] + nz * N[a * 3 + 2] >= 0) this.k.idx.push(a, b, c); else this.k.idx.push(a, c, b);
    }
  }
}


interface Block {
  s0: number; s1: number; y0: number; y1: number;
  y0b?: number; y1b?: number;
  d: number; back: number;
  bevel: number;
  split?: number;
  tilt?: number;
  top?: boolean; under?: boolean; rear?: boolean;
  lid?: number;
  R?: () => number;
  cheap?: boolean;
}

function block(P: Pen, b: Block) {
  const len = b.s1 - b.s0, y0b = b.y0b ?? b.y0, y1b = b.y1b ?? b.y1, h = Math.max(b.y1 - b.y0, y1b - y0b);
  if (len < 0.03 || h < 0.02) return;
  const ref = (b.s0 + b.s1) / 2, bv = Math.min(b.bevel, len * 0.2, h * 0.25), split = b.split ?? 0, R = b.R ?? rng(Math.floor(b.s0 * 977 + b.y0 * 131));
  const tilt = b.tilt ?? 0, lid = b.lid ?? b.back;
  if (b.cheap) return cheapBlock(P, b, R);
  const inner = split > 0 ? clamp(Math.round(len / 0.45), 1, 3) : 0;
  const ts = [0, bv / len];
  for (let i = 1; i <= inner; i++) ts.push((i + (R() - 0.5) * 0.5) / (inner + 1));
  ts.push(1 - bv / len, 1);
  const rowsN = split > 0 ? 5 : 4;
  const grid: number[][] = [];
  const lean = split > 0 ? (R() - 0.5) * split : 0;
  ts.forEach((t, i) => {
    const edge = i === 0 || i === ts.length - 1, s = lerp(b.s0, b.s1, t), lo = lerp(b.y0, y0b, t), hi = Math.max(lo + 0.01, lerp(b.y1, y1b, t));
    const c = Math.min(split > 0 ? bv * (0.6 + R() * 1.1) : bv, (hi - lo) * 0.3), base = b.d + tilt * (t - 0.5);
    const ns = i === 0 ? -0.9 : i === ts.length - 1 ? 0.9 : i === 1 ? -0.25 : i === ts.length - 2 ? 0.25 : 0;
    const col: number[] = [];
    if (split > 0) {
      const bulge = edge ? 0 : split * (0.2 + R() * 0.8), m = lerp(lo, hi, 0.35 + R() * 0.3), jit = edge ? 0 : (R() - 0.5) * 0.35;
      const f0 = edge ? base - c : base + bulge * 0.5 - lean * 0.5, f1 = edge ? base - c : base + bulge, f2 = edge ? base - c : base + bulge * 0.6 + lean * 0.5;
      const e = edge ? 0.75 : 1;
      const jy = edge ? 0 : (R() - 0.5) * 0.3;
      col.push(P.v(s, f0 - c, lo, ns, -0.6, 0.8, 0.6 * e, ref));
      col.push(P.v(s, f0, lo + c, ns * 0.6 + jit, -0.15 + jy, 1, 0.85 * e, ref));
      col.push(P.v(s, f1, m, ns * 0.6 + jit, jy, 1, e, ref));
      col.push(P.v(s, f2, hi - c, ns * 0.6 + jit, 0.15 + jy, 1, e, ref));
      col.push(P.v(s, f2 - c, hi, ns, 0.7, 0.7, e, ref));
    } else {
      const f = edge ? base - c : base;
      col.push(P.v(s, f - c, lo, ns, -0.7, 0.7, 0.7, ref));
      col.push(P.v(s, f, lo + c, ns * 0.5, -0.12, 1, 0.95, ref));
      col.push(P.v(s, f, hi - c, ns * 0.5, 0.12, 1, 1, ref));
      col.push(P.v(s, f - c, hi, ns, 0.7, 0.7, 1, ref));
    }
    grid.push(col);
  });
  for (let i = 0; i < grid.length - 1; i++) for (let j = 0; j < rowsN - 1; j++) P.q(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
  const dA = b.d - tilt / 2 - bv * 0.5, dB = b.d + tilt / 2 - bv * 0.5;
  P.f([[b.s0, dA, b.y0, 0.7], [b.s0, b.back, b.y0, 0.45], [b.s0, b.back, b.y1, 0.5], [b.s0, dA, b.y1, 0.8]], -1, 0, 0, ref);
  P.f([[b.s1, dB, y0b, 0.7], [b.s1, b.back, y0b, 0.45], [b.s1, b.back, y1b, 0.5], [b.s1, dB, y1b, 0.8]], 1, 0, 0, ref);
  const front = (t: number) => lerp(dA, dB, t) - bv * 0.5;
  if (b.top) P.f([[b.s0, front(0), b.y1], [b.s1, front(1), y1b], [b.s1, lid, y1b, b.rear ? 1 : 0.8], [b.s0, lid, b.y1, b.rear ? 1 : 0.8]], 0, 1, 0, ref);
  if (b.under) P.f([[b.s0, front(0), b.y0, 0.7], [b.s1, front(1), y0b, 0.7], [b.s1, lid, y0b, 0.5], [b.s0, lid, b.y0, 0.5]], 0, -1, 0, ref);
  if (b.rear) P.f([[b.s0, lid, b.y0, 0.8], [b.s1, lid, y0b, 0.8], [b.s1, lid, y1b], [b.s0, lid, b.y1]], 0, 0, -1, ref);
}

function rock(P: Pen, b: Block, R: () => number, n: number) {
  const len = b.s1 - b.s0, y1b = b.y1b ?? b.y1, h = b.y1 - b.y0;
  if (len < 0.08 || h < 0.04) return;
  const ref = (b.s0 + b.s1) / 2, amp = b.split ?? 0.06, tilt = b.tilt ?? 0, lid = b.lid ?? b.back;
  const c = Math.min(b.bevel, h * 0.22, len * 0.15);
  const S: number[] = [], D: number[] = [], T: number[] = [];
  const cutA = c * (0.6 + R() * 1.6), cutB = c * (0.6 + R() * 1.6), lean = (R() - 0.5) * amp;
  for (let i = 0; i <= n + 1; i++) {
    const t = i === 0 ? 0 : i === n + 1 ? 1 : lerp(cutA / len, 1 - cutB / len, (i - 1 + (i > 1 && i < n ? (R() - 0.5) * 0.5 : 0)) / (n - 1));
    const end = i === 0 || i === n + 1;
    S.push(lerp(b.s0, b.s1, t));
    D.push(b.d + tilt * (t - 0.5) + (end ? -c * (1 + R()) : (R() - 0.4) * amp));
    T.push(lerp(b.y1, y1b, t) - (end ? c * R() * 0.8 : R() * c * 0.25));
  }
  const facet = (p: number[][], soft = 0.25) => {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1], p[p.length - 1][2] - p[0][2]];
    let ns = u[2] * v[1] - u[1] * v[2], nd = u[0] * v[2] - u[2] * v[0], ny = u[1] * v[0] - u[0] * v[1];
    const l = Math.hypot(ns, nd, ny) || 1; ns /= l; nd = nd / l + soft; ny /= l;
    const i = p.map((e) => P.v(e[0], e[1], e[2], ns, ny, nd, e[3], ref));
    if (i.length === 4) P.q(i[0], i[1], i[2], i[3]);
    else { const k = P.k.idx.length; P.t(i[0], i[1], i[2]); if (P.k.idx.length === k) P.t(i[0], i[2], i[1]); }
  };
  const mid = 0.35 + R() * 0.3, M = D.map((d, i) => d + (i && i <= n ? amp * (0.3 + R() * 0.7) : 0));
  const Y = T.map((t) => lerp(b.y0, t, mid + (R() - 0.5) * 0.2));
  const rows = n > 2;
  for (let i = 0; i <= n; i++) {
    const j = i + 1, lo0 = [S[i], D[i] - lean - c * 0.4, b.y0, 0.68], lo1 = [S[j], D[j] - lean - c * 0.4, b.y0, 0.68];
    const hi0 = [S[i], D[i] + lean, T[i] - c, 1], hi1 = [S[j], D[j] + lean, T[j] - c, 1];
    if (rows) {
      const m0 = [S[i], M[i], Y[i], 0.95], m1 = [S[j], M[j], Y[j], 0.95];
      facet([lo0, lo1, m1]); facet([lo0, m1, m0]);
      facet([m0, m1, hi1]); facet([m0, hi1, hi0]);
    } else facet([lo0, lo1, hi1, hi0]);
    facet([hi0, hi1, [S[j], D[j] + lean - c, T[j], 1.05], [S[i], D[i] + lean - c, T[i], 1.05]], 0);
    if (b.top) P.f([[S[i], D[i] + lean - c, T[i]], [S[j], D[j] + lean - c, T[j]], [S[j], lid, T[j], b.rear ? 1 : 0.75], [S[i], lid, T[i], b.rear ? 1 : 0.75]], 0, 1, 0, ref);
  }
  for (const [i, e] of [[0, -1], [n + 1, 1]]) P.f([[S[i], D[i] + Math.abs(lean), b.y0, 0.7], [S[i], lid, b.y0, 0.45], [S[i], lid, T[i], 0.5], [S[i], D[i] + Math.abs(lean), T[i] - c, 0.8]], e, 0, 0, ref);
  if (b.under) P.f([[b.s0, D[0], b.y0, 0.6], [b.s1, D[n + 1], b.y0, 0.6], [b.s1, lid, b.y0, 0.45], [b.s0, lid, b.y0, 0.45]], 0, -1, 0, ref);
  if (b.rear) P.f([[b.s0, lid, b.y0, 0.8], [b.s1, lid, b.y0, 0.8], [b.s1, lid, T[n + 1]], [b.s0, lid, T[0]]], 0, 0, -1, ref);
}

function cheapBlock(P: Pen, b: Block, R: () => number) {
  const y0b = b.y0b ?? b.y0, y1b = b.y1b ?? b.y1, ref = (b.s0 + b.s1) / 2, split = b.split ?? 0, tilt = b.tilt ?? 0, lid = b.lid ?? b.back;
  const c = Math.min(b.bevel * 1.5, (b.s1 - b.s0) * 0.2, (b.y1 - b.y0) * 0.25), dA = b.d - tilt / 2, dB = b.d + tilt / 2;
  const O = [[b.s0, dA - c, b.y0], [b.s1, dB - c, y0b], [b.s1, dB - c, y1b], [b.s0, dA - c, b.y1]];
  const I = [[b.s0 + c, dA, b.y0 + c], [b.s1 - c, dB, y0b + c], [b.s1 - c, dB, y1b - c], [b.s0 + c, dA, b.y1 - c]];
  const N = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const o = O.map((p, i) => P.v(p[0], p[1], p[2], N[i][0] * 0.8, N[i][1] * 0.8, 0.7, i < 2 ? 0.65 : 0.9, ref));
  const f = I.map((p, i) => P.v(p[0], p[1], p[2], N[i][0] * 0.2, N[i][1] * 0.15, 1, i < 2 ? 0.88 : 1, ref));
  for (let i = 0; i < 4; i++) P.q(o[i], o[(i + 1) % 4], f[(i + 1) % 4], f[i]);
  if (split > 0) {
    const m = P.v(lerp(b.s0, b.s1, 0.35 + R() * 0.3), b.d + split, lerp(b.y0, b.y1, 0.4 + R() * 0.25), (R() - 0.5) * 0.3, (R() - 0.5) * 0.3, 1, 1.03, ref);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = P.k.idx.length; P.t(f[i], f[j], m); if (P.k.idx.length === n) P.t(f[j], f[i], m); }
  } else P.q(f[0], f[1], f[2], f[3]);
  P.f([[b.s0, dA - c, b.y0, 0.7], [b.s0, b.back, b.y0, 0.45], [b.s0, b.back, b.y1, 0.5], [b.s0, dA - c, b.y1, 0.8]], -1, 0, 0, ref);
  P.f([[b.s1, dB - c, y0b, 0.7], [b.s1, b.back, y0b, 0.45], [b.s1, b.back, y1b, 0.5], [b.s1, dB - c, y1b, 0.8]], 1, 0, 0, ref);
  if (b.top) P.f([[b.s0, dA - c, b.y1], [b.s1, dB - c, y1b], [b.s1, lid, y1b, b.rear ? 1 : 0.8], [b.s0, lid, b.y1, b.rear ? 1 : 0.8]], 0, 1, 0, ref);
  if (b.under) P.f([[b.s0, dA - c, b.y0, 0.7], [b.s1, dB - c, y0b, 0.7], [b.s1, lid, y0b, 0.5], [b.s0, lid, b.y0, 0.5]], 0, -1, 0, ref);
  if (b.rear) P.f([[b.s0, lid, b.y0, 0.8], [b.s1, lid, y0b, 0.8], [b.s1, lid, y1b], [b.s0, lid, b.y1]], 0, 0, -1, ref);
}

function slab(P: Pen, b: Block, R: () => number) {
  const len = b.s1 - b.s0, h = b.y1 - b.y0;
  if (len < 0.05 || h < 0.02) return;
  const ref = (b.s0 + b.s1) / 2, lid = b.lid ?? b.back, tilt = b.tilt ?? 0, amp = b.split ?? 0.03;
  const n = len > 0.7 ? 3 : 2, cols: number[][] = [], pts: number[][] = [];
  const skew = (R() - 0.5) * 0.02;
  for (let i = 0; i <= n; i++) {
    const t = i === 0 || i === n ? i / n : (i + (R() - 0.5) * 0.5) / n, s = lerp(b.s0, b.s1, t);
    const end = i === 0 ? -1 : i === n ? 1 : 0;
    const d = b.d + tilt * (t - 0.5) + (R() - 0.5) * amp - (end ? amp * R() : 0);
    const lo = b.y0 + skew * (t - 0.5), hi = lerp(b.y1, b.y1b ?? b.y1, t) + skew * (t - 0.5) - (end ? R() * 0.012 : 0);
    const ns = end * 0.25 + (R() - 0.5) * 0.3, c = Math.min(0.012, h * 0.12);
    pts.push([s, d, lo, hi]);
    const ny = (R() - 0.5) * 0.25;
    const col = [P.v(s, d - c * 0.5, lo, ns, ny - 0.12, 1, 0.68, ref)];
    if (h > 0.2) col.push(P.v(s, d + (end ? 0 : R() * amp * 0.5), lerp(lo, hi, 0.4 + R() * 0.25), ns + (R() - 0.5) * 0.3, ny, 1, 0.95, ref));
    col.push(P.v(s, d, hi - c, ns, ny + 0.05, 1, 1, ref), P.v(s, d - c, hi, ns * 0.5, 0.7, 0.7, 1.05, ref));
    cols.push(col);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < cols[i].length; j++) P.q(cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]);
  const lidRow = (top: boolean) => {
    const ny = top ? 1 : -1, c = Math.min(0.012, h * 0.12) * (top ? 1 : 0.5);
    let A = 0, B = 0;
    pts.forEach(([s, d, lo, hi], i) => {
      const y = top ? hi : lo, u = P.v(s, d - c, y, 0, ny, 0, top ? 1 : 0.6, ref), v = P.v(s, lid, y, 0, ny, 0, top ? (b.rear ? 1 : 0.7) : 0.4, ref);
      if (i) P.q(A, u, v, B);
      A = u; B = v;
    });
  };
  if (b.top) lidRow(true);
  if (b.under) lidRow(false);
  for (const [p, e] of [[pts[0], -1], [pts[n], 1]] as [number[], number][]) P.f([[p[0], p[1], p[2], 0.7], [p[0], lid, p[2], 0.4], [p[0], lid, p[3], 0.45], [p[0], p[1], p[3], 0.8]], e, 0, 0, ref);
  if (b.rear) P.f([[b.s0, lid, pts[0][2], 0.8], [b.s1, lid, pts[n][2], 0.8], [b.s1, lid, pts[n][3]], [b.s0, lid, pts[0][3]]], 0, 0, -1, ref);
}

function leanSlab(P: Pen, b: Block, R: () => number) {
  const len = b.s1 - b.s0, h = b.y1 - b.y0;
  if (len < 0.05 || h < 0.02) return;
  const ref = (b.s0 + b.s1) / 2, lid = b.lid ?? b.back, tilt = b.tilt ?? 0, amp = b.split ?? 0.03;
  const t = 0.3 + R() * 0.4, hb = b.y1b ?? b.y1;
  const S = [b.s0, lerp(b.s0, b.s1, t), b.s1], D = [b.d - tilt / 2 - R() * amp, b.d + R() * amp * 0.6, b.d + tilt / 2 - R() * amp], Y = [b.y1, lerp(b.y1, hb, t), hb];
  const lo: number[] = [], hi: number[] = [], up: number[] = [], bk: number[] = [];
  for (let i = 0; i < 3; i++) {
    const ns = (i - 1) * 0.25 + (R() - 0.5) * 0.3;
    lo.push(P.v(S[i], D[i] - 0.01, b.y0, ns, -0.12, 1, 0.7, ref));
    hi.push(P.v(S[i], D[i], Y[i], ns, 0.15, 1, 1.03, ref));
    up.push(P.v(S[i], D[i], Y[i], 0, 1, 0, 1, ref));
    bk.push(P.v(S[i], lid, Y[i], 0, 1, 0, 0.7, ref));
    if (i) { P.q(lo[i - 1], lo[i], hi[i], hi[i - 1]); P.q(up[i - 1], up[i], bk[i], bk[i - 1]); }
  }
  for (const i of [0, 2]) P.f([[S[i], D[i], b.y0, 0.7], [S[i], lid, b.y0, 0.4], [S[i], lid, Y[i], 0.45], [S[i], D[i], Y[i], 0.8]], i ? 1 : -1, 0, 0, ref);
}

function pieces(R: Run, a: number, b: number, unit: number, spread: number, rand: () => number, start = 0): number[][] {
  const out: number[][] = [], stops = [a, ...R.corners.filter((c) => c > a + 0.15 && c < b - 0.15), b];
  for (let i = 0; i < stops.length - 1; i++) {
    const p = stops[i], q = stops[i + 1], L = q - p;
    if (spread === 0) {
      const n = Math.max(1, Math.round(L / unit)), w = L / n;
      let s = p, first = start ? w * start : w;
      if (start && n === 1) first = w;
      while (s < q - 1e-6) { let e = s + (s === p ? first : w); if (q - e < w * 0.3) e = q; out.push([s, e]); s = e; }
      continue;
    }
    let s = p;
    while (s < q - 1e-6) {
      let w = unit * (1 + (rand() - 0.5) * 2 * spread);
      if (s === p && start) w *= start;
      if (q - s - w < unit * 0.45) w = q - s;
      out.push([s, s + w]); s += w;
    }
  }
  return out;
}


interface Look { mat: CreekMatRef; far: CreekMatRef; cap: CreekMatRef; depth: number; course: number; unit: number; batter: number; rough: number; capped: boolean; capH: number; over: number; weeps: number }
const LOOKS: Record<WallStyle, Look> = {
  split: { mat: 'limestone', far: 'limestoneCoursed', cap: 'limestone', depth: 0.55, course: 0.21, unit: 1.25, batter: 0.08, rough: 0.07, capped: false, capH: 0.15, over: 0.04, weeps: 0 },
  outcrop: { mat: 'limestoneBuff', far: 'rubble', cap: 'limestoneBuff', depth: 0.7, course: 0.45, unit: 1.6, batter: 0.12, rough: 0.12, capped: false, capH: 0.2, over: 0.04, weeps: 0 },
  ashlar: { mat: 'ashlar', far: 'rubble', cap: 'castStone', depth: 0.45, course: 0.17, unit: 0.42, batter: 0, rough: 0.012, capped: true, capH: 0.22, over: 0.08, weeps: 0 },
  block: { mat: 'block', far: 'limestoneCoursed', cap: 'concrete', depth: 0.4, course: 0.2, unit: 0.45, batter: 0.08, rough: 0, capped: true, capH: 0.1, over: 0.03, weeps: 0 },
  dressed: { mat: 'dressed', far: 'dressed', cap: 'coping', depth: 0.45, course: 0.45, unit: 1.1, batter: 0, rough: 0, capped: true, capH: 0.15, over: 0.05, weeps: 0 },
  brick: { mat: 'brick', far: 'brick', cap: 'coping', depth: 0.4, course: 0.0677, unit: 0.2, batter: 0, rough: 0, capped: true, capH: 0.12, over: 0.04, weeps: 0 },
  board: { mat: 'precast', far: 'precast', cap: 'precast', depth: 0.35, course: 0.15, unit: 2.4, batter: 0, rough: 0.006, capped: false, capH: 0.2, over: 0.04, weeps: 3 },
  panel: { mat: 'concrete', far: 'concrete', cap: 'concrete', depth: 0.4, course: 1.2, unit: 3, batter: 0, rough: 0, capped: true, capH: 0.25, over: 0.05, weeps: 3 },
  concrete: { mat: 'concreteOld', far: 'concreteOld', cap: 'concreteOld', depth: 0.35, course: 1.2, unit: 6, batter: 0, rough: 0, capped: false, capH: 0.2, over: 0.04, weeps: 4 },
  sheet: { mat: 'sheetPile', far: 'sheetPile', cap: 'concreteOld', depth: 0.4, course: 1, unit: 1.2, batter: 0, rough: 0.3, capped: true, capH: 0.3, over: 0.05, weeps: 0 },
};

interface Ctx {
  o: Sink; sp: WallSpec; R: Run; look: Look; w: CreekWeather; mat: CreekMat; far: CreekMat; capMat: CreekMat;
  lo: (s: number) => number; hi: (s: number) => number; body: (s: number) => number; back: (s: number) => number; water: ((s: number) => number) | null;
  depth: number; course: number; unit: number; batter: number; rough: number; datum: number; capH: number; over: number; bury: number; seed: number; q: number;
  main: Pen; pen: (k: Kit) => Pen; fine: (s: number) => Pen;
  lean: (s: number, y: number) => number;
  rear?: boolean;
  win: [number, number];
  mine: (a: number, b: number) => boolean;
}

const heightFn = (R: Run, h: WallHeight) => (typeof h === 'number' ? () => h : (s: number) => { const p = R.at(s, 0, 0); return h(s, p[0], p[2]); });

function spans(a: number, b: number, gaps: [number, number][] = []): [number, number][] {
  const out: [number, number][] = [];
  let s = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g1 <= s || g0 >= b) continue;
    if (g0 > s + 0.05) out.push([s, g0]);
    s = Math.max(s, g1);
  }
  if (b > s + 0.05) out.push([s, b]);
  return out;
}

export function creekWall(o: Sink, sp: WallSpec): WallInfo {
  const c = context(o, sp), a = 0, b = c.R.len, [w0, w1] = sp.range ?? [-Infinity, Infinity];
  const ends = typeof sp.ends === 'object' ? sp.ends : [sp.ends ?? true, sp.ends ?? true];
  let tris = 0;
  const used = new Map<Kit, number>();
  const track = (k: Kit) => { if (!used.has(k)) used.set(k, k.idx.length); return k; };
  track(c.main.k);
  const pen = c.pen;
  c.pen = (k) => pen(track(k));
  c.mine = (p, q) => { const m = (p + q) / 2; return m >= w0 && m < w1; };
  for (const [s0, s1] of spans(a, b, sp.gaps)) {
    const u0 = Math.max(s0, w0), u1 = Math.min(s1, w1);
    if (u1 - u0 < 0.02) continue;
    c.win = [u0, u1];
    const cap: [boolean, boolean] = [u0 <= s0 && (s0 > a + 1e-6 ? true : ends[0]), u1 >= s1 && (s1 < b - 1e-6 ? true : ends[1])];
    if (c.q === 0) plain(c, s0, s1, cap, 0);
    else switch (sp.style) {
      case 'split': case 'outcrop': case 'dressed': case 'ashlar': masonry(c, s0, s1, cap); break;
      case 'block': blocks(c, s0, s1, cap); break;
      case 'brick': brick(c, s0, s1, cap); break;
      case 'board': case 'panel': case 'concrete': concrete(c, s0, s1, cap); break;
      case 'sheet': sheet(c, s0, s1, cap); break;
      default: { const never: never = sp.style; throw new Error(`unknown wall style ${never}`); }
    }
    for (const q of sp.bands ?? []) {
      const y = heightFn(c.R, q.y), h = q.h ?? 0.2, out = q.out ?? 0.12, ss = winCuts(c, c.q ? 3 : 8);
      c.main.use(q.mat ?? (sp.style === 'sheet' ? 'concreteOld' : c.capMat)).sweep(ss, (s) => {
        const t = Math.min(y(s), c.hi(s)), b = t - h, d = c.lean(s, b);
        return c.q ? [[d - 0.35, b, 0.6], [d + out, b, 0.7], [d + out, t], [d - 0.35, t, 0.8]] : [[d + out, b], [d + out, t], [d - 0.35, t]];
      }, cap);
    }
  }
  for (const [k, n] of used) tris += (k.idx.length - n) / 3;
  return info(c, tris);
}

export function creekWallInfo(sp: WallSpec): WallInfo { return info(context(null, sp), 0); }

function info(c: Ctx, tris: number): WallInfo {
  const { R } = c, [a, b] = c.sp.range ?? [0, R.len];
  const parts = spans(Math.max(0, a), Math.min(R.len, b), c.sp.gaps);
  return {
    length: R.len, depth: c.depth, tris, spans: parts,
    at: (s, d, y) => R.at(s, d, y),
    out: (s) => { const d = R.dir(s); return [d[2], d[3]]; },
    top: c.hi, bottom: c.lo,
    crest: (step = 2, d = -c.depth / 2) => R.cuts(a, b, step).map((s) => R.at(s, d, c.hi(s))),
    crests: (step = 2, d = -c.depth / 2) => parts.map(([p, q]) => R.cuts(p, q, step).map((s) => R.at(s, d, c.hi(s)))),
    footprint: () => { const ss = R.cuts(a, b, 4); return [...ss.map((s) => R.at(s, c.lean(s, c.lo(s)), 0)), ...ss.reverse().map((s) => R.at(s, -c.depth, 0))].map((p) => [p[0], p[2]] as XZ); },
    solid: () => {
      const pos: number[] = [], idx: number[] = [];
      for (const [s0, s1] of parts) {
        const ss = R.cuts(s0, s1, 2), i0 = pos.length / 3;
        ss.forEach((s, i) => {
          const l = c.lo(s) - c.bury, h = c.hi(s), f = c.lean(s, c.lo(s));
          pos.push(...R.at(s, f, l), ...R.at(s, 0, h), ...R.at(s, -c.depth, h), ...R.at(s, -c.depth, l));
          if (i) for (let j = 0; j < 3; j++) { const p = i0 + (i - 1) * 4 + j, q = p + 4; if (R.side > 0) idx.push(p, q, q + 1, p, q + 1, p + 1); else idx.push(p, q + 1, q, p, p + 1, q + 1); }
        });
        const e = pos.length / 3 - 4;
        if (R.side > 0) idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3, e, e + 2, e + 1, e, e + 3, e + 2);
        else idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2, e, e + 1, e + 2, e, e + 2, e + 3);
      }
      return { pos, idx };
    },
  };
}

function context(o: Sink | null, sp: WallSpec): Ctx {
  const look = LOOKS[sp.style] ?? LOOKS.concrete, R = new Run(sp.path, sp.side ?? 1);
  const lo = heightFn(R, sp.bottom), given = heightFn(R, sp.top), course = sp.course ?? look.course, datum = sp.datum ?? 0;
  const capped = sp.cap ?? look.capped, capH = capped ? sp.capH ?? look.capH : 0;
  const [t0, t1] = typeof sp.taper === 'number' ? [sp.taper, sp.taper] : sp.taper ?? [0, 0];
  const raw = t0 || t1 ? (s: number) => {
    const f = Math.min(t0 ? clamp(s / t0, 0, 1) : 1, t1 ? clamp((R.len - s) / t1, 0, 1) : 1), l = lo(s);
    return lerp(l + Math.min(0.1, given(s) - l), given(s), f);
  } : given;
  const stepped = sp.stepped ?? (!!(t0 || t1) && rough(sp.style));
  if (stepped) sp = { ...sp, stepped };
  const hi = stepped ? (s: number) => Math.max(datum + Math.round((raw(s) - datum) / course) * course, (t0 || t1) ? Math.min(raw(s), lo(s) + 0.05) : -Infinity) : raw;
  const body = (s: number) => hi(s) - capH;
  const depth = sp.depth ?? look.depth, batter = sp.batter ?? look.batter;
  const back = sp.back !== undefined ? heightFn(R, sp.back) : sp.twoSided ? lo : (s: number) => hi(s) - 0.1;
  const water = sp.water !== undefined ? heightFn(R, sp.water) : null;
  const w: CreekWeather = { lip: capped ? 0.35 : 0.1, lipReach: capped ? 0.35 : 0.3, streaks: [], ...sp.weather };
  w.streaks = [...(w.streaks ?? [])];
  const own = sp.weather ?? {};
  const at = (s: number) => {
    if (own.water === undefined && water) w.water = water(s);
    if (own.ground === undefined && !water) w.ground = lo(s);
    if (own.top === undefined) w.top = body(s);
  };
  at(0);
  const mat = creekMat(sp.mat ?? look.mat);
  const far = !sp.mat ? creekMat(look.far) : coursed(sp.style) ? creekFinish(creekMat(look.far).layer, dim(mat.color, 0.93), { family: 'stone', wear: mat.wear }) : mat;
  const capMat = creekMat(sp.capMat ?? (sp.mat && look.cap === look.mat ? sp.mat : look.cap));
  const q = sp.detail ?? (!o ? 0 : o.lod > 0 ? 0 : o.near ? 2 : 1);
  const c: Ctx = {
    o: o!, sp, R, look, w, mat, far, capMat, lo, hi, body, back, water, depth, course, batter, datum, capH, q,
    unit: sp.unit ?? look.unit, rough: sp.rough ?? look.rough, over: sp.overhang ?? look.over, bury: sp.bury ?? 0.3, seed: sp.seed ?? 1,
    main: null!, pen: (k) => new Pen(k, R, w, mat, at),
    fine: (s) => { if (!o!.near) return c.main; const p = R.at(s, 0, 0); return c.pen(o!.fine(p[0], p[2])); },
    lean: (s, y) => batter * Math.max(0, body(s) - y),
    win: [0, R.len], mine: () => true,
  };
  if (sp.run !== undefined) {
    const run = heightFn(R, sp.run);
    c.lean = (s, y) => { const t = body(s), h = t - lo(s); return h > 0.05 ? (run(s) * Math.max(0, t - y)) / h : 0; };
  }
  if (o) c.main = c.pen(q === 0 ? o.big : o.mid);
  return c;
}

const rough = (s: WallStyle) => s === 'split' || s === 'outcrop';
const coursed = (s: WallStyle) => rough(s) || s === 'ashlar' || s === 'block';
const dim = (h: number, k: number) => (Math.round((h >> 16) * k) << 16) | (Math.round(((h >> 8) & 255) * k) << 8) | Math.round((h & 255) * k);
const stepOf = (q: number) => (q > 1 ? 1.2 : q > 0 ? 3 : 8);
const winCuts = (c: Ctx, step: number, extra: number[] = []) => c.R.cuts(c.win[0], c.win[1], step, extra);
const extent = (c: Ctx, ss: number[]) => { let a = Infinity, b = -Infinity; for (const s of ss) { a = Math.min(a, c.lo(s)); b = Math.max(b, c.hi(s)); } return [a, b]; };

function crown(c: Ctx, P: Pen, ss: number[], front: number, top: (s: number) => number = c.body) {
  P.sweep(ss, (s) => { const y = top(s), b = Math.min(y, c.back(s) - 0.15); return [[front, y], [-c.depth, y], [-c.depth, b, 0.8]]; });
}
function endFace(c: Ctx, P: Pen, s: number, e: number, front: (y: number) => number, back = -c.depth, top = c.body(s)) {
  const l = c.lo(s) - c.bury, ref = s - e * 1e-3;
  P.f([[s, front(l), l, 0.85], [s, back, l, 0.85], [s, back, top], [s, front(top), top]], e, 0, 0, ref);
}
function ends(c: Ctx, P: Pen, s0: number, s1: number, cap: [boolean, boolean], front: (s: number, y: number) => number) {
  if (cap[0]) endFace(c, P, s0, -1, (y) => front(s0, y));
  if (cap[1]) endFace(c, P, s1, 1, (y) => front(s1, y));
}

function plain(c: Ctx, s0: number, s1: number, cap: [boolean, boolean], q: number) {
  const P = c.main.use(c.far), ss = winCuts(c, stepOf(q));
  P.face(ss, (s) => c.lo(s) - c.bury, c.body, c.lean, q);
  if (c.capH) coping(c, s0, s1, cap, 0); else crown(c, P, ss, 0);
  ends(c, P.use(c.far), s0, s1, cap, c.lean);
}

function coping(c: Ctx, s0: number, s1: number, cap: [boolean, boolean], q = c.q) {
  const P = c.main.use(c.capMat), o = c.over, rear = -c.depth - (c.sp.twoSided || (c.sp.style !== 'sheet' && !c.sp.flush) ? o : 0.02);
  const sec = (s: number, d = 0): number[][] => {
    const y = c.hi(s), b = y - c.capH, ch = 0.02;
    if (q === 0) return c.sp.flush ? [[o, b], [o, y], [rear, y]] : [[o, b], [o, y], [rear, y], [rear, b]];
    if (q === 1) return [[-0.02, b, 0.6], [o, b, 0.8], [o, y], [rear, y], [rear, b, 0.8]];
    return [[-0.02, b, 0.6], [o - ch + d, b, 0.75], [o + d, b + ch], [o + d, y - ch], [o - ch + d, y], [rear + ch, y], [rear, y - ch], [rear, b + ch, 0.9], [rear + ch, b, 0.75], [-c.depth + 0.02, b, 0.6]];
  };
  const jointed = q > 1 && (c.sp.style === 'dressed' || c.sp.style === 'brick' || c.sp.style === 'ashlar' || rough(c.sp.style));
  if (!jointed) {
    const ss = winCuts(c, stepOf(q) * 1.5);
    P.sweep(ss, (s) => sec(s), cap);
    return;
  }
  const rand = rng(c.seed * 31 + Math.floor(s0 * 10));
  const list = pieces(c.R, s0, s1, (c.sp.budget ?? 24000) < (s1 - s0) * 150 ? 2.4 : 1.2, 0, rand), close = (c.sp.closeOnly ?? true) && c.o.near;
  const core = c.R.cuts(Math.max(s0 + 0.01, c.win[0]), Math.min(s1 - 0.01, c.win[1]), 4);
  if (close) P.sweep(core, (s) => { const y = c.hi(s), b = y - c.capH + 0.008; return [[-0.02, b, 0.6], [o - 0.012, b, 0.7], [o - 0.012, y - 0.008, 0.85], [rear + 0.012, y - 0.008, 0.85], [rear + 0.012, b, 0.7]]; }, cap);
  else P.use('joint').sweep(core, (s) => { const y = c.hi(s); return [[o - 0.02, y - c.capH + 0.01], [o - 0.02, y - 0.012], [rear + 0.02, y - 0.012]]; });
  for (const [a, b] of list) {
    const t = rand(), u = rand() * 10, v = rand() * 10;
    if (!c.mine(a, b)) continue;
    const W = (close ? c.fine((a + b) / 2) : P).use(creekPiece(c.capMat, t), u, v);
    W.sweep(c.R.cuts(a + 0.005, b - 0.005, 2), (s) => sec(s), [true, true]);
  }
}

function bed(c: Ctx, i: number) {
  if (c.sp.style === 'ashlar') return c.datum + (i + (hash2(i, 9, 401) - 0.5) * 0.6) * c.course;
  if (!rough(c.sp.style)) return c.datum + i * c.course;
  return c.datum + (i + (hash2(i, 7, 401) - 0.5) * 0.5) * c.course;
}

function masonry(c: Ctx, s0: number, s1: number, cap: [boolean, boolean]) {
  const split = rough(c.sp.style), thin = c.sp.style === 'split', ash = c.sp.style === 'ashlar', P = c.main;
  if (c.q < 2) return plain(c, s0, s1, cap, 1);
  const close = (c.sp.closeOnly ?? true) && c.o.near;
  const ss = winCuts(c, close ? 2.5 : stepOf(c.q)), whole = c.R.cuts(s0, s1, 1.5);
  const [ymin, ymax] = extent(c, whole), inset = insetOf(c);
  P.use(close ? c.far : split ? 'joint' : 'mortar');
  const bk = (s: number, y: number) => c.lean(s, y) - inset;
  if (!c.rear) P.face(ss, (s) => c.lo(s) - c.bury, (s) => c.body(s) - (c.capH ? 0 : 0.03), bk, close ? 1 : 0, 1, close ? (split ? 0.62 : ash ? 0.75 : 0.6) : 0.8);
  if (c.sp.twoSided) P.face(ss, (s) => c.back(s) - 0.15, (s) => c.body(s) - (c.capH ? 0 : 0.03), () => -c.depth + inset * 0.6, 0, -1, 0.8);
  if (!c.capH && !c.rear) P.use(close ? c.far : c.mat).sweep(ss, (s) => { const y = c.body(s) - 0.03; return c.sp.twoSided ? [[-inset, y], [-c.depth + inset * 0.6, y]] : [[-inset, y], [-c.depth, y], [-c.depth, Math.min(y, c.back(s) - 0.15), 0.8]]; });
  ends(c, P.use(close ? c.far : split ? 'joint' : 'mortar'), s0 + 0.03, s1 - 0.03, cap, (s, y) => c.lean(s, y) - 0.03);
  let area = 0;
  for (let i = 1; i < whole.length; i++) area += (whole[i] - whole[i - 1]) * Math.max(0, c.body(whole[i]) - c.lo(whole[i]));
  const budget = Math.max(200, (c.sp.budget ?? 24000) - ((s1 - s0) / c.unit) * (thin && !c.capH ? 30 : 0)), count = (area / (c.course * c.unit)) * (split ? 1.3 : 1.1);
  const full = thin ? 30 : split ? 44 : ash ? 14 : 24, small = thin ? 12 : split ? 22 : ash ? 6 : 18;
  const lean = count * full > budget;
  const over = (count * small) / budget, stretch = over > 1 ? Math.min(2, over) : 1;
  const dbl = over > 2.2 && (split || ash) ? 2 : 1;
  let fit = 1, from = c.datum;
  if (c.sp.style === 'dressed' && c.sp.datum === undefined) {
    let a = Infinity, b = -Infinity;
    for (const s of whole) { a = Math.min(a, c.body(s)); b = Math.max(b, c.body(s)); }
    const foot = c.water ? Math.max(ymin, c.water(s0)) : ymin, H = b - foot;
    if (b - a < 0.05 && H > c.course) { const n = Math.max(1, Math.round(H / c.course)); fit = H / n / c.course; from = foot; }
  }
  const bedAt = (i: number) => (fit === 1 && from === c.datum ? bed(c, i) : from + i * c.course * fit);
  const i0 = Math.floor((ymin - 0.15 - from) / (c.course * fit)) - 1, i1 = Math.ceil((ymax - from) / (c.course * fit)) + 1;
  for (let i = i0; i <= i1; i++) {
    if (dbl > 1 && i & 1) continue;
    const y0 = bedAt(i), y1 = bedAt(i + dbl), h = y1 - y0;
    if (y1 < ymin - 0.1 || y0 > ymax) continue;
    const rand = rng(c.seed * 7919 + i * 104729 + Math.floor(s0 * 100));
    const unit = split || ash ? c.unit * stretch * (0.7 + 0.3 * (h / (c.course * dbl))) : c.unit * stretch;
    const list: number[][] = [];
    for (const [a, b] of pieces(c.R, s0, s1, unit, split ? 0.5 : ash ? 0.45 : 0, rand, (dbl > 1 ? i >> 1 : i) & 1 ? 0.5 : 0)) {
      const rise = Math.abs(c.body(b) - c.body(a)), n = Math.min(c.body(a), c.body(b)) < y1 + h && rise > h * 0.6 ? Math.min(4, Math.ceil(rise / (h * 0.6))) : 1;
      for (let j = 0; j < n; j++) list.push([lerp(a, b, j / n), lerp(a, b, (j + 1) / n)]);
    }
    for (const [a, b] of list) {
      const seed = Math.floor(rand() * 2 ** 31);
      if (!c.mine(a, b)) continue;
      const R = rng(seed), m = (a + b) / 2, tm = c.body(m), ta = c.sp.stepped ? tm : c.body(a), tb = c.sp.stepped ? tm : c.body(b);
      const foot = Math.min(c.lo(a), c.lo(b));
      if (y1 <= foot + 0.03) continue;
      const base = y0 <= foot + 0.03 ? Math.min(y0, foot - Math.min(c.bury, 0.15)) : y0;
      const least = c.capH ? h * (split ? 0.4 : 0.5) : h * 0.5;
      if (tm - y0 < least) continue;
      const crest = tm - y1 < least;
      const gap = thin ? 0.012 : split ? 0.015 : 0.012;
      const push = split ? (R() < 0.1 ? -c.rough * 0.9 : (R() - 0.35) * c.rough * 1.4) : (R() - 0.5) * c.rough;
      const d = c.lean(m, y0) + push;
      const lift = split && crest && !c.capH ? (R() - 0.5) * 0.02 : 0;
      const low = y0 + Math.min(0.08, h * 0.4), ha = crest ? Math.max(low, ta + lift) : Math.max(low, Math.min(y1, ta) - gap), hb = crest ? Math.max(low, tb + lift) : Math.max(low, Math.min(y1, tb) - gap);
      const W = close ? c.fine(m) : P;
      const one = (lo: number, hiA: number, hiB: number, dd: number, isTop: boolean) => {
        W.use(creekPiece(c.mat, R()), R() * 20, R() * 20);
        const full = isTop && !c.capH && !c.rear;
        if (ash) {
          const B: Block = { s0: a + 0.005, s1: b - 0.005, y0: lo, y1: hiA, y1b: hiB, d: dd, back: c.lean(m, lo) - inset - 0.01, bevel: 0.012, split: 0.008, cheap: true, top: full, R };
          if (lean && !full) flatStone(W, B); else block(W, B);
          return;
        }
        if (split && !thin) {
          const bk = full ? -c.depth + (c.sp.twoSided ? 0.06 : 0) : c.lean(m, lo) - inset - 0.01;
          rock(W, { s0: a + gap / 2, s1: b - gap / 2, y0: lo, y1: hiA, y1b: hiB, d: dd, back: bk, lid: bk, bevel: 0.04 + R() * 0.04, split: 0.08, tilt: (R() - 0.5) * 0.14, top: true, under: dd > c.lean(m, lo) + 0.03, rear: full && !c.sp.twoSided }, R, lean ? 2 : 3);
          return;
        }
        if (thin) {
          const e = (R() * 0.015), bk = full ? -c.depth + (c.sp.twoSided ? 0.06 : 0) : c.lean(m, lo) - inset - 0.01;
          (lean && !full ? leanSlab : slab)(W, { s0: a + e, s1: b - 0.008, y0: lo + 0.004, y1: hiA, y1b: hiB, d: dd, back: bk, lid: bk, bevel: 0, split: 0.05, tilt: (R() - 0.5) * 0.1, top: true, under: !full && dd > c.lean(m, lo) + 0.02, rear: full && !c.sp.twoSided }, R);
          return;
        }
        block(W, {
          s0: a + gap / 2, s1: b - gap / 2, y0: lo, y1: hiA, y1b: hiB, d: dd, back: full ? -c.depth + (c.sp.twoSided ? 0.06 : 0) : c.lean(m, lo) - inset - 0.01,
          lid: full ? -c.depth + (c.sp.twoSided ? 0.06 : 0) : c.lean(m, lo) - inset - 0.01, bevel: split ? 0.02 + R() * 0.025 : 0.02, split: split ? 0.05 : 0,
          tilt: split ? (R() - 0.5) * 0.1 : 0, top: split || full, under: split && dd > c.lean(m, lo) + 0.02, rear: full && !c.sp.twoSided, R, cheap: lean,
        });
      };
      if (split && !crest && h > c.course * 0.95 && R() < (lean ? 0.1 : 0.22)) {
        const mid = y0 + h * (0.4 + R() * 0.2);
        one(base, mid - gap, mid - gap, d + 0.03, false);
        one(mid, ha, hb, d - 0.01, false);
      } else one(base, ha, hb, d, crest);
    }
  }
  for (const e of [0, 1]) if (cap[e]) returnFace(c, e ? s1 : s0, e ? 1 : -1, close);
  if (c.sp.twoSided) {
    const path = c.R.cuts(s0, s1, 50).map((s) => { const p = c.R.at(s, -c.depth, 0); return [p[0], p[2]] as XZ; });
    const B = new Run(path, -c.R.side), map = (u: number) => lerp(s0, s1, u / B.len);
    const inner = context(c.o, { ...c.sp, path, side: -c.R.side as 1 | -1, twoSided: false, batter: 0, run: undefined, depth: Math.min(0.2, c.depth / 2), bottom: (u) => c.back(map(u)), top: (u) => c.body(map(u)), taper: undefined, cap: false, piers: 0, gaps: undefined, range: undefined, stepped: false, seed: c.seed + 5, closeOnly: close, rough: c.rough * 0.5, water: c.water ? (u) => c.water!(map(u)) : undefined, back: (u) => c.body(map(u)) });
    const own = inner.pen;
    inner.pen = (k) => own(c.pen(k).k); inner.rear = true;
    const back = (s: number) => ((s - s0) / (s1 - s0)) * B.len;
    inner.win = [back(c.win[0]), back(c.win[1])]; inner.mine = (p, q) => c.mine(map(p), map(q));
    masonry(inner, 0, B.len, [false, false]);
  }
  piers(c, s0, s1);
  if (c.capH) coping(c, s0, s1, cap);
}

const insetOf = (c: Ctx) => (rough(c.sp.style) ? 0.06 + c.rough : 0.025);

function flatStone(P: Pen, b: Block) {
  const hb = b.y1b ?? b.y1, ref = (b.s0 + b.s1) / 2;
  if (b.s1 - b.s0 < 0.03 || b.y1 - b.y0 < 0.02) return;
  P.f([[b.s0, b.d, b.y0, 0.85], [b.s1, b.d, b.y0, 0.85], [b.s1, b.d, hb], [b.s0, b.d, b.y1]], 0, 0, 1, ref);
  P.f([[b.s0, b.d, b.y1], [b.s1, b.d, hb], [b.s1, b.back, hb, 0.8], [b.s0, b.back, b.y1, 0.8]], 0, 1, 0.3, ref);
  P.f([[b.s0, b.d, b.y0, 0.7], [b.s0, b.back, b.y0, 0.5], [b.s0, b.back, b.y1, 0.5], [b.s0, b.d, b.y1, 0.7]], -1, 0, 0.3, ref);
}

function blocks(c: Ctx, s0: number, s1: number, cap: [boolean, boolean]) {
  if (c.q < 2) return plain(c, s0, s1, cap, 1);
  const P = c.main, close = (c.sp.closeOnly ?? true) && c.o.near, inset = 0.06;
  const ss = winCuts(c, 2.5), whole = c.R.cuts(s0, s1, 2), [ymin, ymax] = extent(c, whole);
  P.use(close ? c.far : 'joint').face(ss, (s) => c.lo(s) - c.bury, c.body, (s, y) => c.lean(s, y) - inset, close ? 1 : 0, 1, 0.7);
  if (c.capH) P.sweep(ss, (s) => [[-inset, c.body(s), 0.6], [0, c.body(s), 0.6]]); else crown(c, P.use(c.mat), ss, -inset, (s) => c.body(s) - 0.02);
  if (c.capH && c.sp.twoSided) P.use(c.far).face(ss, (s) => c.back(s) - 0.15, c.body, () => -c.depth, 1, -1);
  ends(c, P.use(c.far), s0, s1, cap, c.lean);
  let area = 0;
  for (let i = 1; i < whole.length; i++) area += (whole[i] - whole[i - 1]) * Math.max(0, c.body(whole[i]) - c.lo(whole[i]));
  const budget = c.sp.budget ?? 24000, count = area / (c.course * c.unit);
  const merge = clamp(Math.ceil((count * 4.5) / budget), 1, 3), unit = c.unit * merge, fold = 0.025 / merge;
  for (const [a, b] of pieces(c.R, s0, s1, 6, 0, rng(1))) {
    if (!c.mine(a, b)) continue;
    const W = close ? c.fine((a + b) / 2) : P, [lo, hi] = extent(c, [a, (a + b) / 2, b]);
    for (let i = Math.floor((lo - c.datum) / c.course); c.datum + i * c.course < hi; i++) {
      const y0 = c.datum + i * c.course, y1 = y0 + c.course, rand = rng(c.seed * 71 + i * 7919 + Math.floor(a * 10));
      W.use(creekPiece(c.mat, hash2(i, 3, c.seed), 0.5), hash2(i, 4, c.seed) * 10, hash2(i, 5, c.seed) * 10);
      const n = Math.max(1, Math.round((b - a) / unit)), w = (b - a) / n;
      let prev: number[] | null = null;
      const col = (s: number, out: number, ns: number, sh: number) => {
        const t = c.body(s), l = Math.min(y0, t), h = Math.min(y1, t), d = c.lean(s, y0) + out;
        const cur = [W.v(s, d, l, ns, -0.1, 1, sh * 0.7, (a + b) / 2), W.v(s, d - 0.004, h, ns, 0.3, 1, sh, (a + b) / 2)];
        if (prev) W.q(prev[0], cur[0], cur[1], prev[1]);
        prev = cur;
      };
      for (let j = i & 1 ? -1 : 0; j < n; j++) {
        const p = Math.max(a, a + (j + (i & 1) * 0.5) * w), q = Math.min(b, a + (j + 1 + (i & 1) * 0.5) * w);
        if (q - p < 0.05) continue;
        const sh = 0.92 + rand() * 0.14;
        if (!prev) col(p, -fold, 0, 0.8);
        col(lerp(p, q, 0.12), 0.005, -0.15, sh);
        col(q, -fold, 0.3, sh * 0.85);
      }
      if (c.lean(a, y0) > 0.005) W.f([[a, c.lean(a, y0) - 0.01, y1, 0.9], [b, c.lean(b, y0) - 0.01, y1, 0.9], [b, c.lean(b, y0) - inset, y1, 0.7], [a, c.lean(a, y0) - inset, y1, 0.7]].map((v) => [v[0], v[1], Math.min(v[2], c.body(v[0])), v[3]]), 0, 1, 0);
    }
  }
  piers(c, s0, s1);
  if (c.capH) coping(c, s0, s1, cap, close ? 1 : c.q);
}

function returnFace(c: Ctx, s: number, e: number, close: boolean) {
  const lo = c.lo(s), hi = c.body(s), split = rough(c.sp.style), front = c.lean(s, lo) - (split ? 0.06 : 0.02), rear = -c.depth;
  if (front - rear < 0.15) return;
  const A = c.R.at(s, e > 0 ? front : rear, 0), B = c.R.at(s, e > 0 ? rear : front, 0);
  const R = new Run([[A[0], A[2]], [B[0], B[2]]], c.R.side), mid = R.at(0, 0, 0);
  c.main.at!(s);
  const w = { ...c.w }, P = new Pen(c.pen(close ? c.o.fine(mid[0], mid[2]) : c.main.k).k, R, w, c.mat);
  const thin = c.sp.style === 'split', rand = rng(c.seed * 101 + Math.floor(s * 10) + e);
  for (let i = Math.floor((lo - c.datum) / c.course) - 1; bed(c, i) < hi - 0.05; i++) {
    const y0 = bed(c, i), y1 = Math.min(bed(c, i + 1), hi);
    if (y1 <= lo) continue;
    if (y1 - y0 < 0.05) continue;
    const cut = c.lean(s, lo) - c.lean(s, y0);
    const a = e > 0 ? cut : 0, b = e > 0 ? R.len : R.len - cut;
    P.use(creekPiece(c.mat, rand()), rand() * 20, rand() * 20);
    const B2: Block = { s0: a, s1: b, y0, y1: y1 - 0.01, d: split ? 0.005 + rand() * 0.02 : 0, back: -0.08, bevel: split ? 0.03 : 0.02, split: split ? 0.03 : 0, R: rand, cheap: c.sp.style === 'ashlar' };
    if (thin) slab(P, B2, rand); else if (split) rock(P, B2, rand, 2); else block(P, B2);
  }
}

function piers(c: Ctx, s0: number, s1: number) {
  const every = c.sp.piers ?? 0;
  if (every <= 0) return;
  const n = Math.max(1, Math.round((s1 - s0) / every)), P = c.main, hw = (c.sp.pierW ?? (c.sp.style === 'ashlar' ? 0.8 : 0.6)) / 2;
  for (let i = 0; i <= n; i++) {
    const s = clamp(lerp(s0, s1, i / n), s0 + hw, s1 - hw);
    if (!c.mine(s, s)) continue;
    const y = c.hi(s) + (c.sp.pierUp ?? 0), l = c.lo(s) - c.bury, out = 0.1 + c.lean(s, c.lo(s)), rear = -c.depth - (c.sp.twoSided ? 0.1 : 0);
    P.use(c.sp.style === 'ashlar' || c.sp.style === 'block' || rough(c.sp.style) ? c.far : c.mat);
    prism(P, s - hw, s + hw, rear, out, l, y, 0.015);
    P.use(c.capMat);
    prism(P, s - hw - 0.05, s + hw + 0.05, rear - 0.05, out + 0.05, y, y + 0.14, 0.025);
    prism(P, s - hw + 0.06, s + hw - 0.06, rear + 0.06, out - 0.06, y + 0.14, y + 0.2, 0.03);
  }
}

function prism(P: Pen, a: number, b: number, d0: number, d1: number, y0: number, y1: number, ch = 0) {
  const ref = (a + b) / 2, t = y1 - ch;
  const ring = (e: number, y: number, sh: number) => [[a + e, d1 - e, y, sh], [b - e, d1 - e, y, sh], [b - e, d0 + e, y, sh], [a + e, d0 + e, y, sh]];
  const N = [[0, 1], [1, 0], [0, -1], [-1, 0]], A = ring(0, y0, 0.85), B = ring(0, t, 1), C = ring(ch, y1, 1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    P.f([A[i], A[j], B[j], B[i]], N[i][0], 0, N[i][1], ref);
    if (ch > 0) P.f([B[i], B[j], C[j], C[i]], N[i][0], 1, N[i][1], ref);
  }
  P.f(C, 0, 1, 0, ref);
  P.f(A, 0, -1, 0, ref);
}

function brick(c: Ctx, s0: number, s1: number, cap: [boolean, boolean]) {
  const P = c.main.use(c.mat), ss = winCuts(c, stepOf(c.q));
  P.face(ss, (s) => c.lo(s) - c.bury, c.body, c.lean, c.q);
  if (c.sp.twoSided || !c.capH) { if (c.capH) P.face(ss, (s) => c.back(s) - 0.15, c.body, () => -c.depth, 1, -1); else crown(c, P, ss, 0); }
  ends(c, P, s0, s1, cap, c.lean);
  if (c.q > 1) {
    const band = (lo: (s: number) => number, hi: (s: number) => number, o: number) => {
      const F = c.fine((c.win[0] + c.win[1]) / 2).use(creekPiece(c.mat, 0.3, 1.5));
      F.sweep(ss, (s) => { const a = lo(s), b = hi(s), d = c.lean(s, a); return [[d, a, 0.6], [d + o, a, 0.7], [d + o, b], [d, b]]; }, cap);
    };
    if (c.capH) band((s) => c.body(s) - 0.2, c.body, 0.025);
    const [a, b] = extent(c, [s0, s1]);
    if (!c.water && b - a > 0.9) band((s) => c.lo(s) - c.bury, (s) => c.lo(s) + 0.27, 0.03);
  }
  piers(c, s0, s1);
  if (c.capH) coping(c, s0, s1, cap);
}

function weeps(c: Ctx, s0: number, s1: number, at?: number[]): [number, number][] {
  const every = c.sp.weeps ?? c.look.weeps, out: [number, number][] = [];
  if (every <= 0 || c.q < 2) return out;
  const n = Math.max(1, Math.round((s1 - s0) / every));
  for (const s of at ?? Array.from({ length: n }, (_, i) => lerp(s0, s1, (i + 0.5) / n))) {
    const y = (c.water ? Math.max(c.water(s), c.lo(s)) : c.lo(s)) + 0.4;
    if (c.body(s) - y < 0.5) continue;
    out.push([s, y]);
    const p = c.R.at(s, c.lean(s, y), y);
    (c.w.streaks as CreekStreak[]).push({ x: p[0], y: y + 0.03, z: p[2], len: 0.9, width: 0.22, strength: 0.9 });
  }
  return out;
}
function weepHoles(c: Ctx, list: [number, number][], off = 0) {
  for (const [s, y] of list) {
    if (!c.mine(s, s)) continue;
    const P = c.fine(s), d = c.lean(s, y) + off;
    const n = 8, r0 = 0.06, r1 = 0.045;
    P.use('concreteDark');
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      P.f([[s + ca * r0, d - 0.01, y + sa * r0, 0.7], [s + cb * r0, d - 0.01, y + sb * r0, 0.7], [s + cb * r0, d + 0.03, y + sb * r0], [s + ca * r0, d + 0.03, y + sa * r0]], ca + cb, sa + sb, 0, s);
      P.f([[s + ca * r0, d + 0.03, y + sa * r0], [s + cb * r0, d + 0.03, y + sb * r0], [s + cb * r1, d + 0.03, y + sb * r1], [s + ca * r1, d + 0.03, y + sa * r1]], 0, 0, 1, s);
    }
    disc(P.use('void'), s, y, d + 0.022, r1 + 0.004, n);
  }
}
function disc(P: Pen, s: number, y: number, d: number, r: number, n: number) {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(P.v(s + Math.cos(a) * r, d, y + Math.sin(a) * r, 0, 0, 1, 1, s)); }
  P.fan(ids);
}

function concrete(c: Ctx, s0: number, s1: number, cap: [boolean, boolean]) {
  const P = c.main.use(c.mat), st = c.sp.style, lo = (s: number) => c.lo(s) - c.bury;
  const bays = pieces(c.R, s0, s1, c.unit, 0, rng(1));
  const holes = weeps(c, s0, s1, c.sp.weeps === undefined ? bays.map(([a, b]) => (a + b) / 2) : undefined);
  const near = holes.flatMap(([s]) => [s - 0.2, s, s + 0.2]);
  const close = c.q > 1 && (c.sp.closeOnly ?? true) && c.o.near;
  const ss = winCuts(c, close ? 2.5 : stepOf(c.q));
  if (c.q < 2) P.face(ss, lo, c.body, c.lean, 1);
  else if (st === 'board') {
    const sink = close ? 0.012 : 0;
    if (close) { P.face(ss, lo, c.body, (s, y) => c.lean(s, y) - sink, 1, 1, 0.95); if (c.capH) P.sweep(ss, (s) => [[-sink, c.body(s), 0.6], [0, c.body(s), 0.6]]); }
    const [a, b] = extent(c, c.R.cuts(s0, s1, 2));
    bays.forEach(([p, q], n) => {
      if (!c.mine(p, q)) return;
      const rand = rng(c.seed * 13 + 5 + n * 977 + Math.floor(s0 * 10)), W = close ? c.fine((p + q) / 2) : P;
      const cuts = c.R.cuts(p, q, 2.5, near);
      for (let i = Math.floor((a - c.bury - c.datum) / c.course); c.datum + i * c.course < b; i++) {
        const y0 = c.datum + i * c.course, y1 = y0 + c.course, o0 = c.rough * (0.4 + rand()), o1 = c.rough * rand() * 0.5;
        W.use(creekPiece(c.mat, rand(), 0.7), rand() * 7, 0);
        let prev: number[] | null = null;
        for (const s of cuts) {
          const l = clamp(y0, lo(s), c.body(s)), h = clamp(y1, lo(s), c.body(s)), d = c.lean(s, y0);
          const cur = [W.v(s, d + o0, l, 0, -0.05, 1, 0.9), W.v(s, d + o1, h, 0, 0.05, 1, 1)];
          if (prev) W.q(prev[0], cur[0], cur[1], prev[1]);
          prev = cur;
        }
        if (o0 > 0.004) for (let j = 0; j < cuts.length - 1; j++) {
          const u = cuts[j], v = cuts[j + 1];
          if (y0 <= Math.max(lo(u), lo(v)) || y0 >= Math.min(c.body(u), c.body(v))) continue;
          const d = c.lean(u, y0);
          W.f([[u, d - 0.002, y0, 0.6], [v, d - 0.002, y0, 0.6], [v, d + o0, y0, 0.7], [u, d + o0, y0, 0.7]], 0, -1, 0.2);
        }
      }
    });
  } else if (st === 'panel') {
    const g = 0.012, deep = 0.025, sink = close ? (c.sp.recess ? 0.07 : 0.035) : 0;
    if (close) {
      P.face(ss, lo, c.body, (s, y) => c.lean(s, y) - sink, 1, 1, 0.97);
      P.sweep(ss, (s) => [[-sink, c.body(s), 0.6], [0, c.body(s), 0.6]]);
    }
    bays.forEach(([p, q], n) => {
      if (!c.mine(p, q)) return;
      const rand = rng(c.seed * 17 + n * 613 + Math.floor(s0 * 10)), W = close ? c.fine((p + q) / 2) : P;
      W.use(creekPiece(c.mat, rand()), rand() * 5, rand() * 5);
      const a = p + (p > s0 ? g : 0), b = q - (q < s1 ? g : 0), m = (a + b) / 2;
      const foot = (c.water ? Math.max(c.water(m), c.lo(m)) : c.lo(m)) + 0.6, head = Math.min(c.body(a), c.body(b)) - 0.35;
      const cuts = c.R.cuts(a, b, 0.8, near);
      if (c.sp.recess && head - foot > 0.6 && b - a > 1.4) {
        const ra = a + 0.3, rb = b - 0.3, inner = c.R.cuts(ra, rb, 0.8), sunk = (s: number, y: number) => c.lean(s, y) - 0.05;
        W.face(cuts, lo, () => foot, c.lean, 2);
        W.face(cuts, () => head, c.body, c.lean, 2);
        W.face([a, ra], () => foot, () => head, c.lean, 1);
        W.face([rb, b], () => foot, () => head, c.lean, 1);
        W.face(inner, () => foot, () => head, sunk, 2, 1, 0.92);
        W.sweep(inner, (s) => [[c.lean(s, foot), foot], [sunk(s, foot), foot, 0.8]]);
        W.sweep(inner, (s) => [[sunk(s, head), head, 0.6], [c.lean(s, head), head, 0.7]]);
        for (const [s, e] of [[ra, 1], [rb, -1]]) W.f([[s, c.lean(s, foot), foot], [s, sunk(s, foot), foot, 0.75], [s, sunk(s, head), head, 0.75], [s, c.lean(s, head), head]], e, 0, 0, m);
      } else {
        W.face(cuts, lo, c.body, c.lean, 2);
        const F = c.fine(m).use('concreteDark'), nx = Math.max(1, Math.round((b - a) / 0.75));
        for (let i = 0; i < nx; i++) for (let y = Math.max(c.lo(m), c.water ? c.water(m) : -1e9) + 0.75; y < c.body(m) - 0.25; y += 0.6) {
          const s = lerp(a, b, (i + 0.5) / nx);
          disc(F, s, y, c.lean(s, y) + 0.004, 0.018, 4);
        }
        W.use(c.mat);
      }
      if (q < s1) {
        const l = lo(q), h = c.body(q), dl = c.lean(q, l), dh = c.lean(q, h);
        W.f([[b, dl, l], [b, dl - deep, l, 0.6], [b, dh - deep, h, 0.6], [b, dh, h]], 1, 0, 0, m);
        W.f([[q + g, dl, l], [q + g, dl - deep, l, 0.6], [q + g, dh - deep, h, 0.6], [q + g, dh, h]], -1, 0, 0, m);
        W.use('sealant').f([[b, dl - deep, l], [q + g, dl - deep, l], [q + g, dh - deep, h], [b, dh - deep, h]], 0, 0, 1, m);
      }
    });
  } else {
    P.face(winCuts(c, close ? 1.6 : 0.9, near), lo, c.body, c.lean, close ? 1 : 2, 1, 1, holes.length ? [holes[0][1] + 0.05] : []);
    for (const [, q] of bays.slice(0, -1)) {
      if (!c.mine(q, q)) continue;
      const l = lo(q), h = c.body(q);
      c.fine(q).use('sealant').f([[q - 0.01, c.lean(q, l) + 0.006, l], [q + 0.01, c.lean(q, l) + 0.006, l], [q + 0.01, 0.006, h], [q - 0.01, 0.006, h]], 0, 0, 1);
    }
  }
  weepHoles(c, holes, st === 'board' ? 0.005 : 0);
  P.use(c.mat);
  if (c.capH) { if (c.sp.twoSided) P.face(ss, (s) => c.back(s) - 0.15, c.body, () => -c.depth, 1, -1); coping(c, s0, s1, cap, close ? 1 : c.q); }
  else if (c.q > 1) P.sweep(ss, (s) => { const y = c.hi(s); return [[0.012, y - 0.03], [0.012, y - 0.02], [-0.015, y + 0.005], [-c.depth, y + 0.005], [-c.depth, Math.min(y, c.back(s) - 0.15), 0.8]]; });
  else crown(c, P, ss, 0);
  ends(c, P.use(c.mat), s0, s1, cap, c.lean);
}

function sheet(c: Ctx, s0: number, s1: number, cap: [boolean, boolean]) {
  const M = c.main, deep = Math.min(c.rough || 0.3, c.depth - 0.05);
  const close = !!c.sp.closeOnly && c.o.near && c.q > 1;
  if (close) M.use(c.mat).face(winCuts(c, 4), (s) => c.lo(s) - c.bury, c.body, () => -deep - 0.01, 1, 1, 0.85);
  const prof = c.sp.closeOnly === false ? [[0, 0], [0.14, 0], [0.36, 1], [0.64, 1], [0.86, 0], [1, 0]] : [[0, 0], [0.28, 0], [0.5, 1], [0.78, 1], [1, 0]];
  const wales = c.sp.wale === undefined ? [] : ([] as number[]).concat(c.sp.wale);
  pieces(c.R, s0, s1, c.unit, 0, rng(1)).forEach(([a, b], n) => {
    if (!c.mine(a, b)) return;
    const rand = rng(c.seed * 23 + n * 389 + Math.floor(s0 * 10)), P = close ? c.fine((a + b) / 2) : M;
    const m = (a + b) / 2, l = Math.min(c.lo(a), c.lo(b)) - c.bury, h = c.capH ? Math.max(c.body(a), c.body(b)) + 0.05 : c.body(m) + (rand() - 0.5) * 0.06, p = c.R.at(m, 0, 0);
    c.main.at!(m);
    const rows = creekRows(l, h, c.w, p[0], p[2], c.sp.closeOnly === false ? c.q : 1);
    if (c.sp.closeOnly !== false && rows.length > 3) rows.splice(1, rows.length - 2, Math.min(h - 0.2, (c.water ? c.water(m) : c.lo(m)) + 0.8));
    for (let i = 0; i < prof.length - 1; i++) {
      if (i === 0 || (i === 3 && c.sp.closeOnly === false)) P.use(creekPiece(c.mat, rand()), rand() * 9, rand() * 9);
      const sa = lerp(a, b, prof[i][0]), sb = lerp(a, b, prof[i + 1][0]), da = -deep * prof[i][1], db = -deep * prof[i + 1][1];
      const ns = -(db - da), nd = sb - sa, ka = prof[i][1] ? 0.62 : 1, kb = prof[i + 1][1] ? 0.62 : 1;
      let A = 0, B = 0;
      rows.forEach((y, j) => {
        const u = P.v(sa, da, y, ns, 0, nd, ka, m), v = P.v(sb, db, y, ns, 0, nd, kb, m);
        if (j) P.q(A, B, v, u);
        A = u; B = v;
      });
      if (!c.capH) {
        const bk = Math.min(h, c.back(m) - 0.15);
        P.f([[sa, da - 0.012, bk, 0.8], [sb, db - 0.012, bk, 0.8], [sb, db - 0.012, h], [sa, da - 0.012, h]], -ns, 0, -nd, m);
        P.f([[sa, da, h], [sb, db, h], [sb, db - 0.012, h], [sa, da - 0.012, h]], 0, 1, 0, m);
      }
    }
    if (c.q > 1) {
      const F = c.fine(m).use(c.mat), s = lerp(a, b, c.sp.closeOnly === false ? 0.5 : 0.64), d = -deep;
      F.f([[s - 0.025, d, l, 0.6], [s, d + 0.03, l, 0.8], [s, d + 0.03, h, 0.8], [s - 0.025, d, h, 0.6]], -0.7, 0, 0.7, m);
      F.f([[s, d + 0.03, l, 0.8], [s + 0.025, d, l, 0.6], [s + 0.025, d, h, 0.6], [s, d + 0.03, h, 0.8]], 0.7, 0, 0.7, m);
    }
    if (c.q > 1) for (const y of wales) disc(c.fine(m).use('iron'), lerp(a, b, 0.07), y, 0.106, 0.045, 6);
  });
  const ss = winCuts(c, 4), P = M;
  for (const y of wales) {
    P.use('rust').sweep(ss, () => [[0, y - 0.15, 0.6], [0.16, y - 0.15, 0.7], [0.16, y - 0.12], [0.1, y - 0.12, 0.7], [0.1, y + 0.12, 0.7], [0.16, y + 0.12, 0.7], [0.16, y + 0.15], [0, y + 0.15]]);
    for (const [s, e] of [[s0, -1], [s1, 1]]) if (c.mine(s, s)) P.f([[s, 0, y - 0.15], [s, 0.16, y - 0.15], [s, 0.16, y + 0.15], [s, 0, y + 0.15]], e, 0, 0, s - e * 1e-3);
  }
  if (c.capH) {
    coping(c, s0, s1, cap, c.sp.closeOnly === false ? c.q : 1);
    P.use(c.capMat).sweep(ss, (s) => [[-c.depth, c.body(s), 0.6], [0, c.body(s), 0.6]]);
    P.sweep(ss, (s) => [[-c.depth, c.body(s)], [-c.depth, Math.min(c.body(s), c.back(s) - 0.15), 0.8]]);
  } else {
    P.use('soil').sweep(ss, (s) => { const y = Math.min(c.hi(s), c.back(s)); return [[-deep - 0.012, y - 0.02, 0.7], [-c.depth - 0.1, y - 0.02]]; });
  }
  ends(c, P.use(c.mat), s0, s1, cap, () => 0);
}


export interface StepsSpec {
  at: XZ;
  up: XZ;
  width: number;
  bottom: number;
  top: number;
  style?: 'split' | 'dressed' | 'concrete' | 'brick' | 'timber';
  rise?: number;
  tread?: number;
  cheeks?: 'slope' | 'level' | 'none';
  landing?: number;
  water?: number;
  mat?: CreekMatRef;
  cheek?: Partial<WallSpec>;
  detail?: 0 | 1 | 2;
  weather?: Partial<CreekWeather>;
  seed?: number;
}
export interface StepsInfo {
  count: number; rise: number; tread: number; run: number; head: XZ; tris: number;
  solid(): { pos: number[]; idx: number[] };
  cheeks: WallInfo[];
  footprint(): XZ[];
  at(a: number, r: number, y: number): V;
  y(a: number): number;
}

export function creekSteps(o: Sink | null, sp: StepsSpec): StepsInfo {
  const l = Math.hypot(sp.up[0], sp.up[1]) || 1, ux = sp.up[0] / l, uz = sp.up[1] / l, rx = -uz, rz = ux;
  const style = sp.style ?? 'concrete', H = Math.max(0.05, sp.top - sp.bottom);
  const n = Math.max(1, Math.round(H / (sp.rise ?? (style === 'split' ? 0.18 : 0.16)))), rise = H / n, tread = sp.tread ?? (style === 'split' ? 0.4 : 0.33);
  const land = sp.landing ?? 0, run = n * tread + land, hw = sp.width / 2;
  const X = (a: number, r: number): XZ => [sp.at[0] + ux * a + rx * r, sp.at[1] + uz * a + rz * r];
  const cheeks = sp.cheeks ?? (style === 'split' ? 'level' : 'slope'), cw = cheeks === 'none' ? 0 : sp.cheek?.depth ?? 0.35;
  const sides: WallInfo[] = [];
  let tris = 0;
  if (o) {
    const R = new Run([X(0, -hw), X(0, hw)], 1);
    const w: CreekWeather = { water: sp.water, ground: sp.water === undefined ? sp.bottom : undefined, age: 0.4, ...sp.weather };
    const q = sp.detail ?? (o.lod > 0 ? 0 : o.near ? 2 : 1);
    const mat = creekMat(sp.mat ?? ({ split: 'limestone', dressed: 'dressed', concrete: 'concrete', brick: 'brick', timber: 'timber' } as const)[style]);
    const k = q ? o.mid : o.big, i0 = k.idx.length, P = new Pen(k, R, w, mat), rand = rng(sp.seed ?? 3);
    const nose = style === 'dressed' || style === 'brick' ? 0.025 : 0;
    for (let i = 0; i < n; i++) {
      const y0 = sp.bottom + i * rise, y1 = y0 + rise, d0 = -i * tread, d1 = i === n - 1 ? -run : d0 - tread - 0.05;
      const foot = i ? y0 - 0.02 : y0 - 0.25;
      if (q < 2) {
        P.use(mat).sweep([0, sp.width], () => [[d0, foot, 0.8], [d0, y1], [d1, y1]], [true, true]);
        continue;
      }
      if (style === 'split' || style === 'dressed') {
        const cuts = pieces(R, 0, sp.width, style === 'split' ? 1.1 : 1.2, style === 'split' ? 0.3 : 0, rand, i & 1 ? 0.5 : 0);
        for (const [a, b] of cuts) {
          P.use(creekPiece(mat, rand(), 0.8), rand() * 9, rand() * 9);
          block(P, { s0: a + 0.004, s1: b - 0.004, y0: foot, y1, d: d0 + nose + (style === 'split' ? rand() * 0.02 : 0), back: d1, lid: d1, bevel: style === 'split' ? 0.025 : 0.012, split: style === 'split' ? 0.015 : 0, top: true, rear: i === n - 1, R: rand });
        }
        P.use('joint').sweep([0.01, sp.width - 0.01], () => [[d0 - 0.06, foot], [d0 - 0.06, y1 - 0.02], [d1, y1 - 0.02]]);
      } else if (style === 'timber') {
        P.use(creekPiece(mat, rand()), rand() * 9, 0);
        block(P, { s0: 0, s1: sp.width, y0: foot, y1, d: d0, back: d0 - 0.15, bevel: 0.012, top: true, rear: true });
        P.use('gravel').f([[0, d0 - 0.15, y1 - 0.03, 0.8], [sp.width, d0 - 0.15, y1 - 0.03, 0.8], [sp.width, d1, y1 - 0.03], [0, d1, y1 - 0.03]], 0, 1, 0);
      } else {
        const capT = style === 'brick' ? 0.06 : 0;
        P.use(mat).sweep([0, sp.width], () => capT ? [[d0, foot, 0.75], [d0, y1 - capT, 0.8]] : [[d0, foot, 0.75], [d0, y1 - 0.015], [d0 - 0.015, y1], [d1, y1, 0.85]], cheeks === 'none' && !capT ? [true, true] : [false, false]);
        if (capT) {
          P.use('coping').sweep([0, sp.width], () => [[d0, y1 - capT, 0.6], [d0 + nose, y1 - capT, 0.7], [d0 + nose, y1 - 0.01], [d0 + nose - 0.01, y1], [d1, y1, 0.85]], [true, true]);
          if (cheeks === 'none') for (const [s, e] of [[0, -1], [sp.width, 1]]) P.use(mat).f([[s, d0, sp.bottom - 0.25], [s, d1, sp.bottom - 0.25], [s, d1, y1 - capT], [s, d0, y1 - capT]], e, 0, 0);
        } else if (cheeks === 'none') for (const [s, e] of [[0, -1], [sp.width, 1]]) P.f([[s, d0, sp.bottom - 0.25], [s, d1, sp.bottom - 0.25], [s, d1, y0], [s, d0, y0]], e, 0, 0);
      }
    }
    if (q < 2 || style === 'split' || style === 'dressed' || style === 'timber') {
      P.use(mat);
      for (const [s, e] of [[0, -1], [sp.width, 1]]) for (let i = 0; i < n; i++) {
        const d0 = -i * tread, d1 = i === n - 1 ? -run : d0 - tread, y = sp.bottom + i * rise;
        P.f([[s, d0, sp.bottom - 0.25], [s, d1, sp.bottom - 0.25], [s, d1, y], [s, d0, y]], e, 0, 0);
      }
    }
    P.use(mat).f([[0, -run, sp.bottom - 0.25], [sp.width, -run, sp.bottom - 0.25], [sp.width, -run, sp.top], [0, -run, sp.top]], 0, 0, -1);
    tris += (k.idx.length - i0) / 3;
  }
  if (cw) for (const e of [1, -1]) {
    const ws: WallStyle = sp.cheek?.style ?? (style === 'timber' ? 'concrete' : style);
    const top = (s: number) => (cheeks === 'level' ? sp.top + 0.12 : Math.min(sp.top + 0.12, sp.bottom + rise + 0.15 + (H - rise) * clamp(s / Math.max(0.1, run - land - tread), 0, 1)));
    const m = sp.cheek?.top !== undefined ? Math.ceil(run / 0.4) : 1, path = Array.from({ length: m + 1 }, (_, i) => X(lerp(-0.05, run, i / m), e * (hw + cw)));
    const spec: WallSpec = { path, style: ws, bottom: sp.bottom, top, twoSided: true, water: sp.water, mat: style === 'timber' ? undefined : sp.mat, detail: sp.detail, weather: sp.weather, seed: (sp.seed ?? 3) + e, weeps: 0, batter: 0, budget: 1500, rough: ws === 'split' ? 0.015 : undefined, ...sp.cheek, side: e as 1 | -1, depth: cw };
    const W = o ? creekWall(o, spec) : creekWallInfo(spec);
    sides.push(W); tris += W.tris;
  }
  return {
    count: n, rise, tread, run, head: X(run, 0), tris, cheeks: sides,
    at: (a, r, y) => { const p = X(a, r); return [p[0], y, p[1]]; },
    y: (a) => lerp(sp.bottom, sp.top, clamp((a + tread) / (n * tread), 0, 1)),
    footprint: () => [X(0, -hw - cw), X(run, -hw - cw), X(run, hw + cw), X(0, hw + cw)],
    solid: () => {
      const pos: number[] = [], idx: number[] = [];
      const prof = [[-tread, sp.bottom], [(n - 1) * tread, sp.top], [run, sp.top]];
      prof.forEach(([a, y], i) => {
        const p = X(a, -hw), q = X(a, hw);
        pos.push(p[0], y, p[1], q[0], y, q[1]);
        if (i) { const j = i * 2; idx.push(j - 2, j - 1, j + 1, j - 2, j + 1, j); }
      });
      return { pos, idx };
    },
  };
}


export interface TerraceTier {
  top: WallHeight;
  bed: number;
  fill?: CreekMatRef | Finish | false;
  drop?: number;
  wall?: Partial<WallSpec>;
}
export interface TerraceSpec {
  path: XZ[] | V3[];
  side?: 1 | -1;
  bottom: WallHeight;
  water?: WallHeight;
  style?: WallStyle;
  tiers: TerraceTier[];
  wall?: Partial<WallSpec>;
}
export interface TerraceInfo {
  walls: WallInfo[];
  beds: { y: (s: number) => number; from: number; to: number; outline: XZ[]; at(s: number, d: number): V }[];
  tris: number;
    specs: WallSpec[];
    draw: ((o: Sink) => number)[];
}

export function creekTerrace(o: Sink | null, sp: TerraceSpec): TerraceInfo {
  const side = sp.side ?? 1, R = new Run(sp.path, side), out: TerraceInfo = { walls: [], beds: [], tris: 0, specs: [], draw: [] };
  let off = 0, below: WallHeight = sp.bottom;
  sp.tiers.forEach((t, i) => {
    const path = R.L.p.map((p, j) => [p[0] - R.M[j][0] * off, p[1] - R.M[j][1] * off] as XZ);
    const style = t.wall?.style ?? sp.wall?.style ?? sp.style ?? 'split';
    const drop = t.drop ?? 0.06, top = t.top;
    const along = (h: WallHeight, dy = 0): WallHeight => (typeof h === 'number' ? h + dy : (s, x, z) => h(s, x, z) + dy);
    const fillY = along(top, -drop);
    const ws: WallSpec = { ...sp.wall, ...t.wall, path, side, style, bottom: below, top, water: i === 0 ? sp.water : t.wall?.water, back: fillY, seed: (sp.wall?.seed ?? 1) + i * 17 };
    const W = o ? creekWall(o, ws) : creekWallInfo(ws);
    out.walls.push(W); out.specs.push(ws); out.tris += W.tris;
    const T = new Run(path, side), y = heightFn(T, fillY), from = W.depth - 0.02, to = Math.max(from, t.bed + 0.15);
    const ss = T.cuts(0, T.len, 2);
    const outline = [...ss.map((s) => T.at(s, -from, 0)), ...[...ss].reverse().map((s) => T.at(s, -to, 0))].map((p) => [p[0], p[2]] as XZ);
    out.beds.push({ y, from: off + from, to: off + to, outline, at: (s, d) => T.at(s, -d, y(s)) });
    const draw = (o: Sink) => {
      if (t.fill === false || t.bed <= W.depth) return 0;
      const last = i === sp.tiers.length - 1, fill = t.fill ?? 'mulch';
      if (typeof fill === 'object' && fill && 'ground' in fill && fill.ground) {
        const g = o.world.g, i0 = g.idx.length;
        for (let j = 0; j + 1 < ss.length; j++) {
          const q = [T.at(ss[j], -from, y(ss[j])), T.at(ss[j + 1], -from, y(ss[j + 1])), T.at(ss[j + 1], -to, y(ss[j + 1])), T.at(ss[j], -to, y(ss[j]))];
          quad(surface(o, fill, q[0][0], q[0][2]), q, [0, 1, 0], q.map((p) => [p[0], p[2]]));
        }
        return (g.idx.length - i0) / 3;
      }
      const k = o.flat, i0 = k.idx.length, P = new Pen(k, T, { age: 0.3 }, matOf(fill));
      P.sweep(ss, (s) => [[-from, y(s), 0.85], [-(from + to) / 2, y(s) + 0.02], [-to, y(s), last ? 1 : 0.7]]);
      for (const [s, e] of [[0, -1], [T.len, 1]]) P.f([[s, -from, y(s) - 0.6], [s, -to, y(s) - 0.6], [s, -to, y(s)], [s, -from, y(s)]], e, 0, 0, s - e * 1e-3);
      return (k.idx.length - i0) / 3;
    };
    out.draw.push(draw);
    if (o) out.tris += draw(o);
    below = fillY; off += t.bed;
  });
  return out;
}

function matOf(f: CreekMatRef | Finish): CreekMat {
  if (typeof f === 'string' || 'mul' in f) return creekMat(f);
  const k = f.k ?? 1, t = f.tint ?? 0xffffff, l = (v: number) => Math.min(1.99, Math.pow(v / 255, 2.2) * k);
  return { ...creekFinish(f.layer, 0x808080, { family: 'ground', wear: f.wear ?? 0.3 }), tint: t, k, mul: [l(t >> 16), l((t >> 8) & 255), l(t & 255)] };
}


export function wallSmooth(path: XZ[], passes = 2): XZ[] {
  let p = dedupe(path, 0.05);
  for (let n = 0; n < passes && p.length > 2; n++) {
    const q: XZ[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) q.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)]);
      if (i < p.length - 2) q.push([lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

export function wallStone(k: Kit, a: XZ, b: XZ, y0: number, y1: number, depth: number, o: { mat?: CreekMatRef; kind?: 'slab' | 'block' | 'rock' | 'dressed'; weather?: CreekWeather; seed?: number } = {}) {
  const R = new Run([a, b], 1), rand = rng(o.seed ?? 1), kind = o.kind ?? (y1 - y0 < 0.25 ? 'slab' : 'block');
  const P = new Pen(k, R, o.weather ?? {}, creekPiece(o.mat ?? (kind === 'dressed' ? 'dressed' : 'limestone'), rand()));
  P.use(P.m, rand() * 20, rand() * 20);
  const B: Block = { s0: 0, s1: R.len, y0, y1, d: 0, back: -depth, lid: -depth, bevel: kind === 'dressed' ? 0.02 : 0.04, split: kind === 'dressed' ? 0 : 0.05, top: true, under: true, rear: true, R: rand };
  if (kind === 'slab') slab(P, B, rand); else if (kind === 'rock') rock(P, { ...B, split: 0.1, bevel: 0.07 }, rand, 3); else block(P, B);
}

export function wallFill(o: Sink | null, w: WallInfo, width: number, near: (s: number) => number, o2: { mat?: CreekMatRef; far?: (s: number, x: number, z: number) => number; from?: number; to?: number; step?: number } = {}) {
  const a = o2.from ?? 0, b = o2.to ?? w.length, n = Math.max(1, Math.ceil((b - a) / (o2.step ?? 1.5))), d0 = w.depth - 0.03, d1 = Math.max(d0 + 0.05, width);
  const rows = 3, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = lerp(a, b, i / n), e = w.at(s, -d1, 0), y0 = near(s), y1 = o2.far ? o2.far(s, e[0], e[2]) : y0;
    for (let j = 0; j <= rows; j++) pos.push(...w.at(s, -lerp(d0, d1, j / rows), lerp(y0, y1, smooth(0, 1, j / rows))));
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const p = i * (rows + 1) + j, q = p + rows + 1;
    const cr = (pos[q * 3] - pos[p * 3]) * (pos[(q + 1) * 3 + 2] - pos[p * 3 + 2]) - (pos[q * 3 + 2] - pos[p * 3 + 2]) * (pos[(q + 1) * 3] - pos[p * 3]);
    if (cr < 0) idx.push(p, q, q + 1, p, q + 1, p + 1); else idx.push(p, q + 1, q, p, p + 1, q + 1);
  }
  if (o) {
    const k = o.flat, m = creekMat(o2.mat ?? 'mulch'), i0 = k.n;
    creekPaint(k, m);
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], id = k.v(x, y, z, 0, 1, 0, x, -z) * 4;
      const t = creekTone({ age: 0.4 }, x, y, z, 0, 1, 0, m.family, tone), sh = i % (rows + 1) ? 1 : 0.85;
      k.col[id] *= t.r * sh; k.col[id + 1] *= t.g * sh; k.col[id + 2] *= t.b * sh;
    }
    for (const i of idx) k.idx.push(i0 + i);
  }
  return { pos, idx };
}


export interface WallPlaceOpts {
  collide?: boolean;
  clear?: boolean;
  piece?: number;
}

const shadeOf = (c: Creek, w?: Partial<CreekWeather>): Partial<CreekWeather> => (c.bridges.length && !w?.light ? { ...w, light: creekShade(c) } : w ?? {});

export function wallPlace(c: Creek, sp: WallSpec, o: WallPlaceOpts = {}): WallInfo {
  const spec: WallSpec = { ...sp, weather: shadeOf(c, sp.weather), range: undefined };
  const W = creekWallInfo(spec), n = Math.max(1, Math.round(W.length / (o.piece ?? 24)));
  for (let i = 0; i < n; i++) {
    const a = (W.length * i) / n, b = (W.length * (i + 1)) / n, p = W.at((a + b) / 2, 0, 0);
    const part: WallSpec = n > 1 ? { ...spec, range: [i ? a : -Infinity, i < n - 1 ? b : Infinity] } : spec;
    c.draw(p[0], p[2], (k) => creekWall(k, part));
    if (o.collide !== false) { const g = creekWallInfo({ ...spec, range: [a, b] }).solid(); c.mesh(g.pos, g.idx, true); }
  }
  if (o.clear !== false) c.clearGrass(W.footprint());
  return W;
}

export function stepsPlace(c: Creek, sp: StepsSpec, o: { collide?: boolean; cut?: boolean } = {}): StepsInfo {
  const spec: StepsSpec = { ...sp, weather: shadeOf(c, sp.weather) }, S = creekSteps(null, spec);
  if (o.cut) {
    const ring = S.footprint(), hw = Math.hypot(ring[3][0] - ring[0][0], ring[3][1] - ring[0][1]) / 2, pos: number[] = [], idx: number[] = [];
    const head = (S.count - 1) * S.tread;
    [[0, S.y(-S.tread / 2)], [head + S.tread / 2, sp.top], [S.run, sp.top]].forEach(([a, y], i) => {
      pos.push(...S.at(a, -hw, y), ...S.at(a, hw, y));
      if (i) { const j = i * 2; idx.push(j - 2, j - 1, j + 1, j - 2, j + 1, j); }
    });
    c.reshape({ ring, pos, idx, finish: null, edge: creekAsFinish('concreteDark'), cutPaths: true, collide: o.collide !== false });
  }
  const m = S.at(S.run / 2, 0, 0);
  c.draw(m[0], m[2], (k) => creekSteps(k, spec));
  if (o.collide !== false) {
    if (!o.cut) { const g = S.solid(); c.mesh(g.pos, g.idx, true); }
    for (const w of S.cheeks) { const s = w.solid(); c.mesh(s.pos, s.idx, true); }
  }
  if (!o.cut) c.clearGrass(S.footprint());
  return S;
}

export function terracePlace(c: Creek, sp: TerraceSpec, o: { ground?: boolean; reshape?: Partial<Reshape> } = {}): TerraceInfo {
  const spec: TerraceSpec = { ...sp, wall: { ...sp.wall, weather: shadeOf(c, sp.wall?.weather) } };
  const T = creekTerrace(null, spec), cut = o.ground !== false;
  T.specs.forEach((ws, i) => {
    const W = T.walls[i], B = T.beds[i], t = sp.tiers[i], last = i === sp.tiers.length - 1;
    wallPlace(c, ws, { clear: !cut });
    const depth = last ? t.bed : t.bed + 0.1;
    if (cut && depth > 0.3) {
      const R = new Run(ws.path, ws.side ?? 1), ss = R.cuts(0, R.len, 2), xz = (p: V): XZ => [p[0], p[2]];
      const d0 = Math.min(0.15, W.depth / 2), d1 = Math.max(d0 + 0.2, depth);
      const ring = [...ss.map((s) => xz(R.at(s, -d0, 0))), ...[...ss].reverse().map((s) => xz(R.at(s, -d1, 0)))];
      const pos: number[] = [], idx: number[] = [];
      ss.forEach((s, j) => {
        pos.push(...R.at(s, -d0, B.y(s)), ...R.at(s, -d1, B.y(s)));
        if (j) { const a = (j - 1) * 2; if (R.side > 0) idx.push(a, a + 2, a + 3, a, a + 3, a + 1); else idx.push(a, a + 3, a + 2, a, a + 1, a + 3); }
      });
      const fill = t.fill ?? 'mulch';
      const finish: Finish | null = fill === false ? null : typeof fill === 'string' ? groundFinish(fill) : fill;
      const look = LOOKS[ws.style] ?? LOOKS.concrete;
      c.reshape({ ring, pos, idx, finish, edge: creekAsFinish(ws.mat && !coursed(ws.style) ? ws.mat : look.far), ...o.reshape });
    } else {
      const m = W.at(W.length / 2, 0, 0);
      c.draw(m[0], m[2], (k) => { T.draw[i](k); });
      if (o.ground === false) { const g = wallFill(null, W, depth, B.y); c.mesh(g.pos, g.idx, true); }
    }
  });
  return T;
}

const GROUNDS: Record<string, string> = { turf: 'grass', mulch: 'mulch', soil: 'dirt', soilDark: 'dirt', silt: 'dirt', mud: 'dirt', gravel: 'gravel', gravelGrey: 'gravel', moss: 'grass' };
const groundFinish = (m: CreekMatRef): Finish => creekAsFinish(m, typeof m === 'string' ? GROUNDS[m] : undefined);


export interface BankRiser {
  run: CreekRun; side: Side;
  tier: number;
  s0: number; s1: number;
  height: number; edge: EdgeKind;
  last: boolean;
}
export interface BankWallsOpts {
  style?: WallStyle | ((r: BankRiser) => WallStyle | null);
  side?: Side | 'both';
  run?: CreekRun;
  s0?: number; s1?: number;
  wall?: Partial<WallSpec> | ((r: BankRiser) => Partial<WallSpec>);
  budget?: number;
  lift?: number;
  gaps?: [number, number, Side?][];
  bare?: boolean;
  top?: Finish;
  ends?: boolean;
}
export interface BankWall extends WallInfo {
  riser: BankRiser;
  along(s: number): number;
}

const STYLE_OF: Record<EdgeKind, WallStyle> = { stone: 'split', concrete: 'concrete', sheet: 'sheet', natural: 'split', mown: 'split' };

export function wallStyleOf(key: string, edge: EdgeKind, side: Side = 'left'): WallStyle {
  if (/^nc-(goodwin|gregory|lincoln)/.test(key) && (edge === 'sheet' || edge === 'concrete')) return 'block';
  if (key === 'ct-sixth' && edge === 'concrete') return side === 'left' ? 'sheet' : 'concrete';
  if (key.startsWith('ct-') && edge === 'stone') return key === 'ct-cycle' || key === 'ct-third' ? 'outcrop' : 'ashlar';
  return STYLE_OF[edge] ?? 'concrete';
}
function finishOf(key: string, style: WallStyle, side: Side): Partial<WallSpec> {
  const L = creekLook(key), weather: Partial<CreekWeather> = { age: L.age };
  if (style === 'split') return { mat: L.stone === 'limestone' || !L.stone.startsWith('limestone') ? undefined : L.stone, weather: { ...weather, moss: 0.25 } };
  if (style === 'block') return side === 'right' ? { mat: 'blockOld', cap: false, weather: { age: 0.85, moss: 0.6 } } : { weather };
  if (style === 'sheet') return key.startsWith('ub-') ? { mat: 'sheetPileDark', weather } : { mat: L.steel === 'sheetPile' ? undefined : L.steel, weather };
  if (style === 'concrete') return { mat: L.concrete === 'concreteLight' ? L.concrete : undefined, weather };
  return { weather };
}

function standOff(style: WallStyle, sp: Partial<WallSpec>) {
  const L = LOOKS[style] ?? LOOKS.concrete;
  if (rough(style)) return 0.06 + (sp.rough ?? L.rough) + 0.03;
  if (style === 'dressed' || style === 'ashlar') return 0.05;
  if (style === 'block') return 0.09;
  if (style === 'sheet') return Math.min(sp.rough || L.rough, (sp.depth ?? L.depth) - 0.05) + 0.03;
  if (style === 'panel') return sp.recess ? 0.1 : 0.06;
  return 0.04;
}

function table(S: number[], Y: number[]) {
  return (s: number) => {
    if (s <= S[0]) return Y[0];
    let lo = 0, hi = S.length - 1;
    if (s >= S[hi]) return Y[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    return lerp(Y[lo], Y[hi], (s - S[lo]) / (S[hi] - S[lo] || 1));
  };
}

interface Step { j: number; k: number; o0: number; o1: number; y0: number; y1: number; tread: number }
function stepsIn(h: Half, grade: boolean): Step[] {
  const out: Step[] = [], end = grade ? RIM - 2 : RIM;
  for (let j = SHORE; j < end; j++) {
    const dy = h.y[j + 1] - h.y[j], dO = h.o[j + 1] - h.o[j];
    if (dy < 0.12 || dO > Math.max(0.12, dy * 0.6)) continue;
    if (!h.riser[j] && (soft(h.edge) || dO > 0.3)) continue;
    const p = out[out.length - 1];
    if (p && h.o[j] - p.o1 < 0.3 && Math.abs(h.y[j] - p.y1) < 0.3) { p.k = j + 1; p.o1 = h.o[j + 1]; p.y1 = h.y[j + 1]; continue; }
    out.push({ j, k: j + 1, o0: h.o[j], o1: h.o[j + 1], y0: h.y[j], y1: h.y[j + 1], tread: 0 });
  }
  out.forEach((p, i) => { p.tread = (out[i + 1]?.o0 ?? (grade ? h.o[RIM - 2] : h.o[RIM])) - p.o1; });
  return out;
}

function ceilingOf(c: Creek) {
  const decks = c.bridges.map((b) => {
    const A = b.at(0), B = b.at(b.len), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1;
    return { b, x: A[0], z: A[2], dx: (B[0] - A[0]) / l, dz: (B[2] - A[2]) / l, l };
  });
  return (x: number, z: number) => {
    let y = Infinity;
    for (const d of decks) {
      const px = x - d.x, pz = z - d.z, t = px * d.dx + pz * d.dz, o = -px * d.dz + pz * d.dx;
      if (t < 0 || t > d.l || o < -d.b.outer[0] - 0.5 || o > d.b.outer[1] + 0.5) continue;
      y = Math.min(y, d.b.deck(t) - d.b.depth);
    }
    return y;
  };
}

export function wallBanks(c: Creek, o: BankWallsOpts = {}): BankWall[] {
  const grade = c.mode === 'grade', ceiling = ceilingOf(c), lift = o.lift ?? 0.04;
  const todo: { spec: WallSpec; riser: BankRiser; along: (s: number) => number; area: number }[] = [];
  const covered = new Map<CreekRun, Set<string>>();
  const patched = (x: number, z: number) => c.patches.some((p) => !Number.isNaN(p.at(x, z)));
  const runs = o.run ? [o.run] : c.runs;
  const isBare = (a: Section, b: Section, k: number) => !!o.bare || (a.halves[k].bare && b.halves[k].bare);
  for (const r of runs) {
    const done = new Set<string>(); covered.set(r, done);
    const s0 = clamp(o.s0 ?? 0, 0, r.len), s1 = clamp(o.s1 ?? r.len, s0, r.len);
    if (s1 - s0 < 0.5) continue;
    const idx: number[] = [];
    r.secs.forEach((q, i) => { if (q.s >= s0 - 1e-6 && q.s <= s1 + 1e-6) idx.push(i); });
    if (idx.length < 2) continue;
    for (const k of [0, 1]) {
      const side = SIDES[k];
      if (o.side && o.side !== 'both' && o.side !== side) continue;
      const found = idx.map((i) => {
        const q = r.secs[i], h = q.halves[k];
        if (grade) { const [x, z] = onHalf(q, k, h.o[SHORE] + 0.3); if (c.onWay(x, z, 0.2) || c.M.F.inBuilding(x, z)) return []; }
        return stepsIn(h, grade);
      });
      const slots = [...new Set(found.flat().map((f) => f.j))].sort((p, q) => p - q);
      const byIndex = found.some((f) => f.length > 1 && f[0].j !== SHORE) || found.some((f) => f.length && f[0].j !== SHORE);
      if (byIndex && slots.length <= 3) found.forEach((f, n) => { const g: Step[] = []; for (const q of f) g[slots.indexOf(q.j)] = q; found[n] = g; });
      const most = Math.max(0, ...found.map((f) => f.length));
      for (let t = 0; t < most; t++) {
        const ok = (n: number) => {
          const f = found[n][t];
          return !!f && (f.j === SHORE || f.y1 - f.y0 > 0.3);
        };
        for (let a = 0; a < idx.length; a++) {
          if (!ok(a)) continue;
          let b = a;
          while (b + 1 < idx.length && ok(b + 1) && Math.abs(found[b + 1][t].o1 - found[b][t].o1) < 5) b++;
          const from = a; a = b;
          if (b - from < 1 || r.secs[idx[b]].s - r.secs[idx[from]].s < 3) continue;
          const ns = Array.from({ length: b - from + 1 }, (_, i) => from + i), Q = ns.map((n) => r.secs[idx[n]]), F = ns.map((n) => found[n][t]);
          const mid = F.length >> 1, edge = Q[mid].halves[k].edge;
          const riser: BankRiser = { run: r, side, tier: t, s0: Q[0].s, s1: Q[Q.length - 1].s, height: F.reduce((v, f) => v + f.y1 - f.y0, 0) / F.length, edge, last: t === found[ns[mid]].length - 1 };
          const first = F[mid].j === SHORE;
          const fin = Q[mid].halves[k].fin[F[mid].j];
          const style = typeof o.style === 'function' ? o.style(riser) : o.style ?? (fin?.blocks ? 'block' : wallStyleOf(c.key, edge, side));
          if (!style) continue;
          const own = (typeof o.wall === 'function' ? o.wall(riser) : o.wall) ?? {}, fit = finishOf(c.key, style, side);
          const extra: Partial<WallSpec> = { ...fit, ...own, weather: { ...fit.weather, ...own.weather } };
          const L = LOOKS[style] ?? LOOKS.concrete;
          const bare = ns.slice(0, -1).every((n) => isBare(r.secs[idx[n]], r.secs[idx[n] + 1], k));
          const off = bare ? 0 : standOff(style, extra) + (fin?.blocks ? 0.04 : 0);
          const tread = Math.min(...F.map((f) => f.tread)), outer = riser.last;
          const depth = extra.depth ?? (outer ? Math.max(L.depth, Math.min(tread, 0.8)) + off : clamp(Math.min(L.depth, Math.max(0.25, tread)) + off, 0.25, 1.2));
          const path: XZ[] = [], S: number[] = [], A: number[] = [], lo: number[] = [], hi: number[] = [], wa: number[] = [], run: number[] = [], bk: number[] = [];
          let len = 0;
          Q.forEach((q, i) => {
            const f = F[i], h = q.halves[k], p = onHalf(q, k, f.o1 - off), prev = path[path.length - 1];
            if (prev) { const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]); if (d < 0.05) return; len += d; }
            const foot = f.j === SHORE ? Math.min(f.y0, h.y[FOOT]) : f.y0;
            const up = outer && !grade ? Math.max(f.y1, h.y[RIM] > f.y1 && f.tread < 0.6 ? h.y[RIM] : f.y1) : f.y1;
            const top = Math.min(up + lift, Math.max(up + (bare ? 0 : 0.01), ceiling(p[0], p[1])));
            path.push(p); S.push(len); A.push(q.s); lo.push(foot); hi.push(Math.max(top, foot + 0.1));
            wa.push(grade ? h.y[SHORE] + 0.02 : q.level); run.push(f.o1 - f.o0);
            bk.push(grade && outer ? h.y[RIM] : f.y1);
          });
          if (path.length < 2 || len < 0.5) continue;
          const along = table(A, S), cut: [number, number][] = [];
          if (c.patches.length) {
            const W = new Run(path, k ? -1 : 1);
            let open = -1;
            for (let u = 0; ; u = Math.min(len, u + 0.1)) {
              const p = W.at(u, -0.2, 0), hit = patched(p[0], p[2]);
              if (hit && open < 0) open = Math.max(0, u - 0.1);
              if (open >= 0 && (!hit || u >= len)) { cut.push([open, u]); open = -1; }
              if (u >= len) break;
            }
            if (cut.length === 1 && cut[0][1] - cut[0][0] > len - 0.5) continue;
          }
          const open0 = idx[from] === 0 && !r.ends[0].closed && !grade, open1 = idx[b] === r.secs.length - 1 && !r.ends[1].closed && !grade;
          const wet = (first || t === 0) && lo[mid] < wa[mid] + 0.2;
          const spec: WallSpec = {
            path, style, side: k ? -1 : 1, bottom: table(S, lo), top: table(S, hi), back: table(S, bk), depth,
            water: wet ? table(S, wa) : undefined, ends: [!open0, !open1], flush: true,
            run: Math.max(...run) > 0.03 ? table(S, run) : 0, batter: 0, bury: first ? 0.2 : 0.15,
            seed: (hashStr(c.key) % 997) + t * 13 + k * 101 + from,
            ...(style === 'sheet' && !outer && tread < 0.5 ? { cap: false } : {}),
            ...(style === 'sheet' && runs.reduce((v, q) => v + q.len, 0) > 70 ? { closeOnly: true } : {}),
            ...extra,
            gaps: [...(extra.gaps ?? []), ...cut, ...(o.gaps ?? []).filter((g) => !g[2] || g[2] === side).map(([g0, g1]) => [along(g0), along(g1)] as [number, number])],
          };
          if (extra.batter !== undefined && extra.run === undefined) delete spec.run;
          if (!bare) for (const n of ns) { const h = r.secs[idx[n]].halves[k]; for (let j = FOOT; j < RIM; j++) if (h.fin[j]?.blocks) h.fin[j] = { ...h.fin[j], blocks: undefined }; }
          for (const n of ns.slice(0, -1)) {
            const f = found[n][t], g = found[n + 1][t];
            for (let j = f.j === SHORE ? FOOT : Math.max(f.j, g.j); j < Math.min(f.k, g.k); j++) done.add(`${idx[n]},${k},${j}`);
          }
          todo.push({ spec, riser, along, area: len * riser.height });
        }
      }
    }
  }
  const stony = (s: WallSpec) => coursed(s.style) || s.style === 'dressed';
  const total = todo.reduce((v, w) => v + (stony(w.spec) ? w.area : 0), 0) || 1, budget = o.budget ?? Math.round(budgetOf(c.key).near * 0.4);
  const out = todo.map(({ spec, riser, along, area }) => {
    const W = wallPlace(c, { budget: Math.max(600, (budget * area) / total), ...spec }, { collide: false, clear: false });
    return { ...W, riser, along };
  });
  for (const r of runs) {
    const done = covered.get(r)!, ground = (x: number, z: number) => c.grade(x, z);
    const sides = [0, 1].filter((k) => !o.side || o.side === 'both' || o.side === SIDES[k]);
    for (let i = 0; i + 1 < r.secs.length; i += 12) {
      const j = Math.min(r.secs.length - 1, i + 12);
      const mine = (n: number, k: number) => sides.includes(k) && r.secs[n].s >= (o.s0 ?? 0) - 1e-6 && r.secs[n + 1].s <= (o.s1 ?? r.len) + 1e-6 && isBare(r.secs[n], r.secs[n + 1], k);
      let any = false;
      for (let n = i; n < j && !any; n++) any = sides.some((k) => mine(n, k));
      if (!any) continue;
      const m = r.secs[(i + j) >> 1].st, box = bbox(r.secs.slice(i, j + 1).flatMap((q) => [onHalf(q, 0, q.halves[0].o[RIM] + 1), onHalf(q, 1, q.halves[1].o[RIM] + 1)]));
      c.draw(m.x, m.z, (into) => clipped(into, c, c.patches.filter((p) => overlap(p.b, box)).flatMap((p) => p.cells), (k0) => {
        const ids = drawn(i, j, k0);
        for (let n = 0; n + 1 < ids.length; n++) for (const k of sides) {
          const a = ids[n], b = ids[n + 1];
          if (!mine(a, k)) continue;
          const A = r.secs[a], [x, z] = onHalf(A, k, A.halves[k].o[SHORE] + 0.3);
          if (grade && (c.onWay(x, z, 0.2) || c.M.F.inBuilding(x, z))) continue;
          rest(k0, A, r.secs[b], k, grade, (f) => done.has(`${a},${k},${f}`), ground, o.top);
        }
      }));
    }
    if (o.ends && !grade) for (const e of [0, 1] as const) {
      if (!r.ends[e].closed) continue;
      const near = todo.find((w) => w.riser.run === r);
      const st = typeof o.style === 'string' ? o.style : near?.spec.style ?? 'concrete';
      wallEnd(c, r, e, st === 'block' || st === 'sheet' ? { style: 'concrete', mouth: c.key === 'nc-lincoln' && !e ? 'arch' : true } : { style: st, mat: near?.spec.mat });
    }
  }
  return out;
}

function clipped(o: Sink, c: Creek, cells: Cell[], f: (o: Sink) => void) {
  if (!cells.length) return f(o);
  const t = c.M.t, s: Sink = { ...o, big: new Kit(t), mid: new Kit(t), flat: new Kit(t), world: { ...o.world, g: new Mesh(t) } };
  f(s);
  for (const [a, b] of [[s.big, o.big], [s.mid, o.mid], [s.flat, o.flat], [s.world.g, o.world.g]] as [Mesh, Mesh][]) {
    const m = a.data();
    if (!m) continue;
    clipMesh(m, cells, () => 1e9);
    const n = b.n;
    for (let i = 0; i < m.pos.length; i++) { b.pos.push(m.pos[i]); b.nor.push(m.nor[i]); }
    for (let i = 0; i < m.uv.length; i++) b.uv.push(m.uv[i]);
    for (let i = 0; i < m.col.length; i++) b.col.push(m.col[i]);
    for (let i = 0; i < m.idx.length; i++) b.idx.push(m.idx[i] + n);
  }
}

function rest(o: Sink, A: Section, B: Section, k: number, grade: boolean, skip: (j: number) => boolean, ground: (x: number, z: number) => number, top?: Finish) {
  const a = A.halves[k], b = B.halves[k], g = k ? 1 : -1;
  for (let j = grade ? SHORE : 0; j < RIM; j++) {
    if (skip(j)) continue;
    const la = Math.hypot(a.o[j + 1] - a.o[j], a.y[j + 1] - a.y[j]), lb = Math.hypot(b.o[j + 1] - b.o[j], b.y[j + 1] - b.y[j]), l = Math.max(la, lb);
    if (l < 1e-3) continue;
    const h = la >= lb ? a : b, fo = -(h.y[j + 1] - h.y[j]) / l, fu = (h.o[j + 1] - h.o[j]) / l;
    const N = [A.st.nx * g * fo, fu, A.st.nz * g * fo], upright = Math.abs(fu) < 0.7;
    const q = [point(A, k, j), point(B, k, j), point(B, k, j + 1), point(A, k, j + 1)];
    const fin = top && j >= SHORE && !upright ? top : a.fin[j];
    const m = surface(o, fin, q[0][0], q[0][2], 1, upright && !soft(a.edge));
    quad(m, q, N, q.map((p, i) => (upright ? [i === 1 || i === 2 ? B.st.s : A.st.s, p[1]] : [p[0], p[2]])));
  }
  if (grade) return;
  const lip = (q: Section, d: number, up: number) => { const h = q.halves[k], [x, z] = onHalf(q, k, h.o[RIM] + d); return [x, d ? ground(x, z) + up : h.y[RIM], z]; };
  const p = [lip(A, 0, 0), lip(B, 0, 0), lip(B, 0.3, 0.03), lip(A, 0.3, 0.03)], r = [p[3], p[2], lip(B, 0.6, -0.06), lip(A, 0.6, -0.06)];
  const m = surface(o, top ?? a.fin[RIM - 1], p[0][0], p[0][2]);
  for (const q of [p, r]) quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]));
}

export function wallEnd(c: Creek, r: CreekRun, end: 0 | 1, sp: Partial<WallSpec> & { mouth?: boolean | 'arch' | 'grate'; span?: number; recess?: number } = {}): WallInfo {
  r.ownEnd(end);
  const q = r.secs[end ? r.secs.length - 1 : 0], into = end ? -1 : 1, dx = q.st.nz * into, dz = -q.st.nx * into;
  const L = q.halves[0], R = q.halves[1], style = sp.style ?? STYLE_OF[L.edge] ?? 'concrete';
  const o0 = -L.o[RIM] - 0.3, o1 = R.o[RIM] + 0.3, n = Math.max(2, Math.ceil((o1 - o0) / 1));
  const at = (d: number): XZ => [q.st.x + q.st.nx * d + dx * 0.05, q.st.z + q.st.nz * d + dz * 0.05];
  const S: number[] = [], T: number[] = [], G: number[] = [];
  for (let i = 0; i <= n; i++) {
    const d = lerp(o0, o1, i / n), [x, z] = at(d), g = c.grade(x - dx * 0.5, z - dz * 0.5);
    S.push(d - o0); G.push(g); T.push(Math.max(g, q.level + 0.3) + 0.12);
  }
  const { mouth = true, span, recess = 1.5, ...rest } = sp;
  const spec: WallSpec = { path: [at(o0), at(o1)], side: end ? 1 : -1, style, bottom: Math.min(L.y[0], L.y[FOOT]), top: table(S, T), back: table(S, G), water: q.level, batter: 0, depth: 0.5, budget: 4000, ...rest };
  const W0 = creekWallInfo(spec);
  const room = Math.min(L.o[SHORE], R.o[SHORE]) * 0.85, hw = Math.min(room, span ? span / 2 : mouth === 'arch' ? 2.5 : 1.8), s = -o0;
  const top = Math.min(W0.top(s) - 0.6, q.level + (mouth === 'arch' ? 2.2 : 1.6));
  const open = mouth && hw > 0.4 && top - q.level > 0.35;
  const rim: CreekMatRef = rough(style) ? 'dressedOld' : coursed(style) ? 'concrete' : spec.mat ?? LOOKS[style].mat;
  if (!open) return wallPlace(c, spec, { collide: false, clear: false });
  if (mouth === 'arch' || recess <= 0) {
    const W = wallPlace(c, spec, { collide: false, clear: false });
    c.draw(q.st.x, q.st.z, (k) => wallMouth(k, W, s, { width: hw * 2, bottom: q.level - 0.4, top, kind: mouth === true ? 'box' : mouth, water: q.level, mat: rim }));
    return W;
  }
  const floor = spec.bottom as number, a = s - hw, b = s + hw;
  wallPlace(c, { ...spec, gaps: [[a, b]] }, { collide: false, clear: false });
  wallPlace(c, { ...spec, gaps: [[-1, a], [b, W0.length + 1]], bottom: top + 0.3, bury: 0, ends: false, budget: 800 }, { collide: false, clear: false });
  c.draw(q.st.x, q.st.z, (k) => {
    const F = new Run(spec.path, spec.side!), P = new Pen(k.lod ? k.big : k.mid, F, { water: q.level, age: 0.7 }, creekMat(rim)), f = 0.14, D = -recess;
    P.f([[a, D, floor, 0.12], [b, D, floor, 0.12], [b, D, top, 0.12], [a, D, top, 0.12]], 0, 0, 1, s);
    P.f([[a, 0, floor, 0.6], [a, D, floor, 0.15], [a, D, top, 0.15], [a, 0, top, 0.6]], 1, 0, 0, s);
    P.f([[b, 0, floor, 0.6], [b, D, floor, 0.15], [b, D, top, 0.15], [b, 0, top, 0.6]], -1, 0, 0, s);
    P.f([[a, 0, top, 0.5], [b, 0, top, 0.5], [b, D, top, 0.12], [a, D, top, 0.12]], 0, -1, 0, s);
    P.f([[a, 0.1, floor, 0.6], [b, 0.1, floor, 0.6], [b, D, floor, 0.15], [a, D, floor, 0.15]], 0, 1, 0, s);
    if (k.lod) { P.f([[a, 0, top], [b, 0, top], [b, 0, top + 0.3], [a, 0, top + 0.3]], 0, 0, 1, s); return; }
    prism(P, a - 0.25, b + 0.25, -0.3, f, top, top + 0.35, 0.02);
    prism(P, a - 0.25, a, -0.3, f - 0.02, floor, top, 0);
    prism(P, b, b + 0.25, -0.3, f - 0.02, floor, top, 0);
    if (mouth === 'grate') {
      P.use('iron');
      const n = Math.max(2, Math.round((hw * 2) / 0.15));
      for (let i = 1; i < n; i++) { const u = a + (hw * 2 * i) / n; P.f([[u - 0.015, 0, floor], [u + 0.015, 0, floor], [u + 0.015, 0, top], [u - 0.015, 0, top]], 0, 0, 1, s); }
    }
  });
  return W0;
}

export function wallMouth(o: Sink, w: WallInfo, s: number, m: { width: number; bottom: number; top: number; kind?: 'box' | 'arch' | 'grate' | 'pipe'; water?: number; mat?: CreekMatRef; out?: number }) {
  const a = w.at(s - 1, 0, 0), b = w.at(s + 1, 0, 0), F = new Run([[a[0], a[2]], [b[0], b[2]]], 1), out = w.out(s), d0 = F.dir(1);
  const G = d0[2] * out[0] + d0[3] * out[1] < 0 ? new Run([[a[0], a[2]], [b[0], b[2]]], -1) : F;
  const P = new Pen(o.lod ? o.big : o.mid, G, { water: m.water, age: 0.7 }, creekMat('void'));
  const c = 1, hw = m.width / 2, d = m.out ?? 0.16, y0 = m.bottom, y1 = m.top, kind = m.kind ?? 'box', rim = m.mat ?? 'concreteOld';
  if (kind === 'pipe') {
    const r = hw, y = (y0 + y1) / 2, n = o.lod ? 8 : 16;
    disc(P, c, y, d, r, n);
    if (o.lod) return;
    P.use(rim);
    for (let i = 0; i < n; i++) {
      const A = (i / n) * 6.2832, B = ((i + 1) / n) * 6.2832, t = Math.max(0.06, r * 0.25);
      const p = (q: number, R: number, D: number, sh = 1) => [c + Math.cos(q) * R, D, y + Math.sin(q) * R, sh];
      const ca = Math.cos((A + B) / 2), sa = Math.sin((A + B) / 2);
      P.f([p(A, r, d), p(B, r, d), p(B, r + t, d), p(A, r + t, d)], 0, 0, 1, c);
      P.f([p(A, r + t, -0.1, 0.7), p(B, r + t, -0.1, 0.7), p(B, r + t, d), p(A, r + t, d)], ca, sa, 0, c);
    }
    return;
  }
  if (kind === 'arch') {
    const rise = Math.min(hw, (y1 - y0) * 0.5), spring = y1 - rise, n = o.lod ? 6 : 14;
    const arc = (i: number, e: number) => { const t = (i / n) * Math.PI; return [c + Math.cos(t) * (hw + e), spring + Math.sin(t) * (rise + e)]; };
    for (let i = 0; i < n; i++) { const [p, q] = [arc(i, 0), arc(i + 1, 0)]; P.f([[p[0], d, y0], [q[0], d, y0], [q[0], d, q[1]], [p[0], d, p[1]]], 0, 0, 1, c); }
    if (o.lod) return;
    const rand = rng(Math.floor(s * 100));
    for (let i = 0; i < n; i++) {
      P.use(creekPiece(rim, rand(), 1.5), rand() * 5, rand() * 5);
      const g = 0.04, A = arc(i + g, 0), B = arc(i + 1 - g, 0), C = arc(i + 1 - g, 0.35), D = arc(i + g, 0.35), f = d + 0.1;
      P.f([[A[0], f, A[1]], [B[0], f, B[1]], [C[0], f, C[1]], [D[0], f, D[1]]], 0, 0, 1, c);
      const ns = (A[0] + B[0]) / 2 - c, ny = (A[1] + B[1]) / 2 - spring;
      P.f([[A[0], d, A[1], 0.5], [B[0], d, B[1], 0.5], [B[0], f, B[1], 0.8], [A[0], f, A[1], 0.8]], -ns, -ny, 0, c);
      P.f([[D[0], -0.1, D[1], 0.8], [C[0], -0.1, C[1], 0.8], [C[0], f, C[1]], [D[0], f, D[1]]], ns, ny, 0, c);
    }
    P.use(rim);
    for (const e of [-1, 1]) prism(P, Math.min(c + e * hw, c + e * (hw + 0.35)), Math.max(c + e * hw, c + e * (hw + 0.35)), -0.1, d + 0.1, y0, spring, 0);
    return;
  }
  P.f([[c - hw, d, y0], [c + hw, d, y0], [c + hw, d, y1], [c - hw, d, y1]], 0, 0, 1, c);
  if (o.lod) return;
  const f = 0.25;
  P.use(rim);
  prism(P, c - hw - f, c - hw, -0.1, d + 0.15, y0, y1, 0);
  prism(P, c + hw, c + hw + f, -0.1, d + 0.15, y0, y1, 0);
  prism(P, c - hw - f, c + hw + f, -0.1, d + 0.17, y1, y1 + 0.35, 0.02);
  if (kind === 'grate') {
    P.use('iron');
    const n = Math.max(2, Math.round(m.width / 0.15));
    for (let i = 1; i < n; i++) { const u = c - hw + (m.width * i) / n; P.f([[u - 0.015, d + 0.08, y0], [u + 0.015, d + 0.08, y0], [u + 0.015, d + 0.08, y1], [u - 0.015, d + 0.08, y1]], 0, 0, 1, c); }
    for (const y of [lerp(y0, y1, 0.5)]) P.f([[c - hw, d + 0.09, y - 0.03], [c + hw, d + 0.09, y - 0.03], [c + hw, d + 0.09, y + 0.03], [c - hw, d + 0.09, y + 0.03]], 0, 0, 1, c);
  }
}

function strip(R: Run, d0: number, d1: number, y: (s: number, d: number, x: number, z: number) => number, rows = 1) {
  const ss = R.cuts(0, R.len, 1.5), pos: number[] = [], idx: number[] = [], W = rows + 1;
  ss.forEach((s, i) => {
    for (let j = 0; j <= rows; j++) { const d = lerp(d0, d1, j / rows), p = R.at(s, d, 0); pos.push(p[0], y(s, d, p[0], p[2]), p[2]); }
    if (i) for (let j = 0; j < rows; j++) {
      const a = (i - 1) * W + j, b = a + W;
      const up = (pos[b * 3] - pos[a * 3]) * (pos[(b + 1) * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[(b + 1) * 3] - pos[a * 3]) < 0;
      if (up) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
  });
  const xz = (p: V): XZ => [p[0], p[2]];
  return { ring: [...ss.map((s) => xz(R.at(s, d0, 0))), ...[...ss].reverse().map((s) => xz(R.at(s, d1, 0)))], pos, idx };
}
const asFinish = (f: CreekMatRef | Finish | false): Finish | null => (f === false ? null : typeof f === 'string' ? groundFinish(f) : f);

export interface RetainSpec extends Omit<WallSpec, 'top'> {
  top?: WallHeight;
  lip?: number;
  front?: number;
  behind?: number;
  frontFill?: CreekMatRef | Finish | false;
  behindFill?: CreekMatRef | Finish | false;
  ease?: boolean;
  reshape?: Partial<Reshape>;
}

export function wallRetain(c: Creek, sp: RetainSpec): WallInfo {
  const { front = 4, behind = 2, frontFill = 'turf', behindFill = 'turf', ease = true, lip = 0.05, reshape, ...rest } = sp;
  const R = new Run(sp.path, sp.side ?? 1), look = LOOKS[sp.style] ?? LOOKS.concrete, depth = sp.depth ?? look.depth;
  const ss = R.cuts(0, R.len, 2), lo = heightFn(R, sp.bottom);
  const sample = (d: number) => table(ss, ss.map((s) => { const p = R.at(s, d, 0); return c.ground(p[0], p[2]); }));
  const old = sample(-depth - behind), edge = sample(front);
  const top = sp.top !== undefined ? heightFn(R, sp.top) : (s: number) => Math.max(lo(s) + 0.2, old(s) + lip);
  const side = creekAsFinish(sp.mat && !coursed(sp.style) ? sp.mat : look.far);
  const spec: WallSpec = { ...rest, top: (s) => top(s), back: rest.back ?? ((s) => top(s) - lip), depth };
  const inner = -Math.min(0.15, depth / 2);
  if (front > 0.2) c.reshape({ ...strip(R, inner, front, (s, d) => (ease ? lerp(lo(s), edge(s), smooth(front * 0.6, front, d)) : lo(s)), ease ? 4 : 1), finish: asFinish(frontFill), edge: side, ...reshape });
  if (behind > 0.2) c.reshape({ ...strip(R, inner, -depth - behind, (s) => top(s) - lip), finish: asFinish(behindFill), edge: side, ...reshape });
  return wallPlace(c, spec, { clear: false });
}

export function stepsBank(c: Creek, side: Side, s: number, o: Partial<StepsSpec> & { run?: CreekRun } = {}): StepsInfo & { gap: [number, number, Side] } {
  const { run: r = c.run, ...rest } = o, b = r.bank(s, side), h = b.half;
  const bottom = o.bottom ?? b.level + 0.05, top = o.top ?? Math.max(bottom + 0.3, h.y[RIM]), width = o.width ?? 1.8;
  const style = o.style ?? (wallStyleOf(c.key, h.edge, side) === 'split' ? 'split' : 'concrete');
  const probe = creekSteps(null, { ...rest, at: [0, 0], up: [1, 0], width, bottom, top, style });
  const p = b.at(-0.15), landing = o.landing ?? Math.max(0.3, b.rim - b.shore + 0.45 - probe.run);
  const cheek = (u: number) => {
    const d = clamp(u - 0.2, 0, b.rim - b.shore), bank = Math.max(b.at(d)[1], b.at(Math.max(0, d - 0.3))[1]);
    return Math.min(top + 0.06, Math.max(bank + 0.06, S0.y(u) + 0.12));
  };
  const S0 = creekSteps(null, { ...rest, landing, at: [0, 0], up: [1, 0], width, bottom, top, style });
  const S = stepsPlace(c, { cheeks: 'level', water: b.level, ...rest, landing, at: [p[0], p[2]], up: b.out, width, bottom, top, style, cheek: { top: cheek, stepped: style === 'split', ...rest.cheek } }, { cut: true });
  return { ...S, gap: [s - width / 2 - 0.3, s + width / 2 + 0.3, side] };
}


export interface WallStation { x: number; z: number; bottom: number; top: number; water?: number; back?: number }

export function wallFrom(st: WallStation[], toward: XZ | 1 | -1, o: Omit<WallSpec, 'path' | 'bottom' | 'top'>): WallSpec {
  const pts: WallStation[] = [], S: number[] = [];
  for (const q of st) {
    const p = pts[pts.length - 1], d = p ? Math.hypot(q.x - p.x, q.z - p.z) : 0;
    if (p && d < 0.05) continue;
    S.push(p ? S[S.length - 1] + d : 0); pts.push(q);
  }
  const path = pts.map((q) => [q.x, q.z] as XZ);
  const f = (k: 'bottom' | 'top' | 'water' | 'back') => (pts.every((q) => q[k] !== undefined) && pts.length ? table(S, pts.map((q) => q[k]!)) : undefined);
  return { water: f('water'), back: f('back'), ...o, path, side: typeof toward === 'number' ? toward : wallFacing(path, toward), bottom: f('bottom') ?? 0, top: f('top') ?? 1 };
}

export function wallFacing(path: XZ[] | V3[], toward: XZ): 1 | -1 {
  const R = new Run(path, 1), s = R.len / 2, p = R.at(s, 0, 0), d = R.dir(s);
  return (toward[0] - p[0]) * d[2] + (toward[1] - p[2]) * d[3] >= 0 ? 1 : -1;
}

export function wallArc(centre: XZ, r: number, a0: number, a1: number, step = 1): XZ[] {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r] as XZ; });
}

export function wallCurve(pts: XZ[], step = 1.5): XZ[] {
  const p = dedupe(pts, 0.05), out: XZ[] = [];
  if (p.length < 3) return p;
  for (let i = 0; i + 1 < p.length; i++) {
    const A = p[Math.max(0, i - 1)], B = p[i], C = p[i + 1], D = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.ceil(Math.hypot(C[0] - B[0], C[1] - B[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (k: number) => 0.5 * (2 * B[k] + (C[k] - A[k]) * t + (2 * A[k] - 5 * B[k] + 4 * C[k] - D[k]) * t * t + (3 * B[k] - A[k] - 3 * C[k] + D[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

export function wallPier(o: Sink, at: XZ, bottom: number, top: number, p: { w?: number; yaw?: number; style?: WallStyle; mat?: CreekMatRef; capMat?: CreekMatRef; weather?: CreekWeather } = {}) {
  const hw = (p.w ?? 0.8) / 2, a = p.yaw ?? 0, ux = Math.cos(a), uz = -Math.sin(a), look = LOOKS[p.style ?? 'ashlar'] ?? LOOKS.ashlar;
  const R = new Run([[at[0] - ux * hw, at[1] - uz * hw], [at[0] + ux * hw, at[1] + uz * hw]], 1);
  const body = p.mat ?? look.far, P = new Pen(o.lod ? o.big : o.mid, R, { ground: bottom, ...p.weather }, creekMat(body)), w = hw * 2;
  prism(P, 0, w, -hw, hw, bottom - 0.2, top, 0);
  P.use(p.capMat ?? (p.mat && look.cap === look.mat ? p.mat : look.cap));
  if (o.lod) { prism(P, -0.05, w + 0.05, -hw - 0.05, hw + 0.05, top, top + 0.15, 0); return; }
  prism(P, -0.03, w + 0.03, -hw - 0.03, hw + 0.03, bottom - 0.2, bottom + 0.3, 0.02);
  prism(P, -0.03, w + 0.03, -hw - 0.03, hw + 0.03, top - 0.08, top, 0);
  prism(P, -0.07, w + 0.07, -hw - 0.07, hw + 0.07, top, top + 0.14, 0.025);
  prism(P, 0.05, w - 0.05, -hw + 0.05, hw - 0.05, top + 0.14, top + 0.2, 0.03);
}

export function wallGround(c: Creek, g: V3[][], fill: CreekMatRef | Finish = 'turf', o: Partial<Reshape> = {}) {
  const I = g.length, J = g[0]?.length ?? 0;
  if (I < 2 || J < 2) return;
  const mesh = (step: number) => {
    const pick = (n: number) => { const l: number[] = []; for (let i = 0; i < n - 1; i += step) l.push(i); l.push(n - 1); return l; };
    const is = pick(I), js = pick(J), W = js.length, pos: number[] = [], idx: number[] = [];
    for (const i of is) for (const j of js) pos.push(...g[i][j]);
    for (let i = 0; i + 1 < is.length; i++) for (let j = 0; j + 1 < W; j++) {
      const a = i * W + j, b = a + W, cr = (pos[b * 3] - pos[a * 3]) * (pos[(b + 1) * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[(b + 1) * 3] - pos[a * 3]);
      if (cr < 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    return { pos, idx };
  };
  const xz = (p: V3): XZ => [p[0], p[2]];
  const ring = [...g.map((r) => xz(r[0])), ...g[I - 1].slice(1).map(xz), ...g.slice(0, -1).reverse().map((r) => xz(r[J - 1])), ...g[0].slice(1, -1).reverse().map(xz)];
  const near = mesh(1), far = mesh(3), fin = asFinish(fill)!;
  c.reshape({ ring, ...near, ...o, finish: null });
  const m = g[I >> 1][J >> 1];
  c.draw(m[0], m[2], (k) => {
    const { pos, idx } = k.lod ? far : near, n = pos.length / 3, N = new Float32Array(n * 3);
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, d] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[d] - pos[a], pos[d + 1] - pos[a + 1], pos[d + 2] - pos[a + 2]];
      const q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const e of [a, b, d]) for (let t = 0; t < 3; t++) N[e + t] += q[t];
    }
    const M = surface(k, fin, m[0], m[2]), i0 = M.n;
    for (let i = 0; i < n; i++) {
      const e = i * 3, l = Math.hypot(N[e], N[e + 1], N[e + 2]) || 1;
      if (fin.ground === 'grass' && i % 16 === 0) surface(k, fin, pos[e], pos[e + 2]);
      M.v(pos[e], pos[e + 1], pos[e + 2], N[e] / l, N[e + 1] / l || 1, N[e + 2] / l, pos[e], pos[e + 2]);
    }
    for (const i of idx) M.idx.push(i0 + i);
  });
}

export function stepsExit(c: Creek, o: { at?: { side: Side; s: number; run?: CreekRun }; mat?: CreekMatRef } = {}): Exit[] {
  if (c.mode !== 'lowered') return [];
  const clear = (x: number, z: number) => !c.onWay(x, z, 0.8) && !c.M.F.inBuilding(x, z, 0.5) && !c.patches.some((p) => !Number.isNaN(p.at(x, z)));
  let list: Exit[];
  if (o.at) { const e = exitAt(o.at.run ?? c.run, o.at.side, o.at.s, () => true); list = e ? [e] : []; }
  else {
    const bars: { run: CreekRun; s0: number; s1: number }[] = [];
    for (const b of c.bridges) {
      const t = (b.over[0] + b.over[1]) / 2, [x, y, z] = b.at(t), run = c.nearest(x, z), s = run.locate(x, z).s, d = run.centre(s), q = b.at(t + 1);
      if (!b.carried && y - Math.max(0.5, b.depth) - (run.water(s) - 0.3) >= 2) continue;
      const along = Math.abs((q[0] - x) * d.dx + (q[2] - z) * d.dz), half = (b.outer[0] + b.outer[1]) / 2 / Math.max(0.4, Math.sqrt(Math.max(0, 1 - along * along)));
      bars.push({ run, s0: s - half, s1: s + half });
    }
    const plan = planExits as unknown as (chain: CreekRun[], free: (r: CreekRun, s: number, side: Side) => boolean, allowed: () => boolean, clear: (x: number, z: number) => boolean, bars: unknown[]) => Exit[];
    const free = (r: CreekRun, s: number, side: Side) => { const q = r.section(s); return climbable(q, q.halves[side === 'right' ? 1 : 0]); };
    list = plan(c.runs, free, () => true, clear, bars);
  }
  for (const e of list) {
    const g = exitFloor(e), m = e.run.centre((e.s0 + e.s2) / 2);
    c.mesh(g.pos, g.idx, true);
    c.draw(m.x, m.z, (k) => drawSteps(k, c, e, o.mat));
  }
  return list;
}

function drawSteps(o: Sink, c: Creek, e: Exit, mat?: CreekMatRef) {
  const r = e.run, h = r.section(e.s1).halves[e.side === 'right' ? 1 : 0], style = wallStyleOf(c.key, h.edge, e.side), stone = coursed(style) && style !== 'block';
  const M = creekMat(mat ?? (stone ? LOOKS[style].mat : 'concrete')), level = r.water(e.s1), w: CreekWeather = { water: level, age: 0.6 };
  const H = (s: number) => lerp(e.y0, e.y1, clamp((s - e.s0) / (e.s1 - e.s0), 0, 1));
  const n = Math.max(2, Math.ceil((e.y1 - e.y0) / (o.lod ? 0.8 : 0.2))), lo = e.y0 - 0.4, rand = rng(Math.floor(e.s0 * 10));
  const reach = (s: number, y: number) => {
    const q = r.section(s).halves[e.side === 'right' ? 1 : 0];
    for (let j = SHORE; j < RIM; j++) if (q.y[j + 1] >= y && q.y[j + 1] > q.y[j]) return Math.max(0.2, lerp(q.o[j], q.o[j + 1], clamp((y - q.y[j]) / (q.y[j + 1] - q.y[j]), 0, 1)) - q.o[SHORE] + 0.25);
    return q.o[RIM] - q.o[SHORE] + 0.25;
  };
  const skin = stone && o.near;
  if (skin) {
    const ss = [...r.stations(e.s0, e.s1, 1), e.s2], path = ss.map((s) => r.bank(s, e.side).at(-e.width - 0.02));
    const W = creekWallInfo({ path, style, bottom: 0, top: 1 }), k = W.length / (e.s2 - e.s0);
    path.push(r.bank(e.s2 + 0.02, e.side).at(e.out));
    creekWall(o, { path, style, side: e.side === 'right' ? -1 : 1, bottom: e.y0, top: (u) => H(e.s0 + u / k) - 0.1, water: level, batter: 0, rough: 0.02, depth: 0.3, ends: false, budget: 1500, bury: 0.3, back: (u) => H(e.s0 + u / k) });
  }
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, a = lerp(e.s0, e.s1, i / n), b = last ? e.s2 : lerp(e.s0, e.s1, (i + 1) / n), y = last ? e.y1 + 0.06 : H((a + b) / 2);
    const prev = i ? H(lerp(e.s0, e.s1, (i - 0.5) / n)) - 0.02 : lo, d1 = last ? e.out + 0.3 : Math.max(reach(a, y), reach(b, y));
    const A = r.bank(a, e.side).at(-e.width), B = r.bank(a, e.side).at(d1), C = r.bank(b, e.side).at(-e.width);
    const len = Math.hypot(C[0] - A[0], C[2] - A[2]);
    const F0 = new Run([[A[0], A[2]], [B[0], B[2]]], 1), dir = F0.dir(0.1), flip = dir[2] * (C[0] - A[0]) + dir[3] * (C[2] - A[2]) > 0;
    const F = flip ? new Run([[A[0], A[2]], [B[0], B[2]]], -1) : F0;
    const P = new Pen(o.lod ? o.big : o.mid, F, w, M), W = F.len;
    if (o.near && stone) {
      P.use(creekPiece(M, rand()), rand() * 9, rand() * 9);
      block(P, { s0: 0, s1: W, y0: prev, y1: y, d: 0, back: -len - 0.03, lid: -len - 0.03, bevel: 0.02, split: 0.01, top: true, cheap: true, R: rand });
    } else P.sweep([0, W], () => [[0, prev, 0.75], [0, y], [-len - 0.03, y]]);
    P.f([[0, 0, lo, 0.7], [0, -len - 0.03, lo, 0.7], [0, -len - 0.03, prev], [0, 0, prev]], -1, 0, 0);
    if (o.lod || !stone) P.f([[0, 0, prev], [0, -len - 0.03, prev], [0, -len - 0.03, y], [0, 0, y]], -1, 0, 0);
    if (last) P.f([[0, -len, lo, 0.7], [W, -len, lo, 0.7], [W, -len, y], [0, -len, y]], 0, 0, -1);
  }
}

export function wallBraces(c: Creek, o: { run?: CreekRun; s0?: number; s1?: number; every?: number; below?: number; depth?: number; mat?: CreekMatRef } = {}) {
  const r = o.run ?? c.run, s0 = o.s0 ?? 2, s1 = o.s1 ?? r.len - 2, every = o.every ?? 3, D = o.depth ?? 0.3, ceiling = ceilingOf(c);
  const list: [V, V][] = [];
  for (let s = s0; s <= s1 + 1e-6; s += every) {
    const q = r.section(s), [A, B] = q.halves, y = Math.min(Math.max(...A.y), Math.max(...B.y)) - (o.below ?? 0.5);
    if (y < q.level + 0.8) continue;
    const a = r.at(s, -A.o[SHORE] - 0.5, y), b = r.at(s, B.o[SHORE] + 0.5, y), m = r.at(s, 0, y);
    if (ceiling(m[0], m[2]) < Infinity) continue;
    list.push([a, b]);
  }
  for (let i = 0; i < list.length; i += 8) {
    const part = list.slice(i, i + 8);
    c.draw(part[0][0][0], part[0][0][2], (k) => {
      for (const [a, b] of part) {
        const R = new Run([[a[0], a[2]], [b[0], b[2]]], 1), P = new Pen(k.lod ? k.big : k.mid, R, { age: 0.8 }, creekMat(o.mat ?? 'rust')), y = a[1], h = D / 2, w = D * 0.4, t = 0.025;
        const sec = k.lod ? [[w, y - h], [w, y + h], [-w, y + h], [-w, y - h], [w, y - h]]
          : [[0.012, y - h + t, 0.6], [w, y - h + t, 0.8], [w, y - h], [-w, y - h], [-w, y - h + t], [-0.012, y - h + t, 0.6], [-0.012, y + h - t, 0.6], [-w, y + h - t, 0.7], [-w, y + h], [w, y + h], [w, y + h - t], [0.012, y + h - t, 0.7], [0.012, y - h + t, 0.6]];
        P.sweep([0, R.len], () => (k.lod ? sec : [...sec].reverse()));
      }
    });
  }
  return list;
}

export function stepsAlong(c: Creek, sp: { path: XZ[] | V3[]; side?: 1 | -1; bottom: number; top: number; rise?: number; tread?: number; style?: WallStyle; mat?: CreekMatRef; fill?: CreekMatRef | Finish; water?: number; ground?: boolean; budget?: number }): TerraceInfo {
  const H = sp.top - sp.bottom, n = Math.max(1, Math.round(H / (sp.rise ?? 0.17))), tread = sp.tread ?? 0.4, style = sp.style ?? 'concrete';
  const mat = sp.mat ?? (LOOKS[style] ?? LOOKS.concrete).mat, fill = sp.fill ?? mat;
  const tiers: TerraceTier[] = Array.from({ length: n }, (_, i) => ({ top: sp.bottom + ((H / n) * (i + 1)), bed: tread, drop: 0, fill }));
  return terracePlace(c, { path: sp.path, side: sp.side, bottom: sp.bottom, water: sp.water, style, tiers,
    wall: { mat, cap: false, batter: 0, depth: Math.min(tread, 0.6), weeps: 0, bury: 0.1, course: H / n, datum: sp.bottom, budget: (sp.budget ?? 8000) / n, rough: rough(style) ? 0.015 : undefined, flush: true } }, { ground: sp.ground });
}
