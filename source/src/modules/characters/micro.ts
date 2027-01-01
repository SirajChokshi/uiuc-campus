import * as THREE from 'three/webgpu';
import { makeRng } from '../../core/load.ts';

export const MICRO_SIZE = [0.022, 0.03, 0.06, 0.07, 0.05, 0.08, 0.02, 0.03];
const LAYERS = MICRO_SIZE.length;

export const CALM_SIZE = [0.018, 0.026, 0.048, 0.06, 0.05, 0.08, 0.018, 0.024];

const q = (v: number) => { const r = Math.round(v * 255); return r < 0 ? 0 : r > 255 ? 255 : r; };
function fill(h: Float32Array, f: (x: number, y: number, p: number) => number) {
  let sum = 0;
  for (let y = 0, p = 0; y < 256; y++) for (let x = 0; x < 256; x++, p++) { h[p] = f(x, y, p); sum += h[p]; }
  return sum;
}

export function microTexture(calm = false, more?: (edge: number) => Uint8Array) {
  const S = 256, extra = more?.(S), all = new Uint8Array(S * S * 4 * LAYERS + (extra?.length ?? 0)), px = all.subarray(0, S * S * 4 * LAYERS), rnd = makeRng(11, 'micro');
  if (extra) all.set(extra, px.length);
  const N = S * S, wrap = (i: number, n: number) => ((i % n) + n) % n;
  const axis = (n: number) => {
    const a = new Int32Array(S), b = new Int32Array(S), u = new Float64Array(S);
    for (let x = 0; x < S; x++) { const f = (x / S) * n, i = Math.floor(f), t = f - i; a[x] = wrap(i, n); b[x] = wrap(i + 1, n); u[x] = t * t * (3 - 2 * t); }
    return { a, b, u };
  };
  const noise = (nx: number, ny = nx) => {
    const l = Float32Array.from({ length: nx * ny }, rnd), X = axis(nx), Y = axis(ny), out = new Float64Array(N);
    for (let y = 0; y < S; y++) {
      const r0 = Y.a[y] * nx, r1 = Y.b[y] * nx, v = Y.u[y];
      for (let x = 0; x < S; x++) {
        const i = X.a[x], k = X.b[x], u = X.u[x];
        out[y * S + x] = (l[r0 + i] * (1 - u) + l[r0 + k] * u) * (1 - v) + (l[r1 + i] * (1 - u) + l[r1 + k] * u) * v;
      }
    }
    return out;
  };
  const near = new Float64Array(3);
  const cells = (n: number, jitter = 0.9) => {
    const pts = Float32Array.from({ length: n * n * 2 }, () => 0.5 + (rnd() - 0.5) * jitter), tag = Float32Array.from({ length: n * n }, rnd);
    const W = n + 4, at = new Int32Array(W);
    for (let i = 0; i < W; i++) at[i] = wrap(i - 2, n);
    return (x: number, y: number) => {
      const fx = (x / S) * n, fy = (y / S) * n, i = Math.floor(fx), j = Math.floor(fy);
      let a = 9, b = 9, t = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const row = at[j + dj + 2] * n;
        for (let di = -1; di <= 1; di++) {
          const k = row + at[i + di + 2], ex = i + di + pts[k * 2] - fx, ey = j + dj + pts[k * 2 + 1] - fy;
          if (ex * ex + ey * ey > b * b * 1.000001) continue;
          const d = Math.hypot(ex, ey);
          if (d < a) { b = a; a = d; t = tag[k]; } else if (d < b) b = d;
        }
      }
      near[0] = a; near[1] = b; near[2] = t;
    };
  };
  const fr = (x: number) => x - Math.floor(x), arc = (x: number) => Math.sin(Math.PI * fr(x));
  const wob = noise(8), wob2 = noise(16), fine = noise(64), fuzz = noise(128);
  const stitches = (cols: number, rows: number) => (x: number, y: number, p: number) => {
    const X = (x / S) * cols + (wob2[p] - 0.5) * 0.3, Y = (y / S) * rows, u = Math.abs(fr(X) - 0.5) * 2;
    return arc(Y + u * 0.9) * (0.55 + 0.45 * arc(u));
  };
  const slub = noise(32, 4), slub2 = noise(4, 32), slow = noise(4), pebble = cells(14), pore = cells(calm ? 32 : 22), crease = cells(calm ? 0 : 10), twillRow = Float32Array.from({ length: 32 }, rnd);
  const knit1 = stitches(16, 20), knit2 = stitches(8, 10);
  const height: ((x: number, y: number, p: number) => number)[] = [
    (x, y, p) => knit1(x, y, p) * 0.75 + fuzz[p] * 0.25,
    calm ? (x, y, p) => { const a = (x / S) * 16 + (y / S) * 16 + (wob2[p] - 0.5) * 0.35; return arc(a) * (0.75 + 0.25 * twillRow[wrap(Math.floor(a), 16)]) * 0.75 + slub[p] * 0.13 + fuzz[p] * 0.12; }
    : (x, y, p) => { const a = (x / S) * 16 + (y / S) * 16 + (wob2[p] - 0.5) * 0.35; return arc(a) * (0.6 + 0.4 * twillRow[wrap(Math.floor(a), 16)]) * 0.7 + slub[p] * 0.2 + fuzz[p] * 0.1; },
    (x, y, p) => knit2(x, y, p) * 0.8 * (0.85 + 0.15 * arc(((x - y) / S) * 48)) + fuzz[p] * 0.2,
    (x, y, p) => { const w = (wob2[p] - 0.5) * 10; pebble(x + w, y + w); return Math.min(1, (near[1] - near[0]) * 3.2) * 0.8 + fine[p] * 0.2; },
    (_x, _y, p) => 0.4 * fine[p] + 0.25 * slub[p] + 0.35 * fuzz[p],
    (_x, _y, p) => fine[p] * 0.5 + fuzz[p] * 0.5,
    (x, y, p) => { const X = (x / S) * 32, Y = (y / S) * 32; return ((Math.floor(X) + Math.floor(Y)) & 1 ? arc(X) * (0.6 + 0.4 * arc(Y)) * (0.7 + 0.3 * slub[p]) : arc(Y) * (0.6 + 0.4 * arc(X)) * (0.7 + 0.3 * slub2[p])); },
    calm ? (x, y, p) => {
      pore(x + (wob2[p] - 0.5) * 10, y + (wob2[x * S + y] - 0.5) * 10);
      const a = near[0], t = near[2];
      const pit = t < 0.55 ? Math.exp(-((a / (0.14 + 0.1 * t)) ** 2)) * (0.5 + 0.8 * t) : 0;
      return 0.6 - pit * 0.4 + (fuzz[p] - 0.5) * 0.1 + (wob2[p] - 0.5) * 0.06;
    } : (x, y, p) => {
      pore(x, y);
      const a = near[0], t = near[2], w = (wob[p] - 0.5) * 18;
      crease(x + w, y - w);
      const c = near[0], e = near[1];
      const pit = t < 0.8 ? Math.exp(-((a / (0.1 + 0.1 * t)) ** 2)) : 0;
      return 0.6 - pit * 0.5 - (1 - Math.min(1, (e - c) * 7)) * 0.14 * wob2[x * S + y] + (fuzz[p] - 0.5) * 0.16 + (wob2[p] - 0.5) * 0.2;
    },
  ];
  const gain = [1.1, 1.3, 2.2, 1.2, 0.8, 0.5, 0.9, 1.5], M = S - 1;
  const h = new Float32Array(N);
  for (let l = 0; l < LAYERS; l++) {
    const g = gain[l], mid = fill(h, height[l]) / N;
    for (let y = 0; y < S; y++) {
      const r = y * S, up = ((y + 1) & M) * S, dn = ((y - 1) & M) * S, sy = ((y + l * 71) & M) * S;
      for (let x = 0; x < S; x++) {
        const o = (l * N + r + x) * 4;
        px[o] = q(0.5 - (h[r + ((x + 1) & M)] - h[r + ((x - 1) & M)]) * g); px[o + 1] = q(0.5 + (h[up + x] - h[dn + x]) * g);
        px[o + 2] = q(h[r + x] - mid + 0.5); px[o + 3] = q(slow[sy + ((x + l * 37) & M)] * 0.6 + wob[x * S + y] * 0.4);
      }
    }
  }
  const t = new THREE.DataArrayTexture(all, S, S, all.length / (S * S * 4));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
