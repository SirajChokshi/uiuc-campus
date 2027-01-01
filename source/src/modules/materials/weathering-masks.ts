
import { blur, clamp, fbm, rng } from './gen.ts';
import { findLayout } from './layout.ts';

export const SLICES = 2;
const byte = (v: number) => (clamp(v) * 255 + 0.5) | 0;

export function packMasks(n: number, field: Uint8Array, runoff: Uint8Array, grain: Uint8Array): Uint8Array {
  const size = n * n * 4, out = new Uint8Array(size * SLICES);
  for (let i = 0; i < size; i += 4) {
    out[i] = field[i]; out[i + 1] = field[i + 1]; out[i + 2] = field[i + 2]; out[i + 3] = grain[i];
    out[size + i] = runoff[i]; out[size + i + 1] = runoff[i + 1]; out[size + i + 2] = runoff[i + 2]; out[size + i + 3] = grain[i + 1];
  }
  return out;
}

function drips(n: number, count: number, r: () => number, lo: number, wide: number): Float32Array {
  const out = new Float32Array(n).fill(lo * 0.4);
  for (let i = 0; i < count; i++) {
    const c = r() * n, w = Math.max(1, (0.3 + r()) * wide * n), len = lo + (0.95 - lo) * r() * r();
    for (let d = -Math.ceil(w); d <= w; d++) { const k = (Math.round(c + d) + n) % n; out[k] = Math.max(out[k], len * Math.sqrt(Math.max(0, 1 - (d / w) ** 2))); }
  }
  return out;
}

export function drawMasks(n = 256): Uint8Array {
  const size = n * n * 4, out = new Uint8Array(size * SLICES), r = rng(77);
  const a = fbm(n, 4, 5, 201), b = fbm(n, 5, 5, 202), c = fbm(n, 6, 6, 203, 6, 0.62), d = fbm(n, 24, 4, 204, 3, 0.6), e = fbm(n, 16, 4, 205, 16, 0.7);
  const d0 = drips(n, 90, r, 0.3, 0.012), d1 = drips(n, 45, r, 0.15, 0.014), g = drips(n, 50, r, 0.4, 0.04);
  for (let y = 0; y < n; y++) {
    const t = 1 - (y + 0.5) / n, end = clamp((0.98 - t) / 0.16);
    for (let x = 0; x < n; x++) {
      const i = y * n + x, o = i * 4, run = (l: number) => clamp((l - t) / (l * 0.8) + d[i] * 0.18) * end;
      out[o] = byte(0.5 + a[i] * 0.2); out[o + 1] = byte(0.5 + b[i] * 0.2); out[o + 2] = byte(0.5 + c[i] * 0.2); out[o + 3] = byte(0.5 + d[i] * 0.22);
      out[size + o] = byte(run(d0[x]) * clamp(0.7 + e[i] * 0.25));
      out[size + o + 1] = byte(run(d1[x]) * clamp(0.6 + e[(i + n * 37) % (n * n)] * 0.3));
      out[size + o + 2] = byte(clamp((g[x] - t) * 3 + c[i] * 0.2) * end * 0.8);
      out[size + o + 3] = byte(0.5 + e[i] * 0.22);
    }
  }
  return out;
}


export type Tiling =
  | { kind: 'free' }
  | { kind: 'courses'; joints: number[]; step?: number }
  | { kind: 'cells'; cols: number; rows: number; u: number; v: number };
export type TilingWant = 'free' | 'bond' | 'planks' | 'grid' | 'auto';
type Pixels = Uint8Array | Uint8ClampedArray;

function bondLag(a: Pixels, n0: number): number | undefined {
  const n = Math.min(256, n0), k = n0 / n, rows = 32, d = new Float32Array(rows * n);
  const at = (x: number, y: number) => { let v = 0; for (let i = 0; i < k; i++) v += a[(y * n0 + x * k + i) * 4 + 1]; return v / k; };
  for (let r = 0; r < rows; r++) {
    const y = Math.floor(((r + 0.37) / rows) * n0);
    for (let x = 0; x < n; x++) d[r * n + x] = at((x + 1) % n, y) - at((x + n - 1) % n, y);
  }
  let zero = 0; for (const v of d) zero += v * v;
  if (!zero) return undefined;
  const corr = (lag: number) => {
    const l = Math.floor(lag), t = lag - l; let c = 0;
    for (let r = 0; r < rows; r++) for (let x = 0, o = r * n; x < n; x++) c += d[o + x] * (d[o + ((x + l) % n)] * (1 - t) + d[o + ((x + l + 1) % n)] * t);
    return c / zero;
  };
  let best = 0;
  const seen: number[] = [];
  for (let c = 2; c <= 16; c++) { seen[c] = corr(n / c); best = Math.max(best, seen[c]); }
  if (best > 0.3) for (let c = 16; c >= 2; c--) if (seen[c] > best * 0.9) return 1 / c;
  return undefined;
}

export function findTiling(albedo: Pixels, normal: Pixels, orm: Pixels | null, n: number, want: TilingWant): Tiling | undefined {
  if (want === 'free') return { kind: 'free' };
  const u8 = (d: Pixels) => new Uint8Array(d.buffer, d.byteOffset, d.length);
  const b = { size: n, albedo: u8(albedo), normal: u8(normal), orm: orm ? u8(orm) : new Uint8Array(n * n * 4).fill(0), mean: [0.5, 0.5, 0.5] as [number, number, number], meanRough: 0.8, meanMetal: 0 };
  if (want === 'grid' || want === 'auto') {
    const g = findLayout(b, 'grid');
    if (g && 'cols' in g) return g.cols.count * g.rows.count > 1 ? { kind: 'cells', cols: g.cols.count, rows: g.rows.count, u: g.cols.phase, v: g.rows.phase } : undefined;
  }
  if (want === 'grid') return undefined;
  if (want === 'auto') return findLayout(b, 'courses') ? undefined : { kind: 'free' };
  const c = findLayout(b, 'courses');
  if (!c || !('joints' in c)) return undefined;
  const step = want === 'bond' ? bondLag(albedo, n) : 0;
  return step === undefined ? undefined : { kind: 'courses', step, joints: [0, 1, 2, 3].map((i) => c.joints[Math.floor((i * c.joints.length) / 4)]) };
}

export function flattenTile(albedo: Pixels, n: number, strength = 0.7, size = 32): Float32Array {
  const g = new Float32Array(size * size), k = Math.max(1, Math.floor(n / size)), dec = Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
  for (let y = 0; y < size * k; y++) for (let x = 0; x < size * k; x++) { const i = (y * n + x) * 4; g[((y / k) | 0) * size + ((x / k) | 0)] += dec[albedo[i]] + 2 * dec[albedo[i + 1]] + dec[albedo[i + 2]]; }
  const soft = blur(blur(g, size, size / 8), size, size / 8), mean = soft.reduce((s, v) => s + v, 0) / soft.length;
  return mean > 0 ? soft.map((v) => clamp((mean / Math.max(v, 1e-6)) ** strength, 0.75, 1.33)) : soft.fill(1);
}
