import * as THREE from 'three/webgpu';
import { hash2 } from '../util.ts';

export function noiseData(n: number): Uint8Array {
  const G = Float32Array.from({ length: 512 }, (_, i) => ((i & 1 ? Math.sin : Math.cos)((i >> 1) * (6.2832 / 256))));
  const at = (x: number, y: number, p: number, s: number) => {
    const fx = (x / n) * p, fy = (y / n) * p, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const g = (q: number, r: number, dx: number, dy: number) => { const t = ((hash2(q, r, s) * 256) | 0) * 2; return G[t] * dx + G[t + 1] * dy; };
    const i0 = i % p, j0 = j % p, i1 = (i0 + 1) % p, j1 = (j0 + 1) % p;
    const lo = g(i0, j0, u, v) * (1 - a) + g(i1, j0, u - 1, v) * a, hi = g(i0, j1, u, v - 1) * (1 - a) + g(i1, j1, u - 1, v - 1) * a;
    return lo * (1 - b) + hi * b;
  };
  const fbm = (x: number, y: number, p: number, o: number, s: number) => {
    let t = 0, w = 1;
    for (let k = 0; k < o && p <= n / 4; k++, p *= 2, w *= 0.5) t += w * at(x, y, p, s + k * 13);
    return t;
  };
  const cells = (x: number, y: number, p: number, s: number) => {
    const fx = (x / n) * p, fy = (y / n) * p, i = Math.floor(fx), j = Math.floor(fy);
    let d = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ci = (i + a + p) % p, cj = (j + b + p) % p;
      d = Math.min(d, Math.hypot(i + a + hash2(ci, cj, s) - fx, j + b + hash2(ci, cj, s + 1) - fy));
    }
    return d;
  };
  const make = [
    (x: number, y: number) => fbm(x, y, 4, 5, 1),
    (x: number, y: number) => fbm(x + n + n * 0.12 * at(x, y, 8, 77), y + n, 5, 5, 21),
    (x: number, y: number) => fbm(x, y, 12, 3, 41) - 0.5 * cells(x, y, 14, 50),
    (x: number, y: number) => fbm(x, y, 32, 3, 61),
  ];
  const out = new Uint8Array(n * n * 4), f = new Float32Array(n * n);
  make.forEach((fn, c) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] = fn(x, y);
    const s = f.slice().sort(), lo = s[0], k = 1023 / (s[s.length - 1] - lo), lut = new Float32Array(1024);
    for (let b = 0, i = 0; b < 1024; b++) { while (i < s.length - 1 && (s[i] - lo) * k < b) i++; lut[b] = (i / (s.length - 1)) * 255; }
    for (let i = 0; i < n * n; i++) out[i * 4 + c] = lut[Math.round((f[i] - lo) * k)];
  });
  return out;
}

export function noiseTexture(n = 256) {
  const t = new THREE.DataTexture(noiseData(n), n, n);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  t.needsUpdate = true;
  return t;
}
