
import { toLinear } from '../gen.ts';

const LIN = Float64Array.from({ length: 256 }, (_, i) => Math.fround(toLinear(i / 255)));
const ENC = Uint8Array.from({ length: 8193 }, (_, i) => { const v = (i / 8192) ** 2; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
const enc = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : ENC[(Math.sqrt(v) * 8192 + 0.5) | 0]);

const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const WORTH = 256 * 256;
const BITS = 15, SLOTS = 1 << BITS;

const words = (d: Uint8Array) => (LITTLE && d instanceof Uint8Array && !(d.byteOffset & 3) && d.length >= WORTH * 4 ? new Int32Array(d.buffer, d.byteOffset, d.length >> 2) : null);
const slot = (k: number) => Math.imul(k, 0x9e3779b1) >>> (32 - BITS);

function shade(c: number, v: number, target: number) {
  const g = v > 1e-3 ? target / v : 1;
  return enc(LIN[c & 255] * g) | (enc(LIN[(c >> 8) & 255] * g) << 8) | (enc(LIN[c >> 16] * g) << 16);
}

export interface Gain {
  rel: Float32Array;
  n: number;
  fix: Float32Array;
  m: number;
  I0: Int32Array;
  I1: Int32Array;
  W: Float32Array;
  T: Float32Array;
  norm: number;
  kg: number;
  k0: number;
}

export function applyGain(A: Uint8Array, { rel, n, fix, m, I0, I1, W, T, norm, kg, k0 }: Gain): boolean {
  const U = words(A);
  if (!U) return false;
  const last = T.length - 1, TN = new Float64Array(T.length);
  for (let i = 0; i <= last; i++) TN[i] = T[i] * norm;
  const key = new Int32Array(SLOTS).fill(-1), val = new Int32Array(SLOTS);
  const f0 = fix[0];
  let flat = Number.isFinite(f0);
  for (let i = 1; flat && i < fix.length; i++) flat = fix[i] === f0;

  if (flat) {
    for (let i = 0, N = U.length; i < N; i++) {
      const u = U[i], c = u & 0xffffff, h = slot(c);
      if (key[h] !== c) {
        const v = rel[i], e = (v * kg - k0 + f0) | 0;
        key[h] = c; val[h] = shade(c, v, TN[e < 0 ? 0 : e > last ? last : e]);
      }
      U[i] = val[h] | (u & 0xff000000);
    }
    return true;
  }

  const step = new Int32Array(SLOTS), row = new Float32Array(m);
  for (let y = 0; y < n; y++) {
    const a = I0[y] * m, b = I1[y] * m, t = W[y];
    for (let x = 0; x < m; x++) row[x] = fix[a + x] + (fix[b + x] - fix[a + x]) * t;
    for (let x = 0, i = y * n; x < n; x++, i++) {
      const v = rel[i], u = U[i], c = u & 0xffffff, r = row[I0[x]];
      let e = (v * kg - k0 + r + (row[I1[x]] - r) * W[x]) | 0;
      e = e < 0 ? 0 : e > last ? last : e;
      const h = slot(c ^ (e << 13));
      if (key[h] !== c || step[h] !== e) { key[h] = c; step[h] = e; val[h] = shade(c, v, TN[e]); }
      U[i] = val[h] | (u & 0xff000000);
    }
  }
  return true;
}

export function scaleRelief(Nm: Uint8Array, cap: number, bump: number, ease: (d: number, lim: number) => number): boolean {
  const U = words(Nm);
  if (!U) return false;
  const seen = new Int32Array(65536);
  for (let i = 0, N = U.length; i < N; i++) {
    const u = U[i], k = u & 0xffff;
    let o = seen[k];
    if (!o) {
      let x = ((k & 255) - 127.5) / 127.5, y = ((k >> 8) - 127.5) / 127.5;
      const l = Math.sqrt(x * x + y * y), s = (l > 0 ? ease(l, cap) / l : 1) * bump;
      x *= s; y *= s;
      o = seen[k] = ((x * 127.5 + 128) & 255) | (((y * 127.5 + 128) & 255) << 8) | (((Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 127.5 + 128) & 255) << 16);
    }
    U[i] = o | (u & 0xff000000);
  }
  return true;
}
