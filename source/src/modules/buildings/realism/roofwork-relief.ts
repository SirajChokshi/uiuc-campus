import { SURF, shade, type MeshBuf } from '../mesh.ts';
import { clip } from '../poly.ts';
import { resolved } from './fvl/scan-tile/courses.ts';
import type { Texels } from '../texels.ts';
import { shingleCourse } from './fvl/savings/shingles.ts';
import { FIN, hash, leanOf } from './roofwork-kit.ts';
import { drawSeams, onGrid } from './fvl/scan-tile/lines.ts';
import type { RoofLog } from './roofwork-site.ts';
import { survey, type Slope } from './roofwork-slope.ts';

export interface Rhythm {
  kind: 'courses' | 'seams' | 'waves';
  w: number; h: number;
  step: number; phase: number; count: number;
  joints: number[][];
  thick: number;
  vary: number;
}

const BINS = 24;
function repeats(sig: Float32Array, lo: number, hi: number) {
  const N = sig.length, mean = sig.reduce((a, b) => a + b, 0) / N;
  const v = Float32Array.from(sig, (x) => x - mean), energy = v.reduce((a, b) => a + b * b, 0) || 1;
  const at = (x: number) => { const i = Math.floor(x), f = x - i; return v[((i % N) + N) % N] * (1 - f) + v[(((i + 1) % N) + N) % N] * f; };
  const corr = (k: number) => { let c = 0; const lag = N / k; for (let i = 0; i < N; i++) c += v[i] * at(i + lag); return c / energy; };
  const all: [number, number][] = [];
  for (let k = Math.max(2, Math.ceil(lo)); k <= Math.min(N / 6, Math.floor(hi)); k++) all.push([k, corr(k) + corr(k / 2) * 0.5]);
  const top = Math.max(0, ...all.map((a) => a[1]));
  if (top < 0.6) return undefined;
  const [k] = [...all].reverse().find((a) => a[1] > top * 0.8)!;
  const tpl = new Float32Array(BINS);
  for (let j = 0; j < k; j++) for (let b = 0; b < BINS; b++) tpl[b] += at(((j + b / BINS) * N) / k);
  return { k, tpl };
}

const KIND: Record<number, [Rhythm['kind'], lo: number, hi: number, thick: number, vary: number, tab: number]> = {
  [SURF.shingle]: ['courses', 0.1, 0.25, 0.008, 0.08, 0.2], [SURF.slate]: ['courses', 0.14, 0.35, 0.012, 0.16, 0.24],
  [SURF.shingle_wood]: ['courses', 0.1, 0.3, 0.014, 0.12, 0.16], [SURF.tile]: ['waves', 0.15, 0.45, 0.04, 0.06, 0],
  [SURF.seam]: ['seams', 0.3, 0.8, 0.03, 0, 0], [SURF.copper]: ['seams', 0.3, 0.8, 0.025, 0, 0],
};

export const ROOFINGS = Object.keys(KIND).map(Number);

export function roofTexels(t: Texels): Texels {
  const sz = t.N * t.N * 4, table = t.table.slice(), list = Object.keys(KIND).map(Number).filter((s) => s * 4 + 3 < table.length);
  const alb = new Uint8Array(sz * list.length), det = new Uint8Array(sz * list.length);
  list.forEach((s, i) => {
    const at = Math.round(table[s * 4 + 2]) * sz;
    alb.set(t.alb.subarray(at, at + sz), i * sz); det.set(t.det.subarray(at, at + sz), i * sz);
    table[s * 4 + 2] = i;
  });
  return { ...t, layers: list.length, alb, det, table };
}

export function rhythmOf(t: Texels, s: number): Rhythm | undefined {
  const K = KIND[s];
  if (!K || s * 4 + 3 >= t.table.length) return undefined;
  const [kind, lo, hi, thick, vary, tab] = K, N = t.N, w = 1 / t.table[s * 4], h = 1 / t.table[s * 4 + 1], base = Math.round(t.table[s * 4 + 2]) * N * N * 4;
  const ix = (x: number, y: number) => base + ((((y % N) + N) % N) * N + (((x % N) + N) % N)) * 4;
  const sig = new Float32Array(N);
  if (kind !== 'courses') {
    for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x++) sig[x] += t.det[ix(x, y)] - 127.5;
    const r = repeats(sig, w / hi, w / lo);
    if (!r) return undefined;
    let best = 0, bv = -Infinity;
    for (let b = 0; b < BINS; b++) { let d = 0; for (let q = 1; q <= 6; q++) d += r.tpl[(b + q) % BINS] - r.tpl[(b - q + BINS) % BINS]; if (d > bv) { bv = d; best = b; } }
    return { kind, w, h, step: w / r.k, phase: ((best / BINS) * w) / r.k, count: r.k, joints: [], thick, vary };
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x += 4) sig[y] += t.det[ix(x, y) + 1] - 127.5;
  const r = repeats(sig, h / hi, h / lo);
  if (!r) return undefined;
  let b0 = 0;
  for (let b = 1; b < BINS; b++) if (r.tpl[b] < r.tpl[b0]) b0 = b;
  const rows = N / r.k, start = (b0 / BINS) * rows, joints: number[][] = [];
  for (let j = 0; j < r.k; j++) {
    const y0 = Math.round(start + j * rows + rows * 0.25), y1 = Math.round(start + j * rows + rows * 0.8), col = new Float32Array(N), edge = new Float32Array(N);
    for (let x = 0; x < N; x++) { let acc = 0; for (let y = y0; y < y1; y++) acc += t.alb[ix(x, y) + 1]; col[x] = acc / Math.max(1, y1 - y0); }
    let tot = 0;
    for (let x = 0; x < N; x++) {
      let nrm = 0;
      for (let y = y0; y < y1; y += 2) nrm += Math.abs(t.det[ix(x, y)] - 127.5);
      edge[x] = Math.abs(col[(x + 2) % N] + col[(x + 3) % N] - col[(x + N - 2) % N] - col[(x + N - 3) % N]) + nrm / Math.max(1, (y1 - y0) / 2) * 0.5;
      tot += edge[x];
    }
    const gap = Math.max(3, Math.round(((tab * 0.7) / w) * N)), most = Math.round(w / tab), order = [...edge.keys()].sort((a, b) => edge[b] - edge[a]), got: number[] = [];
    for (const x of order) {
      if (got.length >= most || edge[x] < (tot / N) * 2) break;
      if (got.every((g) => Math.min(Math.abs(g - x), N - Math.abs(g - x)) >= gap)) got.push(x);
    }
    if (got.length < most / 3) { got.length = 0; const n = Math.round(w / tab); for (let i = 0; i < n; i++) got.push(Math.round(((i + hash(i, j) * 0.5 + (j % 2) * 0.5) / n) * N) % N); }
    joints.push(got.sort((a, b) => a - b).map((x) => (x / N) * w));
  }
  return { kind, w, h, step: h / r.k, phase: (start / N) * h, count: r.k, joints, thick, vary };
}

type UV = [number, number];

class Sheet {
  private m: MeshBuf; private s: Slope;
  constructor(m: MeshBuf, s: Slope) { this.m = m; this.s = s; }
  put(pts: UV[], lift: number[], tone: number[], leanU: number, leanV: number, col: number) {
    const { m, s } = this, { n, t, b, o } = s, n0 = pts.length;
    if (n0 < 3) return;
    let area = 0;
    for (let i = 0; i < n0; i++) { const p = pts[i], q = pts[(i + 1) % n0]; area += p[0] * q[1] - q[0] * p[1]; }
    m.bay = leanOf(leanU, leanV);
    const rev = area < 0;
    const st = m.nv;
    for (let k = 0; k < n0; k++) {
      const i = rev ? n0 - 1 - k : k, u = pts[i][0], v = pts[i][1], d = o + lift[i];
      m.col = shade(col, tone[i]);
      m.v(t[0] * u + b[0] * v + n[0] * d, b[1] * v + n[1] * d, t[2] * u + b[2] * v + n[2] * d, n[0], n[1], n[2], u, v);
    }
    for (let i = 1; i < n0 - 1; i++) m.tri(st, st + i, st + i + 1);
  }
}

export function* relief(m: MeshBuf, log: RoofLog, rhythm: (s: number) => Rhythm | undefined, cx: number, cy: number, cz: number, near0: number, far: number, cap: number): Generator<void> {
  const todo: { s: Slope; r: Rhythm; col: number; surf: number; dist: number; R: number }[] = [];
  for (const { R: plan, surf } of log.slopes) {
    const r = onGrid(surf.s, rhythm(surf.s));
    if (!r) continue;
    const R = r.kind === 'courses' ? near0 : far;
    for (const s of survey(plan).slopes) {
      const [x0, z0, x1, z1] = s.box, px = Math.max(x0, Math.min(x1, cx)), pz = Math.max(z0, Math.min(z1, cz));
      if (cx * s.n[0] + cy * s.n[1] + cz * s.n[2] - s.o < -6) continue;
      const dist = Math.hypot(px - cx, pz - cz, (s.o - s.n[0] * px - s.n[2] * pz) / s.n[1] - cy);
      if (dist < R) todo.push({ s, r, col: surf.c, surf: surf.s, dist, R });
    }
  }
  todo.sort((a, b) => a.dist - b.dist);
  const stop = m.ni;
  let mark = stop;
  for (const { s, r, col, surf, R } of todo) {
    if ((m.ni - stop) / 3 > cap) return;
    const cu = cx * s.t[0] + cz * s.t[2], cv = cx * s.b[0] + cy * s.b[1] + cz * s.b[2], cd = Math.abs(cx * s.n[0] + cy * s.n[1] + cz * s.n[2] - s.o);
    if (cd >= R) continue;
    const rad = Math.sqrt(R * R - cd * cd);
    let region: UV[] = s.uv;
    for (let k = 0; k < 8; k++) { const a = Math.cos(k * 0.7854), b = Math.sin(k * 0.7854); region = clip(region, (v: UV) => rad - ((v[0] - cu) * a + (v[1] - cv) * b)); }
    if (region.length < 3) continue;
    m.paint({ c: col, s: surf }, FIN.courses);
    const sh = new Sheet(m, s);
    const fade = (u: number, v: number) => Math.max(0, Math.min(1, (1 - Math.hypot(u - cu, v - cv) / rad) / 0.35));
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [u, v] of region) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    if (r.kind === 'courses') {
      const sharp = resolved(s, r.step, cx, cy, cz);
      for (let j = Math.floor((v0 - r.phase) / r.step); j <= Math.floor((v1 - r.phase) / r.step); j++) {
        shingleCourse(m, s, r, col, region, j, cu, cv, rad, sharp);
        if (m.ni - mark > 9000) { mark = m.ni; yield; }
      }
    } else {
      for (let i = Math.floor((u0 - r.phase) / r.step); i <= Math.ceil((u1 - r.phase) / r.step); i++) {
        const c = r.phase + i * r.step, f = fade(c, Math.max(v0, Math.min(v1, cv))), T = r.thick * f;
        if (f <= 0 || surf === SURF.seam) continue;
        const prof: number[][] = r.kind === 'seams'
          ? [[-0.022, 0.002, -1.2, 0.85], [-0.008, T, -0.5, 1.05], [0.008, T, 0.5, 1.05], [0.022, 0.002, 1.2, 0.85]]
          : [0, 1, 2, 3, 4].map((k) => { const th = (k / 4 - 0.5) * Math.PI; return [(k / 4 - 0.5) * r.step, 0.003 + T * Math.cos(th), Math.sin(th) * 0.35, 0.9 + 0.12 * Math.cos(th)]; });
        const tone = r.vary ? shade(col, 1 + (hash(i, 7) - 0.5) * r.vary * 2) : col;
        for (let k = 0; k < prof.length - 1; k++) {
          const [oa, la, ka, ta] = prof[k], [ob, lb, kb, tb] = prof[k + 1], A = c + oa, B = c + ob;
          if (B < u0 || A > u1) continue;
          const p = clip(clip(region, (q: UV) => q[0] - A), (q: UV) => B - q[0]);
          const at = (q: UV) => (q[0] - A) / (B - A);
          sh.put(p, p.map((q) => la + (lb - la) * at(q)), p.map((q) => ta + (tb - ta) * at(q)), (ka + kb) / 2, 0, tone);
        }
        if (m.ni - mark > 12000) { mark = m.ni; yield; }
      }
      if (surf === SURF.seam) yield* drawSeams(sh, s, r, region, cx, cy, cz, fade, col);
    }
    if (m.ni - mark > 12000) { mark = m.ni; yield; }
  }
}
