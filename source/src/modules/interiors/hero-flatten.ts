import { Unpacker, type Flat, type Indices, type Series, type Shape } from './hero-arrays.ts';

export interface GridData { x0: number; z0: number; y0: number; s: number; sy: number; nx: number; nz: number; ny: number }
export interface CoverRef extends Shape { l: number; at: number[] }
export interface CastRef extends Shape { at: Float64Array; end: number; l: number }
export interface CastSet { parts: CastRef[]; nv: number; ni: number }
export interface ShadeJob { covers: CoverRef[]; sets: CastSet[]; grid: GridData | null; origin: number[]; least: number; series: Series[]; index: Indices[] }
export interface RunsData { level: Int32Array; start: Uint32Array; box: Float32Array }
export interface CastOut { pos: Float32Array; idx: Uint32Array; sphere: number[]; runs: RunsData | null }
export interface ShadeOut { covers: [number, Float32Array][]; sets: CastOut[] }

export function boxes(n: number) {
  const b = new Float32Array(n * 6);
  for (let o = 0; o < b.length; o += 6) { b[o] = b[o + 1] = b[o + 2] = Infinity; b[o + 3] = b[o + 4] = b[o + 5] = -Infinity; }
  return b;
}
export function grow(b: Float32Array, o: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  if (x0 < b[o]) b[o] = x0; if (y0 < b[o + 1]) b[o + 1] = y0; if (z0 < b[o + 2]) b[o + 2] = z0;
  if (x1 > b[o + 3]) b[o + 3] = x1; if (y1 > b[o + 4]) b[o + 4] = y1; if (z1 > b[o + 5]) b[o + 5] = z1;
}
export const cellOf = (v: number, from: number, s: number, n: number) => { const i = Math.floor((v - from) / s); return i < 0 ? 0 : i >= n ? n - 1 : i; };

export class Spread {
  readonly b: Float32Array; readonly G: GridData;
  constructor(G: GridData) { this.G = G; this.b = boxes(G.nx * G.nz + 1); }
  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const G = this.G, i0 = cellOf(x0, G.x0, G.s, G.nx), i1 = cellOf(x1, G.x0, G.s, G.nx), j0 = cellOf(z0, G.z0, G.s, G.nz), j1 = cellOf(z1, G.z0, G.s, G.nz);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = (j * G.nx + i + 1) * 6;
      grow(this.b, o, i > i0 ? G.x0 + i * G.s : x0, y0, j > j0 ? G.z0 + j * G.s : z0, i < i1 ? G.x0 + (i + 1) * G.s : x1, y1, j < j1 ? G.z0 + (j + 1) * G.s : z1);
    }
  }
  merge(o: Float32Array) { for (let k = 6; k < o.length; k += 6) if (o[k] <= o[k + 3]) grow(this.b, k, o[k], o[k + 1], o[k + 2], o[k + 3], o[k + 4], o[k + 5]); }
  tris(W: Float32Array, ix: Indices) {
    const G = this.G, b = this.b, gx = G.x0, gz = G.z0, s = G.s, nx = G.nx, mx = nx - 1, mz = G.nz - 1;
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const p = ix[t] * 3, q = ix[t + 1] * 3, r = ix[t + 2] * 3, ax = W[p], bx = W[q], cx = W[r], ay = W[p + 1], by = W[q + 1], cy = W[r + 1], az = W[p + 2], bz = W[q + 2], cz = W[r + 2];
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      let i0 = Math.floor((x0 - gx) / s), i1 = Math.floor((x1 - gx) / s), j0 = Math.floor((z0 - gz) / s), j1 = Math.floor((z1 - gz) / s);
      i0 = i0 < 0 ? 0 : i0 > mx ? mx : i0; i1 = i1 < 0 ? 0 : i1 > mx ? mx : i1; j0 = j0 < 0 ? 0 : j0 > mz ? mz : j0; j1 = j1 < 0 ? 0 : j1 > mz ? mz : j1;
      if (i0 !== i1 || j0 !== j1) { this.add(x0, y0, z0, x1, y1, z1); continue; }
      const o = (j0 * nx + i0 + 1) * 6;
      if (x0 < b[o]) b[o] = x0; if (y0 < b[o + 1]) b[o + 1] = y0; if (z0 < b[o + 2]) b[o + 2] = z0;
      if (x1 > b[o + 3]) b[o + 3] = x1; if (y1 > b[o + 4]) b[o + 4] = y1; if (z1 > b[o + 5]) b[o + 5] = z1;
    }
  }
  done() {
    const b = this.b, out: number[] = [0, 0, 0, 0, 0, 0];
    for (let o = 6; o < b.length; o += 6) if (b[o] <= b[o + 3]) { grow(b, 0, b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5]); for (let k = 0; k < 6; k++) out.push(b[o + k]); }
    for (let k = 0; k < 6; k++) out[k] = b[k];
    return { b: Float32Array.from(out) };
  }
}

function place(P: Flat, e: ArrayLike<number>, m: number, out: Float32Array, d: number, ox: number, oy: number, oz: number) {
  const e0 = e[m], e1 = e[m + 1], e2 = e[m + 2], e4 = e[m + 4], e5 = e[m + 5], e6 = e[m + 6], e8 = e[m + 8], e9 = e[m + 9], e10 = e[m + 10], e12 = e[m + 12], e13 = e[m + 13], e14 = e[m + 14];
  for (let p = 0; p < P.length; p += 3, d += 3) {
    const x = P[p], y = P[p + 1], z = P[p + 2];
    out[d] = e0 * x + e4 * y + e8 * z + e12 - ox; out[d + 1] = e1 * x + e5 * y + e9 * z + e13 - oy; out[d + 2] = e2 * x + e6 * y + e10 * z + e14 - oz;
  }
}

function sphereOf(P: Float32Array) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let p = 0; p < P.length; p += 3) {
    const x = P[p], y = P[p + 1], z = P[p + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  const empty = x1 < x0 || y1 < y0 || z1 < z0, cx = empty ? 0 : (x0 + x1) * 0.5, cy = empty ? 0 : (y0 + y1) * 0.5, cz = empty ? 0 : (z0 + z1) * 0.5;
  let most = 0;
  for (let p = 0; p < P.length; p += 3) { const dx = cx - P[p], dy = cy - P[p + 1], dz = cz - P[p + 2]; most = Math.max(most, dx * dx + dy * dy + dz * dz); }
  return [cx, cy, cz, Math.sqrt(most)];
}

function sortRuns(G: GridData, pos: Float32Array, idx: Uint32Array, parts: CastRef[], o: number[]): { idx: Uint32Array; runs: RunsData } {
  const n0 = G.nx * G.nz, N = n0 * G.ny, T = idx.length / 3, key = new Int32Array(T), ox = o[0], oy = o[1], oz = o[2], gx = G.x0, gy = G.y0, gz = G.z0, s = G.s, sy = G.sy, nx = G.nx, mx = nx - 1, mz = G.nz - 1, my = G.ny - 1;
  let top = 0, n = 0;
  for (const p of parts) top = Math.max(top, p.l + 1);
  const slot = new Int32Array((top + 1) * N);
  let t = 0;
  for (const part of parts) {
    const floor = (part.l + 1) * N, end = Math.min(T, Math.ceil(part.end / 3));
    for (; t < end; t++) {
      const p = idx[t * 3] * 3, q = idx[t * 3 + 1] * 3, r = idx[t * 3 + 2] * 3;
      let i = Math.floor(((pos[p] + pos[q] + pos[r]) / 3 + ox - gx) / s), h = Math.floor(((pos[p + 1] + pos[q + 1] + pos[r + 1]) / 3 + oy - gy) / sy), j = Math.floor(((pos[p + 2] + pos[q + 2] + pos[r + 2]) / 3 + oz - gz) / s);
      i = i < 0 ? 0 : i > mx ? mx : i; h = h < 0 ? 0 : h > my ? my : h; j = j < 0 ? 0 : j > mz ? mz : j;
      const k = floor + h * n0 + j * nx + i;
      key[t] = k;
      if (slot[k]++ === 0) n++;
    }
  }
  const level = new Int32Array(n), start = new Uint32Array(n + 1), fill = new Uint32Array(n), box = boxes(n), out = new Uint32Array(idx.length);
  for (let k = 0, i = 0; k < slot.length; k++) {
    if (!slot[k]) continue;
    level[i] = Math.floor(k / N) - 1; start[i + 1] = start[i] + slot[k] * 3; fill[i] = start[i]; slot[k] = i++;
  }
  for (let t = 0; t < T; t++) {
    const i = slot[key[t]], at = i * 6;
    let f = fill[i];
    fill[i] = f + 3;
    for (let c = 0; c < 3; c++) {
      const v = idx[t * 3 + c], p = v * 3, x = pos[p], y = pos[p + 1], z = pos[p + 2];
      out[f++] = v;
      if (x < box[at]) box[at] = x; if (y < box[at + 1]) box[at + 1] = y; if (z < box[at + 2]) box[at + 2] = z;
      if (x > box[at + 3]) box[at + 3] = x; if (y > box[at + 4]) box[at + 4] = y; if (z > box[at + 5]) box[at + 5] = z;
    }
  }
  for (let i = 0; i < box.length; i++) box[i] += o[i % 3];
  return { idx: out, runs: { level, start, box } };
}

function flatten(U: Unpacker, C: CastSet, J: ShadeJob): CastOut {
  const pos = new Float32Array(C.nv * 3), idx = new Uint32Array(C.ni), [ox, oy, oz] = J.origin;
  let v = 0, i = 0;
  for (const c of C.parts) {
    const P = U.f(c.p), ix = U.i(c);
    for (let m = 0; m < c.at.length; m += 16) {
      place(P, c.at, m, pos, v * 3, ox, oy, oz);
      for (let k = 0; k < ix.length; k++) idx[i++] = v + ix[k];
      v += P.length / 3;
    }
  }
  const sphere = sphereOf(pos);
  if (!J.grid || idx.length < J.least * 3 || !C.parts.some((p) => p.l !== -1)) return { pos, idx, sphere, runs: null };
  return { pos, sphere, ...sortRuns(J.grid, pos, idx, C.parts, J.origin) };
}

export function flattenShade(J: ShadeJob): ShadeOut {
  const U = new Unpacker(J.series, J.index), spread = new Map<number, Spread>();
  let W = new Float32Array(0);
  for (const c of J.covers) {
    let s = spread.get(c.l);
    if (!s) spread.set(c.l, (s = new Spread(J.grid!)));
    const P = U.f(c.p);
    if (W.length < P.length) W = new Float32Array(P.length);
    place(P, c.at, 0, W, 0, 0, 0, 0);
    s.tris(W, U.i(c));
  }
  return { covers: [...spread].map(([l, s]) => [l, s.b]), sets: J.sets.map((c) => flatten(U, c, J)) };
}
