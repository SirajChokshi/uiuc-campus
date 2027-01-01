import * as THREE from 'three/webgpu';
import { compressFinal } from '../../../core/slim/compress-final.ts';
import type { Assets } from '../../../core/assets.ts';
import { keepTrying } from '../../../core/texture-retry.ts';
import type { Quality } from '../../../core/types.ts';
import { clamp, rng, smooth } from '../util.ts';

export const MAPS = ['detail', 'relief', 'stains', 'basecolor', 'normal2', 'data'] as const;
type MapName = (typeof MAPS)[number];
export type WearTextures = Record<MapName, THREE.Texture>;
const RES: Record<Quality, number> = { low: 256, medium: 512, high: 1024, ultra: 1024 };

export async function wearTextures(assets: Assets, q: Quality, later?: (t: WearTextures) => void): Promise<WearTextures> {
  const e = assets.get('roadwear_textures'), res = RES[q] ?? 512;
  const maps = e?.extra?.roadwear === 1 ? (e.lods?.find((l) => l.resolution === res)?.maps ?? e.maps) : undefined;
  const fetchAll = async () => (maps ? Promise.all(MAPS.map((m) => (maps[m] ? assets.texture(maps[m]) : null))) : []);
  const got = await fetchAll();
  if (later && maps && MAPS.every((m) => maps[m]) && !got.every(Boolean)) keepTrying(async () => { const g = await fetchAll(); return g.every(Boolean) ? g : null; }, (g) => later(dress(g, q)));
  return dress(got, q);
}

function dress(got: (THREE.Texture | null)[], q: Quality): WearTextures {
  const out = {} as WearTextures, made = got.length && got.every(Boolean) ? null : drawTextures(q === 'low' ? 128 : 256);
  MAPS.forEach((m, i) => {
    let t: THREE.Texture;
    if (made) { const [d, w, h] = made[m]; t = new THREE.DataTexture(d, w, h); } else t = got[i]!.clone();
    out[m] = setup(t, m, q);
    if (m !== 'detail' && m !== 'relief') compressFinal(out[m]);
  });
  return out;
}

export function blankTextures(q: Quality): WearTextures {
  const out = {} as WearTextures, v = [255, 128, 128, 255];
  for (const m of MAPS) out[m] = setup(new THREE.DataTexture(new Uint8Array([...v, ...v, ...v, ...v]), 2, 2), m, q);
  return out;
}

function setup(t: THREE.Texture, m: MapName, q: Quality) {
  t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = m === 'detail' || m === 'relief' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = m === 'basecolor' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = q === 'low' ? 2 : 8; t.needsUpdate = true;
  return t;
}

type Img = [Uint8Array, number, number];
const R = rng(4242);

function field(n: number, period: number, octaves = 4, gain = 0.5) {
  const out = new Float32Array(n * n);
  let amp = 1;
  for (let o = 0; o < octaves; o++, period *= 2, amp *= gain) {
    const P = period, g = Float32Array.from({ length: P * P }, R);
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * P, j = Math.floor(fy), v = fy - j, b = v * v * (3 - 2 * v), r0 = (j % P) * P, r1 = ((j + 1) % P) * P;
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * P, i = Math.floor(fx), u = fx - i, a = u * u * (3 - 2 * u), c0 = i % P, c1 = (i + 1) % P;
        out[y * n + x] += amp * ((g[r0 + c0] * (1 - a) + g[r0 + c1] * a) * (1 - b) + (g[r1 + c0] * (1 - a) + g[r1 + c1] * a) * b);
      }
    }
  }
  return even(out);
}
function even(f: Float32Array) {
  const idx = Uint32Array.from({ length: f.length }, (_, i) => i).sort((a, b) => f[a] - f[b]), out = new Float32Array(f.length);
  idx.forEach((i, k) => { out[i] = k / (f.length - 1); });
  return out;
}
function cells(n: number, c: number, warp: Float32Array, warp2: Float32Array, w: number) {
  const pts = Float32Array.from({ length: c * c * 2 }, R), out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x / n) * c + warp[y * n + x] * 0.6 + c, py = (y / n) * c + warp2[y * n + x] * 0.6 + c, i = Math.floor(px), j = Math.floor(py);
    let d1 = 9, d2 = 9;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      const k = ((b % c) * c + (a % c)) * 2, d = Math.hypot(a + pts[k] - px, b + pts[k + 1] - py);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    out[y * n + x] = 1 - smooth(w * 0.3, w, d2 - d1);
  }
  return out;
}
const pack = (w: number, h: number, f: (x: number, y: number, o: number[]) => void): Img => {
  const d = new Uint8Array(w * h * 4), o = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    f(x, y, o);
    const k = (y * w + x) * 4;
    d[k] = clamp(o[0], 0, 1) * 255; d[k + 1] = clamp(o[1], 0, 1) * 255; d[k + 2] = clamp(o[2], 0, 1) * 255; d[k + 3] = 255;
  }
  return [d, w, h];
};

function drawTextures(n: number): Record<MapName, Img> {
  const broad = field(n, 4, 5, 0.6), fine = field(n, n / 4, 2), grime = field(n, 4, 5, 0.65), w2 = field(n, 8, 3);
  const net = cells(n, 14, grime, w2, 0.09), flakes = cells(n, 12, w2, grime, 0.06);
  const erosion = even(broad.map((v, i) => v * 0.8 + fine[i] * 0.45 - flakes[i] * (w2[i] > 0.45 ? 0.5 : 0)));
  const H = (x: number, y: number) => fine[((y + n) % n) * n + ((x + n) % n)];
  const fat = net.map((v, i) => v * smooth(0.15, 0.35, broad[i]));
  const S = n / 2, cols = Array.from({ length: 512 }, R);
  const blobs = Array.from({ length: 12 }, () => Array.from({ length: 60 }, () => [(R() - 0.5) * 0.9, (R() - 0.5) * 0.9, R()]));
  const stain = (i: number, x: number, y: number, k: number) => {
    const r = Math.hypot(x, y), g = grime[k], env = smooth(1, 0.6, r + (g - 0.5) * 0.3) * smooth(1, 0.8, r);
    const spots = (count: number, r0: number, r1: number, soft: number) => { let m = 0; for (let q = 0; q < count; q++) { const [bx, by, t] = blobs[i][q], rr = r0 + (r1 - r0) * t * t; m += (1 - smooth(rr * (1 - soft), rr, Math.hypot(x - bx * 0.8, y - by) + (g - 0.5) * rr * 0.8)) * (0.5 + t * 0.5); } return m; };
    if (i < 2) return (1 - Math.exp(-spots(7, 0.25, 0.6, 0.5) * 1.3)) * (0.7 + fine[k] * 0.5) * env;
    if (i < 4) return Math.min(1, spots(i === 2 ? 50 : 18, 0.015, i === 2 ? 0.07 : 0.12, 0.4)) * env;
    if (i < 6) return fat[k] * env;
    if (i < 8) return flakes[k] * env * smooth(0.3, 0.6, broad[k]);
    if (i === 8) return smooth(0.6, 1, cols[Math.floor((x + 1) * 60)]) * env * 0.8;
    if (i === 10) return cols[Math.floor((y + 1) * 40)] * env * 0.7;
    return smooth(0.3, 1, erosion[k] * 0.4 + broad[k] * 0.7) * env;
  };
  const shape = (i: number, x: number, y: number): [number, number, number] => {
    const r = Math.hypot(x, y), e = 1 - Math.max(Math.abs(x), Math.abs(y));
    const ring = (a: number, b: number) => smooth(a, a + 0.03, r) * smooth(b, b - 0.03, r);
    if (i < 3 || i === 5) {
      const s = i === 0 ? 9 : i === 1 ? 6 : 12, u = ((x + y) * s) % 1, v = ((x - y) * s) % 1;
      const bump = i === 5 ? smooth(0.3, 0.25, r) : i === 1 ? smooth(0.7, 0.9, Math.cos(Math.atan2(y, x) * 8) * 0.5 + 0.5) * ring(0.2, 0.7) : smooth(0.35, 0.25, Math.hypot(Math.abs(u) - 0.5, Math.abs(v) - 0.5)) * ring(0, 0.7);
      return [0.5 + bump * 0.35 + ring(0.8, 0.93) * 0.4 - ring(0.74, 0.8) * 0.5, smooth(0.94, 0.92, r), 0];
    }
    if (i < 5) {
      const bars = i === 3 ? 7 : 14, solid = Math.max(smooth(0.16, 0.14, e), smooth(0.6, 0.45, Math.abs((((y + 1) / 2) * bars) % 1 - 0.5) * 2), smooth(0.06, 0.04, Math.abs(x)));
      return [solid * 0.9, smooth(0.01, 0.03, e), 1 - solid];
    }
    if (i === 6) return [0.55 + smooth(0.3, 0.2, Math.hypot(((x + 1) * 8) % 1 - 0.5, ((y + 1) * 8) % 1 - 0.5)) * 0.3 * smooth(0.35, 0.4, e), smooth(0.2, 0.22, e), 0];
    const g = grime[Math.floor(((y + 1) / 2) * 0.5 * n) * n + Math.floor(((x + 1) / 2) * 0.5 * n)];
    return [smooth(0.7, 0.5, r) * -0.5 + 0.8, smooth(0.75, 0.7, r + (g - 0.5) * 0.6), 0];
  };
  const W = S * 4, hs = new Float32Array(W * S * 2), cs = new Float32Array(W * S * 2), os = new Float32Array(W * S * 2);
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < W; x++) [hs[y * W + x], cs[y * W + x], os[y * W + x]] = shape(Math.floor(x / S) + 4 * Math.floor(y / S), ((x % S) + 0.5) / S * 2 - 1, ((y % S) + 0.5) / S * 2 - 1);
  const G = (x: number, y: number) => fine[(y % n) * n + (x % n)], spall = (x: number, y: number) => Math.floor(x / S) === 3 && y >= S;
  return {
    detail: pack(n, n, (x, y, o) => { const k = y * n + x; o[0] = erosion[k]; o[1] = grime[k]; o[2] = 0.5 + (fine[k] - 0.5) * 0.5; }),
    relief: pack(n, n, (x, y, o) => { o[0] = 0.5 - (H(x + 1, y) - H(x - 1, y)) * 0.15; o[1] = 0.5 - (H(x, y + 1) - H(x, y - 1)) * 0.15; o[2] = fat[y * n + x]; }),
    stains: pack(n, n, (x, y, o) => {
      const c = Math.floor(x / S) + 2 * Math.floor(y / S), u = ((x % S) + 0.5) / S * 2 - 1, v = ((y % S) + 0.5) / S * 2 - 1;
      for (let ch = 0; ch < 3; ch++) o[ch] = stain(c * 3 + ch, u, v, ((y + ch * 61) % n) * n + ((x + ch * 97 + c * 13) % n));
    }),
    basecolor: pack(W, S * 2, (x, y, o) => { const k = y * W + x, t = (0.12 + hs[k] * 0.2 + (G(x, y) - 0.5) * 0.06) * (1 - os[k] * 0.88); o[0] = t * 1.08; o[1] = t; o[2] = t * 0.95; }),
    normal2: pack(W, S * 2, (x, y, o) => { const k = y * W + x, s = S / 40; o[0] = 0.5 - ((hs[k + 1] ?? 0) - (hs[k - 1] ?? 0)) * s * 0.25; o[1] = 0.5 - ((hs[k + W] ?? hs[k]) - (hs[k - W] ?? hs[k])) * s * 0.25; o[2] = 1; }),
    data: pack(W, S * 2, (x, y, o) => { const k = y * W + x, top = smooth(0.6, 0.85, hs[k]), iron = spall(x, y) ? 0 : 1 - os[k]; o[0] = cs[k]; o[1] = iron > 0.5 ? 0.75 - top * 0.3 : 0.95; o[2] = iron * (0.2 + top * 0.4); }),
  };
}
