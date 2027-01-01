import { withUnits } from './realism/fvl/site-masonry/units.ts';
import { SURF } from './mesh.ts';
import { relay, type LayJob } from './realism/mf-palette-lay.ts';

export const LAYERS: [tile: number, rough: number][] = [];
const def = (s: number, tile: number, rough: number) => { LAYERS[s] = [tile, rough]; };
def(SURF.plain, 4, 0.72); def(SURF.brick, 2.4, 0.88); def(SURF.stone, 4.8, 0.82); def(SURF.concrete, 4.8, 0.9); def(SURF.stucco, 3, 0.92);
def(SURF.siding, 2.4, 0.6); def(SURF.panel, 4.8, 0.45); def(SURF.slate, 3.2, 0.6); def(SURF.shingle, 2.4, 0.92); def(SURF.membrane, 8, 0.85);
def(SURF.seam, 3, 0.42); def(SURF.wood, 2.4, 0.7); def(SURF.tile, 2.4, 0.7); def(SURF.glass, 3, 0.12); def(SURF.lamp, 2, 0.4);
def(SURF.gravel, 3, 0.95); def(SURF.louver, 1.2, 0.5); def(SURF.door, 1, 0.5); def(SURF.metal, 2, 0.4); def(SURF.foliage, 3, 0.95); def(SURF.brick2, 2.4, 0.88); def(SURF.brick3, 2.4, 0.88); def(SURF.sandstone, 4.8, 0.85);
def(SURF.copper, 3, 0.5); def(SURF.terracotta, 4.8, 0.5); def(SURF.dressed, 3, 0.8); def(SURF.block, 3.2, 0.9);

const EXTRA: [s: number, key: string, asset: string, like: number, floor: number, hue?: number][] = [
  [SURF.brick_orange, 'brick_orange', 'mat_brick_orange', SURF.brick, 0.78], [SURF.brick_deep_red, 'brick_deep_red', 'mat_brick_deep_red', SURF.brick, 0.78],
  [SURF.brick_charcoal, 'brick_charcoal', 'mat_brick_charcoal', SURF.brick, 0.78], [SURF.brick_painted, 'painted_brick', 'mat_brick_painted', SURF.brick, 0.6],
  [SURF.brick_diaper, 'brick_diaper', 'mat_brick_diaper', SURF.brick, 0.78, 1], [SURF.stone_rough, 'rough_stone', 'mat_stone_rubble', SURF.stone, 0.78, 1],
  [SURF.stone_granite, 'granite', 'mat_granite_ashlar', SURF.stone, 0.62], [SURF.block_split, 'split_face_block', 'mat_block_split_face', SURF.stone, 0.78],
  [SURF.concrete_board, 'board_formed_concrete', 'mat_concrete_board_formed', SURF.concrete, 0.78], [SURF.concrete_precast, 'precast_concrete', 'mat_concrete_precast', SURF.concrete, 0.78],
  [SURF.stucco_timber, 'half_timber', 'mat_timber_half', SURF.stucco_timber, 0.78, 1], [SURF.shingle_wood, 'wood_shingle', 'mat_shingle_wood', SURF.shingle, 0.78],
  [SURF.panel_composite, 'composite_panel', 'mat_panel_composite', SURF.panel, 0.62], [SURF.metal_corrugated, 'corrugated', 'mat_metal_corrugated', SURF.seam, 0.55],
  [SURF.panel_ribbed, 'spandrel_ribbed', 'mat_metal_spandrel_ribbed', SURF.seam, 0.5], [SURF.glass_grid, 'curtain_wall_grid', 'mat_glazing_curtain_grid', SURF.glass, 0.12],
  [SURF.panel_translucent, 'translucent_panel', 'mat_glazing_translucent', SURF.panel_translucent, 0.4], [SURF.solar, 'solar_panel', 'mat_panel_solar', SURF.glass, 0.25],
  [SURF.wood_slat, 'wood_slat', 'mat_wall_wood_slat', SURF.wood, 0.65],
];
const EXTRA_OF = new Map(EXTRA.map((x) => [x[0], x]));

const SHARED: Record<number, string> = {
  [SURF.plain]: 'paint', [SURF.block]: 'concrete_block', [SURF.brick]: 'brick_red', [SURF.brick2]: 'brick_brown', [SURF.brick3]: 'brick_tan', [SURF.stone]: 'limestone',
  [SURF.sandstone]: 'sandstone', [SURF.terracotta]: 'terracotta', [SURF.concrete]: 'concrete', [SURF.stucco]: 'stucco', [SURF.siding]: 'siding',
  [SURF.panel]: 'metal_panel', [SURF.slate]: 'roof_slate', [SURF.shingle]: 'roof_shingle', [SURF.membrane]: 'roof_membrane', [SURF.seam]: 'roof_metal',
  [SURF.copper]: 'roof_copper', [SURF.wood]: 'wood', [SURF.gravel]: 'built_up_gravel', [SURF.metal]: 'steel', [SURF.foliage]: 'grass',
  [SURF.louver]: 'louver', [SURF.dressed]: 'cast_stone', [SURF.tile]: 'clay_tile',
};
const NEEDS: Record<number, string> = { [SURF.louver]: 'mat_louver_metal', [SURF.dressed]: 'mat_cast_stone', [SURF.tile]: 'mat_roof_clay_tile' };
for (const [s, key, asset, like, floor] of EXTRA) {
  LAYERS[s] = [LAYERS[like]?.[0] ?? 2.44, floor];
  SHARED[s] = key; NEEDS[s] = asset;
}
const LIKE: Record<number, number> = { [SURF.block]: SURF.stone, [SURF.brick2]: SURF.brick, [SURF.brick3]: SURF.brick, [SURF.sandstone]: SURF.stone, [SURF.terracotta]: SURF.stone, [SURF.copper]: SURF.seam, [SURF.dressed]: SURF.stucco };

const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x * 374761393 + y * 668265263 + s * 1442695041, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const lattices = new Map<number, Float64Array>();
function lattice(px: number, py: number, s: number) {
  const key = (s * 1024 + px) * 1024 + py;
  let L = lattices.get(key);
  if (!L) { L = new Float64Array(px * py); for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) L[j * px + i] = hash(i, j, s); lattices.set(key, L); }
  return L;
}
function octave(out: Float32Array, N: number, p: number, s: number, w: number, half: number) {
  const L = lattice(p, p, s), ix = new Int32Array(N), fx = new Float64Array(N), row = new Float64Array(p + 1);
  for (let i = 0; i < N; i++) { const x = ((i + half) / N) * p, k = x | 0, t = x - k; ix[i] = k; fx[i] = t * t * (3 - 2 * t); }
  for (let y = 0; y < N; y++) {
    const r0 = ix[y] * p, r1 = ix[y] + 1 < p ? r0 + p : 0, t = fx[y];
    for (let i = 0; i < p; i++) row[i] = (L[r0 + i] + (L[r1 + i] - L[r0 + i]) * t) * w;
    row[p] = row[0];
    for (let x = 0, o = y * N; x < N; x++, o++) { const k = ix[x], a = row[k]; out[o] += a + (row[k + 1] - a) * fx[x]; }
  }
}
function field(out: Float32Array, N: number, octaves: [number, number, number][], half = 0.5) {
  out.fill(0);
  for (const [p, s, w] of octaves) octave(out, N, p, s, w, half);
  return out;
}
const fb = (p: number, s: number): [number, number, number][] => [[p, s, 0.5], [p * 2, s + 1, 0.3], [p * 4, s + 2, 0.2]];
function vnoise(u: number, v: number, px: number, py = px, s = 0) {
  const L = lattice(px, py, s);
  const x = u * px, y = v * py, i = x | 0, j = y | 0, i1 = i + 1 < px ? i + 1 : 0, r0 = j * px, r1 = j + 1 < py ? r0 + px : 0;
  let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = L[r0 + i], b = L[r0 + i1], c = L[r1 + i], d = L[r1 + i1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (u: number, v: number, p: number, s = 0) => vnoise(u, v, p, p, s) * 0.5 + vnoise(u, v, p * 2, p * 2, s + 1) * 0.3 + vnoise(u, v, p * 4, p * 4, s + 2) * 0.2;
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

type Out = { l: number; h: number; m: number; t: number };
const cell = { fx: 0, fy: 0, r: 0, r2: 0 };
function bond(u: number, v: number, cols: number, rows: number, s: number) {
  const y = v * rows, j = Math.floor(y), x = u * cols + (j % 2) * 0.5, i = Math.floor(x);
  cell.fx = x - i; cell.fy = y - j; cell.r = hash(i % cols, j, s); cell.r2 = hash(i % cols, j, s + 7);
  return cell;
}
const edge = (f: number) => Math.min(f, 1 - f);

function texel(s: number, u: number, v: number, o: Out, n: number, g: number) {
  o.l = 1; o.h = 0.5; o.m = 0; o.t = 0.5;
  switch (s) {
    case SURF.brick: {
      const c = bond(u, v, 10, 30, 1);
      const e = Math.min(edge(c.fx) * 0.24, edge(c.fy) * 0.08), k = sm(0.004, 0.009, e);
      o.l = (0.78 + c.r * 0.4) * (0.9 + g * 0.2) * (c.r2 < 0.08 ? 0.72 : 1);
      o.m = 1 - k; o.h = k * (0.7 + g * 0.3); o.t = c.r2; break;
    }
    case SURF.stone: {
      const c = bond(u, v, 4, 8, 2), e = Math.min(edge(c.fx) * 1.2, edge(c.fy) * 0.6), k = sm(0.006, 0.02, e);
      o.l = (0.93 + c.r * 0.12) * (0.92 + n * 0.14) * (0.96 + g * 0.08) * (0.7 + 0.3 * k); o.h = k * 0.8 + g * 0.1; o.t = c.r2; break;
    }
    case SURF.concrete: {
      const fx = (u * 2) % 1, fy = (v * 4) % 1, k = sm(0.004, 0.012, Math.min(edge(fx) * 2.4, edge(fy) * 1.2));
      const streak = vnoise(u, v, 48, 3, 9);
      o.l = (0.86 + n * 0.22) * (0.95 + g * 0.1) * (0.94 + streak * 0.1) * (0.75 + 0.25 * k); o.h = k * 0.6 + g * 0.15; break;
    }
    case SURF.stucco: o.l = 0.92 + n * 0.12 + g * 0.05; o.h = g * 0.5 + n * 0.3; break;
    case SURF.siding: {
      const y = v * 16, f = y % 1, j = Math.floor(y);
      o.h = 1 - f; o.l = (0.97 + hash(j, 1) * 0.05) * (0.72 + 0.28 * sm(1, 0.8, f)) * (0.97 + vnoise(u, v, 6, 96, 4) * 0.06); break;
    }
    case SURF.panel: {
      const c = { fx: (u * 4) % 1, fy: (v * 3) % 1, r: hash(Math.floor(u * 4), Math.floor(v * 3), 5) };
      const k = sm(0.006, 0.016, Math.min(edge(c.fx) * 1.2, edge(c.fy) * 1.6));
      o.l = (0.95 + c.r * 0.08) * (0.5 + 0.5 * k); o.h = k; break;
    }
    case SURF.slate: case SURF.shingle: {
      const sl = s === SURF.slate, c = bond(u, v, sl ? 10 : 8, 16, s);
      const k = sm(0.0, 0.04, edge(c.fx));
      o.l = (sl ? 0.8 + c.r * 0.4 : 0.86 + c.r * 0.24) * (0.88 + g * 0.24) * (0.7 + 0.3 * sm(1, 0.75, c.fy)) * (0.75 + 0.25 * k);
      o.h = (1 - c.fy) * 0.8 * k + g * 0.2; o.t = c.r2; break;
    }
    case SURF.membrane: {
      const k = sm(0, 0.01, edge((u * 4) % 1));
      o.l = (0.82 + fbm(u, v, 3, 11) * 0.3) * (0.95 + g * 0.1) * (0.9 + 0.1 * k); o.h = 1 - k * 0.5 + n * 0.2; break;
    }
    case SURF.seam: {
      const f = (u * 6) % 1, k = sm(0.05, 0.0, edge(f));
      o.h = k; o.l = (0.94 + hash(Math.floor(u * 6), 3) * 0.08) * (0.9 + n * 0.18) * (1 + k * 0.1); break;
    }
    case SURF.wood: {
      const f = (u * 16) % 1, i = Math.floor(u * 16);
      o.l = (0.8 + hash(i, 4) * 0.3) * (0.85 + vnoise(u, v, 128, 8, 6) * 0.3) * (0.6 + 0.4 * sm(0, 0.06, edge(f))); o.h = sm(0, 0.06, edge(f)); break;
    }
    case SURF.tile: {
      const x = u * 10, y = v * 8, f = x % 1, fy = y % 1, r = hash(Math.floor(x), Math.floor(y), 8);
      o.h = Math.sin(f * Math.PI) * 0.8 + (1 - fy) * 0.2; o.l = (0.82 + r * 0.32) * (0.65 + 0.35 * sm(1, 0.8, fy)) * (0.75 + 0.25 * Math.sin(f * Math.PI)); o.t = r; break;
    }
    case SURF.glass: {
      const k = sm(0.02, 0.04, Math.min(edge((u * 3) % 1), edge((v * 2) % 1) * 1.5));
      o.l = 0.8 + n * 0.4; o.m = 1 - k; o.h = 1 - k; break;
    }
    case SURF.gravel: case SURF.foliage: {
      const q = vnoise(u, v, 96, 96, 12), q2 = vnoise(u, v, 48, 48, 13);
      o.l = 0.7 + q * 0.35 + q2 * 0.2 + (n - 0.5) * 0.3; o.h = q * 0.6 + q2 * 0.4; o.t = q2; break;
    }
    case SURF.stucco_timber: {
      const x = (u * 4) % 1, lower = v < 0.4, brace = lower && Math.abs(((u * 2) % 1) - v / 0.4) < 0.07;
      const beam = edge(x) < 0.12 && !lower || Math.abs(v - 0.4) < 0.03 || v < 0.03 || brace || (lower && edge((u * 2) % 1) < 0.06);
      o.l = beam ? 0.32 : 1.12 + n * 0.1; o.h = beam ? 1 : g * 0.3; break;
    }
    case SURF.panel_translucent: {
      const k = Math.min(edge((u * 8) % 1), edge((v * 4) % 1) * 2);
      o.l = 0.85 + 0.15 * sm(0, 0.05, k) - 0.3 * (1 - sm(0, 0.01, edge((u * 2) % 1))); o.h = 0.5; break;
    }
    case SURF.louver: { const f = (v * 12) % 1; o.h = f; o.l = 0.45 + 0.6 * sm(0.1, 0.5, f); break; }
    case SURF.door: {
      const px = Math.abs(u - 0.5), inX = sm(0.32, 0.3, px);
      const p = inX * Math.max(sm(0.08, 0.1, v) * sm(0.44, 0.42, v), sm(0.54, 0.56, v) * sm(0.92, 0.9, v));
      o.h = 1 - p * 0.6; o.l = (1 - p * 0.15) * (0.94 + vnoise(u, v, 64, 4, 2) * 0.1); break;
    }
    default: o.l = 0.96 + n * 0.08; o.h = 0.5 + g * 0.05;
  }
}

const toLin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 8193 }, (_, i) => Math.min(255, Math.floor(Math.sqrt((i + 0.5) / 8192) * 255)));
const enc = (r: number) => (r >= 2.5 ? 255 : r > 0 ? ENC[(r * 3276.8) | 0] : 0);

type Bytes = Uint8Array | Uint8ClampedArray;
export interface Source { data: Bytes; width: number; height: number; flipY: boolean }
export interface LayerJob { s: number; tile: number; rough: number; like?: number; floor?: number; hue: number; lay?: LayJob; from?: { map: Source; normal: Source | null; orm: Source | null; roughness: number; metalness: number; tile: [number, number] } }
export interface TextureJob { N: number; count: number; layers: LayerJob[] }
export interface Texels { N: number; layers: number; alb: Uint8Array; det: Uint8Array; noise: Uint8Array; table: Float32Array }

export function recipe(s: number) {
  const ex = EXTRA_OF.get(s);
  return ex ? { key: ex[1] as string | undefined, need: ex[2] as string | undefined, like: ex[3] as number | undefined, floor: ex[4] as number | undefined, hue: ex[5] ?? 0.5, extra: true }
    : { key: SHARED[s] as string | undefined, need: NEEDS[s] as string | undefined, like: undefined, floor: undefined, hue: 0.5, extra: false };
}

function pixels(t: Source | null, n: number): Bytes | null {
  if (t) {
    const { data, width: w, height: h } = t;
    if (w === n && h === n && !t.flipY) return data;
    const out = new Uint8Array(n * n * 4), k = Math.max(1, Math.floor(w / n)), row = w * 4, inv = 1 / (k * k);
    for (let y = 0; y < n; y++) {
      const sy0 = Math.floor((y * h) / n), sy = t.flipY ? h - k - sy0 : sy0;
      for (let x = 0; x < n; x++) {
        let r = 0, g = 0, b = 0, a = 0, p = (sy * w + Math.floor((x * w) / n)) * 4;
        for (let j = 0; j < k; j++, p += row) for (let i = 0, q = p; i < k; i++, q += 4) { r += data[q]; g += data[q + 1]; b += data[q + 2]; a += data[q + 3]; }
        const o = (y * n + x) * 4;
        out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv; out[o + 3] = a * inv;
      }
    }
    return out;
  }
  return null;
}

export const NOISE = 256;

export const bakeTexels = (job: TextureJob): Texels => withUnits(job, bakeLayers(job));

function bakeLayers({ N, count, layers }: TextureJob): Texels {
  const slot = new Map(layers.map((x, i) => [x.s, i]));
  const L = layers.length, stride = N * N * 4, made = new Map<number, number[]>();
  const alb = new Uint8Array(stride * L), det = new Uint8Array(stride * L), table = new Float32Array(count * 4);
  const hgt = new Float32Array(N * N), nz0 = new Float32Array(N * N), nz1 = new Float32Array(N * N), o: Out = { l: 1, h: 0, m: 0, t: 0 };
  const strength: Record<number, number> = { [SURF.brick]: 2.2, [SURF.siding]: 3, [SURF.tile]: 5, [SURF.seam]: 3, [SURF.slate]: 2.5, [SURF.shingle]: 2, [SURF.louver]: 4 };
  const drawn = new Map<number, number>();
  for (const [at, { s, tile, rough, like, floor, hue: hueK, from: given, lay }] of layers.entries()) {
    const info = given && lay ? relay(given, lay) : given;
    const base = at * stride, glow = s === SURF.panel_translucent ? 1 : 0;
    made.set(s, [1 / tile, 1 / tile, at, glow]);
    const A = info ? pixels(info.map, N)! : null;
    if (A && info) {
      const Nm = pixels(info.normal, N), O = pixels(info.orm, N);
      let m0 = 0, m1 = 0, m2 = 0, mr = 0;
      for (let i = 0; i < stride; i += 4) { m0 += toLin[A[i]]; m1 += toLin[A[i + 1]]; m2 += toLin[A[i + 2]]; if (O) mr += O[i + 1]; }
      const inv = 1 / (N * N), mean = [m0 * inv, m1 * inv, m2 * inv];
      mr *= inv;
      const ml = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2] || 1;
      const floorR = 255 * (floor !== undefined ? floor : s === SURF.louver ? 0.48 : s === SURF.tile ? 0.7 : s === SURF.metal ? 0.4 : s === SURF.panel || s === SURF.seam || s === SURF.copper ? 0.62 : s === SURF.plain || s === SURF.siding ? 0.7 : s === SURF.slate ? 0.68 : 0.78);
      const rk = O ? (info.roughness * 255) / Math.max(mr, 5) : 0;
      const keep = (1 - hueK) / ml, hr = hueK / Math.max(mean[0], 0.004), hg = hueK / Math.max(mean[1], 0.004), hb = hueK / Math.max(mean[2], 0.004);
      const lr = 0.2126 * keep, lg = 0.7152 * keep, lb = 0.0722 * keep, flatR = info.roughness * 255, met = (s === SURF.panel ? 0.1 : Math.min(0.5, info.metalness)) * 255;
      for (let i = 0, j = base; i < stride; i += 4, j += 4) {
        const r = toLin[A[i]], g = toLin[A[i + 1]], b = toLin[A[i + 2]], l = lr * r + lg * g + lb * b;
        alb[j] = enc(l + hr * r); alb[j + 1] = enc(l + hg * g); alb[j + 2] = enc(l + hb * b);
        alb[j + 3] = O ? 102 + O[i] * 0.6 : 255;
        det[j] = Nm ? Nm[i] : 128; det[j + 1] = Nm ? Nm[i + 1] : 128;
        const rv = O ? O[i + 1] * rk : flatR;
        det[j + 2] = rv > 255 ? 255 : rv > floorR ? rv : floorR;
        det[j + 3] = met;
      }
      made.set(s, [1 / info.tile[0], 1 / info.tile[1], at, glow]);
      continue;
    }
    const kind = like ?? LIKE[s] ?? s, twin = drawn.get(kind);
    if (twin !== undefined) {
      alb.copyWithin(base, twin, twin + stride); det.copyWithin(base, twin, twin + stride);
      for (let i = base; i < base + stride; i += 4) det[i + 2] = rough * 255;
      continue;
    }
    if (kind !== SURF.glass) drawn.set(kind, base);
    const coarse = field(nz0, N, fb(4, kind)), grain = field(nz1, N, [[128, kind + 3, 1]]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      texel(kind, (x + 0.5) / N, (y + 0.5) / N, o, coarse[y * N + x], grain[y * N + x]);
      const i = base + (y * N + x) * 4, hue = (o.t - 0.5) * 0.12, l = o.l * o.l * (1 + o.m * 0.6);
      alb[i] = enc(l * (1 + hue)); alb[i + 1] = enc(l * (1 + o.m * 0.3)); alb[i + 2] = enc(l * (1 - hue) * (1 + o.m * 0.4)); alb[i + 3] = 255;
      det[i + 2] = (kind === SURF.glass ? rough + o.m * 0.4 : rough) * 255;
      det[i + 3] = (kind === SURF.glass ? 0.6 * (1 - o.m) : kind === SURF.metal ? 0.5 : kind === SURF.seam ? 0.3 : 0) * 255;
      hgt[y * N + x] = o.h;
    }
    const k = ((strength[kind] ?? 1.5) * N) / 512;
    for (let y = 0; y < N; y++) {
      const r0 = y * N, up = ((y + 1) % N) * N, dn = ((y + N - 1) % N) * N;
      for (let x = 0; x < N; x++) {
        const dx = (hgt[r0 + (x + 1 < N ? x + 1 : 0)] - hgt[r0 + (x ? x - 1 : N - 1)]) * k, dy = (hgt[up + x] - hgt[dn + x]) * k;
        const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = base + (r0 + x) * 4;
        det[i] = 127.5 - dx * l; det[i + 1] = 127.5 - dy * l;
      }
    }
  }

  for (let s = 0; s < count; s++) { const like = EXTRA_OF.get(s)?.[3] ?? SURF.plain; table.set(slot.has(s) ? made.get(s)! : made.get(slot.has(like) ? like : SURF.plain)!, s * 4); }

  const M = NOISE, nd = new Uint8Array(M * M * 4);
  const n1 = field(new Float32Array(M * M), M, fb(4, 21), 0), n2 = field(new Float32Array(M * M), M, fb(8, 31), 0);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const i = (y * M + x) * 4, u = x / M, v = y / M;
    nd[i] = n1[y * M + x] * 255; nd[i + 1] = n2[y * M + x] * 255; nd[i + 2] = vnoise(u, v, 32, 2, 41) * 255; nd[i + 3] = 255;
  }
  lattices.clear();
  return { N, layers: L, alb, det, noise: nd, table };
}
