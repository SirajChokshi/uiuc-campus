

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const byte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);

function blur(src: Float32Array, S: number, r: number) {
  const a = src.slice(), b = new Float32Array(S * S), k = 1 / (2 * r + 1), col = new Float32Array(S);
  for (let n = 0; n < 2; n++) {
    for (let y = 0; y < S; y++) {
      const o = y * S;
      let sum = a[o] * (r + 1);
      for (let i = 1; i <= r; i++) sum += a[o + Math.min(i, S - 1)];
      for (let x = 0; x < S; x++) { b[o + x] = sum * k; sum += a[o + Math.min(x + r + 1, S - 1)] - a[o + Math.max(x - r, 0)]; }
    }
    for (let x = 0; x < S; x++) col[x] = b[x] * (r + 1);
    for (let i = 1; i <= r; i++) for (let x = 0; x < S; x++) col[x] += b[Math.min(i, S - 1) * S + x];
    for (let y = 0; y < S; y++) {
      const o = y * S, add = Math.min(y + r + 1, S - 1) * S, sub = Math.max(y - r, 0) * S;
      for (let x = 0; x < S; x++) { a[o + x] = col[x] * k; col[x] += b[add + x] - b[sub + x]; }
    }
  }
  return a;
}

function shrink(f: Float32Array, S: number, M: number) {
  if (M === S) return f;
  const k = S / M, out = new Float32Array(M * M), w = 1 / (k * k);
  for (let y = 0; y < S; y++) { const o = ((y / k) | 0) * M; for (let x = 0; x < S; x++) out[o + ((x / k) | 0)] += f[y * S + x] * w; }
  return out;
}

function grow(f: Float32Array, M: number, S: number) {
  if (M === S) return f;
  const out = new Float32Array(S * S), k = M / S, i0 = new Int32Array(S), i1 = new Int32Array(S), t = new Float32Array(S);
  for (let x = 0; x < S; x++) { const u = clamp((x + 0.5) * k - 0.5, 0, M - 1); i0[x] = u | 0; i1[x] = Math.min(i0[x] + 1, M - 1); t[x] = u - i0[x]; }
  for (let y = 0; y < S; y++) {
    const a = i0[y] * M, b = i1[y] * M, v = t[y];
    for (let x = 0; x < S; x++) {
      const p = i0[x], q = i1[x], u = t[x];
      out[y * S + x] = (f[a + p] * (1 - u) + f[a + q] * u) * (1 - v) + (f[b + p] * (1 - u) + f[b + q] * u) * v;
    }
  }
  return out;
}

function quantile(f: (i: number) => number, S: number, probe: Float32Array, q: number) {
  const out: number[] = [], r = Math.max(1, S >> 8), n = probe.length / 2, every = Math.max(1, Math.floor(n / 300));
  for (let p = 0; p < n; p += every) {
    const cx = Math.floor(probe[p * 2] * S), cy = Math.floor(probe[p * 2 + 1] * S);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.push(f(clamp(cy + dy, 0, S - 1) * S + clamp(cx + dx, 0, S - 1)));
  }
  const s = Float32Array.from(out).sort();
  return s.length ? s[Math.floor(s.length * q)] : 0;
}

const RELIEF = 0.2;

export function drawRelief(d: Uint8Array, S: number, probe: Float32Array): number[] {
  const N = S * S, X = new Float32Array(N), Y = new Float32Array(N);
  for (let i = 0; i < N; i++) { X[i] = d[i * 4] / 127.5 - 1; Y[i] = d[i * 4 + 1] / 127.5 - 1; }
  const had = quantile((i) => Math.hypot(X[i], Y[i]), S, probe, 0.9);
  const gain = had > 0.004 ? clamp(RELIEF / had, 1, 2.8) : 1;
  const faint = had > 0.004 ? clamp((0.2 - had) / 0.1, 0, 1) : 1;
  const broad = 1 + (gain - 1) * 0.45, fine = gain * (1 + 0.5 * faint);
  const M = Math.min(S, 512), sx = shrink(X, S, M), sy = shrink(Y, S, M), r = Math.max(1, Math.round(M / 200));
  const bx = grow(blur(sx, M, r), M, S), by = grow(blur(sy, M, r), M, S);

  const w = Math.max(1, Math.round(M / 400)), e = w * 2, cx = blur(sx, M, w), cy = blur(sy, M, w), bend = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const x0 = Math.max(x - e, 0), x1 = Math.min(x + e, M - 1), y0 = Math.max(y - e, 0), y1 = Math.min(y + e, M - 1);
    bend[y * M + x] = cx[y * M + x1] - cx[y * M + x0] - (cy[y1 * M + x] - cy[y0 * M + x]);
  }
  const span = Math.max(quantile((i) => Math.abs(bend[i]), M, probe, 0.95), 0.03 / gain);
  for (let i = 0; i < bend.length; i++) bend[i] = Math.tanh(bend[i] / span);
  const B = grow(bend, M, S);

  for (let i = 0; i < N; i++) {
    let x = bx[i] * broad + (X[i] - bx[i]) * fine, y = by[i] * broad + (Y[i] - by[i]) * fine;
    const l = Math.sqrt(x * x + y * y);
    if (l > 0.35 && faint > 0) { const k = (0.35 + 0.4 * (1 - Math.exp(-(l - 0.35) / 0.4))) / l; x *= k; y *= k; }
    d[i * 4] = byte((x + 1) * 127.5); d[i * 4 + 1] = byte((y + 1) * 127.5); d[i * 4 + 2] = byte((B[i] + 1) * 127.5); d[i * 4 + 3] = 255;
  }
  return [gain, faint];
}

const MOTTLE = 0.03;

export function drawMottle(d: Uint8Array, S: number, probe: Float32Array) {
  const N = S * S, L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255;
  const M = Math.min(S, 256), wide = grow(blur(shrink(L, S, M), M, Math.max(1, Math.round(M * 0.012))), M, S);
  const D = new Float32Array(N);
  for (let i = 0; i < N; i++) D[i] = (L[i] - wide[i]) / Math.max(wide[i], 0.1);
  const had = quantile((i) => Math.abs(D[i]), S, probe, 0.8);
  if (had <= 0.002) return;
  const gain = clamp(MOTTLE / had - 1, 0, 0.6);
  if (gain < 0.05) return;
  for (let i = 0; i < N; i++) {
    const v = (D[i] * gain) / 0.16, e = (0.16 * v) / (1 + Math.abs(v) * 0.8);
    d[i * 4] = byte(d[i * 4] * (1 + e * 0.85)); d[i * 4 + 1] = byte(d[i * 4 + 1] * (1 + e)); d[i * 4 + 2] = byte(d[i * 4 + 2] * (1 + e * 1.1));
  }
}

export function roughSpread(d: Uint8Array, S: number, probe: Float32Array) {
  const g = (i: number) => d[i * 4 + 1] / 255;
  return (quantile(g, S, probe, 0.9) - quantile(g, S, probe, 0.1)) / 2;
}

export function shadeDepth(d: Uint8Array, S: number, probe: Float32Array) {
  return clamp((0.97 - quantile((i) => d[i * 4] / 255, S, probe, 0.1)) / 0.25, 0, 1);
}
