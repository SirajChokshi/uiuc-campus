
export type Kind = 'brick' | 'pale' | 'painted' | 'stone' | 'rough' | 'block';
export interface Course { y: number; h: number; cuts: number[] }
export interface Joints { courses: Course[];   joint: number;   spread: number }

interface Shape { low: number; high: number; short: number; long: number; joint: number;   edge: number }
const SHAPE: Record<Kind, Shape> = {
  brick: { low: 0.045, high: 0.13, short: 0.07, long: 0.45, joint: 0.005, edge: 0.4 },
  pale: { low: 0.045, high: 0.13, short: 0.07, long: 0.45, joint: 0.005, edge: 0.4 },
  painted: { low: 0.045, high: 0.13, short: 0.07, long: 0.45, joint: 0.005, edge: 0.4 },
  stone: { low: 0.15, high: 1.0, short: 0.25, long: 2.2, joint: 0.006, edge: 0.35 },
  rough: { low: 0.1, high: 0.8, short: 0.15, long: 1.8, joint: 0.01, edge: 0.4 },
  block: { low: 0.15, high: 0.45, short: 0.15, long: 0.9, joint: 0.006, edge: 0.4 },
};

const DEC = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2 * 2.5);

function stats(f: ArrayLike<number>) {
  let s = 0, q = 0;
  for (let i = 0; i < f.length; i++) { s += f[i]; q += f[i] * f[i]; }
  const m = s / f.length;
  return { m, sd: Math.sqrt(Math.max(0, q / f.length - m * m)) };
}
function mean1(f: Float32Array, r: number) {
  const n = f.length, o = new Float32Array(n), w = (i: number) => f[((i % n) + n) % n];
  let s = 0;
  for (let i = -r; i <= r; i++) s += w(i);
  for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += w(i + r + 1) - w(i - r); }
  return o;
}
function high1(f: Float32Array, fine: number, wide: number) {
  const a = fine ? mean1(f, fine) : f, b = mean1(f, wide), o = new Float32Array(f.length);
  for (let i = 0; i < f.length; i++) o[i] = a[i] - b[i];
  return o;
}
function unit(f: Float32Array) {
  const { m, sd } = stats(f);
  if (sd > 1e-6) for (let i = 0; i < f.length; i++) f[i] = (f[i] - m) / sd;
  else f.fill(0);
  return f;
}
function peaks(f: Float32Array, least: number, gap: number) {
  const n = f.length, c: number[] = [];
  for (let i = 0; i < n; i++) if (f[i] > least && f[i] >= f[(i + n - 1) % n] && f[i] > f[(i + 1) % n]) c.push(i);
  c.sort((a, b) => f[b] - f[a]);
  const out: number[] = [];
  for (const i of c) if (out.every((j) => { const d = Math.abs(i - j); return Math.min(d, n - d) >= gap; })) out.push(i);
  return out.sort((a, b) => a - b);
}
function grooves(L: Float32Array, R: Float32Array, nx: Float32Array, n: number, d: number, across: boolean) {
  const out = new Float32Array(n * n), col = new Float32Array(n * n), rel = new Float32Array(n * n), m = n - 1;
  const off = (k: number) => (across ? k & m : (k & m) * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, p = across ? x : y, base = across ? y * n : x;
    const a = base + off(p - d), b = base + off(p + d);
    rel[i] = (R[a] + R[b]) * 0.5 - R[i] + (nx[base + off(p - Math.max(1, d >> 1))] - nx[base + off(p + Math.max(1, d >> 1))]);
    const l = L[i], la = L[a], lb = L[b];
    col[i] = l < la && l < lb ? l - Math.min(la, lb) : l > la && l > lb ? l - Math.max(la, lb) : 0;
  }
  let c = 0;
  for (let i = 0; i < n * n; i += 3) c += col[i] * rel[i];
  const sign = c < 0 ? -1 : 1, rs = stats(rel).sd, cs = stats(col).sd;
  const kr = rs > 1e-4 ? 1 / rs : 0, kc = cs > 1e-4 ? (sign * (kr ? 0.6 : 1)) / cs : 0;
  for (let i = 0; i < n * n; i++) out[i] = Math.max(-4, Math.min(6, rel[i] * kr + col[i] * kc));
  return out;
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

function jointsIn(f: Float32Array, gap: number, share: number) {
  const cand = peaks(f, 0, gap), vals = cand.map((c) => f[c]);
  const top = median([...vals].sort((a, b) => b - a).slice(0, Math.max(2, Math.ceil(vals.length / 2))));
  const noise = 1.48 * median(Array.from(f, Math.abs));
  const least = Math.max(top * share, noise * 3.5);
  return cand.filter((c) => f[c] > least);
}

function comb(f: Float32Array, lo: number, hi: number, cost: number) {
  const n = f.length, m = n - 1;
  let best = { c: 0, ph: 0, s: 0, v: 0 };
  for (let c = Math.max(2, lo); c <= hi; c++) {
    const step = n / c, teeth = Int32Array.from({ length: c }, (_, k) => Math.round(k * step));
    let top = -Infinity, ph = 0;
    for (let p = 0; p < step; p++) {
      let s = 0;
      for (let k = 0; k < c; k++) s += f[(p + teeth[k]) & m];
      if (s > top) { top = s; ph = p; }
    }
    const v = top - cost * c;
    if (v > best.v) best = { c, ph, s: top / c, v };
  }
  return best;
}

function clarity(f: Float32Array, at: number[], r: number) {
  const n = f.length, on = new Uint8Array(n);
  for (const a of at) for (let d = -r; d <= r; d++) on[(a + d + n) % n] = 1;
  let s = 0, q = 0, k = 0;
  for (let i = 0; i < n; i++) if (!on[i]) { s += f[i]; q += f[i] * f[i]; k++; }
  if (k < n / 8) return 0;
  const mu = s / k, sd = Math.sqrt(Math.max(1e-9, q / k - mu * mu));
  return (at.reduce((t, a) => t + f[a] - mu, 0) / at.length) / sd;
}

export function findJoints(alb: Uint8Array, det: Uint8Array, n: number, tile: readonly [number, number], kind: Kind, height?: ArrayLike<number> | null): Joints | undefined {
  if (n < 128 || n & (n - 1)) return undefined;
  const S = SHAPE[kind], N = n * n, px = n / tile[0], py = n / tile[1], m = n - 1;
  const L = new Float32Array(N), R = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N);
  const spreadOf = (b: ArrayLike<number>) => { let s = 0, q = 0, k = 0; for (let i = 3; i < N * 4; i += 28, k++) { const v = b[i] / 255; s += v; q += v * v; } return Math.sqrt(Math.max(0, q / k - (s / k) ** 2)); };
  const hsd = height && height.length === N * 4 ? spreadOf(height) : 0, asd = spreadOf(alb);
  const kh = hsd > 0.02 ? 0.1 / hsd : 0, ka = asd > 0.01 ? (kh ? 0.05 : 0.1) / asd : 0;
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    L[i] = 0.2126 * DEC[alb[j]] + 0.7152 * DEC[alb[j + 1]] + 0.0722 * DEC[alb[j + 2]];
    R[i] = (kh ? (height![j + 3] / 255) * kh : 0) + (alb[j + 3] / 255) * ka;
    nx[i] = (det[j] - 127.5) / 127.5; ny[i] = (det[j + 1] - 127.5) / 127.5;
  }
  const reach = (p: number) => Math.max(2, Math.min(n >> 5, Math.round(S.joint * 3 * p)));
  const Gy = grooves(L, R, ny, n, reach(py), false);

  const prof = new Float32Array(n);
  for (let y = 0; y < n; y++) { let s = 0; for (let x = 0; x < n; x++) s += Gy[y * n + x]; prof[y] = s / n; }
  const lo = Math.max(2, Math.ceil(tile[1] / S.high)), hi = Math.min(n >> 3, Math.floor(tile[1] / S.low));
  const f = unit(high1(prof, 1, Math.max(4, Math.min(n >> 2, Math.round(S.low * py)))));
  const even = comb(f, lo, hi, 1);
  const brickish = kind === 'brick' || kind === 'pale' || kind === 'painted';
  let beds: number[] = [];
  if (even.c) {
    const step = n / even.c, r = Math.max(1, Math.round(step * 0.1));
    beds = Array.from({ length: even.c }, (_, k) => {
      const x0 = Math.round(even.ph + k * step);
      let b = x0;
      for (let d = -r; d <= r; d++) if (f[(x0 + d) & m] > f[b & m]) b = x0 + d;
      return b & m;
    }).sort((a, b) => a - b);
  }
  const regular = beds.length > 0 && beds.filter((b) => f[b] > even.s * 0.4).length >= beds.length * 0.85 && clarity(f, beds, reach(py)) > 3;
  if (!regular) {
    if (brickish || kind === 'block') return undefined;
    const g = unit(high1(prof, 1, Math.max(4, Math.min(n >> 2, Math.round(S.low * 1.5 * py)))));
    beds = jointsIn(g, Math.max(6, S.low * py), 0.35);
    if (beds.length < 2 || clarity(g, beds, reach(py)) < 4) return undefined;
  }
  const spans = beds.map((b, i) => (i + 1 < beds.length ? beds[i + 1] : beds[0] + n) - b);
  if (spans.some((s) => s / py > S.high * 1.4)) return undefined;

  const Gx = grooves(L, R, nx, n, reach(px), true);
  const gap = Math.max(4, Math.round(S.short * px)), fine = Math.max(1, Math.round(S.joint * 0.6 * px)), wide = Math.max(4, Math.min(n >> 2, Math.round(S.short * 0.8 * px)));
  const sigs = beds.map((b, i) => {
    const h = spans[i], half = (from: number, to: number) => {
      const s = new Float32Array(n);
      let rows = 0;
      for (let y = Math.ceil(b + h * from); y <= Math.max(b + h * to, Math.ceil(b + h * from)); y++, rows++) for (let x = 0, o = (y & m) * n; x < n; x++) s[x] += Gx[o + x];
      for (let x = 0; x < n; x++) s[x] /= rows;
      return high1(s, fine, wide);
    };
    const A = half(0.2, 0.5), B = half(0.5, 0.8), o = new Float32Array(n);
    for (let x = 0; x < n; x++) o[x] = (A[x] + B[x]) * 0.25 + Math.min(A[x], B[x]) * 0.5;
    return o;
  });
  const tops = sigs.flatMap((g) => peaks(g, 0, gap).map((c) => g[c])).sort((a, b) => b - a);
  const typical = median(tops.slice(0, Math.max(beds.length * 2, Math.ceil(tops.length * 0.3))));
  if (!(typical > 0)) return undefined;
  const noise = 1.48 * median(sigs.flatMap((g) => Array.from(g.filter((_, i) => i % 3 === 0), Math.abs)));
  const least = Math.max(typical * S.edge, noise * 3);

  const found = sigs.map((g) => peaks(g, least, gap)), spanOf = (c: number[], j: number) => (j + 1 < c.length ? c[j + 1] : c[0] + n) - c[j];
  const lens = found.flatMap((c) => c.map((_, j) => spanOf(c, j))), usual = median(lens);
  const same = kind !== 'rough' && lens.filter((l) => Math.abs(l / usual - 1) < 0.15).length > lens.length * 0.6;
  const courses: Course[] = [];
  let guessed = 0, total = 0;
  beds.forEach((b, i) => {
    const g = sigs[i], cuts = found[i], all: number[] = [];
    total += cuts.length;
    if (!cuts.length) { guessed += 2; total += 2; cuts.push(0); }
    cuts.forEach((c, j) => {
      all.push(c);
      const span = spanOf(cuts, j), parts = Math.max(Math.ceil(span / (S.long * px)), same && span > usual * 1.7 ? Math.round(span / usual) : 1);
      for (let p = 1; p < parts; p++) {
        const x0 = Math.round(c + (span * p) / parts), r = Math.round((span / parts) * (same ? 0.12 : 0.3));
        let best = x0;
        for (let d = -r; d <= r; d++) if (g[(x0 + d) & m] > g[best & m]) best = x0 + d;
        all.push(best & m); total++;
        if (g[best & m] < least * 0.6) guessed += same ? 0.5 : 1;
      }
    });
    courses.push({ y: (b + 0.5) / n, h: spans[i] / n, cuts: all.sort((p, s) => p - s).map((c) => (c + 0.5) / n) });
  });
  if (guessed > total * 0.3) return undefined;

  let s1 = 0, s2 = 0, w = 0;
  for (const c of courses) c.cuts.forEach((a, j) => {
    const len = (j + 1 < c.cuts.length ? c.cuts[j + 1] : c.cuts[0] + 1) - a;
    let t = 0;
    for (let u = 0; u < 6; u++) for (let v = 0; v < 3; v++) t += L[(Math.floor((c.y + c.h * (0.3 + v * 0.2)) * n) & m) * n + (Math.floor((a + len * (0.2 + u * 0.12)) * n) & m)];
    t /= 18;
    const area = len * c.h;
    s1 += t * area; s2 += t * t * area; w += area;
  });
  const mu = s1 / w;
  return { courses, joint: S.joint, spread: Math.sqrt(Math.max(0, s2 / w - mu * mu)) / (mu || 1) };
}
