import * as THREE from 'three/webgpu';

export const GRAIN_EDGE = 256;
export const GRAIN_SPAN = 3;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function noise(out: Float32Array, n: number, w: number, r: () => number, S: number) {
  const l = Float32Array.from({ length: n * n }, () => (r() - 0.5) * w), col = new Int32Array(S), nxt = new Int32Array(S), wt = new Float32Array(S);
  for (let x = 0; x < S; x++) { const f = (x / S) * n, i = Math.floor(f), u = f - i; col[x] = i; nxt[x] = (i + 1) % n; wt[x] = u * u * (3 - 2 * u); }
  for (let y = 0; y < S; y++) {
    const r0 = col[y] * n, r1 = nxt[y] * n, v = wt[y];
    for (let x = 0; x < S; x++) {
      const i = col[x], j = nxt[x], u = wt[x], a = l[r0 + i] + (l[r0 + j] - l[r0 + i]) * u, b = l[r1 + i] + (l[r1 + j] - l[r1 + i]) * u;
      out[y * S + x] += a + (b - a) * v;
    }
  }
}

function specks(into: Float32Array, S: number, count: number, r0: number, r1: number, depth: number, r: () => number) {
  for (let k = 0; k < count; k++) {
    const cx = r() * S, cy = r() * S, rad = r0 + (r1 - r0) * r() * r(), d = depth * (0.4 + 0.6 * r()), R = Math.ceil(rad);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const px = Math.floor(cx) + x, py = Math.floor(cy) + y, q = ((px - cx) ** 2 + (py - cy) ** 2) / (rad * rad);
      if (q < 1) into[((py + S) % S) * S + ((px + S) % S)] += d * (1 - q);
    }
  }
}

function even(f: Float32Array) {
  let m = 0, s = 0;
  for (let i = 0; i < f.length; i++) m += f[i];
  m /= f.length;
  for (let i = 0; i < f.length; i++) s += (f[i] - m) * (f[i] - m);
  s = Math.sqrt(s / f.length) || 1;
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - m) / s;
  return f;
}

export function grainPixels(S = GRAIN_EDGE) {
  const r = rng(20261229), N = S * S, h = new Float32Array(N), tone = new Float32Array(N), broad = new Float32Array(N);
  for (const [n, w] of [[16, 0.5], [32, 0.8], [64, 0.9], [128, 0.8]]) noise(h, n, w, r, S);
  specks(h, S, 900, 1.2, 3.6, -1.2, r);
  even(h);
  for (const [n, w] of [[16, 0.5], [32, 0.8], [64, 0.9], [128, 0.9]]) noise(tone, n, w, r, S);
  specks(tone, S, 900, 1, 3, 1, r);
  specks(tone, S, 900, 1, 3.2, -1.1, r);
  even(tone);
  for (let i = 0; i < N; i++) tone[i] = tone[i] * 0.8 + h[i] * 0.6;
  even(tone);
  for (const [n, w] of [[16, 0.5], [32, 0.8], [64, 0.9], [128, 0.8]]) noise(broad, n, w, r, S);
  specks(broad, S, 500, 1.2, 3.5, -1, r);
  even(broad);
  const du = new Float32Array(N), dv = new Float32Array(N), at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { du[y * S + x] = at(x - 1, y) - at(x + 1, y); dv[y * S + x] = at(x, y - 1) - at(x, y + 1); }
  even(du); even(dv);
  const out = new Uint8Array(N * 4), q = (v: number) => Math.max(0, Math.min(255, Math.round(127.5 + (v / GRAIN_SPAN) * 127.5)));
  for (let i = 0; i < N; i++) { out[i * 4] = q(du[i]); out[i * 4 + 1] = q(dv[i]); out[i * 4 + 2] = q(tone[i]); out[i * 4 + 3] = q(broad[i]); }
  return out;
}

let shared: THREE.DataTexture | null = null;
export function grainMap() {
  if (shared) return shared;
  const t = new THREE.DataTexture(grainPixels() as Uint8Array<ArrayBuffer>, GRAIN_EDGE, GRAIN_EDGE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = 'heroes.grain';
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (shared = t);
}
