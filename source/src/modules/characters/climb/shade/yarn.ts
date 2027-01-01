import { makeRng } from '../../../../core/load.ts';
import { LAYERS as FOLDS } from '../pose/folds/pattern.ts';
import type * as THREE from 'three/webgpu';
import { MICRO_SIZE } from '../../micro.ts';

export const YARN_LAYER = MICRO_SIZE.length + FOLDS;

export function yarnLayer(micro: Uint8Array): Uint8Array {
  const S = 256, px = new Uint8Array(S * S * 4), rnd = makeRng(23, 'yarn');
  const wrap = (i: number, n: number) => (i < 0 ? i + n : i >= n ? i - n : i), fr = (x: number) => x - Math.floor(x), arc = (x: number) => Math.sin(Math.PI * fr(x));
  const noise = (nx: number, ny = nx) => {
    const l = Float32Array.from({ length: nx * ny }, rnd), o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * ny, j = Math.floor(fy), j1 = (j + 1) % ny; let v = fy - j; v = v * v * (3 - 2 * v);
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * nx, i = Math.floor(fx), i1 = (i + 1) % nx; let u = fx - i; u = u * u * (3 - 2 * u);
        const a = l[j * nx + i] + (l[j * nx + i1] - l[j * nx + i]) * u, b = l[j1 * nx + i] + (l[j1 * nx + i1] - l[j1 * nx + i]) * u;
        o[y * S + x] = a + (b - a) * v;
      }
    }
    return (x: number, y: number) => o[y * S + x];
  };
  const wob = noise(8), wob2 = noise(16), slow = noise(4), fuzz = noise(128), fine = noise(64);
  const warp = noise(32, 4), weft = noise(4, 32), warp2 = noise(32, 8), weft2 = noise(8, 32);
  const col = Float32Array.from({ length: 64 }, rnd), row = Float32Array.from({ length: 64 }, rnd);
  const cotton = (x: number, y: number) => {
    const X = (x / S) * 32 + (wob2(x, y) - 0.5) * 0.8, Y = (y / S) * 32 + (wob2(y, x) - 0.5) * 0.8;
    const i = wrap(Math.floor(X), 32), j = wrap(Math.floor(Y), 32);
    const a = arc(X) * (0.55 + 0.45 * col[i]) * (0.6 + 0.8 * warp(x, y)), b = arc(Y) * (0.55 + 0.45 * row[j]) * (0.6 + 0.8 * weft(x, y));
    const over = (i + j) & 1 ? a * (0.7 + 0.3 * arc(Y)) : b * (0.7 + 0.3 * arc(X));
    return over * 0.5 + warp2(x, y) * 0.15 + weft2(x, y) * 0.15 + fuzz(x, y) * 0.2;
  };
  const twill = (x: number, y: number) => {
    const d = (x / S) * 24 + (y / S) * 24 + (wob2(x, y) - 0.5) * 0.6, k = (Math.floor(d) + 24) % 24;
    return arc(d) * (0.6 + 0.4 * col[k]) * 0.55 + warp(x, y) * 0.2 + warp2(x, y) * 0.1 + fuzz(x, y) * 0.15;
  };
  const knit = (x: number, y: number) => {
    const X = (x / S) * 24 + (wob2(x, y) - 0.5) * 0.5, Y = (y / S) * 32, u = Math.abs(fr(X) - 0.5) * 2;
    return arc(Y + u * 0.9) * (0.6 + 0.4 * arc(u)) * (0.7 + 0.3 * col[wrap(Math.floor(X), 24)]) * 0.55 + warp(x, y) * 0.15 + fuzz(x, y) * 0.2 + fine(x, y) * 0.1;
  };
  const grain = 3 * S * S * 4;
  const leather = (x: number, y: number) => micro[grain + (y * S + x) * 4 + 2] / 255;
  const h = new Float32Array(S * S);
  [cotton, twill, knit, leather].forEach((f, c) => {
    let sum = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = f(x, y) * (0.8 + 0.4 * slow((x + c * 61) & 255, (y + c * 97) & 255)) + (wob(x, y) - 0.5) * 0.08;
      h[y * S + x] = v; sum += v;
    }
    const mid = sum / h.length;
    let dev = 0; for (let i = 0; i < h.length; i++) dev += (h[i] - mid) * (h[i] - mid);
    const k = 0.18 / Math.sqrt(dev / h.length);
    for (let i = 0; i < h.length; i++) px[i * 4 + c] = Math.max(0, Math.min(255, Math.round((0.5 + (h[i] - mid) * k) * 255)));
  });
  return px;
}

export function withYarn(t: THREE.DataArrayTexture) {
  const img = t.image as { data: Uint8Array; width: number; height: number; depth: number }, px = img.data, tail = yarnLayer(px), all = new Uint8Array(px.length + tail.length);
  all.set(px); all.set(tail, px.length);
  img.data = all; img.depth = all.length / (img.width * img.height * 4);
  t.needsUpdate = true;
  return t;
}
