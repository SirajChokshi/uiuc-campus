import { clamp, rng } from '../util.ts';

export const SLOPE_RANGE = 3;
export const CAUSTIC_RANGE = 4;

function fft(d: Float64Array, n: number, off: number, stride: number, tw: Float64Array) {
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

export function sea(n: number, seed: number, peak: number, cut: number, spread: number) {
  const R = rng(seed), d = new Float64Array(n * n * 2), tw = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { tw[i * 2] = Math.cos((2 * Math.PI * i) / n); tw[i * 2 + 1] = Math.sin((2 * Math.PI * i) / n); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!x && !y) continue;
    const kx = x < n / 2 ? x : x - n, ky = y < n / 2 ? y : y - n, k = Math.sqrt(kx * kx + ky * ky);
    if (k > cut * 1.6) continue;
    const g = Math.sqrt(-2 * Math.log(R() + 1e-12)), ph = R() * 2 * Math.PI;
    const r = k / peak, sharp = 1 + 1.6 * Math.exp(-(((r - 1) / 0.35) ** 2));
    const power = (Math.exp(-1.25 / r ** 4) * sharp * Math.exp(-((k / cut) ** 4))) / k ** 3.8;
    const c = Math.abs(kx) / k, wide = Math.min(1, spread + 0.12 * Math.max(0, r - 1));
    const A = Math.sqrt(power * (wide + (1 - wide) * c ** 4)) * g;
    d[(y * n + x) * 2] = A * Math.cos(ph); d[(y * n + x) * 2 + 1] = A * Math.sin(ph);
  }
  for (let y = 0; y < n; y++) fft(d, n, y * n * 2, 2, tw);
  for (let x = 0; x < n; x++) fft(d, n, x * 2, n * 2, tw);
  const h = new Float32Array(n * n);
  let v = 0;
  for (let i = 0; i < n * n; i++) { h[i] = d[i * 2]; v += h[i] * h[i]; }
  v = Math.sqrt(v / (n * n)) || 1;
  for (let i = 0; i < n * n; i++) h[i] /= v;
  return h;
}

function slopes(h: Float32Array, n: number) {
  const sx = new Float32Array(n * n), sy = new Float32Array(n * n);
  let v = 0;
  for (let y = 0; y < n; y++) {
    const up = ((y + n - 1) % n) * n, dn = ((y + 1) % n) * n, row = y * n;
    for (let x = 0; x < n; x++) {
      const i = row + x;
      sx[i] = (h[row + ((x + 1) % n)] - h[row + ((x + n - 1) % n)]) * 0.5;
      sy[i] = (h[dn + x] - h[up + x]) * 0.5;
      v += sx[i] * sx[i] + sy[i] * sy[i];
    }
  }
  return { sx, sy, dev: Math.sqrt(v / (2 * n * n)) || 1 };
}

function blur(f: Float32Array, n: number) {
  const t = new Float32Array(n * n), o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) t[y * n + x] = (f[y * n + ((x + n - 1) % n)] + 2 * f[y * n + x] + f[y * n + ((x + 1) % n)]) / 4;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[y * n + x] = (t[((y + n - 1) % n) * n + x] + 2 * t[y * n + x] + t[((y + 1) % n) * n + x]) / 4;
  return o;
}

export function caustics(h: Float32Array, n: number, reach: number) {
  const { sx, sy, dev } = slopes(h, n), acc = new Float32Array(n * n), k = (reach * n) / dev, SUB = 2, m = n - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, r = y * n + ((x + 1) & m), b = ((y + 1) & m) * n + x, c = ((y + 1) & m) * n + ((x + 1) & m);
    for (let v = 0; v < SUB; v++) for (let u = 0; u < SUB; u++) {
      const fu = u / SUB, fv = v / SUB;
      const gx = (sx[i] * (1 - fu) + sx[r] * fu) * (1 - fv) + (sx[b] * (1 - fu) + sx[c] * fu) * fv;
      const gy = (sy[i] * (1 - fu) + sy[r] * fu) * (1 - fv) + (sy[b] * (1 - fu) + sy[c] * fu) * fv;
      const px = x + fu + gx * k + 4 * n, py = y + fv + gy * k + 4 * n, ix = Math.floor(px), iy = Math.floor(py), ax = px - ix, ay = py - iy;
      const x0 = ix & m, x1 = (ix + 1) & m, y0 = (iy & m) * n, y1 = ((iy + 1) & m) * n;
      acc[y0 + x0] += (1 - ax) * (1 - ay); acc[y0 + x1] += ax * (1 - ay); acc[y1 + x0] += (1 - ax) * ay; acc[y1 + x1] += ax * ay;
    }
  }
  const out = blur(acc, n);
  for (let i = 0; i < out.length; i++) out[i] /= SUB * SUB;
  return out;
}

export function leapWaveTexels(n: number) {
  const h = sea(n, 71, 6, Math.min(n / 12, 40), 0.3);
  for (let i = 0; i < h.length; i++) h[i] = Math.exp(0.25 * h[i]);
  const { sx, sy, dev } = slopes(h, n);
  const stones = cobbles(n, 8, 73, 0.45);
  const c = Math.min(n, 256), lens = caustics(sea(c, 72, 6, 16, 0.8), c, 0.014), f = c / n;
  const lensAt = (x: number, y: number) => {
    const u = x * f, w = y * f, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, i1 = (i + 1) % c, j1 = (j + 1) % c;
    return (lens[j * c + i] * (1 - a) + lens[j * c + i1] * a) * (1 - b) + (lens[j1 * c + i] * (1 - a) + lens[j1 * c + i1] * a) * b;
  };
  const out = new Uint8Array(n * n * 4), k = 127 / (dev * SLOPE_RANGE);
  for (let i = 0; i < n * n; i++) {
    out[i * 4] = Math.round(clamp(128 + sx[i] * k, 0, 255));
    out[i * 4 + 1] = Math.round(clamp(128 + sy[i] * k, 0, 255));
    out[i * 4 + 2] = Math.round(stones[i] * 255);
    out[i * 4 + 3] = Math.round(clamp(lensAt(i % n, Math.floor(i / n)) / CAUSTIC_RANGE, 0, 1) * 255);
  }
  return out;
}

export function cobbles(n: number, cells: number, seed: number, fill: number) {
  const R = rng(seed), out = new Float32Array(n * n), size = n / cells;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const on = R() < fill, cx = (i + 0.2 + 0.6 * R()) * size, cy = (j + 0.2 + 0.6 * R()) * size;
    const a = size * (0.28 + 0.32 * R()), b = a * (0.55 + 0.4 * R()), an = R() * Math.PI, top = 0.55 + 0.45 * R(), wob = R() * 6;
    if (!on) continue;
    const c = Math.cos(an), s = Math.sin(an), r = Math.ceil(a * 1.2);
    for (let y = Math.floor(cy) - r; y <= cy + r; y++) for (let x = Math.floor(cx) - r; x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy, u = (dx * c + dy * s) / a, v = (dy * c - dx * s) / b, th = Math.atan2(v, u);
      const e = 1 + 0.1 * Math.sin(3 * th + wob) + 0.06 * Math.sin(5 * th + 2 * wob), q = 1 - (u * u + v * v) / (e * e);
      if (q <= 0) continue;
      const k = (((y % n) + n) % n) * n + (((x % n) + n) % n);
      out[k] = Math.max(out[k], Math.sqrt(q) * top);
    }
  }
  return out;
}
