const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const MOST_F = 0.035, MOST_K = 0.03;
export const PATCH_STOPS = 1.5;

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

function along(src: Float32Array, dx: Float32Array, dy: Float32Array, on: Uint8Array, W: number, H: number, taps: number, step: number) {
  const o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, ux = dx[i] * step, uy = dy[i] * step;
    if (!on[i]) continue;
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
  const u = Math.max(1, Math.round(Math.sqrt(N) / 320));
  const soft = (r: number) => {
    const c = blur(a, W, H, r), s = blur(l, W, H, r);
    for (let i = 0; i < N; i++) s[i] = c[i] > 1e-3 ? s[i] / c[i] : 0;
    return { s, c };
  };
  const mid = soft(u), lockMid = soft(2 * u), wide = soft(8 * u), broad = soft(24 * u);
  const L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = a[i] > 0.5 ? l[i] / a[i] : wide.s[i];

  const C = 6 * u, GW = Math.max(2, Math.ceil(W / C)), GH = Math.max(2, Math.ceil(H / C)), g = [0, 1, 2].map(() => new Float32Array(GW * GH));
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
  if (!cells || sure / cells < 0.3) return null;
  const B = 2;
  for (let y0 = 0; y0 < H; y0 += B) for (let x0 = 0; x0 < W; x0 += B) {
    const fx = clamp((x0 + B / 2) / C - 0.5, 0, GW - 1), fy = clamp((y0 + B / 2) / C - 0.5, 0, GH - 1);
    const gx = Math.min(GW - 2, Math.floor(fx)), gy = Math.min(GH - 2, Math.floor(fy)), p = fx - gx, q = fy - gy, k = gy * GW + gx;
    const w0 = (1 - p) * (1 - q), w1 = p * (1 - q), w2 = (1 - p) * q, w3 = p * q;
    const t = 0.5 * Math.atan2(cy[k] * w0 + cy[k + 1] * w1 + cy[k + GW] * w2 + cy[k + GW + 1] * w3, cx[k] * w0 + cx[k + 1] * w1 + cx[k + GW] * w2 + cx[k + GW + 1] * w3);
    const ux = Math.cos(t), uy = Math.sin(t);
    for (let y = y0; y < Math.min(H, y0 + B); y++) for (let x = x0; x < Math.min(W, x0 + B); x++) { dx[y * W + x] = ux; dy[y * W + x] = uy; }
  }

  const inside = new Uint8Array(N), reach = new Uint8Array(N);
  const fine = new Float32Array(N), lock = new Float32Array(N), noise = new Float32Array(N);
  let seed = 0x9e3779b9;
  for (let i = 0; i < N; i++) {
    const base = wide.s[i] + 0.05;
    fine[i] = (L[i] - mid.s[i]) / base;
    lock[i] = (lockMid.s[i] - wide.s[i]) / base;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed / 4294967296 - 0.5;
    inside[i] = a[i] > 0.5 ? 1 : 0;
    reach[i] = wide.c[i] > 0.01 ? 1 : 0;
  }
  const F = along(fine, dx, dy, inside, W, H, 6, u), K = along(lock, dx, dy, inside, W, H, 6, 2.5 * u);
  const S = along(noise, dx, dy, reach, W, H, 10, u);
  const clump = blur(noise, W, H, 3 * u), G = along(clump, dx, dy, inside, W, H, 8, 3 * u);
  const spread = (f: Float32Array) => {
    let s = 0;
    for (let i = 0; i < N; i++) if (a[i] > 0.9) s += f[i] * f[i];
    return Math.sqrt(s / solid) + 1e-6;
  };
  const gain = (sd: number, most: number) => Math.min(1, most / sd) / (2.2 * sd);
  const sf = gain(spread(F), MOST_F), sk = gain(spread(K), MOST_K), ss = 1 / (2.2 * spread(S)), sg = 1 / (2.2 * spread(G));
  const A = along(soft(3 * u).c, dx, dy, reach, W, H, 5, u);
  const out = new Uint8Array(N * 4), byte = (v: number) => Math.round(clamp(v, -1, 1) * 127 + 128);
  for (let i = 0; i < N; i++) {
    if (!reach[i]) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 128; continue; }
    const c = clamp((mid.c[i] - 0.6) / 0.35, 0, 1) * clamp((a[i] - 0.5) / 0.45, 0, 1);
    const s = Math.tanh(S[i] * ss);
    out[i * 4] = byte(c > 0 ? Math.tanh(F[i] * sf * 0.6) * c + s * 0.8 : s * 0.8);
    out[i * 4 + 1] = c > 0 ? byte((Math.tanh(K[i] * sk) * 0.55 + Math.tanh(G[i] * sg) * 0.7) * c) : 128;
    out[i * 4 + 2] = c > 0 ? byte(((2.2 * Math.log2((mid.s[i] + 0.02) / (broad.s[i] + 0.02))) / PATCH_STOPS) * c) : 128;
    out[i * 4 + 3] = Math.round(clamp(A[i] + s * 0.22 * Math.min(1, 4 * A[i] * (1 - A[i])), 0, 1) * 255);
  }
  return out;
}
