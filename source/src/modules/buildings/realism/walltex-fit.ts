

type Bytes = Uint8Array | Uint8ClampedArray;

export interface FullMaps { n: number; color: Bytes; normal: Bytes | null; ao: Bytes | null }
export interface CoarseLayer { n: number; alb: Bytes; det: Bytes }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

function shrink(f: Float32Array, n: number, m: number) {
  if (n === m) return f;
  const out = new Float32Array(m * m), k = n / m, w = 1 / (k * k), row = new Float32Array(m);
  for (let y = 0; y < m; y++) {
    row.fill(0);
    for (let j = 0; j < k; j++) { const r = (y * k + j) * n; for (let x = 0, i = r; x < m; x++) { let s = 0; for (let q = 0; q < k; q++) s += f[i++]; row[x] += s; } }
    for (let x = 0; x < m; x++) out[y * m + x] = row[x] * w;
  }
  return out;
}

function plane(b: Bytes, c: number, o = 0) {
  const f = new Float32Array(b.length / 4);
  for (let i = 0; i < f.length; i++) f[i] = b[i * 4 + c] - o;
  return f;
}

interface Fit { sx: number; sy: number; mx: number; my: number; r: number; k: number }
function relate(x: Float32Array, y: Float32Array): Fit {
  const N = x.length;
  let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < N; i++) { mx += x[i]; my += y[i]; }
  mx /= N; my /= N;
  for (let i = 0; i < N; i++) { const a = x[i] - mx, b = y[i] - my; xx += a * a; xy += a * b; yy += b * b; }
  const r = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0, sx = Math.sqrt(xx / N), sy = Math.sqrt(yy / N);

  const k = sx > 1e-4 && r > 0 ? (sy / sx) * Math.min(1, r / 0.8) : 0;
  return { sx, sy, mx, my, r, k };
}

function grain(f: Float32Array, n: number) {
  const g = n >> 2, low = shrink(f, n, g), out = new Float32Array(n * n);
  walk(n, g, low, (i, v) => { out[i] = f[i] - v; });
  return out;
}

const taps = new Map<number, { a: Int32Array; b: Int32Array; w: Float32Array }>();
function walk(n: number, m: number, low: Float32Array, fn: (i: number, v: number) => void) {
  const key = n * 8192 + m;
  let t = taps.get(key);
  if (!t) {
    t = { a: new Int32Array(n), b: new Int32Array(n), w: new Float32Array(n) };
    for (let i = 0; i < n; i++) { const p = ((i + 0.5) * m) / n - 0.5 + m, q = Math.floor(p); t.a[i] = q % m; t.b[i] = (q + 1) % m; t.w[i] = p - q; }
    taps.set(key, t);
  }
  const { a, b, w } = t, row = new Float32Array(m);
  for (let y = 0, i = 0; y < n; y++) {
    const r0 = a[y] * m, r1 = b[y] * m, s = w[y];
    for (let x = 0; x < m; x++) row[x] = low[r0 + x] + (low[r1 + x] - low[r0 + x]) * s;
    for (let x = 0; x < n; x++, i++) { const v = row[a[x]]; fn(i, v + (row[b[x]] - v) * w[x]); }
  }
}

const LEVELS = 1024, SPAN = 512;
const LIFT = 0.3;

interface Curve { at(v: number): number; }
function curve(x: Float32Array, y: Float32Array): Curve {
  const sorted = (f: Float32Array) => Float32Array.from({ length: f.length >> 2 }, (_, i) => f[i * 4 + (i & 3)]).sort();
  const X = sorted(x), Y = sorted(y);
  const Q = 64, qx: number[] = [], qy: number[] = [], last = X.length - 1;
  for (let q = 0; q <= Q; q++) {
    const u = q / Q, p = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u), i = Math.round((0.002 + 0.996 * p) * last);
    if (qx.length && X[i] - qx[qx.length - 1] < 0.25) continue;
    qx.push(X[i]); qy.push(Y[i]);
  }
  const e = qx.length - 1, lo = qx[0], hi = qx[e];
  if (e < 1) { const v = qy[0]; return { at: () => v }; }
  const mid = (qy[e] - qy[0]) / (hi - lo);
  const end = (i: number, j: number) => Math.min(mid, Math.max(0, (qy[j] - qy[i]) / (qx[j] - qx[i])));
  const k0 = end(0, Math.min(4, e)), k1 = end(Math.max(0, e - 4), e), lut = new Float32Array(LEVELS), sc = (LEVELS - 1) / SPAN;
  for (let s = 0, j = 0; s < LEVELS; s++) {
    const v = s / sc;
    while (j < e - 1 && qx[j + 1] < v) j++;
    lut[s] = v < lo ? qy[0] + (v - lo) * k0 : v > hi ? qy[e] + (v - hi) * k1 : qy[j] + ((qy[j + 1] - qy[j]) * (v - qx[j])) / (qx[j + 1] - qx[j]);
  }
  return { at: (v) => lut[v <= 0 ? 0 : v >= SPAN ? LEVELS - 1 : (v * sc) | 0] };
}

function put(out: Uint8Array, c: number, n: number, f: Float32Array | null, low: Float32Array, g: number, bias = 0) {
  const b = bias + 0.5;
  if (f) walk(n, g, low, (i, e) => { const v = f[i] + e + b; out[i * 4 + c] = v >= 255 ? 255 : v <= 0 ? 0 : v; });
  else walk(n, g, low, (i, e) => { const v = e + b; out[i * 4 + c] = v >= 255 ? 255 : v <= 0 ? 0 : v; });
}

function rest(base: Float32Array, d: Float32Array, m: number, g: number) {
  const err = new Float32Array(m * m);
  for (let i = 0; i < err.length; i++) err[i] = base[i] - d[i];
  return shrink(err, m, g);
}

function meanOf(src: Bytes, step = 7) {
  const m = [0, 0, 0];
  let cnt = 0;
  for (let i = 0; i < src.length; i += step * 4, cnt++) for (let c = 0; c < 3; c++) m[c] += LIN[src[i + c]];
  return m.map((v) => v / cnt);
}

function relative(src: Bytes, hue: number, [r, g, b]: number[]) {
  const N = src.length / 4, S = (255 * 255) / 2.5, keep = ((1 - hue) * S) / (0.2126 * r + 0.7152 * g + 0.0722 * b || 1);
  const kr = 0.2126 * keep, kg = 0.7152 * keep + (hue * S) / Math.max(g, 0.004), kb = 0.0722 * keep, out = new Float32Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) out[i] = Math.sqrt(kr * LIN[src[p]] + kg * LIN[src[p + 1]] + kb * LIN[src[p + 2]]);
  return out;
}

function hueOf(src: Bytes, n: number, base: Float32Array, m: number, mean: number[]) {
  const g = Math.min(m, 128), sample = new Uint8Array(g * g * 4), y = grain(shrink(base, m, g), g);
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const p = (((j * n) / g | 0) * n + ((i * n) / g | 0)) * 4; sample.set(src.subarray(p, p + 4), (j * g + i) * 4); }
  let best = 0.5, top = -2;
  for (const h of [0.5, 1, 0]) { const r = relate(grain(relative(sample, h, mean), g), y).r; if (r > top + 0.005) { top = r; best = h; } }
  return best;
}

export function sharpen(c: CoarseLayer, s: FullMaps): Uint8Array | null {
  const { n } = s, m = c.n;
  if (n <= m || n % m || m < 32) return null;
  const out = new Uint8Array(n * n * 4), half = m >> 1, quarter = m >> 2;

  const mean = meanOf(s.color), base = plane(c.alb, 1), f = relative(s.color, hueOf(s.color, n, base, m, mean), mean), d0 = shrink(f, n, m), whole = relate(shrink(d0, m, quarter), shrink(base, m, quarter));
  if (whole.sy < 0.4) put(out, 0, n, null, base, m);
  else {
    if (whole.r < 0.5 && relate(grain(d0, m), grain(base, m)).r < 0.5) return null;
    const cv = curve(d0, base), d = d0.map(cv.at);
    const fine = relate(grain(d, m), grain(base, m)), k = Math.max(0.6, Math.min(1.4, fine.k || 1));
    for (let i = 0; i < d.length; i++) d[i] *= k;
    walk(n, m, d, (i, low) => { const v = cv.at(f[i]) * k; f[i] = v + (v - low) * LIFT; });
    put(out, 0, n, f, rest(base, d, m, half), half);
  }

  const bx = plane(c.det, 0, 127.5), by = plane(c.det, 1, 127.5);
  let nx: Float32Array | null = null, ny: Float32Array | null = null, ex: Float32Array = bx, ey: Float32Array = by, g = m;
  if (s.normal) {
    const fx = plane(s.normal, 0, 127.5), fy = plane(s.normal, 1, 127.5);
    const both = (p: Float32Array, q: Float32Array) => { const o = new Float32Array(p.length * 2); o.set(p); o.set(q, p.length); return o; };
    const dx = shrink(fx, n, m), dy = shrink(fy, n, m);
    const fit = relate(both(shrink(dx, m, half), shrink(dy, m, half)), both(shrink(bx, m, half), shrink(by, m, half)));
    if (fit.r > 0.4) {
      const k = Math.min(1.5, fit.k);
      for (const a of [fx, fy, dx, dy]) for (let i = 0; i < a.length; i++) a[i] *= k;
      nx = fx; ny = fy; ex = rest(bx, dx, m, quarter); ey = rest(by, dy, m, quarter); g = quarter;
    }
  }
  put(out, 1, n, nx, ex, g, 127.5); put(out, 2, n, ny, ey, g, 127.5);

  const ba = plane(c.alb, 3);
  let done = false;
  const an = s.ao ? Math.sqrt(s.ao.length / 4) : 0;
  if (s.ao && an > m && n % an === 0) {
    const fa = plane(s.ao, 0), da = shrink(fa, an, m);
    const fit = relate(shrink(da, m, half), shrink(ba, m, half));
    if (fit.r > 0.5 && fit.sy > 0.4) {
      const k = Math.min(1, fit.k);
      for (const a of [fa, da]) for (let i = 0; i < a.length; i++) a[i] *= k;
      if (an === n) put(out, 3, n, fa, rest(ba, da, m, quarter), quarter);
      else {
        const small = fa;
        walk(an, quarter, rest(ba, da, m, quarter), (i, e) => { small[i] += e; });
        put(out, 3, n, null, small, an);
      }
      done = true;
    }
  }
  if (!done) put(out, 3, n, null, ba, m);
  return out;
}
