
export interface Faces {
  at: Uint32Array;
  thin: Float32Array;
  long: Float32Array;
}

export interface Cut { thin: number; long: number }

let scratch: Uint32Array = new Uint32Array(1 << 14);

type Index = Uint32Array | Uint16Array;

export function measureFaces(f: Float32Array, idx: Index, stride = 10, nor?: Float32Array, breaks?: Set<number>): Faces {
  const cap = (idx.length / 3) | 0;
  if (scratch.length < cap + 1) scratch = new Uint32Array(cap * 2);
  const thin = new Float32Array(cap), long = new Float32Array(cap), kind = new Uint8Array(cap);
  const n = scan(f, idx, stride, stopsOf(breaks), 0, Infinity, 0, scratch, thin, long, kind, { f, stride, owed: 0 })[0];
  scratch[n] = idx.length;
  join(scratch, f, idx, stride, n, thin, long, kind, nor ?? f, nor ? 3 : stride, nor ? 0 : 3);
  return { at: scratch.slice(0, n + 1), thin, long };
}

export function* measureSteps(f: Float32Array, idx: Index, stride: number, breaks: Set<number> | undefined, every: number): Generator<void, Faces> {
  if (idx.length <= every) return measureFaces(f, idx, stride, undefined, breaks);
  const cap = (idx.length / 3) | 0, at = new Uint32Array(cap + 1), stops = stopsOf(breaks);
  const thin = new Float32Array(cap), long = new Float32Array(cap), kind = new Uint8Array(cap);
  const wide: Wide = { f, stride, owed: 0 };
  let n = 0, s = 0;
  while (s < idx.length - 2) {
    if (s) yield;
    [n, s] = scan(f, idx, stride, stops, s, s + every, n, at, thin, long, kind, wide);
  }
  at[n] = idx.length;
  yield;
  join(at, f, idx, stride, n, thin, long, kind, f, stride, 3);
  return { at: at.slice(0, n + 1), thin, long };
}

const stopsOf = (breaks?: Set<number>) => (breaks?.size ? [...breaks].filter((k) => k % 3 === 0).sort((a, b) => a - b) : []);

function scan(f: Float32Array, idx: Index, stride: number, stops: number[], s: number, until: number, n: number, at: Uint32Array, thin: Float32Array, long: Float32Array, kind: Uint8Array, wide: Wide): [number, number] {
  let q = 0;
  while (q < stops.length && stops[q] <= s) q++;
  let stop = q < stops.length ? stops[q] : -1;
  wide.owed = 0;
  for (const N = idx.length - 2; s < N && s + wide.owed < until;) {
    let lo = idx[s], hi = lo, area = 0, len2 = 0, e = s;
    do {
      const a = idx[e], b = idx[e + 1], c = idx[e + 2];
      const l = a < b ? (a < c ? a : c) : b < c ? b : c, h = a > b ? (a > c ? a : c) : b > c ? b : c;
      if (e > s && (l > hi || h < lo || e === stop)) break;
      if (l < lo) lo = l; if (h > hi) hi = h;
      const A = a * stride, B = b * stride, C = c * stride;
      const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], vx = f[C] - f[A], vy = f[C + 1] - f[A + 1], vz = f[C + 2] - f[A + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      area += 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (e - s < 6) {
        const p = ux * ux + uy * uy + uz * uz, q = vx * vx + vy * vy + vz * vz, wx = ux - vx, wy = uy - vy, wz = uz - vz, r = wx * wx + wy * wy + wz * wz;
        if (p > len2) len2 = p; if (q > len2) len2 = q; if (r > len2) len2 = r;
      }
      e += 3;
    } while (e < N);
    at[n] = s;
    if (e - s > 6) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      if (hi - lo < BLOCK * 4) {
        for (let v = lo * stride, end = hi * stride; v <= end; v += stride) {
          const x = f[v], y = f[v + 1], z = f[v + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
      } else [x0, y0, z0, x1, y1, z1] = outline(wide, lo, hi);
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, big = Math.max(dx, dy, dz), small = Math.min(dx, dy, dz);
      thin[n] = Math.min(big, Math.max(dx + dy + dz - big - small, small * 1.5)); long[n] = big; kind[n] = 1;
    } else {
      const d2 = len2, disc = d2 * d2 - 4 * area * area;
      const side = e - s === 6 && disc > 0 ? Math.sqrt((d2 + Math.sqrt(disc)) / 2) : Math.sqrt(e - s === 6 ? d2 / 2 : d2);
      thin[n] = side > 0 ? Math.min(side, (e - s === 6 ? area : 2 * area) / side) : 0; long[n] = side; kind[n] = e - s === 6 ? 2 : 3;
    }
    n++; s = e;
    while (q < stops.length && stops[q] <= s) stop = ++q < stops.length ? stops[q] : -1;
  }
  return [n, s];
}

const BLOCK = 256;
interface Wide { f: Float32Array; stride: number; blocks?: Float64Array;   owed: number }

function bound(o: Float64Array, k: number, A: ArrayLike<number>, from: number, to: number, step: number, far = 0) {
  let x0 = o[k], y0 = o[k + 1], z0 = o[k + 2], x1 = o[k + 3], y1 = o[k + 4], z1 = o[k + 5];
  for (let v = from; v < to; v += step) {
    const x = A[v], y = A[v + 1], z = A[v + 2], X = A[v + far], Y = A[v + far + 1], Z = A[v + far + 2];
    if (x < x0) x0 = x; if (X > x1) x1 = X; if (y < y0) y0 = y; if (Y > y1) y1 = Y; if (z < z0) z0 = z; if (Z > z1) z1 = Z;
  }
  o[k] = x0; o[k + 1] = y0; o[k + 2] = z0; o[k + 3] = x1; o[k + 4] = y1; o[k + 5] = z1;
}

const EMPTY = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], box = new Float64Array(6);
function outline(w: Wide, lo: number, hi: number) {
  const { f, stride } = w, nv = Math.floor(f.length / stride);
  if (!w.blocks) {
    const count = Math.ceil(nv / BLOCK), B = (w.blocks = new Float64Array(count * 6));
    for (let i = 0; i < count; i++) { B.set(EMPTY, i * 6); bound(B, i * 6, f, i * BLOCK * stride, Math.min(nv, (i + 1) * BLOCK) * stride, stride); }
    w.owed += nv;
  }
  const a = Math.ceil(lo / BLOCK), b = Math.floor((hi + 1) / BLOCK);
  box.set(EMPTY);
  bound(box, 0, f, lo * stride, a * BLOCK * stride, stride);
  bound(box, 0, w.blocks, a * 6, b * 6, 6, 3);
  bound(box, 0, f, b * BLOCK * stride, (hi + 1) * stride, stride);
  w.owed += b - a + BLOCK;
  return box;
}

const same = (f: Float32Array, a: number, b: number) => Math.abs(f[a] - f[b]) < 0.01 && Math.abs(f[a + 1] - f[b + 1]) < 0.01 && Math.abs(f[a + 2] - f[b + 2]) < 0.01;

function touches(f: Float32Array, idx: Index, stride: number, a0: number, a1: number, b0: number, b1: number) {
  for (let i = a0; i < a1; i++) {
    const A = idx[i] * stride;
    for (let j = b0; j < b1; j++) if (same(f, A, idx[j] * stride)) return true;
  }
  return false;
}

function join(at: Uint32Array, f: Float32Array, idx: Index, stride: number, n: number, thin: Float32Array, long: Float32Array, kind: Uint8Array, N: Float32Array, ns: number, no: number) {
  for (let i = 0; i < n;) {
    if (kind[i] !== 2 || thin[i] > 1.2 || long[i] < thin[i] * 1.5) { i++; continue; }
    let j = i, width = thin[i], reach = long[i];
    while (j + 1 < n) {
      const k = j + 1;
      if (kind[k] !== 2 || thin[k] > 1.2 || Math.abs(long[k] - long[j]) > 0.25 * long[j]) break;
      const A = idx[at[j]] * ns + no, B = idx[at[k]] * ns + no;
      if (N[A] * N[B] + N[A + 1] * N[B + 1] + N[A + 2] * N[B + 2] < 0.7) break;
      if (!touches(f, idx, stride, at[j], at[j + 1], at[k], at[k + 1])) break;
      width += thin[k]; if (long[k] > reach) reach = long[k];
      j = k;
    }
    if (j > i) { thin.fill(Math.min(width, reach), i, j + 1); long.fill(Math.max(width, reach), i, j + 1); }
    i = j + 1;
  }
}

export const keeps = (F: Faces, i: number, c: Cut) => F.thin[i] >= c.thin && F.long[i] >= c.long;

export function withoutSmall<T extends Index>(F: Faces, idx: T, c: Cut): T {
  const keep = (i: number) => keeps(F, i, c);
  let n = 0;
  for (let i = 0; i + 1 < F.at.length; i++) if (keep(i)) n += F.at[i + 1] - F.at[i];
  const out = idx.slice(0, n) as T;
  n = 0;
  for (let i = 0; i + 1 < F.at.length; i++) if (keep(i)) for (let k = F.at[i]; k < F.at[i + 1]; k++) out[n++] = idx[k];
  return out;
}
