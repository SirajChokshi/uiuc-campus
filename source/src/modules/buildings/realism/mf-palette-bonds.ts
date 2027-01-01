
const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function lattice(n: number, seed: number) {
  const m = n - 1, g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = hash(i % n, (i / n) | 0, seed);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = i & m, x1 = (i + 1) & m, y0 = (j & m) * n, y1 = ((j + 1) & m) * n;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy - 0.5;
  };
}

function facets(n: number, seed: number) {
  const m = n - 1, c = new Float32Array(n * n * 5);
  for (let i = 0; i < c.length; i++) c[i] = hash(i, seed, 3);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    let best = 9, z = 0;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      const k = ((b & m) * n + (a & m)) * 5, dx = x - a - 0.15 - 0.7 * c[k], dy = y - b - 0.15 - 0.7 * c[k + 1], d = dx * dx + dy * dy;
      if (d < best) { best = d; z = c[k + 2] - 0.5 + 1.6 * ((c[k + 3] - 0.5) * dx + (c[k + 4] - 0.5) * dy); }
    }
    return z;
  };
}

function deal(count: number, size: number, seed: number) {
  const out = new Float32Array(count);
  for (let d = 0; d < count; d += size) {
    const n = Math.min(size, count - d);
    Array.from({ length: n }, (_, i) => i).sort((i, j) => hash(d + i, seed, 9) - hash(d + j, seed, 9)).forEach((at, i) => { out[d + at] = (i + 0.5) / n; });
  }
  return out;
}

export interface BondPoint {
  id: number; header: boolean;
  fx: number; fy: number;
  k: number;
  tone: number[]; mortar: number[];
  g: number;
  h: number; ao: number; rough: number;
}
const point = (mortar: number[]): BondPoint => ({ id: 0, header: false, fx: 0, fy: 0, k: 0, tone: [1, 1, 1], mortar, g: 1, h: 0, ao: 1, rough: 0.85 });

export const SPLIT_TILE = 1.6256, SPLIT_COLS = 8, SPLIT_ROWS = 24;
const SPLIT_MIX = [
  [1.03, 0.91, 0.96], [0.95, 0.85, 0.9], [1.07, 0.96, 1.0], [0.99, 0.9, 0.93], [1.06, 1.05, 1.02],
  [0.74, 0.72, 0.75], [0.79, 0.75, 0.78], [0.85, 0.8, 0.82],
  [0.89, 0.95, 1.07], [0.97, 1.03, 1.14],
  [1.14, 1.16, 1.16], [1.12, 1.14, 1.13],
];

export function splitField(soft: number) {
  const T = SPLIT_TILE, W = T / SPLIT_COLS, H = T / SPLIT_ROWS, J = 0.0045, e0 = Math.min(0.002, Math.max(0.0008, soft * 0.5));
  const swell = lattice(64, 41), chip = lattice(64, 42), grit = lattice(128, 43), big = facets(32, 44), small = facets(32, 45);
  const dealt = deal(SPLIT_COLS * SPLIT_ROWS, 24, 46), p = point([0.98, 0.99, 1.02]);
  return (u: number, v: number): BondPoint => {
    const y = v * SPLIT_ROWS, r = Math.floor(y), x = u * SPLIT_COLS + (r % 2) * 0.5, c = Math.floor(x) % SPLIT_COLS, id = r * SPLIT_COLS + c;
    const fx = x - Math.floor(x), fy = y - r, mx = fx * W, my = fy * H, ou = hash(id, 1, 47) * 64, ov = hash(id, 2, 47) * 64;
    const s1 = swell(ou + mx * 12, ov + my * 18), s2 = chip(ou + mx * 60, ov + my * 70), s3 = grit(ou + mx * 170, ov + my * 170);
    const z1 = big(ou + mx * 18 + s2 * 0.3, ov + my * 26), z2 = small(ou + mx * 70, ov + my * 80);
    const e = Math.min(Math.min(mx, W - mx), Math.min(my, H - my)) - Math.max(0, s2 - 0.1) * 0.008;
    const k = sm(J - e0, J + e0, e), rise = sm(J - 0.002, J + 0.006, e);
    const crown = 0.68 + 0.12 * hash(id, 3, 47) + 0.1 * Math.sin(fy * Math.PI);
    const face = Math.min(1, Math.max(0.35, crown + s1 * 0.3 + z1 * 0.35 + z2 * 0.16 + s3 * 0.06));
    p.id = id; p.fx = fx; p.fy = fy; p.k = k;
    p.tone = SPLIT_MIX[Math.floor(dealt[id] * SPLIT_MIX.length)];
    p.g = 1 + k * (s1 * 0.14 + z1 * 0.16 + z2 * 0.12 + s3 * 0.16) + (1 - k) * s3 * 0.06;
    p.h = 0.02 * rise * face;
    p.ao = 0.35 + 0.65 * rise * (0.4 + 0.6 * face); p.rough = 0.9;
    return p;
  };
}

export const FLEMISH_TILE = 1.8965, FLEMISH_PAIRS = 6, FLEMISH_ROWS = 28;
const FLEMISH_MIX = [[1.0, 0.98, 0.98], [1.1, 1.05, 1.02], [0.9, 0.88, 0.9], [1.06, 0.95, 0.92], [0.95, 1.0, 1.03], [1.15, 1.13, 1.1], [0.82, 0.82, 0.86], [1.0, 0.93, 0.95]];
const CLINKER = [[0.52, 0.6, 0.66], [0.58, 0.64, 0.69], [0.48, 0.56, 0.62]];
export const DARK_HEADERS = 0.2, DARK_STRETCHERS = 1 / 21;

function scatter(share: number, seed: number, taken?: Int8Array) {
  const n = FLEMISH_PAIRS * FLEMISH_ROWS, out = new Int8Array(n).fill(-1), want = Math.round(n * share);
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => hash(i, seed, 9) - hash(j, seed, 9));
  const idx = (c: number, r: number) => ((r + FLEMISH_ROWS) % FLEMISH_ROWS) * FLEMISH_PAIRS + ((c + FLEMISH_PAIRS) % FLEMISH_PAIRS);
  const near = (c: number, r: number) => out[idx(c, r)] >= 0;
  let got = 0;
  for (const i of order) {
    const c = i % FLEMISH_PAIRS, r = Math.floor(i / FLEMISH_PAIRS), lean = r % 2 ? 1 : -1;
    if (taken && (taken[i] >= 0 || taken[idx(c - 1, r)] >= 0)) continue;
    if (near(c - 1, r) || near(c + 1, r) || near(c, r - 1) || near(c, r + 1) || near(c + lean, r - 1) || near(c + lean, r + 1)) continue;
    out[i] = got % CLINKER.length;
    if (++got === want) break;
  }
  return out;
}

export function flemishField(soft: number) {
  const T = FLEMISH_TILE, P = T / FLEMISH_PAIRS, H = T / FLEMISH_ROWS, J = 0.0058, e0 = Math.min(0.0022, Math.max(0.0008, soft * 0.5));
  const n = FLEMISH_PAIRS * FLEMISH_ROWS, heads = scatter(DARK_HEADERS, 51), longs = scatter(DARK_STRETCHERS, 52, heads), drift = lattice(64, 53), grit = lattice(128, 54);
  const p = point([1.3, 1.45, 1.5]);
  return (u: number, v: number): BondPoint => {
    const y = v * FLEMISH_ROWS, r = Math.floor(y), x = u * FLEMISH_PAIRS + (r % 2) * 0.5, c = Math.floor(x) % FLEMISH_PAIRS, t = x - Math.floor(x);
    const header = t >= 2 / 3, w = header ? P / 3 : (P * 2) / 3, fx = header ? (t - 2 / 3) * 3 : t * 1.5, fy = y - r, pair = r * FLEMISH_PAIRS + c, id = pair * 2 + (header ? 1 : 0);
    const e = Math.min(Math.min(fx, 1 - fx) * w, Math.min(fy, 1 - fy) * H), k = sm(J - e0, J + e0, e);
    const rank = header ? heads[pair] : longs[pair];
    p.id = id; p.header = header; p.fx = fx; p.fy = fy; p.k = k;
    p.tone = rank >= 0 ? CLINKER[rank] : FLEMISH_MIX[Math.floor(hash(id, 1, 55) * FLEMISH_MIX.length)];
    const mx = fx * w + hash(id, 2, 55) * 3, my = fy * H + hash(id, 3, 55) * 3;
    p.g = 1 + k * drift(mx * 9, my * 12) * 0.1 + grit(mx * 150, my * 150) * 0.06;
    p.h = 0.007 * sm(J - 0.002, J + 0.004, e);
    p.ao = 0.9 + 0.1 * k; p.rough = 0.9 - 0.08 * k;
    return p;
  };
}

export function shadeSplit(albedo: Uint8ClampedArray, H: Float32Array, n: number) {
  const px = SPLIT_TILE / n, at = (x: number, y: number) => H[((y + n) % n) * n + ((x + n) % n)];
  const d = Math.max(1, Math.round(0.003 / px)), reach = [0.004, 0.008, 0.012].map((m) => Math.max(1, Math.round(m / px)));
  const G = new Float32Array(n * n);
  let sum = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = at(x, y), up = (at(x, y + d) - at(x, y - d)) / (2 * d * px), side = (at(x + d, y) - at(x - d, y)) / (2 * d * px);
    let cast = 0;
    for (const r of reach) cast = Math.max(cast, (at(x, y + r) - h) / (r * px) - 0.9);
    const shade = Math.min(1, Math.max(0, cast / 1.2));
    const g = (1 - 0.22 * Math.max(-1, Math.min(1, up)) + 0.06 * Math.max(-1, Math.min(1, side))) * (1 - 0.25 * shade) * (0.9 + 0.1 * sm(0.002, 0.01, h));
    G[y * n + x] = g; sum += (albedo[(y * n + x) * 4 + 1] * g) ** 2;
  }
  const knee = 1.3 * Math.sqrt(sum / (n * n)), room = 0.15 * knee;
  for (let i = 0; i < n * n; i++) {
    let g = G[i];
    const top = Math.max(albedo[i * 4], albedo[i * 4 + 1], albedo[i * 4 + 2]) * g;
    if (top > knee) g *= (knee + room * (1 - Math.exp((knee - top) / room))) / top;
    albedo[i * 4] *= g; albedo[i * 4 + 1] *= g; albedo[i * 4 + 2] *= g;
  }
}
