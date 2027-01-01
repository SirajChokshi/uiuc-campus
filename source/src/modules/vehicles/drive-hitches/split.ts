
import type { InterleavedBufferAttribute } from 'three';
import { pace, type Steps } from '../dooranim/steps.ts';
import type { Part } from '../model.ts';
import { restoreAhead } from '../packed.ts';

const S = 19;
type Index = Uint16Array | Uint32Array;

export interface Coarse { tris: Int32Array; at: Float32Array; grain: number; buf: object }

const kept = new WeakMap<object, Coarse>();

function coarseOf(index: object, buf: object, grain: number) {
  const c = kept.get(index);
  return c && c.buf === buf && c.grain === grain ? c : null;
}

class Sieve {
  private tris = new Int32Array(256);
  private at = new Float32Array(256 * 9);
  private n = 0;
  private g2: number;
  private grain: number;
  constructor(grain: number) { this.grain = grain; this.g2 = grain * grain; }

  run(v: Float32Array, I: Index, from: number, to: number) {
    const g2 = this.g2;
    for (let t = from; t + 2 < to; t += 3) {
      const a = I[t] * S, code = v[a + 18];
      if (code > 0.5 && code < 3.5) continue;
      const b = I[t + 1] * S, c = I[t + 2] * S;
      const ax = v[a], ay = v[a + 1], az = v[a + 2], bx = v[b], by = v[b + 1], bz = v[b + 2], cx = v[c], cy = v[c + 1], cz = v[c + 2];
      let dx = bx - ax, dy = by - ay, dz = bz - az;
      if (!(dx * dx + dy * dy + dz * dz > g2)) {
        dx = cx - bx; dy = cy - by; dz = cz - bz;
        if (!(dx * dx + dy * dy + dz * dz > g2)) {
          dx = ax - cx; dy = ay - cy; dz = az - cz;
          if (!(dx * dx + dy * dy + dz * dz > g2)) continue;
        }
      }
      if (this.n === this.tris.length) {
        const T = new Int32Array(this.n * 2), A = new Float32Array(this.n * 18);
        T.set(this.tris); A.set(this.at); this.tris = T; this.at = A;
      }
      const o = this.n * 9, A = this.at;
      this.tris[this.n++] = t;
      A[o] = ax; A[o + 1] = ay; A[o + 2] = az; A[o + 3] = bx; A[o + 4] = by; A[o + 5] = bz; A[o + 6] = cx; A[o + 7] = cy; A[o + 8] = cz;
    }
  }

  keep(index: object, buf: object): Coarse {
    const c = { tris: this.tris.slice(0, this.n), at: this.at.slice(0, this.n * 9), grain: this.grain, buf };
    kept.set(index, c);
    return c;
  }
}

export function* sift(buf: { array: ArrayLike<number> }, index: object, I: Index, grain: number, most = Infinity): Steps<Coarse> {
  const c = coarseOf(index, buf, grain);
  if (c) return c;
  yield* restoreAhead(buf);
  const sieve = new Sieve(grain);
  for (let t = 0, e; t + 2 < I.length; t = e) {
    e = Math.min(I.length, t + 3 * Math.min(most, pace(5000)));
    sieve.run(buf.array as Float32Array, I, t, e);
    if (e + 2 < I.length) yield;
  }
  return coarseOf(index, buf, grain) ?? sieve.keep(index, buf);
}

export function* siftAhead(parts: Part[], grain: number): Steps {
  for (const p of parts) {
    const buf = (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data, index = p.geo.index;
    if (buf && buf.stride === S && index) { yield* sift(buf, index, index.array as Index, grain); yield; }
  }
}

function inside(B: Float64Array, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const x0 = ax < bx ? ax : bx, x1 = ax < bx ? bx : ax, y0 = ay < by ? ay : by, y1 = ay < by ? by : ay, z0 = az < bz ? az : bz, z1 = az < bz ? bz : az;
  for (let b = 0; b < B.length; b += 6) if (x1 >= B[b] && x0 <= B[b + 3] && y1 >= B[b + 1] && y0 <= B[b + 4] && z1 >= B[b + 2] && z0 <= B[b + 5]) return true;
  return false;
}

function reach(B: Float64Array, g2: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz;
  return l > g2 && inside(B, ax, ay, az, bx, by, bz) ? l : 0;
}

export function boxesFrom(boxes: ArrayLike<number>) {
  const B = Float64Array.from(boxes), all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let b = 0; b < B.length; b += 6) for (let k = 0; k < 3; k++) { all[k] = Math.min(all[k], B[b + k]); all[k + 3] = Math.max(all[k + 3], B[b + k + 3]); }
  return { B, all };
}

export function pick(c: Coarse, B: Float64Array, all: number[]) {
  const [X0, Y0, Z0, X1, Y1, Z1] = all, g2 = c.grain * c.grain, P = c.at, out: number[] = [];
  for (let i = 0, o = 0; i < c.tris.length; i++, o += 9) {
    const ax = P[o], bx = P[o + 3], cx = P[o + 6];
    if ((ax < X0 && bx < X0 && cx < X0) || (ax > X1 && bx > X1 && cx > X1)) continue;
    const az = P[o + 2], bz = P[o + 5], cz = P[o + 8];
    if ((az < Z0 && bz < Z0 && cz < Z0) || (az > Z1 && bz > Z1 && cz > Z1)) continue;
    const ay = P[o + 1], by = P[o + 4], cy = P[o + 7];
    if ((ay < Y0 && by < Y0 && cy < Y0) || (ay > Y1 && by > Y1 && cy > Y1)) continue;
    if (reach(B, g2, ax, ay, az, bx, by, bz) > 0 || reach(B, g2, bx, by, bz, cx, cy, cz) > 0 || reach(B, g2, cx, cy, cz, ax, ay, az) > 0) out.push(c.tris[i]);
  }
  return out;
}

export function without(I: Index, picked: number[]) {
  const rest = new (I.constructor as Uint32ArrayConstructor)(I.length - picked.length * 3);
  let r = 0, from = 0;
  for (let q = 0; q < picked.length; q++) {
    const t = picked[q];
    if (t > from) { rest.set(I.subarray(from, t), r); r += t - from; }
    from = t + 3;
  }
  const end = I.length - (I.length % 3);
  if (end > from) { rest.set(I.subarray(from, end), r); r += end - from; }
  return { rest, r };
}

function slot(p: number, q: number) {
  const h = Math.imul(p ^ Math.imul(q, 0x85ebca6b), 0x9e3779b1);
  return h ^ (h >>> 16);
}

export class Splitter {
  V: Float32Array;
  n = 0;
  idx = new Uint32Array(4096);
  m = 0;
  made = 0;
  private B: Float64Array;
  private g2: number;
  private whole: boolean;
  private map: Int32Array | null;
  private table: Int32Array;
  private nx = NaN; private ny = NaN; private nz = NaN; private nl = 1;

  constructor(v: Float32Array, count: number, whole: boolean, picked: number, B: Float64Array, grain: number) {
    this.B = B; this.g2 = grain * grain; this.whole = whole;
    this.V = new Float32Array(((whole ? count : 0) + Math.max(1024, picked * 6)) * S);
    if (whole) { this.V.set(v.subarray(0, count * S)); this.n = count; }
    let size = 1024;
    while (size < picked * 8 && size < 65536) size *= 2;
    this.table = new Int32Array(size * 3);
    this.map = whole ? null : new Int32Array(Math.max(count, v.length / S));
  }

  private room() {
    if ((this.n + 1) * S > this.V.length) { const w = new Float32Array(this.V.length * 2); w.set(this.V); this.V = w; }
    return this.n++;
  }

  private take(v: Float32Array, i: number) {
    if (this.whole) return i;
    const map = this.map!;
    let k = map[i] - 1;
    if (k < 0) {
      k = this.room(); map[i] = k + 1;
      const V = this.V, o = k * S, a = i * S;
      for (let c = 0; c < S; c++) V[o + c] = v[a + c];
    }
    return k;
  }

  private grow() {
    const old = this.table, size = (old.length / 3) * 2, mask = size - 1, T = (this.table = new Int32Array(size * 3));
    for (let i = 0; i < old.length; i += 3) {
      if (!old[i]) continue;
      let h = slot(old[i] - 1, old[i + 1]) & mask;
      while (T[h * 3]) h = (h + 1) & mask;
      T[h * 3] = old[i]; T[h * 3 + 1] = old[i + 1]; T[h * 3 + 2] = old[i + 2];
    }
  }

  private mid(i: number, j: number) {
    const p = i < j ? i : j, q = i < j ? j : i, T = this.table, mask = T.length / 3 - 1;
    let h = slot(p, q) & mask;
    for (;;) {
      const e = T[h * 3];
      if (e === 0) break;
      if (e === p + 1 && T[h * 3 + 1] === q) return T[h * 3 + 2];
      h = (h + 1) & mask;
    }
    const k = this.room(), V = this.V, o = k * S, a = i * S, b = j * S;
    for (let c = 0; c < 15; c++) V[o + c] = (V[a + c] + V[b + c]) * 0.5;
    const x = V[o + 3], y = V[o + 4], z = V[o + 5];
    if (x !== this.nx || y !== this.ny || z !== this.nz) { this.nx = x; this.ny = y; this.nz = z; this.nl = Math.hypot(x, y, z) || 1; }
    const l = this.nl;
    V[o + 3] /= l; V[o + 4] /= l; V[o + 5] /= l;
    if (V[a + 12] !== V[b + 12]) V[o + 12] = V[a + 12];
    for (let c = 15; c < S; c++) V[o + c] = V[a + c];
    T[h * 3] = p + 1; T[h * 3 + 1] = q; T[h * 3 + 2] = k;
    if (++this.made * 2 > mask) this.grow();
    return k;
  }

  private len(i: number, j: number) {
    const V = this.V, a = i * S, b = j * S;
    return reach(this.B, this.g2, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2]);
  }

  private split(i: number, j: number, k: number, a: number, b: number, c: number, depth: number) {
    if ((a === 0 && b === 0 && c === 0) || depth > 24) {
      if (this.m + 3 > this.idx.length) { const w = new Uint32Array(this.idx.length * 2); w.set(this.idx); this.idx = w; }
      const I = this.idx, m = this.m;
      I[m] = i; I[m + 1] = j; I[m + 2] = k; this.m = m + 3;
      return;
    }
    const d = depth + 1;
    if (a >= b && a >= c) {
      const m = this.mid(i, j), s = this.len(m, k);
      this.split(i, m, k, this.len(i, m), s, c, d); this.split(m, j, k, this.len(m, j), b, s, d);
    } else if (b >= c) {
      const m = this.mid(j, k), s = this.len(m, i);
      this.split(j, m, i, this.len(j, m), s, a, d); this.split(m, k, i, this.len(m, k), c, s, d);
    } else {
      const m = this.mid(k, i), s = this.len(m, j);
      this.split(k, m, j, this.len(k, m), s, b, d); this.split(m, i, j, this.len(m, i), a, s, d);
    }
  }

  run(v: Float32Array, I: Index, picked: number[], q: number, budget: number) {
    const stop = this.m + budget;
    for (; q < picked.length && this.m < stop; q++) {
      const t = picked[q], i = this.take(v, I[t]), j = this.take(v, I[t + 1]), k = this.take(v, I[t + 2]);
      this.split(i, j, k, this.len(i, j), this.len(j, k), this.len(k, i), 0);
    }
    return q;
  }
}
