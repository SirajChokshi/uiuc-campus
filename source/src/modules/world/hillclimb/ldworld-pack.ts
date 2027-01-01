
import { COPY, byteTable, bytesOf, compose, composeAlpha, composeColour, curve, halfSteps, nearest, resample, weighed, type Bytes, type Chan } from './ldworld-texels.ts';

const isBytes = (d: unknown): d is Bytes => d instanceof Uint8Array || d instanceof Uint8ClampedArray;
const linear = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const [LR, LG, LB] = weighed(linear, 0.3, 0.6, 0.1);
const toS = (v: number) => Math.min(255, Math.pow(Math.max(0, v), 1 / 2.2) * 255);
const back = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(toS(i / 4096)));
const same = Float32Array.from({ length: 256 }, (_, i) => i);
const through = byteTable((i) => back[Math.round(linear[i] * 4096)]);


export function readGround(d: Bytes, w: number, h: number, ch: number, n: number, out: Uint8Array, srgb: boolean) {
  resample(d, w, h, ch, n, out, srgb ? linear : same, srgb ? back : null, srgb ? through : COPY);
  return out;
}

let gamma: ReturnType<typeof curve> | undefined;

interface GroundSrc { a: Uint8Array | null; nm: Uint8Array | null; o: Uint8Array | null; mean: number; ao: number }

export function packGround(A: Uint8Array, B: Uint8Array, base: number, n: number, src: GroundSrc, l: { id: string; key: string; rough: number }, key: string, mode: { flat?: boolean; recolor?: number }, tr: number[], rk: number) {
  const px = n * n * 4, { a, nm, o: orm, ao } = src;
  if (mode.flat) { compose(A, base, px, 235, 235, 235, 255); compose(B, base, px, 128, 128, l.rough * 255, 255); return; }
  const shade: Chan = orm ? [orm, 0, byteTable((v) => Math.min(255, v / ao))] : 255;
  const matte: Chan = orm ? [orm, 1, byteTable((v) => Math.min(255, v * rk))] : l.rough * 255;
  compose(B, base, px, nm ? [nm, 0, COPY] : 128, nm ? [nm, 1, COPY] : 128, matte, 255);
  if (!a) { compose(A, base, px, toS(tr[0]), toS(tr[1]), toS(tr[2]), shade); return; }
  if (!mode.recolor) { composeColour(A, base, px, a, shade); return; }
  composeAlpha(A, base, px, shade);
  const ridge = l.id === 'crops' ? Float64Array.from({ length: n }, (_, x) => 0.65 + 0.5 * Math.abs(Math.sin(((x / n) * 8) * Math.PI))) : null;
  recolour(a, A, base, n, src.mean, l.id === 'turf' || key !== l.key ? 0.8 : 0.45, tr, ridge);
}

function recolour(a: Uint8Array, A: Uint8Array, base: number, n: number, mean: number, gain: number, [t0, t1, t2]: number[], ridge: Float64Array | null) {
  const { scale, table } = (gamma ??= curve(toS, 1));
  for (let y = 0, i = 0, o = base; y < n; y++) for (let x = 0; x < n; x++, i += 4, o += 4) {
    let d = (LR[a[i]] + LG[a[i + 1]] + LB[a[i + 2]]) / mean;
    d = 1 + (Math.min(d, 2.5) - 1) * gain;
    if (ridge) d *= ridge[x];
    let v = t0 * d, c = v >= 0 && v < 1 ? table[(v * scale) | 0] : -1; A[o] = c < 0 ? toS(v) : c;
    v = t1 * d; c = v >= 0 && v < 1 ? table[(v * scale) | 0] : -1; A[o + 1] = c < 0 ? toS(v) : c;
    v = t2 * d; c = v >= 0 && v < 1 ? table[(v * scale) | 0] : -1; A[o + 2] = c < 0 ? toS(v) : c;
  }
}


export function readInfra(d: ArrayLike<number>, w: number, h: number, n: number, out: Uint8ClampedArray) {
  if (isBytes(d)) { nearest(d, 0, w, h, n, out, true); return out; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (Math.floor((y * h) / n) * w + Math.floor((x * w) / n)) * 4, o = (y * n + x) * 4;
    out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; out[o + 3] = 255;
  }
  return out;
}

const HALF = halfSteps(back);
const enc = (v: number) => back[Math.round(Math.max(0, Math.min(1, v)) * 4096)];
const slot = (v: number) => ((v > 0 ? (v < 1 ? v : 1) : 0) * 8192) | 0;

interface InfraSrc { a: Uint8ClampedArray | null; n: Uint8ClampedArray | null; o: Uint8ClampedArray | null; mean: number; orm: boolean }

export function packInfra(A: Uint8Array, B: Uint8Array, at: number, px: number, s: InfraSrc, own: boolean, flat: boolean, recolor: number | undefined, t: { r: number; g: number; b: number }, contrast: number, ma: number, rc: number, rk: number, rough: number, metal: number | undefined) {
  const shade: Chan = s.o && s.orm && !flat ? [s.o, 0, byteTable((v) => Math.min(255, v / Math.max(ma, 0.2)))] : 255;
  const nrm = flat ? null : s.n;
  compose(B, at, px, nrm ? [nrm, 0, COPY] : 128, nrm ? [nrm, 1, COPY] : 128, rk ? [s.o!, rc, byteTable((v) => Math.min(255, v * rk))] : rough * 255, own && s.o && s.orm ? [s.o, 2, COPY] : (metal ?? 0) * 255);
  if (!s.a || flat) { compose(A, at, px, enc(t.r), enc(t.g), enc(t.b), shade); return; }
  if (recolor === undefined) { composeColour(A, at, px, s.a, shade); return; }
  composeAlpha(A, at, px, shade);
  tint(bytesOf(s.a), A, at, px, s.mean, contrast, t.r, t.g, t.b);
}

function tint(a: Uint8Array, A: Uint8Array, at: number, px: number, mean: number, contrast: number, r: number, g: number, b: number) {
  for (let i = 0, o = at; i < px; i += 4, o += 4) {
    const d = 1 + (Math.min((LR[a[i]] + LG[a[i + 1]] + LB[a[i + 2]]) / mean, 2.5) - 1) * contrast;
    A[o] = HALF[slot(r * d)]; A[o + 1] = HALF[slot(g * d)]; A[o + 2] = HALF[slot(b * d)];
  }
}


export function readTrail(d: ArrayLike<number> & ArrayBufferView, w: number, h: number, n: number, k: number, out: Uint8Array) {
  if (!isBytes(d) || (k > 1 && h < n * k)) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sx = Math.floor((x * w) / n), sy = Math.floor((y * h) / n), o = (y * n + x) * 4;
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) s += d[((sy + a) * w + sx + b) * 4 + c];
        out[o + c] = s / (k * k);
      }
    }
    return out;
  }
  const src = bytesOf(d);
  if (k === 1) { nearest(src, 0, w, h, n, out, false); return out; }
  const cols = new Int32Array(n), kk = k * k, stride = w * 4;
  for (let x = 0; x < n; x++) cols[x] = Math.floor((x * w) / n) * 4;
  for (let y = 0, o = 0; y < n; y++) {
    const row = Math.floor((y * h) / n) * stride;
    for (let x = 0; x < n; x++, o += 4) {
      let r = 0, g = 0, bl = 0, al = 0;
      for (let a = 0, i = row + cols[x]; a < k; a++, i += stride) for (let b = 0, j = i; b < k; b++, j += 4) { r += src[j]; g += src[j + 1]; bl += src[j + 2]; al += src[j + 3]; }
      out[o] = r / kk; out[o + 1] = g / kk; out[o + 2] = bl / kk; out[o + 3] = al / kk;
    }
  }
  return out;
}

const detail = Uint8Array.from({ length: 2049 }, (_, i) => Math.round(Math.sqrt(i / 2048) * 255));
const q8 = (v: number) => detail[v <= 0 ? 0 : v >= 2 ? 2048 : (v * 1024) | 0];
const b8 = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : v);

export function packTrail(A: Uint8Array, B: Uint8Array, o: number, n: number, col: Uint8Array | null, nor: Uint8Array | null, rgh: Uint8Array | null, hgt: Uint8Array | null, grain: Uint8Array, rc: number, hc: number, turn: boolean, mean: number[], ml: number, kc: number, kn: number, kx: number, mr: number, h0: number, hs: number) {
  if (!col) {
    const grey = byteTable((g) => q8(0.75 + g / 510));
    for (let y = 0, q = o; y < n; y++) for (let x = 0; x < n; x++, q += 4) {
      const g = grain[(((y * 256) / n | 0) * 256 + ((x * 256) / n | 0)) * 4 + 3];
      A[q] = A[q + 1] = A[q + 2] = grey[g]; A[q + 3] = 255; B[q] = B[q + 1] = 128; B[q + 2] = 128; B[q + 3] = g;
    }
    return;
  }
  const [m0, m1, m2] = mean;
  const relief = byteTable((v) => b8(128 + (v - 128) * kn)), matte = byteTable((v) => b8(128 + (v / 255 - mr) * 255)), lift = byteTable((v) => b8((v - h0) * hs));
  const H = hs ? hgt : null, nx = turn ? 1 : 0, ny = turn ? 0 : 1, stepX = (turn ? n : 1) * 4;
  const N = nor ?? col, R = rgh ?? col, mid = new Uint8Array(256).fill(128), NM = nor ? relief : mid, RM = rgh ? matte : mid;
  for (let y = 0, q = o; y < n; y++) for (let x = 0, i = (turn ? y : y * n) * 4; x < n; x++, q += 4, i += stepX) {
    const cr = col[i], cg = col[i + 1], cb = col[i + 2], l = (LR[cr] + LG[cg] + LB[cb]) / ml, d = 1 + (l - 1) * kc;
    A[q] = q8(d + (linear[cr] / m0 - l) * kx); A[q + 1] = q8(d + (linear[cg] / m1 - l) * kx); A[q + 2] = q8(d + (linear[cb] / m2 - l) * kx); A[q + 3] = 255;
    B[q] = NM[N[i + nx]]; B[q + 1] = NM[N[i + ny]];
    B[q + 2] = RM[R[i + rc]];
    B[q + 3] = H ? lift[H[i + hc]] : b8(l * 128);
  }
}
