import * as THREE from 'three/webgpu';

const S = 256;
export const PORE_TILE = 0.026;
export const PORE_BYTES = (S * S * 16) / 3;

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const q8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const wrap = (i: number) => ((i % S) + S) % S;

function noise(n: number, r: () => number) {
  const l = Float32Array.from({ length: n * n }, r);
  return (x: number, y: number) => {
    const fx = (x / S) * n, fy = (y / S) * n, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a: number, b: number) => l[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
}

function furrow(h: Float32Array, cx: number, cy: number, ang: number, len: number, w: number, amp: number, bow: number) {
  const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(len + Math.abs(bow) + w * 4);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const u = (dx * ca + dy * sa) / len;
    if (u <= -1 || u >= 1) continue;
    const v = (-dx * sa + dy * ca - bow * u * u) / w;
    if (v < -4 || v > 4) continue;
    const taper = 1 - u * u;
    h[wrap(Math.round(cy) + dy) * S + wrap(Math.round(cx) + dx)] -= amp * taper * Math.exp(-v * v);
  }
}

function cells(n: number, m: number, r: () => number) {
  const p = Float32Array.from({ length: n * m * 3 }, () => r());
  const out = [0, 0, 0];
  return (x: number, y: number) => {
    const fx = (x / S) * n, fy = (y / S) * m, i = Math.floor(fx), j = Math.floor(fy);
    let a = 9, b = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const k = ((((j + dj) % m) + m) % m) * n + ((((i + di) % n) + n) % n);
      const ex = i + di + 0.1 + p[k * 3] * 0.8 - fx, ey = j + dj + 0.1 + p[k * 3 + 1] * 0.8 - fy, d = Math.sqrt(ex * ex + ey * ey);
      if (d < a) { b = a; a = d; id = p[k * 3 + 2]; } else if (d < b) b = d;
    }
    out[0] = a; out[1] = b - a; out[2] = id;
    return out;
  };
}

export function porePixels() {
  const r = rng(29), h = new Float32Array(S * S);
  const plate = cells(14, 18, r), fine = cells(34, 40, r), wx = noise(8, r), wy = noise(8, r), grain = noise(64, r), swell = noise(10, r), depth = noise(6, r);
  const edge = (e: number, w: number) => { const t = Math.min(1, e / w); return t * (2 - t); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + (wx(x, y) - 0.5) * 12, Y = y + (wy(x, y) - 0.5) * 12;
    const [a, e, id] = plate(X, Y);
    let v = edge(e, 0.6) * (0.2 + 0.6 * depth(x, y)) + (id - 0.5) * 0.12;
    if (id > 0.55) v -= 0.45 * Math.exp(-((a / 0.13) ** 2));
    const f = fine(X + 31, Y + 17);
    v += edge(f[1], 0.5) * 0.22;
    if (f[2] > 0.7) v -= 0.25 * Math.exp(-((f[0] / 0.2) ** 2));
    h[y * S + x] = v + (grain(x, y) - 0.5) * 0.18 + (swell(x, y) - 0.5) * 0.25;
  }
  for (let i = 0; i < 40; i++) furrow(h, r() * S, r() * S, (i & 1 ? 0.45 : -0.5) + (r() - 0.5) * 0.8, 16 + r() * 22, 1.6 + r(), 0.2 + r() * 0.25, (r() - 0.5) * 18);
  let mean = 0;
  for (let i = 0; i < h.length; i++) mean += h[i] / h.length;
  const a = noise(3, r), b = noise(7, r), c = noise(16, r), slow = new Float32Array(S * S);
  let mid = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) mid += (slow[y * S + x] = a(x, y) * 0.5 + b(x, y) * 0.32 + c(x, y) * 0.18) / slow.length;
  const out = new Uint8Array(S * S * 4), H = (x: number, y: number) => h[wrap(y) * S + wrap(x)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (y * S + x) * 4;
    out[k] = q8(0.5 - (H(x + 1, y) - H(x - 1, y)) * 0.55); out[k + 1] = q8(0.5 - (H(x, y + 1) - H(x, y - 1)) * 0.55);
    out[k + 2] = q8(0.5 + (H(x, y) - mean) * 0.8);
    out[k + 3] = q8(0.5 + (slow[y * S + x] - mid) * 1.4);
  }
  return out;
}

let made: THREE.DataTexture | null = null;
export function pores() {
  if (made) return made;
  const t = (made = new THREE.DataTexture(porePixels(), S, S, THREE.RGBAFormat, THREE.UnsignedByteType));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
