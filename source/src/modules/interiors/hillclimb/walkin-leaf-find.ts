import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import type { Corner } from './walkin-leaf-cut.ts';
import { slidesByName, type Hint, type Swing } from './walkin-leaf-hint.ts';
import { furniture, Sweep } from './walkin-leaf-sweep.ts';
import { doorish, emptyBox, gather, join, normalOf, partsOf, reframe, sourcesNear, triBox, worldOf, type Box, type Frame, type Part, type Source } from './walkin-leaf-near.ts';

export interface Share { src: Source; leaf: number; tris: number[]; cut: Corner[]; backs: number[]; cutBacks: Corner[] }
export interface LeafPlan {
  s0: number; s1: number;
  side: number;
  turnIn?: number; turnOut?: number;
}
export const ROOMY = (65 * Math.PI) / 180;
export interface Found {
  f: Frame;
  s0: number; s1: number; y0: number; y1: number;
  a: number; half: number;
  reach: number;
  kind: 'swing' | 'slide';
  swing: Swing;
  leaves: LeafPlan[];
  shares: Share[];
  gone: Map<Source, Set<number>>;
  how: 'node' | 'merged' | 'carved';
  cover: number; left: number; leftSolid: number;
  holed: boolean;
  roomIn: boolean; roomOut: boolean;
}
export interface Miss { why: string }
export interface Astray { x: number; y: number; z: number; width: number; height: number; node: string }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const over = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));


type Poly = number[][];
const polyOf = (p: number[], i: number): Poly => [0, 1, 2].map((c) => [p[i * 9 + c * 3], p[i * 9 + c * 3 + 1], p[i * 9 + c * 3 + 2], +(c === 0), +(c === 1), +(c === 2)]);
function split(P: Poly, axis: number, v: number): [Poly, Poly] {
  const lo: Poly = [], hi: Poly = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], da = A[axis] - v, db = B[axis] - v;
    (da <= 0 ? lo : hi).push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), M = A.map((q, k) => q + (B[k] - q) * t); lo.push(M); hi.push(M); }
    else if (da === 0) hi.push(A);
  }
  return [lo.length >= 3 && lo.some((q) => q[axis] < v) ? lo : [], hi.length >= 3 && hi.some((q) => q[axis] > v) ? hi : []];
}
function areaOf(P: Poly) {
  let x = 0, y = 0, z = 0;
  for (let i = 1; i + 1 < P.length; i++) {
    const a = P[0], b = P[i], c = P[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
  }
  return Math.hypot(x, y, z) / 2;
}
function emit(P: Poly, t: number, out: Corner[]) {
  if (P.length < 3 || areaOf(P) < 1e-7) return;
  const c = (q: number[]): Corner => ({ t, w: [q[3], q[4], q[5]] });
  for (let i = 1; i + 1 < P.length; i++) out.push(c(P[0]), c(P[i]), c(P[i + 1]));
}


class Grid {
  s0: number; y0: number; w: number; h: number; nx: number; ny: number; on: Uint8Array;
  constructor(s0: number, s1: number, y0: number, y1: number, cell = 0.05) {
    this.s0 = s0; this.y0 = y0; this.w = s1 - s0; this.h = y1 - y0;
    this.nx = clamp(Math.round(this.w / cell), 4, 80); this.ny = clamp(Math.round(this.h / cell), 4, 80);
    this.on = new Uint8Array(this.nx * this.ny);
  }
  fill(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, v = 1) {
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-10) return;
    const cw = this.w / this.nx, ch = this.h / this.ny;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - this.s0) / cw)), i1 = Math.min(this.nx - 1, Math.floor((Math.max(ax, bx, cx) - this.s0) / cw));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - this.y0) / ch)), j1 = Math.min(this.ny - 1, Math.floor((Math.max(ay, by, cy) - this.y0) / ch));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = this.s0 + (i + 0.5) * cw - ax, py = this.y0 + (j + 0.5) * ch - ay;
      const u = (px * (cy - ay) - py * (cx - ax)) / det, w = ((bx - ax) * py - (by - ay) * px) / det;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) this.on[j * this.nx + i] |= v;
    }
  }
  tri(p: number[], i: number, v = 1) { const k = i * 9; this.fill(p[k], p[k + 1], p[k + 3], p[k + 4], p[k + 6], p[k + 7], v); }
  poly(P: Poly, v = 1) { for (let i = 1; i + 1 < P.length; i++) this.fill(P[0][0], P[0][1], P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], v); }
  share(v = 255) { let n = 0; for (const q of this.on) if (q & v) n++; return n / this.on.length; }
}


const N = [0, 0, 0];

function tilt(srcs: Source[], half: number, a0: number, a1: number) {
  const bins = new Float64Array(41);
  for (const S of srcs) for (let i = 0; i < S.tri.length; i++) {
    const k = i * 9, p = S.p, cs = (p[k] + p[k + 3] + p[k + 6]) / 3, cy = (p[k + 1] + p[k + 4] + p[k + 7]) / 3, ca = (p[k + 2] + p[k + 5] + p[k + 8]) / 3;
    if (Math.abs(cs) > half + 0.3 || cy < 0.1 || cy > 2.4 || ca < a0 || ca > a1) continue;
    normalOf(p, i, N);
    const l = Math.hypot(N[0], N[1], N[2]);
    if (l < 1e-8 || Math.abs(N[1]) > 0.1 * l) continue;
    const sg = N[2] < 0 ? -1 : 1, th = Math.atan2(N[0] * sg, N[2] * sg);
    if (Math.abs(th) > 0.2) continue;
    bins[Math.round(th * 100) + 20] += l;
  }
  let best = 20;
  for (let i = 0; i < 41; i++) if (bins[i] > bins[best] * 1.05) best = i;
  if (!bins[best]) return 0;
  const mid = (best - 20) / 100;
  let sum = 0, w = 0;
  for (const S of srcs) for (let i = 0; i < S.tri.length; i++) {
    const k = i * 9, p = S.p, cs = (p[k] + p[k + 3] + p[k + 6]) / 3, ca = (p[k + 2] + p[k + 5] + p[k + 8]) / 3;
    if (Math.abs(cs) > half + 0.3 || ca < a0 || ca > a1) continue;
    normalOf(p, i, N);
    const l = Math.hypot(N[0], N[1], N[2]);
    if (l < 1e-8 || Math.abs(N[1]) > 0.1 * l) continue;
    const sg = N[2] < 0 ? -1 : 1, th = Math.atan2(N[0] * sg, N[2] * sg);
    if (Math.abs(th - mid) < 0.012) { sum += th * l; w += l; }
  }
  return w ? sum / w : 0;
}

function planes(srcs: Source[], s0: number, s1: number, a0: number, a1: number): { a: number; w: number }[] {
  const step = 0.02, n = Math.ceil((a1 - a0) / step) + 1, bins = new Float64Array(n), sums = new Float64Array(n);
  for (const S of srcs) for (let i = 0; i < S.tri.length; i++) {
    const k = i * 9, p = S.p, ca = (p[k + 2] + p[k + 5] + p[k + 8]) / 3;
    if (ca < a0 || ca > a1) continue;
    normalOf(p, i, N);
    const l = Math.hypot(N[0], N[1], N[2]);
    if (l < 1e-8 || Math.abs(N[2]) < 0.95 * l) continue;
    const lo = Math.min(p[k], p[k + 3], p[k + 6]), hi = Math.max(p[k], p[k + 3], p[k + 6]), b = Math.min(p[k + 1], p[k + 4], p[k + 7]), t = Math.max(p[k + 1], p[k + 4], p[k + 7]);
    const f = (over(lo, hi, s0, s1) / Math.max(1e-6, hi - lo)) * (over(b, t, 0.1, 2) / Math.max(1e-6, t - b));
    if (f <= 0) continue;
    const j = Math.min(n - 1, Math.floor((ca - a0) / step));
    bins[j] += (l / 2) * f; sums[j] += (l / 2) * f * ca;
  }
  const out: { a: number; w: number }[] = [], used = new Uint8Array(n);
  for (let r = 0; r < 4; r++) {
    let best = -1, bw = 0.05;
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      let w = 0; for (let q = Math.max(0, j - 3); q <= Math.min(n - 1, j + 3); q++) if (!used[q]) w += bins[q];
      if (w > bw) { bw = w; best = j; }
    }
    if (best < 0) break;
    let w = 0, s = 0;
    for (let q = Math.max(0, best - 3); q <= Math.min(n - 1, best + 3); q++) if (!used[q]) { w += bins[q]; s += sums[q]; used[q] = 1; }
    out.push({ a: s / w, w });
  }
  return out;
}

interface Body { s0: number; s1: number; y0: number; y1: number; a: number; half: number; how: Found['how']; parts: Set<Part>; carve: boolean }

const sill = (q: Part) => q.box[4] < 0.06 && q.w > 0.3;
const handle = (q: Part) => !q.src.glass && q.cy > 0.7 && q.cy < 1.5 && q.h < 1.1 && q.w < 1.6 && q.d > 0.012 && q.d < 0.2 && (q.h < 0.16 || q.w < 0.12) && Math.max(q.w, q.h) > 0.06;
const pull = (q: Part) => handle(q) && q.w < 0.2 && q.h > 0.05;

function slab(parts: Part[], fallback: number) {
  const big = parts.filter((q) => !q.src.glass && q.d < 0.16 && (q.h > 1.2 || q.w > 0.4) && q.face > 0.03);
  if (!big.length) {
    const g = parts.filter((q) => q.src.glass);
    return { a: g.length ? g[0].ca : fallback, half: 0.025 };
  }
  const ds = big.map((q) => [q.d, q.face]).sort((m, n) => m[0] - n[0]), tot = ds.reduce((s, q) => s + q[1], 0);
  let acc = 0, d = ds[0][0];
  for (const [v, w] of ds) { acc += w; d = v; if (acc >= tot * 0.5) break; }
  let a = 0, w = 0;
  for (const q of big) if (q.d <= d + 0.02) { a += q.ca * q.face; w += q.face; }
  return { a: w ? a / w : fallback, half: clamp(d / 2, 0.015, 0.07) };
}

function ownBody(parts: Part[], H: Hint, plane: number): Body | null {
  const hw = H.width / 2, top = H.height;
  let live = parts.filter((q) => Math.abs(q.ca - plane) < 0.2 && !sill(q) && q.cy < top + 0.02 && q.box[4] > 0.05);
  const all = live.reduce((b, q) => join(b, q.box), emptyBox());
  if (!(all[0] <= all[3])) return null;
  const wide = all[3] - all[0] > H.width + (H.row ? 0.4 : 0.5);
  if (wide) live = live.filter((q) => Math.abs(q.cs) < hw + 0.02);
  const tall = all[4] > top + 0.25;
  let { a, half } = slab(live, plane);
  const inner = live.filter((q) => Math.abs(q.cs) < hw - 0.12);
  if (inner.some((q) => !q.src.glass && q.h > 1.2)) ({ a, half } = slab(inner, plane));
  const frame = (q: Part) => {
    if (q.src.glass) return false;
    const thick = q.d > half * 2 + 0.03 && q.d > 0.075;
    const post = q.h > 1.3 && q.w < 0.3 && Math.abs(q.cs) > hw - 0.2;
    const head = q.w > 0.5 && q.h < 0.5 && q.cy > top - 0.25;
    if (thick && (post || head)) return true;
    if (thick && q.w > H.width * 0.8 && q.h > 1.5 && q.face < q.w * q.h * 0.5) return true;
    return post && q.box[4] > top + 0.2 && H.sized;
  };
  const framed = live.filter(frame);
  const rest = live.filter((q) => !framed.includes(q));
  if (framed.length && rest.some((q) => !q.src.glass && (q.h > 1.2 || q.face > 0.1))) live = rest;
  const body = live.filter((q) => Math.abs(q.ca - a) < half + 0.03 && (q.h > 0.5 || q.w > 0.3 || q.face > 0.05));
  if (!body.length) return null;
  const b = body.reduce((m, q) => join(m, q.box), emptyBox());
  let s0 = b[0], s1 = b[3], y0 = Math.max(b[1], -0.05), y1 = b[4], carve = false;
  if (wide) {
    if (s0 < -hw - 0.08) { s0 = -hw; carve = true; }
    if (s1 > hw + 0.08) { s1 = hw; carve = true; }
    if (s1 - s0 < H.width * 0.7) { s0 = -hw; s1 = hw; carve = true; }
  }
  if (tall && y1 > top + 0.2) { y1 = top; carve = true; }
  if (y1 - y0 < 1.5) {
    if (!H.sized && y1 < 1.7) return null;
    y0 = Math.min(y0, 0.01); y1 = Math.max(y1, top);
    if (s1 - s0 < H.width * 0.7) { s0 = -hw; s1 = hw; }
  }
  return { s0, s1, y0, y1, a, half, how: 'node', parts: new Set(live), carve };
}

function mergedBody(parts: Part[], H: Hint, plane: number, bare = false): (Body & { score: number }) | null {
  const hw = H.width / 2, top = H.height, slack = H.sized ? 0.25 : 0.45;
  const near = parts.filter((q) => Math.abs(q.ca - plane) < 0.14 && !sill(q) && q.box[4] > 0.08);
  const thin = near.filter((q) => q.d <= 0.11 && q.box[1] > -0.1 && q.box[4] < top + 0.45 && q.w < Math.max(H.width, 1) + slack + 0.1 && Math.abs(q.cs) < hw + slack);
  const core = thin.filter((q) => !q.src.glass && (q.h > 1.3 || (q.w > 0.35 && q.box[1] < 0.4)));
  const handles = parts.filter((q) => handle(q) && Math.abs(q.ca - plane) < 0.22 && Math.abs(q.cs) < hw + 0.2 && Math.abs(q.ca - plane) > 0.015);
  let best: (Body & { score: number }) | null = null;
  const tried: number[] = [];
  for (const seed of [...core].sort((m, n) => n.h * n.face - m.h * m.face)) {
    if (tried.some((v) => Math.abs(v - seed.ca) < 0.03) || tried.length > 3) continue;
    tried.push(seed.ca);
    const { a, half } = slab(core.filter((q) => Math.abs(q.ca - seed.ca) < 0.03), plane);
    const inSlab = thin.filter((q) => Math.abs(q.ca - a) < 0.04 && q.d <= half * 2 + 0.035);
    const lid = Math.max(0, ...inSlab.filter((q) => !q.src.glass && q.h > 1.3 && q.box[1] < 0.3).map((q) => q.box[4])) || Infinity;
    const sorted = inSlab.filter((q) => (q.h > 0.15 || q.w > 0.3) && q.box[1] < lid - 0.02).sort((m, n) => m.box[0] - n.box[0]);
    const runs: { b: Box; q: Part[] }[] = [];
    for (const q of sorted) {
      const r = runs.at(-1);
      if (r && q.box[0] < r.b[3] + 0.06) { join(r.b, q.box); r.q.push(q); } else runs.push({ b: q.box.slice(), q: [q] });
    }
    for (const r of runs) {
      const solid = r.q.filter((q) => !q.src.glass);
      if (!solid.length) continue;
      let b = solid.reduce((m, q) => join(m, q.box), emptyBox()), set = inSlab, cut = false;
      const heart = solid.filter((q) => q.h > 1.7 && Math.abs(q.w - H.width) < 0.08 && q.w < b[3] - b[0] - 0.06).sort((m, n) => n.face - m.face)[0];
      if (heart && solid.every((q) => q === heart || q.face < heart.face * 0.5 || (q.box[0] > heart.box[0] - 0.03 && q.box[3] < heart.box[3] + 0.03))) {
        b = heart.box.slice(); set = inSlab.filter((q) => q.box[0] > b[0] - 0.03 && q.box[3] < b[3] + 0.03);
      }
      const extra = b[3] - b[0] - H.width;
      if (extra > 0.1 && extra < 0.45 && solid.length === 1) {
        const c0 = (b[0] + b[3]) / 2, l0 = c0 - hw, r0 = c0 + hw;
        const wall = (x: number) => parts.some((q) => !q.src.glass && q.d > 0.3 && q.h > 1.5 && Math.abs(q.ca - a) < 2 && reveals(q, x, a));
        if (wall(l0) && wall(r0)) { b = b.slice(); b[0] = l0; b[3] = r0; cut = true; set = inSlab.filter((q) => q.box[0] > l0 - 0.03 && q.box[3] < r0 + 0.03); }
      }
      if (!H.sized && b[3] - b[0] > 3.3) {
        const bank = bankOf(solid, handles);
        if (!bank) continue;
        b = bank; set = inSlab.filter((q) => q.cs > b[0] && q.cs < b[3]);
      }
      const w = b[3] - b[0], h = b[4] - b[1], c = (b[0] + b[3]) / 2, want = !H.sized && H.width > 3.3 ? w : H.width;
      if (w < 0.6 || h < 1.7 || b[1] > 0.2 || Math.abs(c) > Math.max(0.45, hw * 0.6)) continue;
      if (w > want + slack || w < Math.min(want * 0.6, want - 0.3)) continue;
      const hs = handles.filter((q) => q.cs > b[0] && q.cs < b[3]).length;
      const named = solid.some((q) => /door/i.test(q.src.name));
      const fits = Math.abs(w - H.width) < 0.12 && Math.abs(b[4] - top) < 0.15;
      if (!hs && !named && !fits && !(H.sized && Math.abs(w - H.width) < 0.2) && !(bare && !cut && hungBare(solid, parts, b, a, half, H))) continue;
      const score = 2 - Math.abs(w - want) - Math.abs(b[4] - top) - Math.abs(c) - Math.abs(a) * 0.5 + Math.min(hs, 2) * 0.4 + (named ? 0.5 : 0);
      if (!best || score > best.score) best = { s0: b[0], s1: b[3], y0: Math.max(0, b[1]), y1: b[4], a, half, how: 'merged', parts: new Set(set.filter((q) => q.box[4] < b[4] + 0.03)), carve: cut, score };
    }
  }
  return best;
}

function hungBare(solid: Part[], parts: Part[], b: Box, a: number, half: number, H: Hint) {
  const w = b[3] - b[0], h = b[4] - b[1], c = (b[0] + b[3]) / 2;
  if (w < 1.3 || Math.abs(b[4] - H.height) > 0.2 || Math.abs(c) > 0.3 || Math.abs(a) > 0.8) return false;
  const whole = solid.filter((q) => q.h > h - 0.08 && q.w > w * 0.45 && q.w < w * 0.51 && q.d > 0.02);
  const L = whole.find((q) => q.box[0] < b[0] + 0.02), R = whole.find((q) => q.box[3] > b[3] - 0.02);
  if (!L || !R || L.src !== R.src || Math.abs(L.w - R.w) > 0.05 || Math.abs(L.box[4] - R.box[4]) > 0.03) return false;
  const gap = R.box[0] - L.box[3];
  if (gap < -0.005 || gap > 0.05) return false;
  const around = parts.filter((q) => !q.src.glass && q !== L && q !== R && Math.abs(q.ca - a) < 0.15);
  const head = around.some((q) => q.w > w - 0.05 && q.h < 0.5 && q.box[1] > b[4] - 0.03 && q.box[1] < b[4] + 0.1 && q.box[0] < b[0] + 0.05 && q.box[3] > b[3] - 0.05);
  const post = (x: number) => around.some((q) => q.h > h - 0.1 && q.w < 0.3 && q.d >= half * 2 - 0.005 && Math.abs(q.cs - x) < 0.2);
  return head && post(b[0]) && post(b[3]);
}

function reveals(q: Part, x: number, a: number) {
  const t = emptyBox();
  for (const i of q.t) { triBox(q.src.p, i, t); if (t[3] - t[0] < 0.04 && Math.abs(t[0] - x) < 0.04 && t[5] - t[2] > 0.25 && t[4] - t[1] > 1 && t[2] < a + 0.2 && t[5] > a - 0.2) return true; }
  return false;
}

function bankOf(solid: Part[], handles: Part[]): Box | null {
  const rails = solid.filter((q) => q.box[1] < 0.1 && q.w > 0.4 && q.w < 1.4).sort((m, n) => m.cs - n.cs);
  const cells: Part[] = [];
  for (const q of rails) if (!cells.length || q.cs - cells[cells.length - 1].cs > 0.3) cells.push(q);
  if (cells.length < 3) return null;
  const all = solid.reduce((m, q) => join(m, q.box), emptyBox());
  const edge = (i: number) => (i <= 0 ? all[0] : i >= cells.length ? all[3] : (cells[i - 1].box[3] + cells[i].box[0]) / 2);
  let best = -1, bc = Infinity;
  for (let i = 0; i + 1 < cells.length; i++) {
    const mid = edge(i + 1), pulls = handles.some((q) => pull(q) && Math.abs(q.cs - mid) < 0.25);
    const cost = Math.abs(mid) - (pulls ? 1.5 : 0) + (i % 2) * 0.3;
    if (cost < bc) { bc = cost; best = i; }
  }
  const b = all.slice(); b[0] = edge(best); b[3] = edge(best + 2);
  return b;
}

function carvedBody(parts: Part[], srcs: Source[], H: Hint, plane: number): (Body & { score: number }) | null {
  if (H.width > 3.4) return null;
  const hw = Math.min(H.width, 3.2) / 2;
  const handles = parts.filter((q) => handle(q) && Math.max(q.w, q.h) > 0.2 && Math.abs(q.ca - plane) > 0.02 && Math.abs(q.ca - plane) < 0.2 && Math.abs(q.cs) < hw + 0.1);
  const reachL = Math.min(0, ...handles.map((q) => q.box[0])), reachR = Math.max(0, ...handles.map((q) => q.box[3]));
  const named = srcs.some((S) => /door/i.test(S.mat.name) && Math.abs((S.box[2] + S.box[5]) / 2 - plane) < 0.3);
  const on = (q: Part) => !q.src.glass && Math.abs(q.ca - plane) < 0.08;
  const framed = H.sized && parts.some((q) => on(q) && q.w > hw * 1.6 && q.h < 0.4 && Math.abs(q.box[1] - H.height) < 0.1 && Math.abs(q.cs) < 0.2)
    && parts.some((q) => on(q) && q.d < 0.09 && q.h > 1.8 && q.box[1] < 0.1 && q.w > 0.5 && q.box[0] > -hw - 0.05 && q.box[3] < hw + 0.05 && q.face < q.w * q.h);
  if (!handles.length && !framed && !(named && H.sized)) return null;
  const G = new Grid(-hw - 0.6, hw + 0.6, 0, H.height + 0.6, 0.04), b = emptyBox();
  for (const S of srcs) {
    if (S.glass) continue;
    for (let i = 0; i < S.tri.length; i++) {
      triBox(S.p, i, b);
      if (b[2] < plane - 0.12 || b[5] > plane + 0.12) continue;
      normalOf(S.p, i, N);
      if (Math.abs(N[2]) > 0.7 * Math.hypot(N[0], N[1], N[2])) G.tri(S.p, i);
    }
  }
  const cw = G.w / G.nx, ch = G.h / G.ny;
  const col = (i: number) => { let n = 0, m = 0; for (let j = 0; j < G.ny; j++) { const y = (j + 0.5) * ch; if (y < 0.4 || y > 1.8) continue; m++; if (G.on[j * G.nx + i]) n++; } return n / m; };
  const row = (j: number) => { let n = 0, m = 0; for (let i = 0; i < G.nx; i++) { const s = G.s0 + (i + 0.5) * cw; if (Math.abs(s) > hw * 0.7) continue; m++; if (G.on[j * G.nx + i]) n++; } return m ? n / m : 0; };
  const cols = Array.from({ length: G.nx }, (_, i) => col(i));
  const ci = (s: number) => clamp(Math.floor((s - G.s0) / cw), 0, G.nx - 1);
  const solidLeaf = cols.slice(ci(-hw * 0.5), ci(hw * 0.5)).filter((v) => v > 0.9).length > (ci(hw * 0.5) - ci(-hw * 0.5)) * 0.7;
  const edge = (dir: number) => {
    if (solidLeaf) return dir * hw;
    let i = ci(dir > 0 ? Math.max(hw * 0.6, reachR - 0.1) : Math.min(-hw * 0.6, reachL + 0.1));
    const end = ci(dir * (hw + 0.3));
    while (i !== end && cols[i] < 0.85) i += dir;
    if (i === end) return dir * hw;
    const start = i;
    while (i !== end && cols[i + dir] >= 0.85 && Math.abs(i - start) * cw < 0.3) i += dir;
    const inner = G.s0 + (start + (dir > 0 ? 0 : 1)) * cw, outer = G.s0 + (i + (dir > 0 ? 1 : 0)) * cw;
    if (Math.abs(outer - inner) > 0.2) return clamp(dir * hw, Math.min(inner, outer), Math.max(inner, outer));
    return Math.abs(outer - dir * hw) < 0.3 ? outer : dir * hw;
  };
  const s0 = edge(-1), s1 = edge(1);
  let y1 = H.height;
  if (!solidLeaf) {
    let j = Math.floor(Math.max(1.75, H.height - 0.45) / ch);
    while (j < G.ny - 1 && row(j) < 0.85) j++;
    if (j < G.ny - 1) {
      const st = j;
      while (j < G.ny - 1 && row(j + 1) >= 0.85 && (j - st) * ch < 0.3) j++;
      const lo = st * ch, hi = (j + 1) * ch;
      y1 = H.height >= lo - 0.05 && H.height <= hi + 0.08 ? H.height : Math.min(hi, lo + 0.12);
    }
  }
  let l = s0, r = s1;
  for (const q of parts) {
    if (q.src.glass || Math.abs(q.ca - plane) > 0.12) continue;
    if (q.w > hw * 1.6 && q.h < 0.4 && q.box[1] > 1.75 && q.box[1] < y1 + 0.05 && q.box[0] < l + 0.1 && q.box[3] > r - 0.1 && (q.d > 0.08 || q.w > r - l + 0.1)) y1 = Math.min(y1, q.box[1]);
    if (q.h > 1.6 && q.w < 0.25 && q.d > 0.085) {
      if (q.cs < -hw * 0.6 && q.box[3] > l && q.box[3] < Math.min(l + 0.2, reachL + 0.02)) l = q.box[3];
      if (q.cs > hw * 0.6 && q.box[0] < r && q.box[0] > Math.max(r - 0.2, reachR - 0.02)) r = q.box[0];
    }
  }
  const inside = parts.filter((q) => Math.abs(q.ca - plane) < 0.06 && q.box[0] > l - 0.03 && q.box[3] < r + 0.03 && q.box[4] < y1 + 0.03);
  const { a, half } = slab(parts.filter((q) => Math.abs(q.ca - plane) < 0.06 && q.box[0] > l - 0.03 && q.box[3] < r + 0.03 && q.box[1] < 1), plane);
  return { s0: l, s1: r, y0: 0.01, y1, a, half: Math.max(half, 0.03), how: 'carved', parts: new Set(inside), carve: true, score: Math.min(handles.length, 2) * 0.4 - Math.abs(plane) * 0.5 };
}

function divide(B: Body, parts: Part[], H: Hint): { n: number; mid: number } {
  const w = B.s1 - B.s0, c = (B.s0 + B.s1) / 2;
  const mine = parts.filter((q) => Math.abs(q.ca - B.a) < 0.2 && q.cs > B.s0 && q.cs < B.s1 && q.cy > B.y0 && q.cy < B.y1);
  const span = w * 0.15;
  let pair = 0, one = 0, at = 0, wt = 0;
  const vote = (s: number, k: number) => { pair += k; at += s * k; wt += k; };
  const halves = mine.filter((q) => q.w > w * 0.3 && q.w < w * 0.53 && (q.h > 0.15 || handle(q)));
  for (const L of halves) {
    if (L.cs > c || Math.abs(L.box[3] - c) > span) continue;
    const R = halves.find((q) => q.cs > c && q.src === L.src && Math.abs(q.w - L.w) < 0.06 && Math.abs(q.box[1] - L.box[1]) < 0.05 && Math.abs(q.h - L.h) < 0.06 && q.box[0] - L.box[3] > -0.01 && q.box[0] - L.box[3] < 0.5);
    if (R) vote((L.box[3] + R.box[0]) / 2, L.h > 1.2 ? 2 : 1);
  }
  const posts = mine.filter((q) => !q.src.glass && q.h > 1.2 && q.w < 0.25 && Math.abs(q.cs - c) < span);
  if (posts.length) { const b = posts.reduce((m, q) => join(m, q.box), emptyBox()); vote((b[0] + b[3]) / 2, 1.5); }
  const pulls = mine.filter((q) => pull(q) && Math.abs(q.ca - B.a) > B.half);
  if (pulls.some((q) => Math.abs(q.cs - c) < 0.2)) vote(pulls.filter((q) => Math.abs(q.cs - c) < 0.2).reduce((s, q, _, l) => s + q.cs / l.length, 0), 0.8);
  for (const q of mine) if (q.w > w * 0.6 && q.box[0] < c - 0.1 && q.box[3] > c + 0.1 && q.h > 0.3 && q.w < w * 0.93) one += 1.5;
  if (pulls.some((q) => Math.abs(q.cs - c) > w * 0.25) && !pulls.some((q) => Math.abs(q.cs - c) < 0.2)) one += 1;
  if (!wt && w > 1.3) {
    const G = new Grid(c - span - 0.2, c + span + 0.2, 0.5, 1.8, 0.02);
    for (const q of mine) if (!q.src.glass && Math.abs(q.ca - B.a) < B.half + 0.02) for (const i of q.t) G.tri(q.src.p, i);
    const full: number[] = [];
    for (let i = 0; i < G.nx; i++) { let n = 0; for (let j = 0; j < G.ny; j++) if (G.on[j * G.nx + i]) n++; full.push(n / G.ny); }
    const on = full.map((v, i) => (v > 0.9 ? i : -1)).filter((i) => i >= 0);
    if (on.length >= 2 && on.length < G.nx * 0.7 && full[0] < 0.6 && full[G.nx - 1] < 0.6) vote(G.s0 + ((on[0] + on[on.length - 1] + 1) / 2) * (G.w / G.nx), 1.2);
  }
  let n: number;
  if (H.leaves) {
    n = H.leaves;
    if (n === 1 && w > 1.45 && pair >= 3 && pair > one * 2) n = 2;
    if (n === 2 && w < 1.25 && pair < 1) n = 1;
  } else n = w < 1.25 ? 1 : w > 1.7 ? 2 : pair > one ? 2 : one > 0 ? 1 : w > 1.4 ? 2 : 1;
  if (w < 1.05) n = 1;
  let mid = wt ? at / wt : c;
  if (Math.abs(mid - c) > span || Math.abs(mid - c) < 0.04) mid = c;
  return { n, mid };
}

function hingeOf(B: Body, parts: Part[], H: Hint): number {
  const w = B.s1 - B.s0, c = (B.s0 + B.s1) / 2;
  let v = 0;
  for (const q of parts) {
    if (q.src.glass || Math.abs(q.ca - B.a) > 0.2 || q.cs < B.s0 - 0.05 || q.cs > B.s1 + 0.05) continue;
    const off = (q.cs - c) / (w / 2), out = Math.max(B.a - B.half - q.box[2], q.box[5] - B.a - B.half);
    if (pull(q) && out > 0.025 && Math.abs(off) > 0.35 && q.w < 0.16) v -= Math.sign(off) * 2;
    else if (q.w < 0.06 && q.h > 0.05 && q.h < 0.25 && Math.abs(off) > 0.9 && q.cy > 0.15 && q.cy < B.y1 - 0.05 && !(q.cy > 0.8 && q.cy < 1.3 && out > 0.04)) v += Math.sign(off) * 0.7;
    else if (q.cy > B.y1 - 0.2 && q.cy < B.y1 && q.w > 0.15 && q.w < w * 0.6 && q.h < 0.15 && out > 0.03 && Math.abs(off) > 0.2) v += Math.sign(off) * 0.8;
  }
  if (H.hinge && (Math.abs(v) < 3 || Math.sign(v) === H.hinge)) return H.hinge;
  return Math.abs(v) >= 0.7 ? Math.sign(v) : H.hinge || 1;
}


const ASTRAY = 4;

export function astray(root: THREE.Object3D, H: Hint, taken: (x: number, z: number) => boolean = () => false): Astray | null {
  const f: Frame = { x: H.x, y: H.y, z: H.z, nx: H.nx, nz: H.nz };
  root.updateWorldMatrix(true, true);
  const groups = new Map<THREE.Object3D, { b: Box; named: boolean }>();
  const stem = H.node.toLowerCase();
  for (const S of sourcesNear(root, f, { s: ASTRAY + 1, y0: -0.25, y1: 3, a0: -ASTRAY, a1: ASTRAY }, H.node, new Set())) {
    if (!S.own) continue;
    let top: THREE.Object3D = S.mesh, named = false;
    for (let o: THREE.Object3D | null = S.mesh; o && o !== root; o = o.parent) {
      const n = o.name.toLowerCase(), hit = !!stem && n.includes(stem);
      if (hit || doorish(o.name)) { top = o; named ||= hit; }
    }
    const g = groups.get(top) ?? { b: emptyBox(), named };
    join(g.b, S.whole); g.named ||= named; groups.set(top, g);
  }
  let best: Astray | null = null, bd = Infinity;
  for (const [o, { b, named }] of groups) {
    const w = b[3] - b[0], h = b[4] - b[1], c = (b[0] + b[3]) / 2, a = (b[2] + b[5]) / 2, r = Math.hypot(c, a);
    if (w < 0.6 || w > 4.5 || h < 1.6 || h > 4.2 || b[1] > 0.5 || b[5] - b[2] > 1 || r > ASTRAY) continue;
    const p = worldOf(f, c, Math.max(0, b[1]), a);
    if (!named && taken(p.x, p.z)) continue;
    const cost = r - (named ? ASTRAY : 0);
    if (cost < bd) { bd = cost; best = { ...p, width: w, height: h, node: o.name }; }
  }
  return best;
}

export function* find(root: THREE.Object3D, H: Hint, skip: ReadonlySet<THREE.Object3D> = new Set()): Steps<Found | Miss> {
  if (H.kind === 'none') return { why: H.said || 'no leaves' };
  let f: Frame = { x: H.x, y: H.y, z: H.z, nx: H.nx, nz: H.nz };
  const hw = H.width / 2, R = { s: Math.max(1.8, hw + 1.3), y0: -0.25, y1: H.height + 0.7, a0: -1.6, a1: 1.8 };
  root.updateWorldMatrix(true, true);
  const all = sourcesNear(root, f, R, H.node, skip);
  yield;
  const named = yield* gather(all.filter((S) => S.own), f, R), others = all.filter((S) => !S.own);
  let own = named.filter((S) => S.box[4] > 0.5 && S.box[1] < 1.8);
  const ob = own.reduce((b, S) => join(b, S.box), emptyBox());
  let srcs: Source[];
  if (own.length && over(ob[0], ob[3], -hw, hw) / H.width < 0.5) own = [];
  if (own.length) {
    const pl = planes(own, -hw, hw, R.a0, R.a1)[0]?.a ?? (ob[2] + ob[5]) / 2;
    for (const S of named) if (!own.includes(S) && (S.box[2] > ob[5] + 0.2 || S.box[5] < ob[2] - 0.2)) S.own = false;
    srcs = [...named, ...(yield* gather(others, f, { s: Math.min(R.s, hw + 0.5), y0: -0.25, y1: H.height + 0.5, a0: pl - 1.3, a1: pl + 1.3 }))];
  } else {
    for (const S of named) S.own = false;
    srcs = [...named, ...(yield* gather(others, f, R))];
  }
  if (!srcs.length) return { why: 'nothing drawn' };
  yield;

  const th = own.length ? tilt(own, Math.max(hw, 1), -1.6, 1.8) : tilt(srcs, hw, -0.8, 1.2);
  if (Math.abs(th) > 0.002) {
    const sn = Math.sin(th), cs = Math.cos(th), nx = f.nx * cs - f.nz * sn, nz = f.nz * cs + f.nx * sn;
    const g = { ...f, nx, nz };
    reframe(srcs, f, g); f = g;
  }
  yield;

  const parts: Part[] = [];
  for (const S of srcs) { for (const q of partsOf(S)) parts.push(q); yield; }

  let B: Body | null = null;
  if (own.length) {
    const pl = planes(own, -hw, hw, R.a0, R.a1);
    const mine = parts.filter((q) => q.src.own);
    const plane = pl[0]?.a ?? (ob[2] + ob[5]) / 2;
    B = ownBody(mine, H, plane);
    yield;
  }
  if (!B) {
    const pl = planes(srcs, -hw * 0.8, hw * 0.8, -1.2, 1.6);
    let best: (Body & { score: number }) | null = null;
    for (const p of pl) { const m = mergedBody(parts, H, p.a); if (m && (!best || m.score > best.score)) best = m; }
    yield;
    if (!best) for (const p of pl.slice(0, 3)) { const m = carvedBody(parts, srcs, H, p.a); if (m && (!best || m.score > best.score)) best = m; yield; }
    if (!best) for (const p of pl) { const m = mergedBody(parts, H, p.a, true); if (m && (!best || m.score > best.score)) best = m; }
    B = best;
  }
  if (!B) return { why: 'no leaf' };
  if (B.s1 - B.s0 < 0.55 || B.s1 - B.s0 > 4.6 || B.y1 - B.y0 < 1.6 || B.y1 - B.y0 > 4.2 || B.y0 > 0.4) return { why: 'odd size' };
  return yield* assemble(f, B, parts, srcs, H, root);
}

function* assemble(f: Frame, B: Body, parts: Part[], srcs: Source[], H: Hint, root?: THREE.Object3D): Steps<Found | Miss> {
  const { n, mid } = divide(B, parts, H);
  const w = B.s1 - B.s0, h0 = B.y1 - B.y0;
  const inBody = (q: Part, e: number) => q.box[0] > B.s0 - e && q.box[3] < B.s1 + e && q.box[1] > B.y0 - 0.08 - e && q.box[4] < B.y1 + e;
  const off = (q: Part) => Math.max(0, q.box[2] - (B.a + B.half), B.a - B.half - q.box[5]);
  const hardware = parts.filter((q) => handle(q) && inBody(q, 0.03) && off(q) < 0.12 && Math.max(B.a - q.box[2], q.box[5] - B.a) > B.half + 0.025);
  let kind: 'swing' | 'slide' = H.kind === 'slide' ? 'slide' : 'swing';
  if (!H.kind) {
    const glazed = parts.some((q) => q.src.glass && Math.abs(q.ca - B.a) < 0.1 && over(q.box[0], q.box[3], B.s0, B.s1) > w * 0.3);
    const each = w / n;
    if (glazed && (slidesByName(H.shop) || (n === 2 && each > 1.2 && !hardware.length) || (n === 2 && each > 1.4))) kind = 'slide';
  }
  const leaves: LeafPlan[] = n === 2 ? [{ s0: B.s0, s1: mid, side: -1 }, { s0: mid, s1: B.s1, side: 1 }] : [{ s0: B.s0, s1: B.s1, side: hingeOf(B, parts, H) }];

  const shares = new Map<string, Share>(), gone = new Map<Source, Set<number>>();
  const ids = new Map(srcs.map((S, i) => [S, i]));
  const share = (src: Source, leaf: number) => {
    const k = `${ids.get(src)}:${leaf}`;
    let s = shares.get(k);
    if (!s) shares.set(k, (s = { src, leaf, tris: [], cut: [], backs: [], cutBacks: [] }));
    return s;
  };
  const take = (src: Source, i: number) => { let g = gone.get(src); if (!g) gone.set(src, (g = new Set())); g.add(src.tri[i]); };
  const inset = Math.min(0.15, w * 0.15);
  const cover = new Grid(B.s0, B.s1, B.y0, B.y1), glassG = new Grid(B.s0, B.s1, B.y0, B.y1, 0.1);
  const left = new Grid(B.s0 + inset, B.s1 - inset, B.y0 + 0.3, Math.min(B.y1 - 0.15, B.y0 + 1.9), 0.08);
  const taken = new Map<Source, Set<number>>();
  const mark = (src: Source, i: number) => { let g = taken.get(src); if (!g) taken.set(src, (g = new Set())); g.add(i); take(src, i); };
  const leafAt = (s: number) => (n === 2 && s > mid ? 1 : 0);
  const b = emptyBox();
  let reach = B.half;

  const give = (src: Source, P: Poly, i: number, whole: boolean) => {
    const t = src.tri[i];
    const put = (Q: Poly, l: number, all: boolean) => {
      if (Q.length < 3) return;
      const S = share(src, l);
      if (all) S.tris.push(t); else emit(Q, t, S.cut);
      cover.poly(Q); if (src.glass) glassG.poly(Q);
    };
    if (n === 1) { put(P, 0, whole); return; }
    let lo = Infinity, hi = -Infinity;
    for (const q of P) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); }
    if (hi <= mid + 0.012 || lo >= mid - 0.012) { put(P, leafAt((lo + hi) / 2), whole); return; }
    const [L, Rr] = split(P, 0, mid);
    put(L, 0, false); put(Rr, 1, false);
  };
  const whole = (q: Part) => {
    const src = q.src;
    reach = Math.max(reach, Math.min(0.3, Math.max(B.a - q.box[2], q.box[5] - B.a)));
    const one = n === 1 || q.box[3] <= mid + 0.03 || q.box[0] >= mid - 0.03 || (q.w < 0.3 && !src.glass && q.h < 1.2) || (q.w < 0.06 && !src.glass);
    for (const i of q.t) {
      mark(src, i);
      if (one) { share(src, leafAt(q.cs)).tris.push(src.tri[i]); cover.tri(src.p, i); if (src.glass) glassG.tri(src.p, i); }
      else give(src, polyOf(src.p, i), i, true);
    }
  };
  const carve = (src: Source, i: number, keep: boolean, l = B.s0, r = B.s1, lo = B.y0 - 0.1, hi = B.y1) => {
    mark(src, i);
    let P = polyOf(src.p, i);
    const t = src.tri[i];
    for (const [ax, v, below] of [[0, l, true], [0, r, false], [1, lo, true], [1, hi, false]] as [number, number, boolean][]) {
      if (P.length < 3) break;
      const [A, C] = split(P, ax, v), out = below ? A : C;
      P = below ? C : A;
      if (out.length >= 3) emit(out, t, share(src, -1).cut);
    }
    if (keep) give(src, P, i, false);
  };

  const later: Part[] = [];
  let seen = 0;
  for (const q of parts) {
    if (++seen % 2000 === 0) yield;
    if (q.box[3] < B.s0 - 0.05 || q.box[0] > B.s1 + 0.05 || q.box[4] < B.y0 - 0.02 || q.box[1] > B.y1 + 0.05) continue;
    const d = off(q);
    if (d > 0.7) continue;
    const mine = B.parts.has(q), src = q.src;
    if (sill(q) && !(src.own && q.d < B.half * 2 + 0.01)) continue;
    if (B.how === 'node' && src.own) {
      if (inBody(q, 0.06) && d < 0.25 && (mine || q.cy < B.y1 - 0.02)) {
        if (!mine && q.d > B.half * 2 + 0.03 && (q.h > 1.3 || q.w > w * 0.8)) continue;
        whole(q); continue;
      }
      if (B.carve && d < 0.2 && q.d < 0.35) {
        for (const i of q.t) { triBox(src.p, i, b); if (over(b[0], b[3], B.s0, B.s1) + over(b[1], b[4], B.y0, B.y1) > 0 && b[3] > B.s0 && b[0] < B.s1 && b[4] > B.y0 && b[1] < B.y1) carve(src, i, true); }
        continue;
      }
      later.push(q); continue;
    }
    const e = src.glass ? 0.04 : 0.025;
    if (B.how === 'node' && !src.glass && !B.carve) {
      const rim = (q.w > w * 0.8 && q.h > h0 * 0.8 && q.face < q.w * q.h * 0.5) || (q.w < 0.06 && q.h > 1 && (q.cs < B.s0 + 0.06 || q.cs > B.s1 - 0.06)) || (q.w > w * 0.8 && q.h < 0.06 && q.cy > B.y1 - 0.06);
      const bit = q.face < 0.02 && (q.cy > B.y1 - 0.12 || q.cy < B.y0 + 0.1 || q.cs < B.s0 + 0.05 || q.cs > B.s1 - 0.05);
      if (rim || bit) { later.push(q); continue; }
    }
    if (inBody(q, e) && q.d < 0.3) {
      const flat = d < 0.02 || (src.glass && d < 0.06);
      const hung = d < 0.1 && q.w < w * 0.95 && (handle(q) || (q.cy > 0.6 && q.cy < 1.7 && q.h < 1) || (q.cy > B.y1 - 0.25 && q.h < 0.2) || q.d < 0.02);
      if ((mine || flat || hung) && !(q.d > B.half * 2 + 0.06 && q.h > 1.3)) { whole(q); continue; }
    }
    later.push(q);
  }
  yield;
  const solidCover = cover.share();
  const hadGlass = glassG.share();
  let holed = false;
  for (const q of later) {
    const src = q.src, d = off(q);
    const band = src.glass ? 0.35 : B.carve ? Math.max(0.04, 0.1 - B.half) : 0.3;
    if (d > band) continue;
    const ov = over(q.box[0], q.box[3], B.s0, B.s1) * over(q.box[1], q.box[4], B.y0, B.y1);
    if (ov < 0.02) continue;
    const G = new Grid(B.s0 + inset, B.s1 - inset, B.y0 + 0.3, Math.min(B.y1 - 0.15, B.y0 + 1.9), 0.1);
    const cut: number[] = [];
    for (const i of q.t) {
      triBox(src.p, i, b);
      if (b[3] <= B.s0 + 0.005 || b[0] >= B.s1 - 0.005 || b[4] <= B.y0 + 0.03 || b[1] >= B.y1 - 0.005) continue;
      if (b[2] > B.a + B.half + band || b[5] < B.a - B.half - band || b[5] - b[2] > 0.25) continue;
      normalOf(src.p, i, N);
      const l = Math.hypot(N[0], N[1], N[2]);
      if (l < 1e-10) continue;
      if (!B.carve && Math.abs(N[2]) < 0.9 * l) continue;
      cut.push(i); G.tri(src.p, i);
    }
    if (!cut.length) continue;
    const fills = G.share();
    if (B.carve && d < 0.06) {
      if (q.d > 0.2 && fills < 0.3 && !src.glass) continue;
      if (fills < 0.03 && !src.glass) continue;
    } else if (fills < (src.glass ? 0.25 : 0.5)) continue;
    if (src.glass) {
      const keep = hadGlass < 0.2 && d < 0.12;
      for (const i of cut) carve(src, i, keep);
      holed = true;
    } else if (B.carve) {
      for (const i of cut) carve(src, i, d < 0.06);
      holed = true;
    } else {
      const keep = solidCover < 0.6 && d < 0.08;
      for (const i of cut) carve(src, i, keep);
      holed = true;
    }
  }
  yield;
  const cov = cover.share();
  if (cov < 0.5) return { why: 'leaves too sparse' };

  const lw = w / n, sw = new Sweep(leaves, B.a, B.half, Math.min(B.y0, 0), B.y1);
  for (const S of srcs) {
    const g = taken.get(S);
    if (S.tri.length > 5000) yield;
    for (let i = 0; i < S.tri.length; i++) {
      if (g?.has(i)) continue;
      triBox(S.p, i, b);
      if (b[3] < B.s0 || b[0] > B.s1 || b[4] < 0.3 || b[1] > 2) continue;
      const ca = (b[2] + b[5]) / 2 - B.a;
      if (Math.abs(ca) < 0.6) left.tri(S.p, i, S.glass ? 2 : 1);
      if (kind === 'swing' && b[5] > B.a - lw - 0.1 && b[2] < B.a + lw + 0.1) sw.tri(S.p, i * 9);
    }
  }
  if (kind === 'swing' && root) yield* furniture(root, f, sw, B.s0, B.s1, B.a, lw);
  leaves.forEach((L, l) => { L.turnIn = sw.inn[l]; L.turnOut = sw.out[l]; });
  const roomIn = Math.min(...sw.inn) > ROOMY, roomOut = Math.min(...sw.out) > ROOMY;

  yield;
  backs([...shares.values()], leaves, B);
  for (const S of srcs) { S.p = []; S.tri = []; }
  const swing: Swing = H.swing ?? (kind === 'slide' ? 'both' : 'out');
  return { f, s0: B.s0, s1: B.s1, y0: B.y0, y1: B.y1, a: B.a, half: B.half, reach, kind, swing, leaves, shares: [...shares.values()].filter((s) => s.tris.length || s.cut.length), gone, how: B.how, cover: cov, left: left.share(), leftSolid: left.share(1), holed, roomIn, roomOut };
}

function backs(shares: Share[], leaves: LeafPlan[], B: Body) {
  leaves.forEach((L, l) => {
    const mine = shares.filter((s) => s.leaf === l && s.src.mat.side !== THREE.DoubleSide);
    if (!mine.length) return;
    const G = new Grid(L.s0, L.s1, B.y0, B.y1, 0.08);
    const index = new Map<Source, Map<number, number>>();
    const at = (S: Source, t: number) => { let m = index.get(S); if (!m) index.set(S, (m = new Map(S.tri.map((q, i) => [q, i])))); return m.get(t)!; };
    const facing = (S: Source, i: number) => {
      normalOf(S.p, i, N);
      const len = Math.hypot(N[0], N[1], N[2]);
      if (len < 1e-10 || Math.abs(N[2]) < 0.7 * len) return 0;
      return (N[2] < 0) !== S.flip ? 1 : 2;
    };
    const own = new Map<Share, Grid>();
    for (const s of shares) if (s.leaf === l && !s.src.glass) {
      const two = s.src.mat.side === THREE.DoubleSide, mineG = new Grid(L.s0, L.s1, B.y0, B.y1, 0.08);
      own.set(s, mineG);
      for (const t of s.tris) { const i = at(s.src, t), v = two ? 3 : facing(s.src, i); if (v) { G.tri(s.src.p, i, v); mineG.tri(s.src.p, i, v); } }
      for (let k = 0; k < s.cut.length; k += 3) { const i = at(s.src, s.cut[k].t), v = two ? 3 : facing(s.src, i); if (v) { const P = cutPoly(s.src, i, s.cut, k); G.poly(P, v); mineG.poly(P, v); } }
    }
    const lone = (s: Share) => {
      const q = own.get(s)!.on; let n = 0, side = 0;
      for (let i = 0; i < q.length; i++) if ((q[i] === 1 || q[i] === 2) && G.on[i] === q[i]) { n++; side = q[i]; }
      return n >= 6 ? 3 - side : 0;
    };
    const out = G.share(1), inn = G.share(2);
    const missing = out < inn * 0.4 ? 1 : inn < out * 0.4 ? 2 : 0;
    for (const s of mine) {
      const want = s.src.glass ? 0 : missing || lone(s);
      if (!want && !s.src.glass) continue;
      const flipIt = (i: number) => { const v = facing(s.src, i); return v !== 0 && (s.src.glass || v !== want); };
      if (s.src.glass) {
        const vs = new Set<number>(); for (const t of s.tris) vs.add(facing(s.src, at(s.src, t))); for (const c of s.cut) vs.add(facing(s.src, at(s.src, c.t)));
        if (vs.has(1) && vs.has(2)) continue;
      }
      for (const t of s.tris) if (flipIt(at(s.src, t))) s.backs.push(t);
      for (let k = 0; k < s.cut.length; k += 3) if (flipIt(at(s.src, s.cut[k].t))) s.cutBacks.push(s.cut[k], s.cut[k + 1], s.cut[k + 2]);
    }
  });
}
function cutPoly(S: Source, i: number, cut: Corner[], k: number): Poly {
  const o = i * 9, p = S.p;
  return [0, 1, 2].map((c) => { const w = cut[k + c].w; return [0, 1, 2].map((ax) => p[o + ax] * w[0] + p[o + 3 + ax] * w[1] + p[o + 6 + ax] * w[2]); });
}

export const centreOf = (F: Found) => worldOf(F.f, (F.s0 + F.s1) / 2, (F.y0 + F.y1) / 2, F.a);
