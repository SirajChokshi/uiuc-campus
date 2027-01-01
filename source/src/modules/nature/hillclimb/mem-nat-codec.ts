
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const PREV = 0, LAG = 1, PARA = 2, SAME = 3, SCALE = 4, AFFINE = 5, SHIFT = 6, RATIO = 7, TABLE = 8, RAW = 9;
export const GUESSED = 0, WHOLE = 1, BARE = 2;
export const TOP = 4, HEAD = 8;
export const PIECE = 8192;

export interface Plan { mode: number; ref: number; lag: number; a: number; b: number }
export interface Mesh { F: Float32Array; I: Int32Array; S: number; n: number; B: Float32Array | null }

export const decoderReady = (): Promise<boolean> => (MeshoptDecoder.supported ? MeshoptDecoder.ready.then(() => true, () => false) : Promise.resolve(false));

const f1 = new Float32Array(1), i1 = new Int32Array(f1.buffer);
export const ord = (b: number) => b ^ ((b >> 31) & 0x7fffffff);
const bitsOf = (v: number) => { f1[0] = v; return i1[0]; };

export const orderOf = (S: number) => (S === 4 ? [3, 1, 0, 2] : Array.from({ length: S }, (_, i) => i));
export const keyed = (mode: number) => mode === SHIFT || mode === RATIO;
export const leans = (mode: number) => mode === AFFINE || mode === SHIFT;

export function guess({ F, I, S, B }: Mesh, { mode, ref, lag, a, b }: Plan, c: number, i: number): number {
  const o = i * S + c;
  if (mode === AFFINE) return bitsOf(a * B![i * 3 + c] + b);
  if (mode === SAME) return I[i * S + ref];
  if (!i) return 0;
  switch (mode) {
    case LAG: return i >= lag ? I[o - lag * S] : I[o - S];
    case PARA: return i >= lag ? bitsOf(F[o - S] + F[o - (lag - 1) * S] - F[o - lag * S]) : I[o - S];
    case SCALE: {
      const l = F[i * S + ref], was = F[(i - 1) * S + ref];
      return l === was || was === 0 ? I[o - S] : bitsOf((F[o - S] * l) / was);
    }
    default: return I[o - S];
  }
}

export function keyedGuess({ F, I, S, B }: Mesh, { mode, ref }: Plan, c: number, i: number, key: number): number {
  if (key !== key) return i ? I[(i - 1) * S + c] : 0;
  return bitsOf(mode === SHIFT ? B![i * 3 + c] - key : F[i * S + ref] * key);
}

export function runEnd(I: Int32Array, n: number, i: number) {
  const tag = I[i * 4 + 3];
  let j = i + 1;
  while (j < n && I[j * 4 + 3] === tag) j++;
  return j;
}

function fill(M: Mesh, c: number, p: Plan, sum: Int32Array, keys: Float32Array | null) {
  const { F, I, S, n, B } = M;
  let last = 0;
  switch (p.mode) {
    case PREV:
      for (let i = 0, o = c; i < n; i++, o += S) I[o] = ord(sum[i]);
      return;
    case AFFINE: {
      const { a, b } = p;
      for (let i = 0, o = c, k = c; i < n; i++, o += S, k += 3) {
        f1[0] = a * B![k] + b;
        const s = sum[i];
        I[o] = ord((ord(i1[0]) + s - last) | 0); last = s;
      }
      return;
    }
    case SHIFT: case RATIO:
      for (let i = 0, r = 0; i < n; r++) {
        const key = keys![r], end = runEnd(I, n, i);
        for (; i < end; i++) {
          let g: number;
          if (key !== key) g = i ? I[(i - 1) * S + c] : 0;
          else { f1[0] = p.mode === SHIFT ? B![i * 3 + c] - key : F[i * S + p.ref] * key; g = i1[0]; }
          const s = sum[i];
          I[i * S + c] = ord((ord(g) + s - last) | 0); last = s;
        }
      }
      return;
    default:
      for (let i = 0, o = c; i < n; i++, o += S) {
        const g = guess(M, p, c, i), s = sum[i];
        I[o] = ord((ord(g) + s - last) | 0); last = s;
      }
  }
}

function unpack(src: Uint8Array, W: Int32Array, at: number, out: Uint8Array, count: number, stride: number) {
  for (let i = 0; i < count; i += PIECE) {
    const len = W[at], k = Math.min(PIECE, count - i);
    MeshoptDecoder.decodeVertexBuffer(out.subarray(i * stride, (i + k) * stride), k, stride, src.subarray(at * 4 + 4, at * 4 + 4 + len));
    at += 1 + ((len + 3) >> 2);
  }
}

let spare = new Int32Array(0);

export function decodeFloats(src: Uint8Array, B: Float32Array | null): Float32Array {
  const W = new Int32Array(src.buffer, src.byteOffset, src.byteLength >> 2), form = W[0], n = W[1], S = W[2];
  const F = new Float32Array(n * S), I = new Int32Array(F.buffer);
  if (form === BARE) { I.set(W.subarray(TOP, TOP + n * S)); return F; }
  if (form === WHOLE) { unpack(src, W, TOP, new Uint8Array(F.buffer), n, S * 4); return F; }
  if (spare.length < n) spare = new Int32Array(n);
  const sum = spare, bytes = new Uint8Array(sum.buffer), M: Mesh = { F, I, S, n, B };
  let at = TOP;
  for (const c of orderOf(S)) {
    const h = W[at], mode = h & 255, count = W[at + 2], body = at + HEAD + W[at + 3];
    if (mode === RAW) { for (let i = 0; i < n; i++) I[i * S + c] = W[body + i]; at += W[at + 1]; continue; }
    unpack(src, W, body, bytes, n, 4);
    if (mode === TABLE) for (let i = 0; i < n; i++) I[i * S + c] = W[at + HEAD + sum[i]];
    else if (keyed(mode)) {
      const keys = new Float32Array(count), K = new Int32Array(keys.buffer);
      unpack(src, W, at + HEAD, new Uint8Array(keys.buffer), count, 4);
      for (let i = 0; i < count; i++) K[i] = ord(K[i]);
      fill(M, c, { mode, ref: (h >> 8) & 255, lag: 0, a: 0, b: 0 }, sum, keys);
    } else {
      const D = new Float64Array(W.slice(at + 4, at + 8).buffer);
      fill(M, c, { mode, ref: (h >> 8) & 255, lag: h >> 16, a: D[0], b: D[1] }, sum, null);
    }
    at += W[at + 1];
  }
  return F;
}
