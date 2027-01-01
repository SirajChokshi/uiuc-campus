const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const MOST_F = 0.04, MOST_K = 0.035;

function blur(src: Float32Array, W: number, H: number, r: number) {
  const t = new Float32Array(W * H), o = new Float32Array(W * H), k = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let s = src[row] * r;
    for (let x = 0; x <= r; x++) s += src[row + Math.min(x, W - 1)];
    for (let x = 0; x < W; x++) {
      t[row + x] = s * k;
      s += src[row + Math.min(x + r + 1, W - 1)] - src[row + Math.max(x - r, 0)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = t[x] * r;
    for (let y = 0; y <= r; y++) s += t[Math.min(y, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      o[y * W + x] = s * k;
      s += t[Math.min(y + r + 1, H - 1) * W + x] - t[Math.max(y - r, 0) * W + x];
    }
  }
  return o;
}

function along(src: Float32Array, dx: Float32Array, dy: Float32Array, a: Float32Array, W: number, H: number, taps: number, step: number) {
  const o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, ux = dx[i] * step, uy = dy[i] * step;
    if (a[i] < 0.5) continue;
    let s = src[i], w = 1;
    for (let k = 1; k <= taps; k++) {
      const f = 1 - k / (taps + 1);
      const ax = Math.round(x + ux * k), ay = Math.round(y + uy * k), bx = Math.round(x - ux * k), by = Math.round(y - uy * k);
      if (ax >= 0 && ay >= 0 && ax < W && ay < H) { s += src[ay * W + ax] * f; w += f; }
      if (bx >= 0 && by >= 0 && bx < W && by < H) { s += src[by * W + bx] * f; w += f; }
    }
    o[i] = s / w;
  }
  return o;
}

export function strandPixels(px: ArrayLike<number>, W: number, H: number): Uint8Array | null {
  const N = W * H, a = new Float32Array(N), l = new Float32Array(N);
  let solid = 0;
  for (let i = 0; i < N; i++) {
    a[i] = px[i * 4 + 3] / 255;
    l[i] = ((px[i * 4] + 2 * px[i * 4 + 1] + px[i * 4 + 2]) / 1020) * a[i];
    if (a[i] > 0.9) solid++;
  }
  if (solid < N * 0.05) return null;
  const u = Math.max(1, Math.round(Math.max(W, H) / 256));
  const soft = (r: number) => {
    const c = blur(a, W, H, r), s = blur(l, W, H, r);
    for (let i = 0; i < N; i++) s[i] = c[i] > 1e-3 ? s[i] / c[i] : 0;
    return { s, c };
  };
  const mid = soft(u), wide = soft(4 * u);
  const L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = a[i] > 0.5 ? l[i] / a[i] : wide.s[i];

  const C = 4 * u, GW = Math.ceil(W / C), GH = Math.ceil(H / C), g = [0, 1, 2].map(() => new Float32Array(GW * GH));
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (a[i] < 0.9 || a[i - 1] < 0.9 || a[i + 1] < 0.9 || a[i - W] < 0.9 || a[i + W] < 0.9) continue;
    const gx = L[i + 1] - L[i - 1], gy = L[i + W] - L[i - W], k = Math.floor(y / C) * GW + Math.floor(x / C);
    g[0][k] += gx * gx; g[1][k] += gy * gy; g[2][k] += gx * gy;
  }
  const [xx, yy, xy] = g.map((f) => blur(f, GW, GH, 1));
  const cx = new Float32Array(GW * GH), cy = new Float32Array(GW * GH);
  for (let k = 0; k < GW * GH; k++) { cx[k] = yy[k] - xx[k]; cy[k] = -2 * xy[k]; }
  const dx = new Float32Array(N), dy = new Float32Array(N);
  let sure = 0, cells = 0;
  for (let k = 0; k < GW * GH; k++) {
    const tr = xx[k] + yy[k];
    if (tr > 1e-6) { sure += Math.hypot(cx[k], cy[k]) / tr; cells++; }
  }
  const B = 4;
  for (let y0 = 0; y0 < H; y0 += B) for (let x0 = 0; x0 < W; x0 += B) {
    const fx = clamp((x0 + B / 2) / C - 0.5, 0, GW - 1), fy = clamp((y0 + B / 2) / C - 0.5, 0, GH - 1);
    const gx = Math.min(GW - 2, Math.floor(fx)), gy = Math.min(GH - 2, Math.floor(fy)), p = fx - gx, q = fy - gy, k = gy * GW + gx;
    const mixAt = (f: Float32Array) => (f[k] * (1 - p) + f[k + 1] * p) * (1 - q) + (f[k + GW] * (1 - p) + f[k + GW + 1] * p) * q;
    const t = 0.5 * Math.atan2(mixAt(cy), mixAt(cx)), ux = Math.cos(t), uy = Math.sin(t);
    for (let y = y0; y < Math.min(H, y0 + B); y++) for (let x = x0; x < Math.min(W, x0 + B); x++) { dx[y * W + x] = ux; dy[y * W + x] = uy; }
  }
  if (!cells || sure / cells < 0.3) return null;

  const fine = new Float32Array(N), lock = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const base = wide.s[i] + 0.05;
    fine[i] = (L[i] - mid.s[i]) / base;
    lock[i] = (mid.s[i] - wide.s[i]) / base;
  }
  const F = along(fine, dx, dy, a, W, H, 3, u), K = along(lock, dx, dy, a, W, H, 4, 1.5 * u);
  const spread = (f: Float32Array, most: number) => {
    let s = 0;
    for (let i = 0; i < N; i++) if (a[i] > 0.9) s += f[i] * f[i];
    const sd = Math.sqrt(s / solid) + 1e-6;
    return Math.min(1, most / sd) / (2.2 * sd);
  };
  const sf = spread(F, MOST_F), sk = spread(K, MOST_K);
  const out = new Uint8Array(N * 4), byte = (v: number) => Math.round(clamp(v, -1, 1) * 127 + 128);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, cover = clamp((mid.c[i] - 0.6) / 0.35, 0, 1) * clamp((a[i] - 0.5) / 0.45, 0, 1);
    out[i * 4] = byte(F[i] * sf * cover);
    out[i * 4 + 1] = byte(K[i] * sk * cover);
    out[i * 4 + 2] = Math.round(wide.c[i] * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}
