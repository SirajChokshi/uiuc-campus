import type { Baked } from './gen.ts';
import { cellSums, lineMeans, seamRows } from './hillclimb/sweep-ground-seams.ts';

export type LayoutKind = 'grid' | 'courses';
export interface Axis { count: number;   phase: number }
export type Layout = { cols: Axis; rows: Axis;   turn: boolean } | { joints: number[] };

function liner(b: Baked, alongY: boolean) {
  const n = b.size, mask = n - 1, on = Math.sqrt(b.orm.length / 4), r = n / on, gap = Math.max(2, n >> 7);
  const A = b.albedo, O = b.orm, ch = alongY ? 1 : 0;
  const at = (i: number, j: number) => (alongY ? (i & mask) * n + j : j * n + (i & mask)) * 4;
  const lum = (p: number) => A[p] + A[p + 1] * 2 + A[p + 2];
  return (i: number, j: number) => {
    i &= mask; j &= mask;
    const p = at(i, j), v = lum(p), a = lum(at(i - gap, j)), c = lum(at(i + gap, j));
    const o = (alongY ? ((i / r) | 0) * on + ((j / r) | 0) : ((j / r) | 0) * on + ((i / r) | 0)) * 4;
    const d = v < a && v < c ? v - Math.min(a, c) : v > a && v > c ? v - Math.max(a, c) : 0;
    return d - (255 - O[o]) - O[o + 2] * 0.5 - Math.abs(b.normal[p + ch] - 128) * 2;
  };
}

function profile(b: Baked, alongY: boolean): Float32Array {
  const n = b.size, out = lineMeans(b.albedo, b.normal, b.orm, n, alongY);
  let mean = 0, q = 0;
  for (let i = 0; i < n; i++) mean += out[i] / n;
  for (let i = 0; i < n; i++) { out[i] -= mean; q += out[i] * out[i]; }
  const d = Math.sqrt(q / n) || 1;
  for (let i = 0; i < n; i++) out[i] /= d;
  return out;
}

function near(f: Float32Array, x: number, sg: number) {
  let best = -Infinity; const c = Math.round(x) + f.length;
  for (let d = -1; d <= 1; d++) best = Math.max(best, sg * f[(c + d) & (f.length - 1)]);
  return best;
}

function findAxis(f: Float32Array): Axis | undefined {
  const n = f.length;
  let top: Axis | undefined, score = 0;
  for (let c = 1; c <= Math.min(16, n >> 4); c++) {
    const step = n / c;
    for (const sg of [-1, 1]) {
      let best = 0, at = 0;
      for (let ph = 0; ph < step; ph++) {
        let s = 0; for (let k = 0; k < c; k++) s += sg * f[Math.round(ph + k * step) & (n - 1)];
        if (s > best) { best = s; at = ph; }
      }
      best /= c;
      if (best < (c === 1 ? 6 : 2.5)) continue;
      let hit = 0;
      for (let k = 0; k < c; k++) if (near(f, at + k * step, sg) > 1.5) hit++;
      if (hit < c) continue;
      const v = best * (1 + 0.2 * Math.log2(c));
      if (v > score) { score = v; top = { count: c, phase: ((at + 0.5) % step) / n }; }
    }
  }
  return top;
}

function unbroken(b: Baked, alongY: boolean, ax: Axis, other: Axis) {
  const n = b.size, resp = liner(b, alongY), w = n / ax.count, h = n / other.count, cells: number[] = [];
  const run = (i: number, j0: number) => { let s = 0, c = 0; for (let j = j0 + h * 0.15; j < j0 + h * 0.85; j += 2, c++) s += resp(i, j | 0); return s / c; };
  let total = 0;
  for (let k = 0; k < other.count; k++) for (let c = 0; c < ax.count; c++) {
    const i = Math.floor(ax.phase * n + c * w), j0 = other.phase * n + k * h, ref = (run(i + ((w / 3) | 0), j0) + run(i + ((w * 2 / 3) | 0), j0)) / 2;
    let v = 0;
    for (let d = -1; d <= 1; d++) { const e = run(i + d, j0) - ref; if (Math.abs(e) > Math.abs(v)) v = e; }
    cells.push(v); total += v;
  }
  const sg = Math.sign(total), sorted = cells.map((v) => v * sg).sort((x, y) => x - y), mid = sorted[sorted.length >> 1];
  return mid > 45 && sorted.filter((v) => v > mid * 0.25).length >= sorted.length * 0.9;
}

function alike(b: Baked, cols: Axis, rows: Axis) {
  const n = b.size, C = new Float64Array(cols.count * rows.count * 3), cnt = new Float64Array(C.length / 3);
  const cell = (x: number, a: Axis) => Math.min(a.count - 1, Math.floor(((x / n - a.phase + 1) % 1) * a.count));
  cellSums(b.albedo, n, cols.count, (x) => cell(x, cols), (y) => cell(y, rows), C, cnt);
  const all = [0, 0, 0], cells = [...cnt].map((m, i) => [0, 1, 2].map((k) => { const v = C[i * 3 + k] / m + 1e-3; all[k] += v; return v; }));
  const sum = (c: number[]) => c[0] + c[1] + c[2], sizes = cells.map(sum);
  return Math.max(...sizes) < 2 * Math.min(...sizes) && cells.every((c) => c.reduce((d, v, k) => d + Math.abs(v / sum(c) - all[k] / sum(all)), 0) < 0.2);
}

function seams(b: Baked): Float32Array {
  const n = b.size, g = Math.max(1, Math.round(n / 128)), run = Math.max(4, n >> 6);
  const raw = seamRows(b.albedo, b.normal, n, g, run);
  const out = new Float32Array(n), w = n >> 4, win: number[] = [];
  let med = 0;
  for (let y = 0; y < n; y++) {
    if (y % (n >> 5) === 0) { win.length = 0; for (let j = -w; j <= w; j++) win.push(raw[(y + j) & (n - 1)]); win.sort((a, c) => a - c); med = win[w]; }
    out[y] = raw[y] / (med + 1e-3);
  }
  return out;
}

function findJoints(f: Float32Array, want = 8): number[] | undefined {
  const n = f.length, out: number[] = [];
  let count = 0;
  for (let i = 0; i < n; i++) if (f[i] > 2.2 && f[i] > f[(i + n - 1) & (n - 1)] && f[i] >= f[(i + 1) & (n - 1)]) count++;
  if (count < want) return undefined;
  for (let k = 0; k < want; k++) {
    let best = 2.2, at = -1;
    for (let i = Math.ceil(((k + 0.1) * n) / want); i < ((k + 0.9) * n) / want; i++) if (f[i] > best) { best = f[i]; at = i; }
    if (at >= 0) out.push((at + 0.5) / n);
  }
  return out.length >= want - 2 ? out : undefined;
}

export function findLayout(b: Baked, kind: LayoutKind): Layout | undefined {
  if ((b.size & (b.size - 1)) || b.size < 128) return undefined;
  if (kind === 'courses') { const joints = findJoints(seams(b)); return joints && { joints }; }
  const rows = findAxis(profile(b, true)), cols = rows && findAxis(profile(b, false));
  return rows && cols && unbroken(b, true, rows, cols) && unbroken(b, false, cols, rows) && alike(b, cols, rows) ? { cols, rows, turn: cols.count === rows.count && cols.count <= 2 } : undefined;
}
