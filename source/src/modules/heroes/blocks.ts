
import { simdEncode, simdHalve } from '../../core/slim/encoder.ts';
import { bleedFast, halveCutFast } from './slim/texpath-chain.ts';

export type Codec = 'bc1' | 'bc3' | 'bc4' | 'bc5' | 'r8' | 'rgba8';
export interface Mip { data: Uint8Array; width: number; height: number }
type Px = Uint8Array | Uint8ClampedArray;

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });
const enc = (v: number) => SRGB[(v * 4095 + 0.5) | 0];

export function halve(d: Px, w: number, h: number, srgb: boolean): Uint8Array {
  const fast = simdHalve(d, w, h, srgb); if (fast) return fast;
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4), sx = w > 1 ? 4 : 0, sy = h > 1 ? w * 4 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)) * 4, o = (y * W + x) * 4;
    if (srgb) for (let c = 0; c < 3; c++) out[o + c] = enc((LIN[d[i + c]] + LIN[d[i + sx + c]] + LIN[d[i + sy + c]] + LIN[d[i + sx + sy + c]]) * 0.25);
    else for (let c = 0; c < 3; c++) out[o + c] = (d[i + c] + d[i + sx + c] + d[i + sy + c] + d[i + sx + sy + c] + 2) >> 2;
    out[o + 3] = 255;
  }
  return out;
}

const blk = new Float32Array(48), A = new Float32Array(3), B = new Float32Array(3), pal = new Float32Array(12), pick = new Uint8Array(16);
const WEIGHT = [1, 0, 2 / 3, 1 / 3];
const quant = (v: number, m: number) => (v <= 0 ? 0 : v >= 255 ? m : Math.round((v * m) / 255));
const q565 = (c: Float32Array) => (quant(c[0], 31) << 11) | (quant(c[1], 63) << 5) | quant(c[2], 31);
function unq(c: number, o: number) {
  const r = c >> 11, g = (c >> 5) & 63, b = c & 31;
  pal[o] = (r << 3) | (r >> 2); pal[o + 1] = (g << 2) | (g >> 4); pal[o + 2] = (b << 3) | (b >> 2);
}

function assign(c0: number, c1: number, into: Uint8Array) {
  unq(c0, 0); unq(c1, 3);
  for (let c = 0; c < 3; c++) { pal[6 + c] = (2 * pal[c] + pal[3 + c]) / 3; pal[9 + c] = (pal[c] + 2 * pal[3 + c]) / 3; }
  let err = 0;
  for (let k = 0; k < 16; k++) {
    const r = blk[k * 3], g = blk[k * 3 + 1], b = blk[k * 3 + 2];
    let best = Infinity, at = 0;
    for (let p = 0; p < 12; p += 3) {
      const e = (pal[p] - r) ** 2 + (pal[p + 1] - g) ** 2 + (pal[p + 2] - b) ** 2;
      if (e < best) { best = e; at = p; }
    }
    into[k] = at / 3; err += best;
  }
  return err;
}
const other = new Uint8Array(16);

function gather(d: Px, w: number, h: number, bx: number, by: number) {
  for (let k = 0; k < 16; k++) {
    const x = bx * 4 + (k & 3), y = by * 4 + (k >> 2), i = ((y < h ? y : h - 1) * w + (x < w ? x : w - 1)) * 4;
    blk[k * 3] = d[i]; blk[k * 3 + 1] = d[i + 1]; blk[k * 3 + 2] = d[i + 2];
  }
}

export function bc1(d: Px, w: number, h: number): Uint8Array {
  const fast = simdEncode('bc1', d, w, h); if (fast) return fast;
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 8);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 8) {
    gather(d, w, h, bx, by);
    let mr = 0, mg = 0, mb = 0;
    for (let k = 0; k < 48; k += 3) { mr += blk[k]; mg += blk[k + 1]; mb += blk[k + 2]; }
    mr /= 16; mg /= 16; mb /= 16;
    let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
    for (let k = 0; k < 48; k += 3) {
      const r = blk[k] - mr, g = blk[k + 1] - mg, b = blk[k + 2] - mb;
      rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b;
    }
    let c0: number, c1: number;
    if (rr + gg + bb < 4) {
      A[0] = mr; A[1] = mg; A[2] = mb;
      c0 = c1 = q565(A);
    } else {
      let xr = rr + 1e-3, xg = gg + 0.5e-3, xb = bb + 0.25e-3;
      for (let i = 0; i < 6; i++) {
        const r = rr * xr + rg * xg + rb * xb, g = rg * xr + gg * xg + gb * xb, b = rb * xr + gb * xg + bb * xb, m = Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) || 1;
        xr = r / m; xg = g / m; xb = b / m;
      }
      const l = Math.hypot(xr, xg, xb) || 1;
      xr /= l; xg /= l; xb /= l;
      let t0 = Infinity, t1 = -Infinity;
      for (let k = 0; k < 48; k += 3) { const t = (blk[k] - mr) * xr + (blk[k + 1] - mg) * xg + (blk[k + 2] - mb) * xb; if (t < t0) t0 = t; if (t > t1) t1 = t; }
      const inset = (t1 - t0) / 16; t0 += inset; t1 -= inset;
      A[0] = mr + xr * t1; A[1] = mg + xg * t1; A[2] = mb + xb * t1;
      B[0] = mr + xr * t0; B[1] = mg + xg * t0; B[2] = mb + xb * t0;
      c0 = q565(A); c1 = q565(B);
    }
    if (c0 === c1) {
      const g = (((c0 >> 5) & 63) * 255) / 63, toward = mg > g ? 4 : -4;
      A[0] = mr + toward; A[1] = mg + toward; A[2] = mb + toward;
      c1 = q565(A);
    }
    if (c0 < c1) { const s = c0; c0 = c1; c1 = s; }
    if (c0 > c1) {
      let err = assign(c0, c1, pick);
      for (let it = 0; it < 2; it++) {
        let aa = 0, ab = 0, cc = 0, ar = 0, ag = 0, aB = 0, br = 0, bg = 0, bB = 0;
        for (let k = 0; k < 16; k++) {
          const a = WEIGHT[pick[k]], b = 1 - a, r = blk[k * 3], g = blk[k * 3 + 1], l = blk[k * 3 + 2];
          aa += a * a; ab += a * b; cc += b * b;
          ar += a * r; ag += a * g; aB += a * l; br += b * r; bg += b * g; bB += b * l;
        }
        const det = aa * cc - ab * ab;
        if (det < 1e-3) break;
        A[0] = (ar * cc - br * ab) / det; A[1] = (ag * cc - bg * ab) / det; A[2] = (aB * cc - bB * ab) / det;
        B[0] = (br * aa - ar * ab) / det; B[1] = (bg * aa - ag * ab) / det; B[2] = (bB * aa - aB * ab) / det;
        let n0 = q565(A), n1 = q565(B);
        if (n0 < n1) { const s = n0; n0 = n1; n1 = s; }
        if (n0 === n1 || (n0 === c0 && n1 === c1)) break;
        const e = assign(n0, n1, other);
        if (e >= err) break;
        err = e; c0 = n0; c1 = n1; pick.set(other);
      }
      for (let r = 0; r < 4; r++) out[o + 4 + r] = pick[r * 4] | (pick[r * 4 + 1] << 2) | (pick[r * 4 + 2] << 4) | (pick[r * 4 + 3] << 6);
    }
    out[o] = c0; out[o + 1] = c0 >> 8; out[o + 2] = c1; out[o + 3] = c1 >> 8;
  }
  return out;
}

const STEP = [1, 7, 6, 5, 4, 3, 2, 0];
function bc4(c: number, out: Uint8Array, o: number) {
  let lo = 255, hi = 0;
  for (let k = c; k < 48; k += 3) { const v = blk[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return;
  const s = 7 / (hi - lo);
  for (let half = 0; half < 2; half++) {
    let bits = 0;
    for (let k = 0; k < 8; k++) bits |= STEP[Math.round((blk[(half * 8 + k) * 3 + c] - lo) * s)] << (k * 3);
    out[o + 2 + half * 3] = bits; out[o + 3 + half * 3] = bits >> 8; out[o + 4 + half * 3] = bits >> 16;
  }
}

export function bc5(d: Px, w: number, h: number): Uint8Array {
  const fast = simdEncode('bc5', d, w, h); if (fast) return fast;
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 16) {
    gather(d, w, h, bx, by);
    bc4(0, out, o); bc4(1, out, o + 8);
  }
  return out;
}

export function red4(d: Px, w: number, h: number): Uint8Array {
  const fast = simdEncode('bc4', d, w, h); if (fast) return fast;
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 8);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 8) {
    gather(d, w, h, bx, by);
    bc4(0, out, o);
  }
  return out;
}
const red8 = (d: Px, w: number, h: number) => { const out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = d[i * 4]; return out; };

export function bc3(d: Px, w: number, h: number): Uint8Array {
  const fast = simdEncode('bc3', d, w, h); if (fast) return fast;
  const color = bc1(d, w, h), bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 16) {
    for (let k = 0; k < 16; k++) {
      const x = bx * 4 + (k & 3), y = by * 4 + (k >> 2);
      blk[k * 3] = d[((y < h ? y : h - 1) * w + (x < w ? x : w - 1)) * 4 + 3];
    }
    bc4(0, out, o);
    out.set(color.subarray(o >> 1, (o >> 1) + 8), o + 8);
  }
  return out;
}

export function bleed(d: Px, w: number, h: number): Uint8Array {
  const fast = bleedFast(d, w, h); if (fast) return fast;
  const n = w * h, out = new Uint8Array(d), known = new Uint8Array(n);
  let r = 0, g = 0, b = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const a = out[i * 4 + 3];
    if (a >= 64) { known[i] = 1; r += out[i * 4] * a; g += out[i * 4 + 1] * a; b += out[i * 4 + 2] * a; sum += a; }
  }
  if (!sum) return out;
  r /= sum; g /= sum; b /= sum;
  const near = [-1, 1, -w, w];
  for (let pass = 1; pass <= 3; pass++) for (let i = 0; i < n; i++) {
    if (known[i]) continue;
    let R = 0, G = 0, B = 0, c = 0;
    for (const s of near) {
      const j = i + s;
      if (j < 0 || j >= n || known[j] !== pass || (s === -1 && i % w === 0) || (s === 1 && j % w === 0)) continue;
      R += out[j * 4]; G += out[j * 4 + 1]; B += out[j * 4 + 2]; c++;
    }
    if (c) { out[i * 4] = R / c; out[i * 4 + 1] = G / c; out[i * 4 + 2] = B / c; known[i] = pass + 1; }
  }
  for (let i = 0; i < n; i++) if (!known[i]) { out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; }
  return out;
}

function halveCut(d: Px, w: number, h: number): Uint8Array {
  const fast = halveCutFast(d, w, h); if (fast) return fast;
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4), sx = w > 1 ? 4 : 0, sy = h > 1 ? w * 4 : 0, at = [0, sx, sy, sx + sy];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)) * 4, o = (y * W + x) * 4;
    let r = 0, g = 0, b = 0, a = 0, s = 0;
    for (let k = 0; k < 4; k++) { const j = i + at[k], v = d[j + 3], q = v + 1; r += LIN[d[j]] * q; g += LIN[d[j + 1]] * q; b += LIN[d[j + 2]] * q; a += v; s += q; }
    out[o] = enc(r / s); out[o + 1] = enc(g / s); out[o + 2] = enc(b / s); out[o + 3] = (a + 2) >> 2;
  }
  return out;
}

export function keepCover(d: Px, cover: number, cut: number): Uint8Array {
  const n = d.length >> 2, hist = new Uint32Array(256), out = new Uint8Array(d), edge = cut * 255;
  for (let i = 3; i < d.length; i += 4) hist[d[i]]++;
  let v = 255, seen = hist[255];
  while (v > 1 && seen < cover * n) seen += hist[--v];
  const gain = Math.min(4, Math.max(1, (edge + 1) / Math.max(1, v)));
  if (gain > 1) for (let i = 3; i < d.length; i += 4) out[i] = Math.min(255, Math.round(d[i] * gain));
  return out;
}
export const coverOf = (d: Px, cut: number) => { let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] >= cut * 255) c++; return c / (d.length >> 2); };

export function cutout(px: Px, w: number, h: number, cut: number, pack: boolean, skip = 0): Mip[] {
  const cover = coverOf(px, cut), mips: Mip[] = [];
  let d: Px = bleed(px, w, h);
  const keep = cover > 0 && cover < 1;
  for (let level = 0; ; level++) {
    if (level >= skip || (w === 1 && h === 1)) {
      const m = level > 0 && keep && w * h >= 16 ? keepCover(d, cover, cut) : (d as Uint8Array);
      mips.push({ data: pack ? bc3(m, w, h) : m, width: w, height: h });
    }
    if (w === 1 && h === 1) return mips;
    d = halveCut(d, w, h); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
}

const ENCODE = { bc1, bc3, bc4: red4, bc5, r8: red8, rgba8: (d: Px) => new Uint8Array(d) } satisfies Record<Codec, unknown>;

export function compress(px: Px, w: number, h: number, codec: Codec, srgb: boolean): Mip[] | null {
  if (codec === 'bc1') for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return null;
  const mips: Mip[] = [];
  let d = px;
  for (;;) {
    mips.push({ data: ENCODE[codec](d, w, h), width: w, height: h });
    if (w === 1 && h === 1) return mips;
    d = halve(d, w, h, srgb); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
}
