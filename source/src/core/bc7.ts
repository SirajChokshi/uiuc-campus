
import { halveAid } from './slim/encoder-bc7.ts';

const MODES = [[0, 21, 43, 64], [0, 9, 18, 27, 37, 46, 55, 64], [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64]].map((w) => ({
  W: Int32Array.from(w), F: Float64Array.from(w, (v) => v / 64), K: w.length,
  N: Uint8Array.from({ length: 65 }, (_, t) => w.reduce((b, v, i) => (Math.abs(v - t) < Math.abs(w[b] - t) ? i : b), 0)),
}));
const [S2, S3, S4] = MODES;
type Steps = typeof S2;
const expand = (bits: number) => Uint8Array.from({ length: 1 << bits }, (_, v) => ((v << (8 - bits)) | (v >> (2 * bits - 8))) & 255);
const codes = (bits: number) => {
  const x = expand(bits), out = new Uint8Array(256);
  for (let v = 0; v < 256; v++) { let b = 0; for (let i = 1; i < x.length; i++) if (Math.abs(x[i] - v) < Math.abs(x[b] - v)) b = i; out[v] = x[b]; }
  return out;
};
const Q5 = codes(5), Q6 = codes(6), Q7 = codes(7), Q8 = Uint8Array.from({ length: 256 }, (_, i) => i);
const byte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);

const P = [new Int32Array(16), new Int32Array(16), new Int32Array(16), new Int32Array(16)];
const mean = new Float64Array(4), cov = new Float64Array(16), ax = new Float64Array(4), tmp = new Float64Array(4);

class Line {
  n: number; S: Steps; Q: Uint8Array;
  lo = new Float64Array(4); hi = new Float64Array(4); a = new Int32Array(4); b = new Int32Array(4); I = new Uint8Array(16);
  err = Infinity;
  ka = new Int32Array(4); kb = new Int32Array(4); kI = new Uint8Array(16); kerr = Infinity;
  constructor(n: number, S: Steps, Q: Uint8Array) { this.n = n; this.S = S; this.Q = Q; }
}
const L6 = new Line(4, S4, Q8), L5 = new Line(3, S2, Q7), L5b = new Line(1, S2, Q8), L43 = new Line(3, S3, Q5), L41 = new Line(1, S2, Q6), L42 = new Line(3, S2, Q5), L4b = new Line(1, S3, Q6);
const pal = new Int32Array(64);

let C0 = P[0], C1 = P[1], C2 = P[2], C3 = P[3];
let i0 = 0, i1 = 1, i2 = 2, i3 = 3;

function stats() {
  cov.fill(0);
  const r = P[0], g = P[1], b = P[2], a = P[3];
  let mr = 0, mg = 0, mb = 0, ma = 0;
  for (let i = 0; i < 16; i++) { mr += r[i]; mg += g[i]; mb += b[i]; ma += a[i]; }
  mr /= 16; mg /= 16; mb /= 16; ma /= 16;
  mean[0] = mr; mean[1] = mg; mean[2] = mb; mean[3] = ma;
  let rr = 0, rg = 0, rb = 0, ra = 0, gg = 0, gb = 0, ga = 0, bb = 0, ba = 0, aa = 0;
  for (let i = 0; i < 16; i++) {
    const w = r[i] - mr, x = g[i] - mg, y = b[i] - mb, z = a[i] - ma;
    rr += w * w; rg += w * x; rb += w * y; ra += w * z; gg += x * x; gb += x * y; ga += x * z; bb += y * y; ba += y * z; aa += z * z;
  }
  cov[0] = rr; cov[1] = cov[4] = rg; cov[2] = cov[8] = rb; cov[3] = cov[12] = ra; cov[5] = gg; cov[6] = cov[9] = gb; cov[7] = cov[13] = ga; cov[10] = bb; cov[11] = cov[14] = ba; cov[15] = aa;
}

function ends(L: Line) {
  const n = L.n, id0 = i0, id1 = i1, id2 = i2, id3 = i3;
  if (n === 1) {
    let lo = 255, hi = 0;
    for (let i = 0; i < 16; i++) { const v = C0[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    L.lo[0] = lo; L.hi[0] = hi;
    return;
  }
  const c00 = cov[id0 * 5], c01 = cov[id0 * 4 + id1], c02 = cov[id0 * 4 + id2], c11 = cov[id1 * 5], c12 = cov[id1 * 4 + id2], c22 = cov[id2 * 5];
  const f = n > 3 ? 1 : 0, c03 = cov[id0 * 4 + id3] * f, c13 = cov[id1 * 4 + id3] * f, c23 = cov[id2 * 4 + id3] * f, c33 = cov[id3 * 5] * f;
  let x = 0, y = 0, z = 0, w = 0;
  const top = Math.max(c00, c11, c22, c33);
  if (top === c00) { x = c00; y = c01; z = c02; w = c03; } else if (top === c11) { x = c01; y = c11; z = c12; w = c13; } else if (top === c22) { x = c02; y = c12; z = c22; w = c23; } else { x = c03; y = c13; z = c23; w = c33; }
  for (let k = 0; k < 3 && top > 0; k++) {
    const X = c00 * x + c01 * y + c02 * z + c03 * w, Y = c01 * x + c11 * y + c12 * z + c13 * w, Z = c02 * x + c12 * y + c22 * z + c23 * w, V = c03 * x + c13 * y + c23 * z + c33 * w;
    const m = 1 / Math.sqrt(X * X + Y * Y + Z * Z + V * V);
    x = X * m; y = Y * m; z = Z * m; w = V * m;
  }
  const m0 = mean[id0], m1 = mean[id1], m2 = mean[id2], m3 = mean[id3];
  let t0 = 1e9, t1 = -1e9;
  for (let i = 0; i < 16; i++) {
    const t = (C0[i] - m0) * x + (C1[i] - m1) * y + (C2[i] - m2) * z + (C3[i] - m3) * w;
    if (t < t0) t0 = t;
    if (t > t1) t1 = t;
  }
  ax[0] = x; ax[1] = y; ax[2] = z; ax[3] = w; tmp[0] = m0; tmp[1] = m1; tmp[2] = m2; tmp[3] = m3;
  for (let c = 0; c < 4; c++) { L.lo[c] = tmp[c] + ax[c] * t0; L.hi[c] = tmp[c] + ax[c] * t1; }
}

function q6(v: Float64Array, o: Int32Array) {
  const r = v[0], g = v[1], b = v[2], a = v[3];
  const r0 = Math.min(254, 2 * ((r * 0.5 + 0.5) | 0)), g0 = Math.min(254, 2 * ((g * 0.5 + 0.5) | 0)), b0 = Math.min(254, 2 * ((b * 0.5 + 0.5) | 0)), a0 = Math.min(254, 2 * ((a * 0.5 + 0.5) | 0));
  const r1 = Math.min(254, 2 * (r * 0.5 | 0)) + 1, g1 = Math.min(254, 2 * (g * 0.5 | 0)) + 1, b1 = Math.min(254, 2 * (b * 0.5 | 0)) + 1, a1 = Math.min(254, 2 * (a * 0.5 | 0)) + 1;
  const e0 = (r0 - r) * (r0 - r) + (g0 - g) * (g0 - g) + (b0 - b) * (b0 - b) + (a0 - a) * (a0 - a), e1 = (r1 - r) * (r1 - r) + (g1 - g) * (g1 - g) + (b1 - b) * (b1 - b) + (a1 - a) * (a1 - a);
  if (e0 <= e1) { o[0] = r0; o[1] = g0; o[2] = b0; o[3] = a0; } else { o[0] = r1; o[1] = g1; o[2] = b1; o[3] = a1; }
}

function fit(L: Line) {
  const { n, Q, lo, hi, a, b, I } = L, { W, N, K } = L.S;
  if (n === 4) {
    for (let c = 0; c < 4; c++) { lo[c] = lo[c] < 0 ? 0 : lo[c] > 255 ? 255 : lo[c]; hi[c] = hi[c] < 0 ? 0 : hi[c] > 255 ? 255 : hi[c]; }
    q6(lo, a); q6(hi, b);
  } else for (let c = 0; c < n; c++) { a[c] = Q[byte(lo[c])]; b[c] = Q[byte(hi[c])]; }
  let err = 0;
  if (n === 1) {
    const a0 = a[0], d0 = b[0] - a0, s = d0 ? 64 / d0 : 0;
    for (let k = 0; k < K; k++) pal[k] = ((64 - W[k]) * a0 + W[k] * b[0] + 32) >> 6;
    for (let i = 0; i < 16; i++) {
      const v = C0[i], t = ((v - a0) * s + 0.5) | 0, k = (I[i] = N[t < 0 ? 0 : t > 64 ? 64 : t]), d = v - pal[k];
      err += d * d;
    }
    return (L.err = err);
  }
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = n > 3 ? a[3] : 0, d0 = b[0] - a0, d1 = b[1] - a1, d2 = b[2] - a2, d3 = n > 3 ? b[3] - a3 : 0;
  const len = d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3, s = len ? 64 / len : 0;
  for (let k = 0; k < K; k++) {
    const w = W[k], u = 64 - w;
    pal[k * 4] = (u * a0 + w * (a0 + d0) + 32) >> 6; pal[k * 4 + 1] = (u * a1 + w * (a1 + d1) + 32) >> 6; pal[k * 4 + 2] = (u * a2 + w * (a2 + d2) + 32) >> 6; pal[k * 4 + 3] = (u * a3 + w * (a3 + d3) + 32) >> 6;
  }
  const R = C0, G = C1, B = C2, A = C3, f = n > 3 ? 1 : 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i], g = G[i], c = B[i], q = f ? A[i] : 0;
    const t = (((r - a0) * d0 + (g - a1) * d1 + (c - a2) * d2 + (q - a3) * d3) * s + 0.5) | 0, o = (I[i] = N[t < 0 ? 0 : t > 64 ? 64 : t]) * 4;
    const x = r - pal[o], y = g - pal[o + 1], z = c - pal[o + 2], w = q - pal[o + 3];
    err += x * x + y * y + z * z + w * w;
  }
  return (L.err = err);
}

function keep(L: Line) { L.kerr = L.err; L.ka.set(L.a); L.kb.set(L.b); L.kI.set(L.I); }

function refine(L: Line) {
  const F = L.S.F, I = L.I, n = L.n;
  let aa = 0, bb = 0, ab = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0, z0 = 0, z1 = 0, w0 = 0, w1 = 0;
  for (let i = 0; i < 16; i++) {
    const f = F[I[i]], g = 1 - f;
    aa += g * g; bb += f * f; ab += f * g;
    x0 += g * C0[i]; x1 += f * C0[i];
    if (n > 1) { y0 += g * C1[i]; y1 += f * C1[i]; z0 += g * C2[i]; z1 += f * C2[i]; if (n > 3) { w0 += g * C3[i]; w1 += f * C3[i]; } }
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-3) return false;
  const k = 1 / det;
  L.lo[0] = (x0 * bb - x1 * ab) * k; L.hi[0] = (x1 * aa - x0 * ab) * k;
  if (n > 1) {
    L.lo[1] = (y0 * bb - y1 * ab) * k; L.hi[1] = (y1 * aa - y0 * ab) * k;
    L.lo[2] = (z0 * bb - z1 * ab) * k; L.hi[2] = (z1 * aa - z0 * ab) * k;
    if (n > 3) { L.lo[3] = (w0 * bb - w1 * ab) * k; L.hi[3] = (w1 * aa - w0 * ab) * k; }
  }
  return true;
}

function solve(L: Line, from?: Line) {
  if (from) for (let c = 0; c < L.n; c++) { L.lo[c] = from.ka[c]; L.hi[c] = from.kb[c]; } else ends(L);
  if (fit(L) > 0) {
    keep(L);
    if (refine(L) && fit(L) >= L.kerr) return L.kerr;
  }
  keep(L);
  return L.kerr;
}

function order(skip: number) {
  if (skip < 0) { i0 = 0; i1 = 1; i2 = 2; i3 = 3; } else { i0 = skip === 0 ? 3 : 0; i1 = skip === 1 ? 3 : 1; i2 = skip === 2 ? 3 : 2; i3 = skip; }
  C0 = P[i0]; C1 = P[i1]; C2 = P[i2]; C3 = P[i3];
}
function alone(c: number) { C0 = P[c]; }

const words = new Uint32Array(4);
function put(at: number, v: number) {
  const w = at >> 5, s = at & 31;
  words[w] |= v << s;
  if (s > 24 && w < 3) words[w + 1] |= v >>> (32 - s);
}
const back = (L: Line) => L.kI[0] >= L.S.K >> 1;
const end = (L: Line, which: number, c: number) => (back(L) === !!which ? L.ka[c] : L.kb[c]);
function indices(L: Line, at: number, bits: number) {
  const I = L.kI, m = back(L) ? L.S.K - 1 : 0;
  put(at, I[0] ^ m);
  for (let i = 1; i < 16; i++) put(at - 1 + i * bits, I[i] ^ m);
}

function pair(mode: number, head: number, at: number, C: Line, A: Line, cb: number, ab: number) {
  words.fill(0); words[0] = mode | head;
  for (let c = 0; c < 3; c++) for (let e = 0; e < 2; e++, at += cb) put(at, end(C, e, c) >> (8 - cb));
  for (let e = 0; e < 2; e++, at += ab) put(at, end(A, e, 0) >> (8 - ab));
}

const ENOUGH = 16 * 8, CLOSE = 16 * 120;

function block() {
  stats(); order(-1);
  let err = solve(L6);
  if (err > ENOUGH) {
    let pick = -1, most = -1, varies = 0;
    for (let a = 0; a < 4; a++) {
      const v = cov[a * 5];
      if (v <= 0) continue;
      varies++;
      let tie = 0;
      for (let b = 0; b < 4; b++) if (b !== a && cov[b * 5] > 0) tie = Math.max(tie, (cov[a * 4 + b] * cov[a * 4 + b]) / (v * cov[b * 5]));
      const free = v * (1 - tie);
      if (free > most) { most = free; pick = a; }
    }
    if (varies > 1) {
      const rot = pick < 3 ? pick + 1 : 0;
      order(pick); const c5 = solve(L5);
      alone(pick); const a5 = solve(L5b);
      let best = 0;
      if (c5 + a5 < err) { err = c5 + a5; best = 5; }
      if (err > CLOSE) {
        if (c5 > a5) {
          order(pick); const c = solve(L43, L5); alone(pick); const s = solve(L41, L5b);
          if (c + s < err) { pair(16, (rot << 5) | 128, 8, L43, L41, 5, 6); indices(L41, 50, 2); indices(L43, 81, 3); return; }
        } else {
          order(pick); const c = solve(L42, L5); alone(pick); const s = solve(L4b, L5b);
          if (c + s < err) { pair(16, rot << 5, 8, L42, L4b, 5, 6); indices(L42, 50, 2); indices(L4b, 81, 3); return; }
        }
      }
      if (best) { pair(32, rot << 6, 8, L5, L5b, 7, 8); indices(L5, 66, 2); indices(L5b, 97, 2); return; }
    }
  }
  words.fill(0); words[0] = 64;
  for (let c = 0; c < 4; c++) { put(7 + c * 14, end(L6, 0, c) >> 1); put(14 + c * 14, end(L6, 1, c) >> 1); }
  words[1] |= (end(L6, 0, 0) & 1) << 31; words[2] |= end(L6, 1, 0) & 1;
  indices(L6, 65, 4);
}

export function encodeBC7(data: Uint8Array | Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint32Array(Math.ceil(w / 4) * Math.ceil(h / 4) * 4), r = P[0], g = P[1], b = P[2], a = P[3];
  let at = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    for (let i = 0; i < 16; i++) {
      const x = bx + (i & 3), y = by + (i >> 2), o = ((y < h ? y : h - 1) * w + (x < w ? x : w - 1)) * 4;
      r[i] = data[o]; g[i] = data[o + 1]; b[i] = data[o + 2]; a[i] = data[o + 3];
    }
    block();
    out[at] = words[0]; out[at + 1] = words[1]; out[at + 2] = words[2]; out[at + 3] = words[3]; at += 4;
  }
  return new Uint8Array(out.buffer);
}

export interface Mip { data: Uint8Array; width: number; height: number }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

export function chain(data: Uint8Array, w: number, h: number, srgb: boolean): Mip[] {
  const out: Mip[] = [{ data, width: w, height: h }];
  while (w > 1 || h > 1) {
    const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), fast = halveAid(data, w, h, srgb), d = fast ?? new Uint8Array(W * H * 4), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
    if (!fast) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * 2 * w + x * 2) * 4, j = i + dx, k = i + dy, l = k + dx, o = (y * W + x) * 4;
      for (let c = 0; c < 4; c++) d[o + c] = srgb && c < 3 ? ENC[Math.round((LIN[data[i + c]] + LIN[data[j + c]] + LIN[data[k + c]] + LIN[data[l + c]]) * 1024)] : (data[i + c] + data[j + c] + data[k + c] + data[l + c] + 2) >> 2;
    }
    out.push({ data: (data = d), width: (w = W), height: (h = H) });
  }
  return out;
}

export const encodeChain = (levels: Mip[]): Mip[] => levels.map((m) => ({ data: encodeBC7(m.data, m.width, m.height), width: m.width, height: m.height }));

export interface BlockJob { levels: Mip[]; grow: boolean; srgb: boolean }
export const encodeJob = ({ levels, grow, srgb }: BlockJob) => encodeChain(grow ? chain(levels[0].data, levels[0].width, levels[0].height, srgb) : levels);
