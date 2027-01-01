import * as THREE from 'three/webgpu';

export const NOISE = 256;

export function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function lattice(n: number, r: () => number) {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
}

function value(a: Float32Array, n: number, x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = ix % n, y0 = iy % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
  const p = a[y0 * n + x0] + (a[y0 * n + x1] - a[y0 * n + x0]) * u, q = a[y1 * n + x0] + (a[y1 * n + x1] - a[y1 * n + x0]) * u;
  return p + (q - p) * v;
}

function fbm(base: number, octaves: number, r: () => number, ridged: boolean) {
  const out = new Float32Array(NOISE * NOISE);
  let amp = 0.5, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n = base << o, a = lattice(n, r), k = n / NOISE;
    for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) {
      const v = value(a, n, x * k, y * k);
      out[y * NOISE + x] += amp * (ridged ? 1 - Math.abs(v * 2 - 1) : v);
    }
    sum += amp; amp *= 0.52;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

function cells(n: number, r: () => number) {
  const px = lattice(n, r), py = lattice(n, r), out = new Float32Array(NOISE * NOISE), k = n / NOISE;
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) {
    const u = x * k, v = y * k, ix = Math.floor(u), iy = Math.floor(v);
    let d = 4;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = ((iy + j + n) % n) * n + ((ix + i + n) % n), dx = ix + i + px[c] - u, dy = iy + j + py[c] - v;
      d = Math.min(d, dx * dx + dy * dy);
    }
    out[y * NOISE + x] = Math.max(0, 1 - Math.sqrt(d));
  }
  return out;
}

function stretch(a: Float32Array) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = 1 / (hi - lo || 1);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k;
  return a;
}

export function noiseData() {
  const r = seeded(7), c1 = cells(5, r), c2 = cells(11, r), c3 = cells(23, r), f = fbm(4, 4, r, false);
  const billow = stretch(c1.map((v, i) => v * 0.5 + c2[i] * 0.28 + c3[i] * 0.12 + f[i] * 0.3));
  const ridge = stretch(fbm(4, 5, r, true)), fine = stretch(fbm(12, 3, r, false)), wisp = stretch(fbm(3, 5, r, false));
  const out = new Uint8Array(NOISE * NOISE * 4);
  for (let i = 0; i < NOISE * NOISE; i++) {
    out[i * 4] = billow[i] * 255; out[i * 4 + 1] = ridge[i] * 255; out[i * 4 + 2] = fine[i] * 255; out[i * 4 + 3] = wisp[i] * 255;
  }
  return out;
}

let made: THREE.DataTexture | null = null;
export function fireNoise() {
  if (made) return made;
  const t = new THREE.DataTexture(noiseData(), NOISE, NOISE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return (made = t);
}
