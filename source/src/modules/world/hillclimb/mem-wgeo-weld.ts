
import type { ChunkData } from '../build-chunk.ts';

type Arr = Float32Array | Int8Array | Uint8Array;
interface Weldable { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array; aux?: Float32Array; cell?: Uint8Array }

const words = (a: Arr) => new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);

export function weld<G extends Weldable>(g: G): G;
export function weld<G extends Weldable>(g: G | null): G | null;
export function weld<G extends Weldable>(g: G | null): G | null {
  if (!g) return g;
  const n = g.pos.length / 3, { nor, idx } = g, cell = g.cell;
  if (n < 2 || idx.length % 3 || nor.length !== n * 3 || g.uv.length !== n * 2 || g.col.length !== n * 4) return g;
  if ((g.aux && g.aux.length !== n * 4) || (cell && cell.length !== n) || (g.pos.byteOffset | g.uv.byteOffset | g.col.byteOffset | (g.aux?.byteOffset ?? 0)) & 3) return g;
  for (let i = 0; i < idx.length; i++) if (idx[i] >= n) return g;

  const W = g.aux ? 11 : 7, K = new Uint32Array(n * W), P = words(g.pos), U = words(g.uv), C = words(g.col), X = g.aux && words(g.aux);
  for (let v = 0, o = 0; v < n; v++, o += W) {
    K[o] = P[v * 3]; K[o + 1] = P[v * 3 + 1]; K[o + 2] = P[v * 3 + 2]; K[o + 3] = U[v * 2]; K[o + 4] = U[v * 2 + 1]; K[o + 5] = C[v];
    K[o + 6] = ((nor[v * 3] & 255) | ((nor[v * 3 + 1] & 255) << 8) | ((nor[v * 3 + 2] & 255) << 16) | ((cell ? cell[v] : 0) << 24)) >>> 0;
    if (X) { K[o + 7] = X[v * 4]; K[o + 8] = X[v * 4 + 1]; K[o + 9] = X[v * 4 + 2]; K[o + 10] = X[v * 4 + 3]; }
  }
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), to = new Uint32Array(n), from = new Uint32Array(n), mask = size - 1;
  let m = 0;
  for (let v = 0; v < n; v++) {
    const o = v * W;
    let h = 0x811c9dc5;
    for (let k = 0; k < W; k++) h = Math.imul(h ^ K[o + k], 0x01000193);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13;
    let s = h & mask, hit = -1;
    while (table[s] >= 0) {
      const q = from[table[s]] * W;
      let k = 0;
      while (k < W && K[q + k] === K[o + k]) k++;
      if (k === W) { hit = table[s]; break; }
      s = (s + 1) & mask;
    }
    if (hit < 0) { table[s] = hit = m; from[m++] = v; }
    to[v] = hit;
  }
  if (m === n) return g;


  const T = idx.length / 3;
  let room = 16;
  while (room < T * 2) room *= 2;
  const pairs = new Int32Array(room).fill(-1), pm = room - 1, out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = to[idx[i]], b = to[idx[i + 1]], c = to[idx[i + 2]];
    let s = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 0;
    s = (s ^ (s >>> 15)) & pm;
    let clash = false;
    while (pairs[s] >= 0) {
      const j = pairs[s];
      if (out[j] === a && out[j + 1] === b) {
        clash = out[j + 2] !== c && !(idx[j] === idx[i] && idx[j + 1] === idx[i + 1]);
        break;
      }
      s = (s + 1) & pm;
    }
    let first = a;
    if (clash) { first = m; from[m++] = idx[i]; } else if (pairs[s] < 0) pairs[s] = i;
    out[i] = first; out[i + 1] = b; out[i + 2] = c;
  }
  if (m >= n) return g;

  const pick = <A extends Arr>(src: A, k: number): A => {
    const dst = new (src.constructor as new (n: number) => A)(m * k);
    const wide = (src.BYTES_PER_ELEMENT * k) % 4 === 0, S = wide ? words(src) : src, D = wide ? words(dst) : dst, w = wide ? (src.BYTES_PER_ELEMENT * k) / 4 : k;
    for (let v = 0, o = 0; v < m; v++) for (let j = 0, f = from[v] * w; j < w; j++) D[o++] = S[f + j];
    return dst;
  };
  const r: G = { ...g, pos: pick(g.pos, 3), nor: pick(nor, 3), uv: pick(g.uv, 2), col: pick(g.col, 4), idx: out };
  if (g.aux) r.aux = pick(g.aux, 4);
  if (cell) r.cell = pick(cell, 1);
  return r;
}

export function weldChunk(d: ChunkData): ChunkData {
  d.ground = weld(d.ground);
  if (d.trails) { d.trails.ground = weld(d.trails.ground); d.trails.marks = weld(d.trails.marks); }
  return d;
}
