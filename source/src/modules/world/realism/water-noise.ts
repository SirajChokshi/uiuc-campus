import { clamp, rng } from '../util.ts';

function fft(d: Float32Array, n: number, off: number, stride: number, tw: Float32Array) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const a = off + i * stride, b = off + j * stride, r = d[a], m = d[a + 1]; d[a] = d[b]; d[a + 1] = d[b + 1]; d[b] = r; d[b + 1] = m; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = (n / len) * 2;
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const c = tw[k * step], s = tw[k * step + 1], a = off + (i + k) * stride, b = a + half * stride;
      const xr = d[b] * c - d[b + 1] * s, xi = d[b] * s + d[b + 1] * c;
      d[b] = d[a] - xr; d[b + 1] = d[a + 1] - xi; d[a] += xr; d[a + 1] += xi;
    }
  }
}

function spectrum(n: number, seed: number, peak: number, spread: number) {
  const R = rng(seed), d = new Float32Array(n * n * 2), tw = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { tw[i * 2] = Math.cos((2 * Math.PI * i) / n); tw[i * 2 + 1] = Math.sin((2 * Math.PI * i) / n); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!x && !y) continue;
    const kx = x < n / 2 ? x : x - n, ky = y < n / 2 ? y : y - n, k = Math.hypot(kx, ky);
    const g = Math.sqrt(-2 * Math.log(R() + 1e-9)), ph = R() * 6.2832;
    if (k > n / 3) continue;
    const c = kx / k, dir = spread + (1 - spread) * c * c * (c > 0 ? 1 : 0.4);
    const A = Math.sqrt((Math.exp(-((peak / k) ** 2)) / k ** 3.6) * dir) * g;
    d[(y * n + x) * 2] = A * Math.cos(ph); d[(y * n + x) * 2 + 1] = A * Math.sin(ph);
  }
  for (let y = 0; y < n; y++) fft(d, n, y * n * 2, 2, tw);
  for (let x = 0; x < n; x++) fft(d, n, x * 2, n * 2, tw);
  const h = new Float32Array(n * n);
  let v = 0;
  for (let i = 0; i < n * n; i++) { h[i] = d[i * 2]; v += h[i] * h[i]; }
  v = Math.sqrt(v / (n * n));
  for (let i = 0; i < n * n; i++) { const t = h[i] / v; h[i] = Math.exp(0.35 * t); }
  return h;
}

function worley(n: number, cells: number, seed: number) {
  const R = rng(seed), P = Float32Array.from({ length: cells * cells * 2 }, () => R()), f1 = new Float32Array(n * n), ed = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v);
    let a = 9, b = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const k = ((((j + q + cells) % cells) * cells) + ((i + p + cells) % cells)) * 2;
      const dx = i + p + P[k] - u, dy = j + q + P[k + 1] - v, d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    f1[y * n + x] = a; ed[y * n + x] = b - a;
  }
  return { f1, ed };
}

function fbm(n: number, base: number, oct: number, seed: number) {
  const R = rng(seed), out = new Float32Array(n * n);
  let amp = 1;
  for (let o = 0, p = base; o < oct; o++, p *= 2, amp *= 0.5) {
    const G = Float32Array.from({ length: p * p }, () => R());
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * p, j = Math.floor(fy), v = fy - j, b = v * v * (3 - 2 * v), r0 = j * p, r1 = ((j + 1) % p) * p;
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * p, i = Math.floor(fx), u = fx - i, a = u * u * (3 - 2 * u), i1 = (i + 1) % p;
        out[y * n + x] += amp * ((G[r0 + i] * (1 - a) + G[r0 + i1] * a) * (1 - b) + (G[r1 + i] * (1 - a) + G[r1 + i1] * a) * b);
      }
    }
  }
  return norm(out);
}
function norm(f: Float32Array) {
  let m = 0, v = 0;
  for (const q of f) m += q;
  m /= f.length;
  for (const q of f) v += (q - m) ** 2;
  v = Math.sqrt(v / f.length) || 1;
  for (let i = 0; i < f.length; i++) f[i] = clamp(0.5 + (f[i] - m) / (v * 4.4), 0, 1);
  return f;
}
const at = (n: number, u: number, v: number) => ((((Math.floor(v) % n) + n) % n) * n) + (((Math.floor(u) % n) + n) % n);

export function waveTexels(n: number) {
  const h = spectrum(n, 11, 5, 0.22), sx = new Float32Array(n * n), sy = new Float32Array(n * n);
  const H = (x: number, y: number) => h[(((y + n) % n) * n) + ((x + n) % n)];
  let v = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x; sx[i] = H(x + 1, y) - H(x - 1, y); sy[i] = H(x, y + 1) - H(x, y - 1); v += sx[i] ** 2 + sy[i] ** 2;
  }
  const k = 0.42 / Math.sqrt(v / (n * n));
  const w = worley(n, 7, 5).ed, w2 = worley(n, 11, 6).ed, hn = norm(h.slice());
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, ox = sx[i] * k * n * 0.03, oy = sy[i] * k * n * 0.03;
    const a = w[at(n, x + ox, y + oy)], b = w2[at(n, x - oy, y + ox)];
    const c = clamp((a < 0.38 ? (1 - a * 2.6) ** 3 : 0) + (b < 0.3 ? (1 - b / 0.3) ** 3 * 0.5 : 0), 0, 1);
    out[i * 4 + 3] = c * 255;
    out[i * 4] = clamp(128 + sx[i] * k * 127, 0, 255); out[i * 4 + 1] = clamp(128 + sy[i] * k * 127, 0, 255);
    out[i * 4 + 2] = hn[i] * 255;
  }
  return out;
}

export function noiseTexels(n: number) {
  const a = fbm(n, 4, 5, 21), b = fbm(n, 8, 4, 22);
  const w1 = worley(n, 10, 23), w2 = worley(n, 22, 24), w3 = worley(n, 40, 25), out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, ox = (b[i] - 0.5) * n * 0.08, oy = (a[(i + (n >> 1)) % (n * n)] - 0.5) * n * 0.08;
    const j = at(n, x + ox, y + oy), k = at(n, x - oy * 0.5, y + ox * 0.5);
    const lace = clamp(1 - w1.ed[j] * 2.2, 0, 1) * 0.45 + clamp(1 - w2.ed[k] * 2.4, 0, 1) * 0.35 + b[i] * 0.45;
    out[i * 4] = a[i] * 255; out[i * 4 + 1] = b[i] * 255;
    out[i * 4 + 2] = clamp((lace - 0.2) * 1.25, 0, 1) * 255;
    out[i * 4 + 3] = clamp(1.15 - w3.f1[k] * 1.7 + (b[i] - 0.5) * 0.5, 0, 1) * 255;
  }
  return out;
}
