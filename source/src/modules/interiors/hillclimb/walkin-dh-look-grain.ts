import * as THREE from 'three/webgpu';
import type { Family } from './walkin-dh-look-shape.ts';

const N = 256;
export const GRAIN_M: Record<Family, number> = { stone: 1.2, concrete: 1.2, brick: 0.8, wood: 1.2, tile: 1.2, carpet: 0.6 };
export const GRAIN_MEAN = 0.72;

const hash = (x: number, y: number, s: number) => { let h = Math.imul(x * 374761393 + y * 668265263 + s * 1442695041, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x: number, y: number, px: number, py: number, s: number) {
  const fx = x * px, fy = y * py, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const at = (p: number, q: number) => hash(((p % px) + px) % px, ((q % py) + py) % py, s);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}
const fbm = (x: number, y: number, p: number, s: number) => noise(x, y, p, p, s) * 0.5 + noise(x, y, p * 2, p * 2, s + 1) * 0.3 + noise(x, y, p * 4, p * 4, s + 2) * 0.2;

function texel(f: Family, x: number, y: number, i: number, j: number): [number, number] {
  const speck = hash(i, j, 7);
  switch (f) {
    case 'stone': {
      const chip = noise(x, y, 64, 64, 3), fine = hash(i >> 1, j >> 1, 5);
      const c = 1 + (fbm(x, y, 4, 1) - 0.5) * 0.12 + (chip > 0.74 ? -0.16 : chip < 0.24 ? 0.08 : 0) + (fine > 0.95 ? -0.1 : 0);
      return [c, 0.5 + (speck - 0.5) * 0.05];
    }
    case 'concrete': { const b = fbm(x, y, 4, 11), c = 1 + (b - 0.5) * 0.22 + (speck - 0.5) * 0.14 - (speck > 0.985 ? 0.3 : 0); return [c, b * 0.5 + speck * 0.25]; }
    case 'brick': {
      const rows = 10, cols = 4, r = Math.floor(y * rows), u = x * cols + (r % 2) * 0.5, c = Math.floor(u), fu = u - c, fv = y * rows - r;
      const joint = fu < 0.05 || fv < 0.13, tone = 0.85 + hash(c % cols, r, 21) * 0.3;
      return joint ? [1.35, 0] : [tone * (0.92 + speck * 0.16), 0.8 + speck * 0.1];
    }
    case 'wood': {
      const boards = 8, r = Math.floor(y * boards), fv = y * boards - r, shift = hash(r, 0, 31), u = (x + shift) % 1;
      const tone = 0.86 + hash(r, 1, 32) * 0.28, grain = noise(u, y, 4, 128, 33 + r) * 0.6 + noise(u, y, 12, 256, 40) * 0.4;
      const seam = fv < 0.04 || u < 0.004;
      return seam ? [0.6, 0.2] : [tone * (0.85 + grain * 0.3), 0.6 + grain * 0.08];
    }
    case 'tile': {
      const n = 4, c = Math.floor(x * n), r = Math.floor(y * n), fu = x * n - c, fv = y * n - r, joint = fu < 0.02 || fv < 0.02;
      return joint ? [0.62, 0] : [0.95 + hash(c, r, 51) * 0.1 + (fbm(x, y, 8, 52) - 0.5) * 0.06, 0.8];
    }
    case 'carpet': { const w = noise(x, y, 128, 128, 61); return [0.82 + w * 0.25 + speck * 0.12, w]; }
    default: { const never: never = f; return never; }
  }
}

const made = new Map<Family, { map: THREE.Texture; normal: THREE.Texture }>();
const enc = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

function texture(d: Uint8Array, srgb: boolean, name: string) {
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.name = name; t.needsUpdate = true;
  return t;
}

export function grainOf(f: Family) {
  let g = made.get(f);
  if (g) return g;
  const c = new Float32Array(N * N), h = new Float32Array(N * N);
  let sum = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const [a, b] = texel(f, i / N, j / N, i, j); c[j * N + i] = a; h[j * N + i] = b; sum += a; }
  const k = (GRAIN_MEAN * N * N) / sum, A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4);
  const H = (i: number, j: number) => h[((j + N) % N) * N + ((i + N) % N)];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (j * N + i) * 4, v = enc(c[j * N + i] * k);
    A[o] = A[o + 1] = A[o + 2] = v; A[o + 3] = 255;
    const dx = (H(i - 1, j) - H(i + 1, j)) * 1.5, dy = (H(i, j - 1) - H(i, j + 1)) * 1.5, l = Math.hypot(dx, dy, 1);
    B[o] = (dx / l) * 127 + 128; B[o + 1] = (dy / l) * 127 + 128; B[o + 2] = (1 / l) * 127 + 128; B[o + 3] = 255;
  }
  made.set(f, (g = { map: texture(A, true, `walkin-steps-${f}`), normal: texture(B, false, `walkin-steps-${f}-n`) }));
  return g;
}
