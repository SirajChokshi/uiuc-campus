
import type { MaterialKey } from './api.ts';
import { blur, summarize, toLinear, type Baked } from './gen.ts';
import { applyGain, scaleRelief } from './slim/lend-mat-cond.ts';

export interface Tune {
  bands: [number, number, number, number];
  range: [number, number];
  bump: number;
  even?: boolean;
}

const t = (grain: number, unit: number, cluster: number, broad: number, lo: number, hi: number, bump = 1, even = false): Tune =>
  ({ bands: [grain, unit, cluster, broad], range: [lo, hi], bump, even });
const ANY = 9;

const GROUND = t(0.3, 0.1, 0.03, 0.01, 0.35, 2.1);
const STONES = t(0.24, 0.06, 0.025, 0.01, 0.5, 1.8);
const BRICK = t(0.3, 0.11, 0.035, 0.012, 0.42, 2.1, 0.85);
const ASHLAR = t(0.12, 0.04, 0.025, 0.015, 0.55, 1.5);
const BLOCK = t(0.13, 0.045, 0.025, 0.012, 0.55, 1.5);
const POURED = t(0.055, 0.02, 0.012, 0.006, 0.65, 1.25);
const SHINGLE = t(0.17, 0.075, 0.045, 0.015, 0.5, 1.6);
const SEAMS = t(0.1, 0.055, 0.025, 0.01, 0.55, 1.4, 0.85);
const PANEL = t(ANY, ANY, 0.025, 0.01, 0.3, 1.4);
const LINED = t(ANY, ANY, 0.015, 0.006, 0.6, 1.25, 0.8);
const FLECKED = t(ANY, ANY, 0.03, 0.015, 0.3, 8);
const SMOOTH = t(0.02, 0.004, 0.002, 0.001, 0.9, 1.1, 0.6, true);

const CORE: Partial<Record<MaterialKey, Tune>> = {
  asphalt: t(0.12, 0.03, 0.018, 0.008, 0.6, 1.5),
  concrete: t(0.045, 0.014, 0.008, 0.004, 0.8, 1.2, 0.6, true),
  sidewalk: t(0.12, 0.035, 0.015, 0.008, 0.55, 1.4, 0.85),
  pavers: t(0.12, 0.085, 0.045, 0.02, 0.6, 1.55),
  gravel: { ...STONES, bump: 0.9 }, dirt: GROUND, grass: GROUND, sand: t(0.13, 0.035, 0.018, 0.01, 0.6, 1.5, 0.8),
  mulch: t(0.4, 0.11, 0.04, 0.015, 0.35, 2.4),
  snow: t(0.02, 0.01, 0.006, 0.004, 0.92, 1.08, 0.6, true),
  brick_red: BRICK, brick_brown: BRICK, brick_tan: t(0.07, 0.05, 0.025, 0.01, 0.65, 1.4, 0.85),
  limestone: ASHLAR, terracotta: ASHLAR, granite: t(0.18, 0.045, 0.025, 0.012, 0.5, 1.6),
  sandstone: t(0.18, 0.11, 0.05, 0.02, 0.4, 1.7, 0.7),
  stucco: t(0.045, 0.018, 0.01, 0.005, 0.82, 1.18, 0.7, true),
  siding: t(ANY, ANY, 0.015, 0.008, 0.5, 1.3), metal_panel: PANEL,
  roof_slate: SHINGLE, roof_shingle: SHINGLE, roof_membrane: t(0.08, 0.02, 0.015, 0.006, 0.7, 1.3), roof_metal: SEAMS, roof_copper: SEAMS,
  wood: t(0.11, 0.045, 0.02, 0.012, 0.65, 1.4), bark: t(0.3, 0.14, 0.08, 0.03, 0.35, 2.2),
  steel: t(0.03, 0.01, 0.006, 0.004, 0.9, 1.1), paint: SMOOTH, fabric: t(0.06, 0.02, 0.01, 0.005, 0.8, 1.2),
  floor_wood: t(0.09, 0.065, 0.035, 0.015, 0.5, 1.5), floor_tile: t(0.1, 0.04, 0.025, 0.012, 0.5, 1.3),
  floor_carpet: t(0.11, 0.035, 0.025, 0.015, 0.65, 1.35, 0.8),
  floor_terrazzo: FLECKED, wall_paint: SMOOTH, ceiling_tile: LINED,
};

export const isBold = (name: string) => /checker|chequer|half_timber|diaper|[bt]ri_?colou?r|mosaic|stripe/.test(name);

const INDOOR = new Set<MaterialKey>(['floor_wood', 'floor_tile', 'floor_carpet', 'floor_terrazzo', 'wall_paint', 'ceiling_tile', 'concrete', 'wood', 'fabric', 'paint', 'limestone', 'granite']);

const NAMED: [RegExp, Tune | null, ((name: string, base: MaterialKey) => boolean)?][] = [
  [/slat|exposed|coffered|corrugated|louver/, null],
  [/terrazzo_/, FLECKED],
  [/rubber|epoxy|speck|fleck|flake/, FLECKED, (n, b) => INDOOR.has(b) && !/roof|membrane|play_?ground|track|tartan/.test(n)],
  [/padded|padding|cushion/, PANEL, (n, b) => INDOOR.has(b) && !/roof/.test(n)],
  [/board_form/, t(0.15, 0.07, 0.03, 0.01, 0.5, 1.4)],
  [/rough_stone|rubble/, CORE.sandstone!],
  [/shingle/, { ...SHINGLE, bands: [0.28, 0.11, 0.045, 0.015], range: [0.4, 1.8] }],
  [/composite/, PANEL],
  [/clay/, SHINGLE], [/gravel/, STONES], [/leather/, t(0.16, 0.04, 0.025, 0.015, 0.55, 1.6)],
  [/marble/, t(0.075, 0.035, 0.018, 0.01, 0.65, 1.25)],
  [/painted_block|frp/, LINED], [/block/, BLOCK], [/precast|acoustic/, PANEL], [/concrete|epoxy/, POURED],
  [/wood_panel|wainscot/, t(ANY, 0.05, 0.03, 0.015, 0.4, 1.4)],
  [/track|tartan/, t(0.08, 0.025, 0.015, 0.008, 0.7, 1.3)], [/^carpet$|broadloom/, t(0.16, 0.03, 0.012, 0.005, 0.6, 1.4, 0.7)],
];

export function tuneFor(name: string, base: MaterialKey): Tune | undefined {
  if (name !== base && isBold(name)) return undefined;
  const hit = name === base ? undefined : NAMED.find(([re, , ok]) => re.test(name) && (!ok || ok(name, base)));
  return hit ? hit[1] ?? undefined : CORE[base];
}

export const gentle = (o: Tune | undefined): Tune | undefined => o && {
  bands: [ANY, Math.max(o.bands[1] * 2.2, 0.07), Math.max(o.bands[2] * 1.4, 0.02), Math.max(o.bands[3] * 1.5, 0.01)],
  range: [Math.min(o.range[0], 0.35), Math.max(o.range[1], 2.4)], bump: 1,
};

const LIN = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const ENC = Uint8Array.from({ length: 8193 }, (_, i) => { const v = (i / 8192) ** 2; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
const enc = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : ENC[(Math.sqrt(v) * 8192 + 0.5) | 0]);

function spread(f: Float32Array) {
  let s = 0, q = 0;
  for (let i = 0; i < f.length; i++) { s += f[i]; q += f[i] * f[i]; }
  return Math.sqrt(Math.max(0, q / f.length - (s / f.length) ** 2));
}
const excess = (f: Float32Array, max: number, most: number) => { const d = spread(f); return d > max ? Math.min(most, 1 - max / d) : 0; };

function centre(s: Float32Array) {
  let a = 0; for (let i = 0; i < s.length; i++) a += s[i];
  a /= s.length; for (let i = 0; i < s.length; i++) s[i] -= a;
  return s;
}
function lowpass(f: Float32Array, m: number, r: number) {
  const k = Math.max(1, Math.round((r * m) / 256));
  return centre(blur(blur(f, m, k), m, k));
}
const minus = (a: Float32Array, b: Float32Array) => a.map((v, i) => v - b[i]);

const ease = (d: number, lim: number) => { const k = lim * 0.7, w = lim - k; return d <= k ? d : k + w * (1 - Math.exp((k - d) / w)); };

const EASE_STEPS = 256;
function shrink(f: Float32Array, n: number, m: number) {
  if (n === m) return f;
  const out = new Float32Array(m * m), sh = Math.log2(n / m), w = (m / n) ** 2;
  for (let y = 0; y < n; y++) for (let x = 0, r = (y >> sh) * m; x < n; x++) out[r + (x >> sh)] += f[y * n + x] * w;
  return out;
}
function enlarge(f: Float32Array, m: number, n: number) {
  if (n === m) return f;
  const out = new Float32Array(n * n), k = m / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = sample(f, m, (x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5);
  return out;
}
function sample(f: Float32Array, m: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = m - 1, a = i & k, b = (i + 1) & k, c = (j & k) * m, d = ((j + 1) & k) * m;
  return (f[c + a] * (1 - u) + f[c + b] * u) * (1 - v) + (f[d + a] * (1 - u) + f[d + b] * u) * v;
}

function easeTable(lo: number, hi: number) {
  const T = new Float32Array(2049);
  for (let i = 0; i <= 2048; i++) { const d = i / EASE_STEPS - 1; T[i] = d >= 0 ? 1 + ease(d, hi) : 1 - ease(-d, lo); }
  return T;
}

export function tune(b: Baked, o: Tune | undefined): Baked {
  if (!o || b.size & (b.size - 1)) return b;
  const { size: n, albedo: A, normal: Nm, orm: O, mean } = b, N = n * n;
  const L = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  if (L <= 0.002) return b;
  const m = Math.min(n, 256), c = Math.min(n, 64);
  const rel = new Float32Array(N), L2 = 1 / L;
  for (let i = 0, p = 0; i < N; i++, p += 4) rel[i] = (0.2126 * LIN[A[p]] + 0.7152 * LIN[A[p + 1]] + 0.0722 * LIN[A[p + 2]]) * L2;
  const D = centre(shrink(rel, n, m).slice()), Dc = shrink(D, m, c);
  const f0 = lowpass(D, m, 2), g1c = lowpass(Dc, c, 8), g2c = lowpass(Dc, c, 24), f1 = enlarge(g1c, c, m);
  const grain = minus(D, f0), unit = minus(f0, f1), cluster = minus(g1c, g2c);
  const cg = excess(grain, o.bands[0], 0.45), cu = excess(unit, o.bands[1], 0.6), cc = excess(cluster, o.bands[2], 0.8), cw = excess(g2c, o.bands[3], 0.9);
  const wide = enlarge(cluster.map((v, i) => v * cc + g2c[i] * cw), c, m), fix = new Float32Array(m * m);
  let r0 = 0, r1 = 0;

  const HR = new Float32Array(c * c), HB = new Float32Array(c * c), [ir, ig, ib] = mean.map((v) => 1 / Math.max(v, 0.004));
  const stride = Math.max(1, n / c / 2), sh = Math.log2(n / c), w = ((stride * c) / n) ** 2;
  for (let y = 0; y < n; y += stride) for (let x = 0; x < n; x += stride) {
    const p = (y * n + x) * 4, i = (y >> sh) * c + (x >> sh), g = LIN[A[p + 1]] * ig;
    HR[i] += (LIN[A[p]] * ir - g) * w; HB[i] += (LIN[A[p + 2]] * ib - g) * w;
  }
  const [hr, hb] = [HR, HB].map((h, j) => {
    const s = lowpass(h, c, 8), cut = excess(s, Math.min(0.1, o.bands[2]), 0.8) * mean[j * 2];
    return cut > 0 ? enlarge(s.map((v) => v * cut), c, m) : null;
  });

  const T = easeTable(1 - o.range[0], o.range[1] - 1);
  for (let i = 0; i < fix.length; i++) fix[i] = (f0[i] * cg - unit[i] * cu - wide[i]) * EASE_STEPS + EASE_STEPS;
  for (let i = 0; i < fix.length; i++) {
    r0 += D[i] + 1;
    r1 += T[Math.max(0, Math.min(2048, (D[i] * (1 - cg) * EASE_STEPS + fix[i]) | 0))];
  }
  const norm = r0 / r1, kg = (1 - cg) * EASE_STEPS, k0 = kg - 0.5, mask = m - 1;
  const I0 = new Int32Array(n), I1 = new Int32Array(n), W = new Float32Array(n);
  for (let x = 0; x < n; x++) { const f = ((x + 0.5) * m) / n - 0.5, i = Math.floor(f); I0[x] = i & mask; I1[x] = (i + 1) & mask; W[x] = f - i; }
  const rowF = new Float32Array(m), rowR = new Float32Array(m), rowB = new Float32Array(m);
  const blend = (f: Float32Array, out: Float32Array, y: number) => { const a = I0[y] * m, b = I1[y] * m, t = W[y]; for (let x = 0; x < m; x++) out[x] = f[a + x] + (f[b + x] - f[a + x]) * t; };
  if (hr || hb || !applyGain(A, { rel, n, fix, m, I0, I1, W, T, norm, kg, k0 })) for (let y = 0; y < n; y++) {
    blend(fix, rowF, y);
    if (hr) blend(hr, rowR, y);
    if (hb) blend(hb, rowB, y);
    for (let x = 0; x < n; x++) {
      const i = y * n + x, p = i * 4, v = rel[i], a = I0[x], b = I1[x], t = W[x];
      const e = (v * kg - k0 + rowF[a] + (rowF[b] - rowF[a]) * t) | 0;
      const g = v > 1e-3 ? (T[e < 0 ? 0 : e > 2048 ? 2048 : e] * norm) / v : 1;
      A[p] = enc(LIN[A[p]] * g - rowR[a]);
      A[p + 1] = enc(LIN[A[p + 1]] * g);
      A[p + 2] = enc(LIN[A[p + 2]] * g - rowB[a]);
    }
  }

  let cap = 4;
  if (o.even) {
    let ao = 0, tilt = 0;
    for (let p = 0; p < O.length; p += 4) ao += O[p];
    ao /= O.length / 4;
    for (let p = 0; p < O.length; p += 4) if (O[p] < ao) O[p] = Math.round(ao - ease((ao - O[p]) / ao, 1 - o.range[0]) * ao);
    for (let p = 0; p < Nm.length; p += 4) { const x = Nm[p] - 127.5, y = Nm[p + 1] - 127.5; tilt += Math.sqrt(x * x + y * y); }
    cap = Math.max(0.03, ((tilt / N) * 3) / 127.5);
  }
  if ((o.even || o.bump !== 1) && !scaleRelief(Nm, cap, o.bump, ease)) for (let p = 0; p < Nm.length; p += 4) {
    let x = (Nm[p] - 127.5) / 127.5, y = (Nm[p + 1] - 127.5) / 127.5;
    const l = Math.sqrt(x * x + y * y), s = (l > 0 ? ease(l, cap) / l : 1) * o.bump;
    x *= s; y *= s;
    Nm[p] = (x * 127.5 + 128) | 0; Nm[p + 1] = (y * 127.5 + 128) | 0; Nm[p + 2] = (Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 127.5 + 128) | 0;
  }
  return summarize(n, A, Nm, O);
}
