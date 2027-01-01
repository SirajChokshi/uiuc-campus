
export interface ReliefJob {
  N: number; M: number;
  alb: Uint8Array; det: Uint8Array;
    broad?: number;
  raw?: { base: Uint8Array; normal: Uint8Array; height: Uint8Array; flipG: boolean };
}

const down = (src: Float32Array, M: number, N: number): Float32Array => {
  if (M === N) return src;
  const k = M / N, out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += src[(y * k + j) * M + x * k + i];
    out[y * N + x] = s / (k * k);
  }
  return out;
};

function up(src: Float32Array, N: number, M: number): Float32Array {
  if (M === N) return src;
  const k = N / M, out = new Float32Array(M * M);
  for (let y = 0; y < M; y++) {
    const fy = (y + 0.5) * k - 0.5, y0 = Math.floor(fy), ty = fy - y0, r0 = ((y0 + N) % N) * N, r1 = ((y0 + 1 + N) % N) * N;
    for (let x = 0; x < M; x++) {
      const fx = (x + 0.5) * k - 0.5, x0 = Math.floor(fx), tx = fx - x0, a = (x0 + N) % N, b = (x0 + 1 + N) % N;
      const lo = src[r0 + a] + (src[r0 + b] - src[r0 + a]) * tx, hi = src[r1 + a] + (src[r1 + b] - src[r1 + a]) * tx;
      out[y * M + x] = lo + (hi - lo) * ty;
    }
  }
  return out;
}

const chan = (d: Uint8Array, c: number, f: (v: number) => number): Float32Array => { const o = new Float32Array(d.length / 4); for (let i = 0; i < o.length; i++) o[i] = f(d[i * 4 + c]); return o; };
const mean = (a: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; };
function corr(a: Float32Array, b: Float32Array) {
  const ma = mean(a), mb = mean(b); let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa > 1e-9 && bb > 1e-9 ? ab / Math.sqrt(aa * bb) : 0;
}
function range(a: Float32Array, lo: number, hi: number): [number, number] {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < a.length; i++) { if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; }
  if (mx - mn < 1e-6) return [mn, mn];
  const H = new Uint32Array(512), k = 511 / (mx - mn);
  for (let i = 0; i < a.length; i++) H[((a[i] - mn) * k) | 0]++;
  let c = 0, A = -1, B = 511;
  for (let i = 0; i < 512; i++) { c += H[i]; if (A < 0 && c >= a.length * lo) A = i; if (c >= a.length * hi) { B = i; break; } }
  return [mn + A / k, mn + (B + 1) / k];
}

function blur(src: Float32Array, N: number, r: number): Float32Array {
  const tmp = new Float32Array(N * N), out = new Float32Array(N * N), w = 1 / (2 * r + 1);
  for (const [from, to, step, line] of [[src, tmp, 1, N], [tmp, out, N, 1]] as const) for (let j = 0; j < N; j++) {
    const o = j * line, at = (i: number) => from[o + ((((i % N) + N) % N)) * step];
    let s = 0;
    for (let i = -r; i <= r; i++) s += at(i);
    for (let i = 0; i < N; i++) { to[o + i * step] = s * w; s += at(i + r + 1) - at(i - r); }
  }
  return out;
}

function extreme(src: Float32Array, N: number, r: number, sign: number): Float32Array {
  const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
  for (const [from, to, step, line] of [[src, tmp, 1, N], [tmp, out, N, 1]] as const) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let v = -Infinity;
    for (let k = -r; k <= r; k++) { const x = from[j * line + ((i + k + N) % N) * step] * sign; if (x > v) v = x; }
    to[j * line + i * step] = v * sign;
  }
  return out;
}

export function heightsFromNormals(gx: Float32Array, gy: Float32Array, N: number): Float32Array {
  const div = new Float32Array(N * N), W = (i: number) => (i + N) % N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    div[i] = 0.5 * (gx[y * N + W(x + 1)] - gx[y * N + W(x - 1)] + gy[W(y + 1) * N + x] - gy[W(y - 1) * N + x]);
  }
  const solve = (d: Float32Array, n: number, damp: number): Float32Array => {
    let h = n > 16 ? up(solve(down(d, n, n / 2).map((v) => v * 4), n / 2, damp * 4), n / 2, n) : new Float32Array(n * n);
    h = Float32Array.from(h);
    for (let it = 0; it < (n > 16 ? 6 : 40); it++) for (let y = 0; y < n; y++) {
      const r = y * n, u = ((y + 1) % n) * n, l = ((y + n - 1) % n) * n;
      for (let x = 0; x < n; x++) h[r + x] = (h[r + ((x + 1) % n)] + h[r + ((x + n - 1) % n)] + h[u + x] + h[l + x] - d[r + x]) / (4 + damp);
    }
    return h;
  };
  return solve(div, N, 0.03 * (512 / N) ** 2);
}

const toLin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

export function bakeRelief({ N, M, alb, det, raw, broad = 0.15 }: ReliefJob): Uint8Array | null {
  const lum = (d: Uint8Array) => { const o = new Float32Array(d.length / 4); for (let i = 0; i < o.length; i++) o[i] = 0.3 * toLin[d[i * 4]] + 0.59 * toLin[d[i * 4 + 1]] + 0.11 * toLin[d[i * 4 + 2]]; return o; };
  const sn = (v: number) => (v - 127.5) / 127.5;
  let nx: Float32Array = chan(det, 0, sn), ny: Float32Array = chan(det, 1, sn), h: Float32Array, grain: Float32Array | undefined;
  let used = false;
  if (raw) {
    const rx = chan(raw.normal, 0, sn), ry = chan(raw.normal, 1, raw.flipG ? (v) => -sn(v) : sn), rl = lum(raw.base);
    const lx = down(rx, M, N), ly = down(ry, M, N), ll = down(rl, M, N);
    if (corr(lx, nx) > 0.6 && corr(ly, ny) > 0.6 && corr(ll, lum(alb)) > 0.5) {
      let a = 0, b = 0;
      for (let i = 0; i < lx.length; i++) { a += Math.abs(nx[i]); b += Math.abs(lx[i]); }
      const gain = Math.min(1.6, Math.max(0.6, a / Math.max(b, 1e-6)));
      const fx = up(nx, N, M), fy = up(ny, N, M), cx = up(lx, N, M), cy = up(ly, N, M), cl = up(ll, N, M);
      nx = new Float32Array(M * M); ny = new Float32Array(M * M); grain = new Float32Array(M * M);
      for (let i = 0; i < M * M; i++) {
        nx[i] = fx[i] + (rx[i] - cx[i]) * gain; ny[i] = fy[i] + (ry[i] - cy[i]) * gain;
        grain[i] = Math.min(1.8, Math.max(0.55, (rl[i] + 0.01) / (cl[i] + 0.01)));
      }
      h = chan(raw.height, 0, (v) => v / 255);
      used = true;
    }
  }
  if (!used) {
    const slope = (v: number, t: number) => { const z = Math.sqrt(Math.max(0.05, 1 - v * v - t * t)); return -v / z; };
    const gx = new Float32Array(N * N), gy = new Float32Array(N * N), ao = chan(alb, 3, (v) => v / 255);
    for (let i = 0; i < N * N; i++) { gx[i] = slope(nx[i], ny[i]); gy[i] = slope(ny[i], nx[i]); }
    const g = heightsFromNormals(gx, gy, N);
    const [g0, g1] = range(g, 0.03, 0.9), [a0, a1] = range(ao, 0.02, 0.9);
    if (g1 - g0 < 0.3) return null;
    for (let i = 0; i < g.length; i++) { const t = (g[i] - g0) / (g1 - g0); g[i] = a1 - a0 > 0.05 ? t * 0.65 + ((ao[i] - a0) / (a1 - a0)) * 0.35 : t; }
    h = up(g, N, M); nx = up(nx, N, M); ny = up(ny, N, M);
  }
  const [lo, hi] = range(h!, 0.03, 0.97);
  if (hi - lo < 1e-4) return null;
  const n = Math.min(M, 512), small = blur(down(h!, M, n), n, 1), r = Math.max(3, Math.round(n / 70));
  const lid = extreme(extreme(small, n, r, 1), n, r, -1), groove = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) groove[i] = lid[i] - small[i];
  const deep = Math.max(range(groove, 0.9, 0.97)[1], (hi - lo) * 0.1), unit = up(groove, n, M), even = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) {
    const t = Math.min(1, Math.max(0, (unit[i] / deep - 0.18) / 0.72) * (used ? 1 : 0.6)), face = Math.min(1, Math.max(0, (h![i] - lo) / (hi - lo)));
    even[i] = (1 - t) * (1 - broad) + face * broad;
  }
  const soft = blur(even, M, Math.max(1, Math.round(M / 1024)));
  const out = new Uint8Array(M * M * 4), B = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : v + 0.5);
  for (let i = 0; i < M * M; i++) {
    const t = even[i] * 0.3 + soft[i] * 0.7;
    out[i * 4] = B(nx[i] * 127.5 + 127.5); out[i * 4 + 1] = B(ny[i] * 127.5 + 127.5);
    out[i * 4 + 2] = B(t * 255); out[i * 4 + 3] = grain ? B(128 + (grain[i] - 1) * 127) : 128;
  }
  return out;
}
