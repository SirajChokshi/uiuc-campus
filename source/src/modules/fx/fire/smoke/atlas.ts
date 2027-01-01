
import * as THREE from 'three/webgpu';
import { seeded } from '../noise.ts';

export const GRID = 3;
export const TILES = GRID * GRID;
export const WISPS = 6;

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function valueNoise(n: number, r: () => number) {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = ix & (n - 1), x1 = (ix + 1) & (n - 1), y0 = (iy & (n - 1)) * n, y1 = ((iy + 1) & (n - 1)) * n;
    const p = a[y0 + x0] + (a[y0 + x1] - a[y0 + x0]) * u, q = a[y1 + x0] + (a[y1 + x1] - a[y1 + x0]) * u;
    return p + (q - p) * v;
  };
}

function blur(src: Float32Array, n: number, r: number) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), k = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += src[j * n + Math.min(n - 1, Math.max(0, d))];
    for (let i = 0; i < n; i++) {
      tmp[j * n + i] = s * k;
      s += src[j * n + Math.min(n - 1, i + r + 1)] - src[j * n + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += tmp[Math.min(n - 1, Math.max(0, d)) * n + i];
    for (let j = 0; j < n; j++) {
      out[j * n + i] = s * k;
      s += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i];
    }
  }
  return out;
}

function lobes(r: () => number, wisp: boolean) {
  const out: number[] = [0, 0, 0, wisp ? 0.35 : 0.36];
  const grow = (x: number, y: number, z: number, s: number, depth: number) => {
    const n = depth === 0 ? 6 : depth === 1 ? 5 : depth === 2 ? 4 : 3, turn = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + r() * 0.6) / n) * Math.PI * 2, h = depth === 0 ? 0.05 + r() * 0.6 : 0.25 + r() * 0.6, c = Math.sqrt(1 - h * h);
      const k = s * (depth === 0 ? 0.55 + r() * 0.3 : depth === 1 ? 0.48 + r() * 0.12 : 0.4 + r() * 0.1), d = s * (depth === 0 ? 0.8 + r() * 0.4 : 0.8);
      let px = x + Math.cos(a) * c * d, py = y + Math.sin(a) * c * d;
      const pz = z + h * d, e = Math.hypot(px, py) + k;
      if (e > 0.72) { const f = Math.max(0, 0.72 - k) / Math.hypot(px, py); px *= f; py *= f; }
      out.push(px, py, pz, k);
      if (depth < 3) grow(px, py, pz, k, depth + 1);
    }
  };
  grow(0, 0, 0, out[3], 0);
  return out;
}

export const RIM = 0.42;
const WARP = 0.045;

function enclose(edge: Float32Array, out: Float32Array, at: number) {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, b = a + Math.PI / 4, d = Math.min(RIM, edge[k] + WARP), e = Math.min(RIM, edge[(k + 1) & 7] + WARP);
    const det = Math.sin(Math.PI / 4);
    out[at + k * 2] = (d * Math.sin(b) - e * Math.sin(a)) / det;
    out[at + k * 2 + 1] = (e * Math.cos(a) - d * Math.cos(b)) / det;
  }
}

export function puffData(cell: number) {
  const size = cell * GRID, shape = new Uint8Array(size * size * 4), outline = new Float32Array(TILES * 16);
  for (let t = 0; t < TILES; t++) {
    const r = seeded(31 + t * 17), wisp = t >= WISPS, noise = valueNoise(64, r);
    const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2 + 7, y * 2 + 3) * 0.27 + noise(x * 4 + 1, y * 4 + 9) * 0.15 + noise(x * 8 + 5, y * 8 + 2) * 0.08;
    const n2 = cell * cell, H = new Float32Array(n2), S = new Float32Array(n2), L = lobes(r, wisp);
    const wx = new Float32Array(n2), wy = new Float32Array(n2), grain = new Float32Array(n2), amp = wisp ? 0.4 : 0.22;
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      const q = j * cell + i, x = ((i + 0.5) / cell) * 2 - 1, y = ((j + 0.5) / cell) * 2 - 1;
      wx[q] = x + (fbm(x * 1.8 + 8, y * 1.8 + 8) - 0.5) * amp * 2;
      wy[q] = y + (fbm(x * 1.8 + 20, y * 1.8 + 3) - 0.5) * amp * 2;
      grain[q] = fbm(x * 3 + 11, y * 3 + 17);
      H[q] = -0.5;
    }
    for (let l = 0; l < L.length; l += 4) {
      const lx = L[l], ly = L[l + 1], lz = L[l + 2], s = L[l + 3], e = s * (s < 0.08 ? 1.3 : 1.8) + amp * 0.4;
      const i0 = Math.max(0, Math.floor(((lx - e + 1) / 2) * cell)), i1 = Math.min(cell - 1, Math.ceil(((lx + e + 1) / 2) * cell));
      const j0 = Math.max(0, Math.floor(((ly - e + 1) / 2) * cell)), j1 = Math.min(cell - 1, Math.ceil(((ly + e + 1) / 2) * cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = j * cell + i, dx = wx[q] - lx, dy = wy[q] - ly, d2 = (dx * dx + dy * dy) / (s * s);
        if (d2 > 3) continue;
        if (s >= 0.08) S[q] += Math.exp(-d2 * 1.4) * s * 1.6 * (1 - d2 / 3);
        else if (d2 < 1.5) S[q] += (1 - d2 / 1.5) * s;
        if (d2 > 1.8) continue;
        const h = lz + s * Math.sqrt(Math.max(0, 1 - d2)) - Math.max(0, d2 - 1) * s * 1.2, k = s * 0.16, g = Math.max(0, k - Math.abs(H[q] - h));
        H[q] = Math.max(H[q], h) + (g * g) / (4 * k);
      }
    }
    const D = new Float32Array(n2);
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      const q = j * cell + i, x = ((i + 0.5) / cell) * 2 - 1, y = ((j + 0.5) / cell) * 2 - 1;
      const edge = 1 - smooth(0.35, 0.92, Math.hypot(x, y));
      const body = 1 - Math.exp(-S[q] * (wisp ? 0.9 : 1.5));
      D[q] = sat(body * (1 + 0.5 * (grain[q] - 0.5)) * (wisp ? 0.5 + grain[q] * 0.8 : 1)) * edge;
      H[q] = (H[q] + 0.5) * smooth(0, 0.6, S[q]);
    }
    const soft = blur(blur(H, cell, 1), cell, 1), wide = blur(blur(H, cell, Math.max(2, cell >> 4)), cell, Math.max(2, cell >> 5));
    const at = (i: number, j: number) => soft[Math.min(cell - 1, Math.max(0, j)) * cell + Math.min(cell - 1, Math.max(0, i))];
    const ox = (t % GRID) * cell, oy = Math.floor(t / GRID) * cell, edge = new Float32Array(8);
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      const q = j * cell + i, p = ((oy + j) * size + ox + i) * 4, x = ((i + 0.5) / cell) * 2 - 1, y = ((j + 0.5) / cell) * 2 - 1;
      const e = Math.max(2, cell >> 4), wx0 = (i - e < 0 ? 0 : i - e), wx1 = Math.min(cell - 1, i + e), wy0 = Math.max(0, j - e), wy1 = Math.min(cell - 1, j + e);
      const dx = (at(i - 1, j) - at(i + 1, j)) * 0.5 - ((wide[j * cell + wx0] - wide[j * cell + wx1]) / (wx1 - wx0)) * 0.8;
      const dy = (at(i, j - 1) - at(i, j + 1)) * 0.5 - ((wide[wy0 * cell + i] - wide[wy1 * cell + i]) / (wy1 - wy0)) * 0.8;
      let nx = dx * cell * 0.6 + x * 0.15, ny = dy * cell * 0.6 + y * 0.15;
      const len = Math.hypot(nx, ny, 1);
      nx /= len; ny /= len;
      shape[p] = sat(0.5 + nx * 0.5) * 255; shape[p + 1] = sat(0.5 + ny * 0.5) * 255;
      shape[p + 2] = sat(0.82 + (soft[q] - wide[q]) * 3.5 - 0.06 * D[q]) * 255; shape[p + 3] = D[q] * 255;
      if (D[q] > 0.02) for (let k = 0; k < 8; k++) edge[k] = Math.max(edge[k], (x * Math.cos(k * Math.PI / 4) + y * Math.sin(k * Math.PI / 4)) * 0.5 + 1 / cell);
    }
    enclose(edge, outline, t * 16);
  }
  return { size, shape, outline };
}

const made = new Map<number, { shape: THREE.DataTexture; outline: Float32Array }>();
export function puffAtlas(cell: number) {
  let a = made.get(cell);
  if (a) return a;
  const d = puffData(cell);
  const tex = (b: Uint8Array) => {
    const t = new THREE.DataTexture(b, d.size, d.size, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  };
  made.set(cell, (a = { shape: tex(d.shape), outline: d.outline }));
  return a;
}
