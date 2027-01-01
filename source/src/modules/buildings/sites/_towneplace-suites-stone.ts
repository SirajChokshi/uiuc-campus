import { B, L, R, T } from '../realism/facades-mesh.ts';
import { hash, type Brush, type P2 } from '../realism/mf-parts.ts';
import { mixc, shade, type P3, type Surf } from './_api.ts';

export function cast(stone: Surf, a: number, b: number): Surf {
  const k = 0.965 + hash(a, b) * 0.07, warm = hash(b + 7.1, a + 3.3);
  return { s: stone.s, c: shade(mixc(stone.c, warm > 0.5 ? 0xb8a488 : 0xa9a8a4, Math.abs(warm - 0.5) * 0.4), k) };
}

const seedOf = (g: Brush) => g.e.a[0] * 0.37 + g.e.a[1] * 0.61;

export function grid(g: Brush, n: number, m: number, at: (i: number, j: number) => [P3, number], flip = false, tilt?: (i: number, j: number) => P3) {
  const W = n + 1, P = new Float64Array(W * (m + 1) * 4), i0 = g.m.nv, id = (i: number, j: number) => j * W + i, k = flip ? -1 : 1;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const [p, ao] = at(i, j), q = id(i, j) * 4; P[q] = p[0]; P[q + 1] = p[1]; P[q + 2] = p[2]; P[q + 3] = ao; }
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = id(i ? i - 1 : 0, j) * 4, b = id(i < n ? i + 1 : n, j) * 4, c = id(i, j ? j - 1 : 0) * 4, d = id(i, j < m ? j + 1 : m) * 4, q = id(i, j) * 4;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
    let x = (uy * vz - uz * vy) * k, y = (uz * vx - ux * vz) * k, z = (ux * vy - uy * vx) * k;
    let l = Math.sqrt(x * x + y * y + z * z) || 1;
    x /= l; y /= l; z /= l;
    if (tilt) { const t = tilt(i, j); x += t[0]; y += t[1]; z += t[2]; l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; }
    g.v(P[q], P[q + 1], P[q + 2], x, y, z, P[q + 3]);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const a = i0 + id(i, j), b = a + 1, c = b + n + 1, e = a + n + 1;
    if (flip) g.m.q(a, e, c, b); else g.m.q(a, b, c, e);
  }
}

function weathered(g: Brush, s0: number, s1: number, y0: number, y1: number, o: number, lo = 1, hi = 0.92, wear = 0.3) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  if (!g.close || wear <= 0) { g.front(s0, s1, y0, y1, o, lo, hi - wear * 0.3); return; }
  const n = Math.max(2, Math.min(4, Math.round((s1 - s0) / 0.4))), seed = seedOf(g) + s0 * 3.1 + y0 * 1.7;
  const amount = wear * (0.4 + hash(seed, 9.1) * 1.2);
  grid(g, n, 2, (i, j) => {
    const streak = hash(seed, i) ** 2 * amount, f = j === 2 ? 1 : j ? 0.55 : 0;
    return [[s0 + ((s1 - s0) * i) / n, y0 + (y1 - y0) * f, o], lo + (hi - lo) * f - streak * (j === 2 ? 1 : j ? 0.4 : 0)];
  });
}

export function blocks(g: Brush, stone: Surf, s0: number, s1: number, y0: number, y1: number, o: number, n: number, rows = 1, lo = 0.92, hi = 1, wear = 0) {
  if (!g.close) { g.use(stone).front(s0, s1, y0, y1, o, lo, hi - wear * 0.3); return; }
  const seed = seedOf(g), w = (s1 - s0) / n, h = (y1 - y0) / rows, e = 0.007;
  const at = (y: number) => lo + ((hi - lo) * (y - y0)) / (y1 - y0);
  g.use(stone, 0.72).front(s0, s1, y0, y1, o - 0.008, 0.8);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const a = s0 + i * w + (i ? e : 0), z = s0 + (i + 1) * w - (i < n - 1 ? e : 0);
    const b = y0 + j * h + (j ? e : 0), t = y0 + (j + 1) * h - (j < rows - 1 ? e : 0);
    g.use(cast(stone, a + seed, b));
    weathered(g, a, z, b, t, o, at(b), at(t), wear);
  }
}

export function fitted(g: Brush, stone: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
  const seed = seedOf(g), w = (s1 - s0) / 3, e = 0.009, split = y1 - 0.2;
  g.use(stone).ring(s0, s1, y0, y1, o, 0, 0, false, 0.95, 0.72);
  g.use({ s: stone.s, c: shade(shade(stone.c, 0.8), 0.78) }).front(s0, s1, split, split + 0.02, o - 0.008, 0.8);
  for (const [b, t, lo] of [[y0, split, 0.9], [split + 0.02, y1, 1]]) {
    if (!g.hi) { g.use(stone).front(s0, s1, b, t, o, lo, 1); continue; }
    g.use(stone, 0.62).front(s0, s1, b, t, o - 0.008, 0.8);
    for (let i = 0; i < 3; i++) {
      const a = s0 + i * w + (i ? e : 0), z = s0 + (i + 1) * w - (i < 2 ? e : 0);
      const k = 0.93 + hash(a + seed, b) * 0.1, warm = hash(b + 7.1, a + seed + 3.3);
      g.use({ s: stone.s, c: shade(mixc(stone.c, warm > 0.5 ? 0xc9b08c : 0xb8b8b6, Math.abs(warm - 0.5) * 0.5), k) }).front(a, z, b, t, o, lo, 1);
    }
  }
}

export function continued(g: Brush, stone: Surf, s0: number, s1: number, j0: number, j1: number, y0: number, y1: number, course: number, o: number) {
  g.use(stone);
  if (!g.hi) { g.front(s0, s1, y0, y1, o); return; }
  const e = 0.009, X = [s0, j0, j1, s1], Y = [y0, course, y1];
  g.use(stone, 0.8).front(s0, s1, y0, y1, o - 0.012);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    g.use(stone, 0.99 + hash(s0 + i, j) * 0.02);
    g.front(X[i] + (i ? e : 0), X[i + 1] - (i < 2 ? e : 0), Y[j] + e, Y[j + 1] - (j ? 0 : e), o);
  }
}

function fielded(g: Brush, tone: Surf, a: number, z: number, b: number, t: number, o: number, m: [number, number, number, number], rise: number, wear = 0.25) {
  const [l, r, d, u] = m, i = Math.max(0.03, rise * 2.2), f = o + rise;
  const p = a + l, q = z - r, lo = b + d, hi = t - u;
  const P = l ? p + i : p, Q = r ? q - i : q, Lo = d ? lo + i : lo, Hi = u ? hi - i : hi;
  g.use(tone, 0.985);
  if (!g.close) {
    g.front(a, z, b, t, o, 0.95);
    g.use(tone, 1.01).front(p, q, lo, hi, o + 0.008, 1, 0.95 - wear * 0.3);
    return;
  }
  g.front(a, p, b, t, o, 0.95); g.front(q, z, b, t, o, 0.95);
  g.front(p, q, b, lo, o, 0.93); g.front(p, q, hi, t, o, 0.95);
  g.use(tone);
  if (l) g.quad([p, lo, o, p, hi, o, P, Hi, f, P, Lo, f], -1, 0, 1, 0.95, 1);
  if (r) g.quad([q, hi, o, q, lo, o, Q, Lo, f, Q, Hi, f], 1, 0, 1, 0.95, 1);
  if (d) g.quad([q, lo, o, p, lo, o, P, Lo, f, Q, Lo, f], 0, -1, 1, 0.88, 0.95);
  if (u) g.quad([p, hi, o, q, hi, o, Q, Hi, f, P, Hi, f], 0, 1, 1, 1, 1);
  g.use(tone, 1.01);
  weathered(g, P, Q, Lo, Hi, f, 1, 0.95, wear);
}

export function panel(g: Brush, stone: Surf, s0: number, s1: number, y0: number, y1: number, o: number, m: number, v: number, n = 1, rise = 0.022, wear = 0.22) {
  if (!g.close) n = 1;
  const w = (s1 - s0) / n, e = 0.007;
  if (n > 1) g.use(stone, 0.72).front(s0, s1, y0, y1, o - 0.008, 0.8);
  for (let k = 0; k < n; k++) {
    const first = !k, last = k === n - 1, a = s0 + k * w + (first ? 0 : e), z = s0 + (k + 1) * w - (last ? 0 : e);
    fielded(g, n > 1 ? cast(stone, a + seedOf(g), y0) : stone, a, z, y0, y1, o, [first ? m : 0, last ? m : 0, v, v], rise, wear);
  }
}

export function spandrel(g: Brush, stone: Surf, a: number, z: number, y0: number, y1: number, o: number, back: number, fine: boolean) {
  const tone = cast(stone, a + seedOf(g), y0);
  g.use(tone).ring(a, z, y0, y1, o, 0, back, false, 1, 0.75, B);
  if (y1 - y0 < 0.8 || !g.hi) { g.front(a, z, y0, y1, o, 0.94, 1); return; }
  const j = y0 + Math.min(0.26, (y1 - y0) * 0.19), e = 0.01;
  g.use(tone, 0.98).front(a, z, y0, j - e, o, 0.92, 0.97);
  g.use(tone, 0.78).front(a, z, j - e, j + e, o, 0.9);
  g.use(tone);
  if (!fine) { g.front(a, z, j + e, y1, o, 0.96, 1); return; }
  panel(g, tone, a, z, j + e, y1, o, z - a < 1.2 ? 0.11 : 0.15, 0.14, 1, 0.022, 0.12 + hash(y0, a) * 0.3);
}

export function pilaster(g: Brush, stone: Surf, s: number, hw: number, y0: number, y1: number, rows: number, d: number) {
  const a = s - hw, z = s + hw, cap = y1 - 0.3, n = g.close ? rows * 2 : rows, h = (cap - y0) / n, e = g.close ? 0.007 : 0;
  g.use(stone);
  if (!g.hi) { g.block(a, z, y0, y1, 0, d, 0, 1, L | R | T); return; }
  g.ring(a, z, y0, y1, d, 0, 0, false, 0.95, 0.75, L | R | T);
  if (g.close) g.use(stone, 0.72).front(a, z, y0, y1, d - 0.008, 0.8);
  for (let r = 0; r < n; r++) {
    const lo = y0 + r * h + (r ? e : 0), hi = y0 + (r + 1) * h - e;
    fielded(g, cast(stone, s, lo), a, z, lo, hi, d, [0.14, 0.14, r ? 0 : 0.12, r < n - 1 ? 0 : 0.12], 0.012, 0.18);
  }
  g.use(cast(stone, s, cap));
  weathered(g, a, z, cap + e, y1, d, 0.96, 0.95, 0.2);
}

export function lintel(g: Brush, stone: Surf, a: number, z: number, y: number) {
  g.use(cast(stone, a + seedOf(g), y));
  if (!g.hi) { g.front(a, z, y, y + 0.26, 0.06); return; }
  if (!g.close) { g.block(a, z, y, y + 0.25, 0, 0.075, 0, 1, B); return; }
  const sec: P2[] = [[0, y], [0.06, y], [0.075, y + 0.015], [0.075, y + 0.25]];
  g.run(a, z, sec);
}

export function boss(g: Brush, stone: Surf, s: number, y: number, r: number, h: number) {
  const d = 0.035, tip: P3 = [s, y, d + 0.025];
  g.use(cast(stone, s, y)).ring(s - r, s + r, y - h, y + h, d, 0, 0, false, 0.95, 0.75);
  const c: P3[] = [[s - r, y - h, d], [s + r, y - h, d], [s + r, y + h, d], [s - r, y + h, d]];
  for (let i = 0; i < 4; i++) g.face([c[i], c[(i + 1) % 4], tip], [0, 0, 1], i ? 1 : 0.92);
}
