import { leapWaveTexels } from '../modules/world/realism/water-leap-waves.ts';
import { noiseTexels, waveTexels } from '../modules/world/realism/water-noise.ts';
import { carried } from './spray-carried.ts';
import { sprayTexels } from './spray-noise.ts';
import { hash2 } from '../modules/world/util.ts';

export interface Chain { n: number; levels: Uint8Array<ArrayBuffer>[] }
export interface Texels { spray: Chain; noise: Chain; puff: Chain; waves?: Chain; ripples?: Chain }

function puffTexels(n: number) {
  const data = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, s: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash2(i, j, s) * (1 - a) + hash2(i + 1, j, s) * a) * (1 - b) + (hash2(i, j + 1, s) * (1 - a) + hash2(i + 1, j + 1, s) * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * 2 - 1, v = (y / n) * 2 - 1, f = vn(x / 24, y / 24, 1) * 0.55 + vn(x / 11, y / 11, 2) * 0.3 + vn(x / 5, y / 5, 3) * 0.15;
    const a = Math.max(0, 1 - Math.hypot(u, v)) ** 1.5 * (0.35 + f * 1.1), o = (y * n + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = 200 + f * 55; data[o + 3] = Math.min(255, a * 255);
  }
  return data;
}

function chain(first: Uint8Array, n: number): Chain {
  const levels = [new Uint8Array(first)];
  for (let m = n >> 1; m >= 1; m >>= 1) {
    const a = levels[levels.length - 1], b = new Uint8Array(m * m * 4), w = m * 8;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) {
      const i = y * 2 * w + x * 8 + c;
      b[(y * m + x) * 4 + c] = (a[i] + a[i + 4] + a[i + w] + a[i + w + 4] + 2) >> 2;
    }
    levels.push(b);
  }
  return { n, levels };
}

export const texels = (n: number): Texels => ({
  spray: chain((carried.jets?.texels.sprayTexels ?? sprayTexels)(n), n), noise: chain(noiseTexels(256), 256), puff: chain(puffTexels(128), 128),
  waves: chain(leapWaveTexels(256), 256),
  ...(carried.basins && { ripples: chain(waveTexels(256), 256) }),
});
