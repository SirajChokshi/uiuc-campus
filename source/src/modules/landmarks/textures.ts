import { curtainTexel, facadeTexel, furnishAll, paneTexel, sheetGlow, type Rooms } from './glass/glass.ts';
import { SURFACES, type Surface } from './kit.ts';
import { soften } from './grain.ts';
import { splitLayer, type Split } from './lmperf/garages-bc5.ts';
import { MORTAR, mortarMask } from './mortar.ts';
import { bakeSprays } from './sprays.ts';

function hash(x: number, y: number, s = 0) {
  let h = Math.imul(x * 374761393 + y * 668265263 + s * 1442695041, 1274126177);
  h ^= h >>> 13; h = Math.imul(h, 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const lattices = new Map<number, Float32Array>();
function vnoise(x: number, y: number, per: number, s: number) {
  const key = s * 4096 + per;
  let L = lattices.get(key);
  if (!L) {
    L = new Float32Array(per * per);
    for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) L[j * per + i] = hash(i, j, s);
    lattices.set(key, L);
  }
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = xi >= 0 && xi < per ? xi : ((xi % per) + per) % per, y0 = yi >= 0 && yi < per ? yi : ((yi % per) + per) % per;
  const x1 = x0 + 1 < per ? x0 + 1 : 0, r0 = y0 * per, r1 = y0 + 1 < per ? r0 + per : 0;
  const a = L[r0 + x0], b = L[r0 + x1], c = L[r1 + x0], d = L[r1 + x1];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
const fbm = (u: number, v: number, f: number, s: number, oct = 4) => {
  let t = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { t += vnoise(u * f, v * f, f, s + i) * a; n += a; a *= 0.5; f *= 2; }
  return t / n;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

type Out = [number, number, number, number, number];

const cell = { id: 0, fx: 0, fy: 0, ex: 0, ey: 0 };
let lastC = NaN, lastR = NaN;
function blocks(u: number, v: number, cols: number, rows: number, stagger = 0.5) {
  const r = Math.floor(v * rows), fy = v * rows - r, x = u * cols + (r % 2) * stagger, c = Math.floor(x), fx = x - c;
  if (c !== lastC || r !== lastR || c >= cols || c < 0) { lastC = c >= 0 && c < cols ? c : NaN; lastR = r; cell.id = hash(((c % cols) + cols) % cols, r, 11); }
  cell.fx = fx; cell.fy = fy; cell.ex = Math.min(fx, 1 - fx) / cols; cell.ey = Math.min(fy, 1 - fy) / rows;
  return cell;
}

type Layer = Surface | 'pane';
export const windowRooms = () => furnishAll((i, j) => hash(i, j, 11));
let facades: Rooms | null = null;
const GEN: Record<Layer, (u: number, v: number, o: Out) => void> = {
  plain(u, v, o) { const n = fbm(u, v, 8, 1); o[0] = 0.94 + n * 0.12; o[1] = n * 0.15; },
  brick(u, v, o) {
    const b = blocks(u, v, 11, 32), n = fbm(u, v, 32, 2, 3), e = sm(0.0012, 0.0032, Math.min(b.ex, b.ey));
    o[0] = (0.72 + b.id * 0.5) * (0.88 + n * 0.24) * e + (1 - e) * 1.0; o[1] = e * (0.8 + n * 0.2); o[3] = (1 - e) * 0.55; o[2] = (b.id - 0.5) * 0.15;
  },
  stone(u, v, o) {
    const b = blocks(u, v, 4, 8), n = fbm(u, v, 16, 3), e = sm(0.0008, 0.0025, Math.min(b.ex, b.ey));
    o[0] = (0.93 + b.id * 0.12) * (0.9 + n * 0.2) * (0.75 + 0.25 * e); o[1] = e * 0.6 + n * 0.2;
  },
  rough(u, v, o) {
    const rows = 10, r = Math.floor(v * rows), cols = 4 + Math.floor(hash(r, 3) * 4), b = blocks(u + hash(r, 5), v, cols, rows, 0);
    const n = fbm(u, v, 24, 4), e = sm(0.002, 0.012, Math.min(b.ex, b.ey));
    o[0] = (0.8 + b.id * 0.4) * (0.8 + n * 0.4) * (0.7 + 0.3 * e); o[1] = e * (0.5 + n); o[3] = (1 - e) * 0.2;
  },
  concrete(u, v, o) {
    const b = blocks(u, v, 2, 2, 0), n = fbm(u, v, 6, 5, 5), g = fbm(u, v, 64, 6, 2), e = sm(0.0008, 0.002, Math.min(b.ex, b.ey));
    o[0] = (0.86 + n * 0.22 + g * 0.08) * (0.8 + 0.2 * e); o[1] = e * 0.4 + g * 0.15;
  },
  slate(u, v, o) {
    const b = blocks(u, v, 12, 16), n = fbm(u, v, 32, 7, 2), e = sm(0.0005, 0.002, b.ex);
    o[0] = (0.8 + b.id * 0.4) * (0.75 + 0.35 * (1 - b.fy)) * (0.7 + 0.3 * e) * (0.9 + n * 0.2); o[1] = (1 - b.fy) * 0.7 * e + n * 0.1;
  },
  tile(u, v, o) {
    const b = blocks(u, v, 12, 10, 0), w = Math.sin(b.fx * Math.PI);
    o[0] = (0.85 + b.id * 0.3) * (0.65 + 0.45 * w) * (0.8 + 0.2 * sm(0, 0.2, b.fy)); o[1] = w * 0.8 + (1 - b.fy) * 0.3;
  },
  metal(u, v, o) {
    const b = blocks(u, v, 8, 1, 0), n = fbm(u, v, 8, 8), seam = 1 - sm(0.001, 0.004, b.ex);
    o[0] = 0.88 + n * 0.2 + (b.id - 0.5) * 0.08 - seam * 0.15; o[1] = seam; o[2] = (n - 0.5) * 0.2;
  },
  glass(u, v, o) { const n = fbm(u, v, 4, 9, 3); o[0] = 0.85 + n * 0.3; o[1] = n * 0.3; o[2] = (n - 0.5) * 0.08; o[4] = sheetGlow(u, v); },
  wood(u, v, o) {
    const b = blocks(u, v, 10, 1, 0), g = vnoise(u * 128, v * 8, 128, 10);
    o[0] = (0.8 + b.id * 0.3) * (0.85 + g * 0.3) * (0.6 + 0.4 * sm(0, 0.003, b.ex)); o[1] = g * 0.3;
  },
  grass(u, v, o) { const n = fbm(u, v, 8, 12), g = fbm(u, v, 96, 13, 2); o[0] = 0.7 + n * 0.4 + g * 0.3; o[1] = g; },
  soil(u, v, o) { const n = fbm(u, v, 16, 14), f = 0.5 + 0.5 * Math.sin(u * Math.PI * 10); o[0] = 0.65 + n * 0.5 + f * 0.25; o[1] = n * 0.6 + f * 0.5; },
  pavers(u, v, o) {
    const b = blocks(u, v, 8, 16), n = fbm(u, v, 32, 15, 2), e = sm(0.001, 0.003, Math.min(b.ex, b.ey));
    o[0] = (0.85 + b.id * 0.3) * (0.9 + n * 0.2) * (0.6 + 0.4 * e); o[1] = e * 0.7 + n * 0.2;
  },
  facade(u, v, o) {
    const b = blocks(u, v, 4, 4, 0), inW = b.fx > 0.28 && b.fx < 0.72 && b.fy > 0.22 && b.fy < 0.8;
    o[3] = inW ? 1 : 0;
    facadeTexel(Math.min(3, Math.floor(u * 4)), Math.min(3, Math.floor(v * 4)), b.fx, b.fy, (facades ??= windowRooms().facade), o);
    if (!inW) o[4] = 0;
  },
  curtain(u, v, o) {
    const b = blocks(u, v, 4, 4, 0), fr = b.ex < 0.006 || b.ey < 0.006, spandrel = b.fy < 0.16;
    if (!fr && !spandrel) return curtainTexel(u, v, o);
    o[0] = fr ? 1.6 : 0.7; o[1] = fr ? 1 : 0; o[2] = fr ? 0.4 : 0; o[4] = 0;
  },
  seats(u, v, o) { const b = blocks(u, v, 8, 5, 0), gap = b.ex < 0.006; o[0] = gap ? 0.4 : 0.7 + 0.5 * b.fy; o[1] = gap ? 0 : b.fy; },
  bronze(u, v, o) { const n = fbm(u, v, 6, 16, 5); o[0] = 0.82 + n * 0.36; o[1] = n * 0.25; o[2] = (n - 0.5) * 0.2; o[3] = sm(0.62, 0.8, n) * 0.12; },
  pane: paneTexel,
  foliage(u, v, o) { const n = fbm(u, v, 16, 17, 3); o[0] = 0.5 + n; o[1] = n; },
};
const BUMP: Partial<Record<Surface, number>> = { brick: 2.2, rough: 5, stone: 1.5, slate: 2.5, tile: 4, metal: 2, pavers: 2, seats: 3, curtain: 1, glass: 1.5 };

const LIBRARY: Partial<Record<Surface, [string[], number, number]>> = {
  plain: [['mat_stucco'], 0.15, 1.1],
  brick: [['mat_brick_georgian_red', 'brick_red'], 0.6, 0.9],
  stone: [['mat_limestone_ashlar', 'limestone'], 0.5, 1],
  rough: [['sandstone'], 0.6, 1],
  concrete: [['concrete'], 0.4, 0.8],
  slate: [['roof_slate'], 0.6, 1],
  tile: [['mat_roof_clay_tile'], 0.5, 1],
  metal: [['roof_metal'], 0.3, 0.8],
  wood: [['wood'], 0.5, 1],
  grass: [['grass'], 0.6, 0.9],
  soil: [['dirt'], 0.5, 1],
  pavers: [['pavers'], 0.6, 1],
};

const GLAZED: Layer[] = ['facade', 'curtain', 'pane', 'glass'];

export const LAYERS: (Layer | 'spray')[] = [...(Object.keys(SURFACES) as Surface[]), 'pane', 'spray'];
export const WEATHER = 128;
export interface Pixels { d: Uint8Array; n: number }
export interface Borrowed { al: Pixels; nr: Pixels; orm: Pixels; hue: number; contrast: number; mortar?: boolean }
export interface LayerJob { layer: number; n: number; from?: Borrowed;   split?: boolean }
export interface Baked { a: Uint8Array; b: Uint8Array; split?: Split }
export const sources = (l: number) => { const name = LAYERS[l]; return name === 'pane' || name === 'spray' ? undefined : LIBRARY[name]; };

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const q8 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));
const ENC = Uint8Array.from({ length: 8192 }, (_, i) => q8(Math.sqrt(i / 8191)));
const enc = (x: number) => ENC[x <= 0 ? 0 : x >= 3 ? 8191 : ((x / 3) * 8191 + 0.5) | 0];



function bakeLibrary({ al, nr, orm, hue, contrast, mortar }: Borrowed, N: number, A: Uint8Array, B: Uint8Array) {
  const mean = [0, 0, 0];
  let mr = 0, mo = 0;
  const sub = Math.max(1, Math.floor(al.n / N)), at = (p: Pixels, x: number, y: number) => ((Math.floor((y * p.n) / N) * p.n) + Math.floor((x * p.n) / N)) * 4;
  for (let i = 0; i < al.d.length; i += 4) for (let c = 0; c < 3; c++) mean[c] += LIN[al.d[i + c]];
  for (let i = 0; i < orm.d.length; i += 4) { mo += orm.d[i]; mr += orm.d[i + 1]; }
  for (let c = 0; c < 3; c++) mean[c] = Math.max(mean[c] / (al.n * al.n), 0.004) * sub * sub;
  mr /= orm.n * orm.n; mo = Math.max(1, mo / (orm.n * orm.n));
  const ml = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  const lum = (r: number, g: number, b: number) => (0.2126 * r * mean[0] + 0.7152 * g * mean[1] + 0.0722 * b * mean[2]) / ml;
  const lin = new Float32Array(N * N * 3), G = 16, cell = N / G, low = new Float32Array(G * G), soft = new Float32Array(G * G);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = at(al, x, y), q = (y * N + x) * 3;
    for (let v = 0; v < sub; v++) for (let u = 0; u < sub; u++) { const j = a + (v * al.n + u) * 4; lin[q] += LIN[al.d[j]]; lin[q + 1] += LIN[al.d[j + 1]]; lin[q + 2] += LIN[al.d[j + 2]]; }
    lin[q] /= mean[0]; lin[q + 1] /= mean[1]; lin[q + 2] /= mean[2];
    low[Math.floor(y / cell) * G + Math.floor(x / cell)] += lum(lin[q], lin[q + 1], lin[q + 2]) / (cell * cell);
  }
  const joints = mortar ? mortarMask(lin, mean) : null;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    let t = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) t += low[((y + j + G) % G) * G + ((x + i + G) % G)];
    soft[y * G + x] = Math.min(1.3, Math.max(0.75, t / 25));
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = at(nr, x, y), o = at(orm, x, y), i = (y * N + x) * 4, q = (y * N + x) * 3;
    const gx = x / cell - 0.5 + G, gy = y / cell - 0.5 + G, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const c0 = x0 % G, c1 = (x0 + 1) % G, r0 = (y0 % G) * G, r1 = ((y0 + 1) % G) * G;
    const flat = 1 / ((soft[r0 + c0] * (1 - fx) + soft[r0 + c1] * fx) * (1 - fy) + (soft[r1 + c0] * (1 - fx) + soft[r1 + c1] * fx) * fy);
    const l = lum(lin[q], lin[q + 1], lin[q + 2]) * flat, occ = 0.85 + 0.15 * Math.min(1.2, orm.d[o] / mo);
    const j = joints ? joints[y * N + x] : 0, keep = hue * (1 - j), tone = l * (1 - 0.3 * j);
    for (let c = 0; c < 3; c++) A[i + c] = enc((1 + (tone + (lin[q + c] * flat - l) * keep - 1) * contrast) * occ);
    A[i + 3] = q8(0.5 + ((orm.d[o + 1] - mr) / 255) * 0.8);
    B[i] = nr.d[n]; B[i + 1] = nr.d[n + 1]; B[i + 2] = orm.d[o]; B[i + 3] = q8(j * MORTAR);
  }
}

function bakeLeaves(N: number, A: Uint8Array, B: Uint8Array) {
  const T = N * N, shade = new Float32Array(T).fill(0.4), warm = new Float32Array(T), nx = new Float32Array(T), ny = new Float32Array(T), ao = new Float32Array(T).fill(0.55);
  let seed = 0;
  const rnd = () => hash(seed++, 7, 61);
  const C = 8, clumps: number[][] = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) clumps.push([(i + rnd()) / C, (j + rnd()) / C, 0.85 + rnd() * 0.3]);
  const count = 3000;
  for (let n = 0; n < count; n++) {
    const depth = n / count, cl = clumps[(rnd() * clumps.length) | 0];
    const spread = 0.2 - 0.11 * depth, ang = rnd() * 6.2832, rad = spread * rnd() ** 0.7;
    const cx = (cl[0] + Math.cos(ang) * rad) * N, cy = (cl[1] + Math.sin(ang) * rad) * N;
    const turn = ang + (rnd() - 0.5) * 2.4, ca = Math.cos(turn), sa = Math.sin(turn);
    const len = N * (0.014 + rnd() * 0.011), wid = len * (0.38 + rnd() * 0.2);
    const tone = (0.45 + 0.95 * depth ** 1.3) * (1.1 - 0.25 * (rad / spread)) * (0.84 + rnd() * 0.32) * (1 + (cl[2] - 1) * depth);
    const hue = (rnd() - 0.5) * 0.22 + (depth - 0.6) * 0.12, tx = (rnd() - 0.5) * 0.9, ty = (rnd() - 0.5) * 0.9;
    const R = Math.ceil(len) + 1, x0 = Math.floor(cx), y0 = Math.floor(cy);
    for (let y = y0 - R; y <= y0 + R; y++) for (let x = x0 - R; x <= x0 + R; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ca + dy * sa) / len;
      if (u <= -1 || u >= 1) continue;
      const half = wid * (1 - u * u) * (1 - 0.25 * u), v = dy * ca - dx * sa;
      const cover = Math.min(1, half - Math.abs(v) + 0.5);
      if (cover <= 0) continue;
      const i = (((y % N) + N) % N) * N + (((x % N) + N) % N), side = v / Math.max(half, 0.5);
      const s = tone * (0.8 + 0.25 * (u * 0.5 + 0.5) + 0.12 * (1 - Math.abs(side)) + 0.08 * side);
      const fold = side * 0.45;
      shade[i] += (s - shade[i]) * cover; warm[i] += (hue - warm[i]) * cover; ao[i] += (0.6 + 0.4 * depth - ao[i]) * cover;
      nx[i] += (tx - sa * fold - nx[i]) * cover; ny[i] += (ty + ca * fold - ny[i]) * cover;
    }
  }
  let mean = 0;
  for (let i = 0; i < T; i++) mean += shade[i];
  mean /= T;
  for (let i = 0; i < T; i++) {
    const s = shade[i] / mean, w = warm[i], o = i * 4;
    A[o] = enc(s * (1 + w)); A[o + 1] = enc(s); A[o + 2] = enc(s * (1 - w)); A[o + 3] = q8(0.5 + (0.8 - ao[i]) * 0.3);
    B[o] = q8(0.5 + nx[i] * 0.4); B[o + 1] = q8(0.5 + ny[i] * 0.4); B[o + 2] = q8(ao[i]); B[o + 3] = 0;
  }
}

export function bakeLayer(job: LayerJob): Baked {
  const r = bakePlain(job);
  return job.split ? { a: r.a, b: new Uint8Array(0), split: splitLayer(r.a, r.b, job.n, GLAZED.includes(LAYERS[job.layer] as Layer)) } : r;
}

function bakePlain({ layer, n: N, from }: LayerJob): Baked {
  if (LAYERS[layer] === 'spray') return bakeSprays(N);
  const A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4);
  if (from) { bakeLibrary(LAYERS[layer] === 'brick' ? { ...from, mortar: true } : from, N, A, B); if (LAYERS[layer] === 'plain') soften(B, 0.6, 0.4); return { a: A, b: B }; }
  if (LAYERS[layer] === 'foliage') { bakeLeaves(N, A, B); return { a: A, b: B }; }
  const H = new Float32Array(N * N), o: Out = [1, 0, 0, 0, 1], name = LAYERS[layer] as Layer;
  const gen = GEN[name], glazed = GLAZED.includes(name);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = 1;
    gen((x + 0.5) / N, (y + 0.5) / N, o);
    const i = (y * N + x) * 4;
    H[y * N + x] = o[1];
    A[i] = A[i + 1] = A[i + 2] = enc(o[0]);
    if (glazed) A[i + 1] = q8(o[4] / 2);
    A[i + 3] = q8(o[2] + 0.5);
    B[i + 2] = 255; B[i + 3] = q8(o[3]);
  }
  const k = ((name !== 'pane' && BUMP[name]) || 1.2) * (N / 256);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const m = N - 1, dx = (H[y * N + ((x + 1) & m)] - H[y * N + ((x - 1) & m)]) * k, dy = (H[((y + 1) & m) * N + x] - H[((y - 1) & m) * N + x]) * k;
    const il = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * N + x) * 4;
    B[i] = q8(0.5 - dx * il * 0.5); B[i + 1] = q8(0.5 - dy * il * 0.5);
  }
  lattices.clear();
  return { a: A, b: B };
}

export function weatherNoise() {
  const N = WEATHER, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    d[i] = q8(0.5 + (fbm(u, v, 4, 21, 5) - 0.5) * 2);
    d[i + 1] = q8(0.5 + ((vnoise(u * 40, 0.5, 40, 30) * 0.6 + vnoise(u * 90, 0.5, 90, 31) * 0.4 - 0.5) * 1.6 * (0.4 + fbm(u, v, 3, 32, 2))));
    d[i + 2] = q8(fbm(u, v, 6, 40, 3)); d[i + 3] = 255;
  }
  lattices.clear();
  return d;
}
