

export interface PackJob {
  size: number;
  bc3: boolean;
  color: ArrayBuffer; normal?: ArrayBuffer; orm?: ArrayBuffer; height?: ArrayBuffer;
  blueHeight: boolean;
  target?: [number, number, number];
  flatten?: number;
}
export interface Packed { color: Uint8Array[]; relief: Uint8Array[]; mean: [number, number, number] }
type Px = Uint8Array | Uint8ClampedArray;

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });
const enc = (v: number) => SRGB[v <= 0 ? 0 : v >= 1 ? 4095 : (v * 4095) | 0];

async function decode(buf: ArrayBuffer | undefined, n: number): Promise<Px | null> {
  if (!buf) return null;
  const img = await createImageBitmap(new Blob([buf]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
  g.translate(0, n); g.scale(1, -1);
  g.drawImage(img, 0, 0, n, n);
  img.close();
  return g.getImageData(0, 0, n, n).data;
}

export const meanOf = (d: ArrayLike<number>, from = 0, len = d.length): [number, number, number] => {
  let r = 0, g = 0, b = 0, k = 0;
  for (let i = from; i < from + len; i += 4 * 7) { r += LIN[d[i]]; g += LIN[d[i + 1]]; b += LIN[d[i + 2]]; k++; }
  return [r / k, g / k, b / k];
};

export function blurField(f: Float32Array, n: number, r: number, wrap = true) {
  const t = new Float32Array(n * n), k = 1 / (2 * r + 1);
  const at = wrap ? (i: number) => ((i % n) + n) % n : (i: number) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const ix = Int32Array.from({ length: n + 2 * r + 1 }, (_, i) => at(i - r));
  for (let y = 0; y < n; y++) {
    let s = 0; const o = y * n;
    for (let x = 0; x <= 2 * r; x++) s += f[o + ix[x]];
    for (let x = 0; x < n; x++) { t[o + x] = s * k; s += f[o + ix[x + 2 * r + 1]] - f[o + ix[x]]; }
  }
  for (let x = 0; x < n; x++) {
    let s = 0;
    for (let y = 0; y <= 2 * r; y++) s += t[ix[y] * n + x];
    for (let y = 0; y < n; y++) { f[y * n + x] = s * k; s += t[ix[y + 2 * r + 1] * n + x] - t[ix[y] * n + x]; }
  }
}

export function assemble(color: Px, normal: Px | null, orm: Px | null, height: Px | null, j: Pick<PackJob, 'size' | 'blueHeight' | 'target' | 'flatten'>) {
  const n = j.size, N = n * n, A = new Uint8Array(N * 4), B = new Uint8Array(N * 4);
  const m = meanOf(color), gain = j.target ? j.target.map((v, c) => v / Math.max(m[c], 1e-3)) : [1, 1, 1];
  const h = new Float32Array(N);
  for (let i = 0; i < N; i++) h[i] = height ? height[i * 4] : j.blueHeight && orm ? orm[i * 4 + 2] : (orm ? orm[i * 4] * 0.7 : 0) + color[i * 4 + 1] * 0.3;
  if (j.flatten) {
    const s = 64, small = new Float32Array(s * s), step = n / s;
    for (let i = 0; i < N; i++) small[((((i / n) | 0) / step) | 0) * s + (((i % n) / step) | 0)] += h[i] / (step * step);
    blurField(small, s, 5); blurField(small, s, 5);
    const at = (x: number, y: number) => small[((y + s) % s) * s + ((x + s) % s)];
    for (let y = 0; y < n; y++) {
      const fy = (y + 0.5) / step - 0.5, iy = Math.floor(fy), v = fy - iy;
      for (let x = 0; x < n; x++) {
        const fx = (x + 0.5) / step - 0.5, ix = Math.floor(fx), u = fx - ix;
        h[y * n + x] -= j.flatten * ((at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v);
      }
    }
  }
  const sorted = Float32Array.from({ length: Math.min(N, 16384) }, (_, i) => h[(i * 7919) % N]).sort();
  const lo = sorted[(sorted.length * 0.01) | 0], hi = sorted[(sorted.length * 0.99) | 0], span = 1 / Math.max(hi - lo, 1);
  let ao = 1;
  if (orm) { ao = 0; let k = 0; for (let i = 0; i < N * 4; i += 28) { ao += orm[i]; k++; } ao /= k * 255; }
  const ak = 1 / Math.max(0.5, Math.min(1, ao + 0.08));
  for (let i = 0; i < N; i++) {
    const o = i * 4, hv = Math.min(1, Math.max(0, (h[i] - lo) * span));
    A[o] = enc(LIN[color[o]] * gain[0]); A[o + 1] = enc(LIN[color[o + 1]] * gain[1]); A[o + 2] = enc(LIN[color[o + 2]] * gain[2]);
    A[o + 3] = 8 + hv * 239;
    B[o] = orm ? orm[o + 1] : 217;
    B[o + 1] = normal ? normal[o + 1] : 128;
    B[o + 2] = Math.min(255, Math.max(orm ? orm[o] * ak : 255, 90) * (0.82 + 0.18 * Math.min(1, hv * 1.6)));
    B[o + 3] = normal ? normal[o] : 128;
  }
  return { A, B, mean: [m[0] * gain[0], m[1] * gain[1], m[2] * gain[2]] as [number, number, number] };
}

export function halve(A: Uint8Array, B: Uint8Array, n: number) {
  const m = n >> 1, a = new Uint8Array(m * m * 4), b = new Uint8Array(m * m * 4);
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    const i = (y * 2 * n + x * 2) * 4, j = i + n * 4, o = (y * m + x) * 4;
    for (let c = 0; c < 3; c++) a[o + c] = enc((LIN[A[i + c]] + LIN[A[i + 4 + c]] + LIN[A[j + c]] + LIN[A[j + 4 + c]]) * 0.25);
    a[o + 3] = (A[i + 3] + A[i + 7] + A[j + 3] + A[j + 7] + 2) >> 2;
    let vr = 0;
    for (const c of [1, 3]) {
      const p = B[i + c], q = B[i + 4 + c], r = B[j + c], s = B[j + 4 + c], avg = (p + q + r + s) * 0.25;
      b[o + c] = Math.round(avg);
      vr += ((p - avg) ** 2 + (q - avg) ** 2 + (r - avg) ** 2 + (s - avg) ** 2) * 0.25;
    }
    b[o + 2] = (B[i + 2] + B[i + 6] + B[j + 2] + B[j + 6] + 2) >> 2;
    b[o] = Math.min(255, ((B[i] + B[i + 4] + B[j] + B[j + 4]) >> 2) + Math.sqrt(vr) * 0.35);
  }
  return { A: a, B: b, n: m };
}

const blk = new Int32Array(64), PAL = [1, 7, 6, 5, 4, 3, 2, 0], IDX = [1, 3, 2, 0];

export function bc3(d: Px, n: number): Uint8Array {
  const bw = Math.max(1, n >> 2), out = new Uint8Array(bw * bw * 16);
  let o = 0;
  for (let by = 0; by < bw; by++) for (let bx = 0; bx < bw; bx++, o += 16) {
    let a0 = 255, a1 = 0, r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, mr = 0, mg = 0, mb = 0;
    for (let k = 0; k < 16; k++) {
      const i = ((Math.min(n - 1, by * 4 + (k >> 2))) * n + Math.min(n - 1, bx * 4 + (k & 3))) * 4, r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
      blk[k * 4] = r; blk[k * 4 + 1] = g; blk[k * 4 + 2] = b; blk[k * 4 + 3] = a;
      if (a < a0) a0 = a; if (a > a1) a1 = a;
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b;
      mr += r; mg += g; mb += b;
    }
    out[o] = a1; out[o + 1] = a0;
    if (a1 > a0) {
      const ka = 7 / (a1 - a0);
      let lo = 0, hi = 0;
      for (let k = 0; k < 8; k++) { lo |= PAL[Math.round((blk[k * 4 + 3] - a0) * ka)] << (k * 3); hi |= PAL[Math.round((blk[k * 4 + 35] - a0) * ka)] << (k * 3); }
      out[o + 2] = lo; out[o + 3] = lo >> 8; out[o + 4] = lo >> 16; out[o + 5] = hi; out[o + 6] = hi >> 8; out[o + 7] = hi >> 16;
    }
    mr /= 16; mg /= 16; mb /= 16;
    const rg = r1 - r0, gg = g1 - g0, bg = b1 - b0;
    let ar = 1, ag = 1, ab = 1;
    if (rg >= gg && rg >= bg) { ag = 0; ab = 0; } else if (gg >= bg) { ar = 0; ab = 0; } else { ar = 0; ag = 0; }
    let xr = 0, xg = 0, xb = 0;
    for (let it = 0; it < 2; it++) {
      xr = xg = xb = 0;
      for (let k = 0; k < 64; k += 4) {
        const r = blk[k] - mr, g = blk[k + 1] - mg, b = blk[k + 2] - mb, t = r * ar + g * ag + b * ab;
        xr += r * t; xg += g * t; xb += b * t;
      }
      const l = Math.sqrt(xr * xr + xg * xg + xb * xb);
      if (l < 1e-6) { xr = 0.577; xg = 0.577; xb = 0.577; break; }
      ar = xr / l; ag = xg / l; ab = xb / l; xr = ar; xg = ag; xb = ab;
    }
    let t0 = 1e9, t1 = -1e9;
    for (let k = 0; k < 64; k += 4) { const t = (blk[k] - mr) * xr + (blk[k + 1] - mg) * xg + (blk[k + 2] - mb) * xb; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const inset = (t1 - t0) * 0.04; t0 += inset; t1 -= inset;
    let c0 = q565(mr + xr * t1, mg + xg * t1, mb + xb * t1), c1 = q565(mr + xr * t0, mg + xg * t0, mb + xb * t0);
    if (c0 < c1) { const s = c0; c0 = c1; c1 = s; }
    out[o + 8] = c0; out[o + 9] = c0 >> 8; out[o + 10] = c1; out[o + 11] = c1 >> 8;
    if (c0 === c1) continue;
    const er = ((c1 >> 11) * 255) / 31, eg = (((c1 >> 5) & 63) * 255) / 63, eb = ((c1 & 31) * 255) / 31;
    const dr = ((c0 >> 11) * 255) / 31 - er, dg = (((c0 >> 5) & 63) * 255) / 63 - eg, db = ((c0 & 31) * 255) / 31 - eb;
    const kk = 3 / (dr * dr + dg * dg + db * db);
    for (let row = 0; row < 4; row++) {
      let bits = 0;
      for (let c = 0; c < 4; c++) {
        const k = (row * 4 + c) * 4, t = Math.round(((blk[k] - er) * dr + (blk[k + 1] - eg) * dg + (blk[k + 2] - eb) * db) * kk);
        bits |= IDX[t < 0 ? 0 : t > 3 ? 3 : t] << (c * 2);
      }
      out[o + 12 + row] = bits;
    }
  }
  return out;
}
const q = (v: number, m: number) => { const x = Math.round((v * m) / 255); return x < 0 ? 0 : x > m ? m : x; };
const q565 = (r: number, g: number, b: number) => (q(r, 31) << 11) | (q(g, 63) << 5) | q(b, 31);

export function chain(A: Uint8Array, B: Uint8Array, n: number, pack: boolean) {
  const color: Uint8Array[] = [], relief: Uint8Array[] = [];
  for (;;) {
    color.push(pack ? bc3(A, n) : A); relief.push(pack ? bc3(B, n) : B);
    if (!pack || n === 1) break;
    ({ A, B, n } = halve(A, B, n));
  }
  return { color, relief };
}

export async function run(j: PackJob): Promise<Packed> {
  const [c, nm, o, h] = await Promise.all([j.color, j.normal, j.orm, j.height].map((b) => decode(b, j.size)));
  const s = assemble(c!, nm, o, h, j);
  return { ...chain(s.A, s.B, j.size, j.bc3), mean: s.mean };
}
