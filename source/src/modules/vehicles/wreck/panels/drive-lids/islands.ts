
import { MARK } from '../../../dooranim/mark.ts';
import { pace, type Steps } from '../../../dooranim/steps.ts';
import { FINISH, FINISH_STEP } from '../../../finish.ts';
import { RIG } from '../../../mesh.ts';
import { SKIP0, SKIP1 } from './flanks.ts';

const S = 19;
const FIXED = RIG.fixed, LAMP = FINISH.lamp;

export interface Source { b: Float32Array; I: ArrayLike<number> }
export interface Patch {
  k: number; readonly tris: number[]; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; up: number; area: number; sheet: number;
  keep(t: number[]): void;
}

export function lampAt(b: Float32Array, o: number) {
  const v = b[o + 12], f = Math.floor((v + 0.5) / FINISH_STEP);
  return f === LAMP || v - f * FINISH_STEP > 0.5;
}

class Lazy implements Patch {
  k: number;
  x0: number; x1: number; y0: number; y1: number; z0: number; z1: number;
  private src: Source; private list: number[] | null; private kept: number[] | null = null; private from: Islands | null; private g: number;
  private summed = 0; private u = 0; private a = 0; private s = 0;
  constructor(k: number, tris: number[] | null, src: Source, box: ArrayLike<number>, o: number, from: Islands | null = null) {
    this.k = k; this.list = tris; this.src = src; this.from = from; this.g = o / 6;
    this.x0 = box[o]; this.x1 = box[o + 1]; this.y0 = box[o + 2]; this.y1 = box[o + 3]; this.z0 = box[o + 4]; this.z1 = box[o + 5];
  }
  get tris() { return this.kept ?? this.whole(); }
  keep(t: number[]) { this.kept = t; }
  private whole() { return (this.list ??= this.from!.list(this.g)); }
  get up() { if (!this.summed) { this.u = upOf(this.src, this.whole()); this.summed = 1; } return this.u; }
  get area() { if (this.summed < 2) this.sum(); return this.a; }
  get sheet() { if (this.summed < 2) this.sum(); return this.s; }
  private sum() { const r = areaOf(this.src, this.whole()); this.a = r[0]; this.s = r[1]; this.u = r[2]; this.summed = 2; }
}

function upOf({ b, I }: Source, tris: number[]) {
  let up = 0;
  for (let n = 0; n < tris.length; n++) {
    const t = tris[n], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
    const ux = b[B] - b[A], uz = b[B + 2] - b[A + 2], vx = b[C] - b[A], vz = b[C + 2] - b[A + 2];
    up += Math.abs(uz * vx - ux * vz) / 2;
  }
  return up;
}

function areaOf({ b, I }: Source, tris: number[]) {
  let area = 0, sheet = 0, up = 0;
  for (let n = 0; n < tris.length; n++) {
    const t = tris[n], A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
    const ux = b[B] - b[A], uy = b[B + 1] - b[A + 1], uz = b[B + 2] - b[A + 2], vx = b[C] - b[A], vy = b[C + 1] - b[A + 1], vz = b[C + 2] - b[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, a = Math.hypot(nx, ny, nz) / 2;
    area += a; up += Math.abs(ny) / 2;
    if (b[A + 11] > 0.5 && !lampAt(b, A)) sheet += a;
  }
  return [area, sheet, up];
}

export function wholeOf(src: Source, k: number): Patch | undefined {
  const { b, I } = src, n = Math.ceil(I.length / 3);
  if (!n) return undefined;
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < n * 3; i++) {
    const o = I[i] * S, x = b[o], y = b[o + 1], z = b[o + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const tris: number[] = [];
  for (let i = 0; i < n; i++) tris.push(i * 3);
  return new Lazy(k, tris, src, [x0, x1, y0, y1, z0, z1], 0);
}

interface Bench { up: Int32Array; id: Int32Array; seen: Int32Array; size: Int32Array; list: Int32Array }
let spare: Bench | null = null;
function lend(nv: number, nt: number): Bench {
  const W = spare ?? { up: new Int32Array(0), id: new Int32Array(0), seen: new Int32Array(0), size: new Int32Array(0), list: new Int32Array(0) };
  spare = null;
  if (W.up.length < nv) { W.up = new Int32Array(nv); W.id = new Int32Array(nv); W.seen = new Int32Array(nv); W.size = new Int32Array(nv); }
  if (W.list.length < nt) W.list = new Int32Array(nt);
  return W;
}

export class Islands {
  readonly k: number; readonly src: Source;
  readonly n: number;
  readonly tri: Int32Array;
  readonly of: Int32Array;
  readonly count: number;
  readonly box: Float32Array;
  readonly start: Int32Array; readonly order: Int32Array;
  readonly used: Int32Array; readonly home: Int32Array;
  chosen = -1;
  joined: Int32Array | null = null;

  constructor(src: Source, k: number, tri: Int32Array, of: Int32Array, count: number, sizes: Int32Array, used: Int32Array, home: Int32Array) {
    const n = (this.n = tri.length);
    this.src = src; this.k = k; this.tri = tri; this.of = of; this.count = count; this.used = used; this.home = home;
    const start = (this.start = new Int32Array(count + 1)), order = (this.order = new Int32Array(n)), box = (this.box = new Float32Array(count * 6));
    for (let g = 0, s = 0; g < count; g++) {
      start[g] = s; s += sizes[g]; sizes[g] = start[g]; start[g + 1] = s;
      const o = g * 6; box[o] = 9; box[o + 1] = -9; box[o + 2] = 9; box[o + 3] = -9; box[o + 4] = 9; box[o + 5] = -9;
    }
    for (let i = 0; i < n; i++) order[sizes[of[i]]++] = i;
  }

  holds(g: number) { return (this.joined ? this.joined[g] : g) === this.chosen; }

  list(g: number) {
    const { start, order, tri } = this, tris: number[] = [];
    for (let i = start[g], e = start[g + 1]; i < e; i++) tris.push(tri[order[i]]);
    return tris;
  }

  patch(g: number): Patch { return new Lazy(this.k, null, this.src, this.box, g * 6, this); }

  all() {
    const out: Patch[] = [];
    for (let g = 0; g < this.count; g++) out.push(this.patch(g));
    return out;
  }
}

function pick(b: Float32Array, I: ArrayLike<number>, sg: number, out: Int32Array, n: number, from: number, to: number) {
  for (let t = from; t < to; t += 3) {
    const A = I[t] * S;
    if (b[A + 2] * sg < 0.1 || b[A + 1] < 0.3 || b[A + 18] !== FIXED || !(b[A + 16] < MARK)) continue;
    const f = b[A + 12];
    if (f >= SKIP0 && f < SKIP1) continue;
    out[n++] = t;
  }
  return n;
}

function link(I: ArrayLike<number>, tri: Int32Array, up: Int32Array, seen: Int32Array, u: number, from: number, to: number) {
  for (let i = from; i < to; i++) {
    const t = tri[i], a = I[t], c = I[t + 1], d = I[t + 2];
    let r = up[a];
    if (r === 0) { r = up[a] = a + 1; seen[u++] = a; } else while (up[r - 1] !== r) r = up[r - 1] = up[up[r - 1] - 1];
    let q = up[c];
    if (q === 0) { up[c] = r; seen[u++] = c; } else if (q !== r) {
      while (up[q - 1] !== q) q = up[q - 1] = up[up[q - 1] - 1];
      if (q < r) { up[r - 1] = q; r = q; } else up[q - 1] = r;
    }
    q = up[d];
    if (q === 0) { up[d] = r; seen[u++] = d; } else if (q !== r) {
      while (up[q - 1] !== q) q = up[q - 1] = up[up[q - 1] - 1];
      if (q < r) { up[r - 1] = q; r = q; } else up[q - 1] = r;
    }
  }
  return u;
}

function number(I: ArrayLike<number>, tri: Int32Array, of: Int32Array, { up, id, size }: Bench, count: number, from: number, to: number) {
  for (let i = from; i < to; i++) {
    let r = up[I[tri[i]]];
    while (up[r - 1] !== r) r = up[r - 1] = up[up[r - 1] - 1];
    let g = id[r - 1];
    if (g === 0) { size[count] = 0; id[r - 1] = g = ++count; }
    of[i] = g - 1; size[g - 1]++;
  }
  return count;
}

function extend({ src: { b }, used, home, box }: Islands, { up, id }: Bench, from: number, to: number) {
  for (let i = from; i < to; i++) {
    const v = used[i];
    let r = up[v];
    while (up[r - 1] !== r) r = up[r - 1] = up[up[r - 1] - 1];
    const g = (home[i] = id[r - 1] - 1), e = g * 6, o = v * S, x = b[o], y = b[o + 1], z = b[o + 2];
    if (x < box[e]) box[e] = x; if (x > box[e + 1]) box[e + 1] = x;
    if (y < box[e + 2]) box[e + 2] = y; if (y > box[e + 3]) box[e + 3] = y;
    if (z < box[e + 4]) box[e + 4] = z; if (z > box[e + 5]) box[e + 5] = z;
  }
}

export function* islandsOf(src: Source, k: number, sg: number): Steps<Islands | null> {
  const { b, I } = src, N = I.length, W = lend(b.length / S, Math.ceil(N / 3));
  let n = 0, u = 0, count = 0;
  for (let t = 0, e; t < N; t = e) { e = Math.min(N, t + 3 * pace(30000)); n = pick(b, I, sg, W.list, n, t, e); yield; }
  if (!n) { spare = W; return null; }
  const tri = W.list.slice(0, n), of = new Int32Array(n);
  for (let i = 0, e; i < n; i = e) { e = Math.min(n, i + pace(15000)); u = link(I, tri, W.up, W.seen, u, i, e); yield; }
  for (let i = 0, e; i < n; i = e) { e = Math.min(n, i + pace(30000)); count = number(I, tri, of, W, count, i, e); yield; }
  const used = W.seen.slice(0, u), L = new Islands(src, k, tri, of, count, W.size, used, new Int32Array(u));
  for (let i = 0, e; i < u; i = e) { e = Math.min(u, i + pace(20000)); extend(L, W, i, e); yield; }
  for (let i = 0; i < u; i++) { W.up[used[i]] = 0; W.id[used[i]] = 0; }
  spare = W;
  return L;
}

const round = (x: number) => { const f = Math.floor(x); return x - f >= 0.5 ? f + 1 : f; };
const kindAt = (b: Float32Array, o: number) => { const m = b[o + 11]; return (m > 1.5 ? 4 : m > 0.5 ? 2 : 0) + (lampAt(b, o) ? 1 : 0); };
const keyAt = (b: Float32Array, o: number, kind: number) => ((round(b[o] * 1000) + 4000) + (round(b[o + 1] * 1000) + 1000) * 8192 + (round(b[o + 2] * 1000) + 8000) * 67108864) * 8 + kind;
const hashOf = (key: number) => { const h = Math.imul(key | 0, 0x9e3779b1) ^ Math.imul((key / 4294967296) | 0, 0x85ebca6b); return h ^ (h >>> 15); };
const find = (up: Int32Array, r: number) => { while (up[r] !== r) { up[r] = up[up[r]]; r = up[r]; } return r; };

export interface Room { x: number; za: number; zb: number; tall: number; top: number }

const DEAD = 0, LIVE = 1, BARE = 2;

function kindsOf({ src: { b }, used, home, count }: Islands) {
  const kind = new Int8Array(count).fill(-1);
  for (let i = 0; i < used.length; i++) {
    const g = home[i], c = kindAt(b, used[i] * S), was = kind[g];
    if (was < 0) kind[g] = c; else if (was !== c) return null;
  }
  return kind;
}

class Welder {
  readonly keys: Float64Array; readonly slot: Int32Array; readonly up: Int32Array; readonly dead: Uint8Array;
  readonly L: Islands; readonly kind: Int8Array | null; readonly state: Uint8Array;
  constructor(L: Islands, kind: Int8Array | null, state: Uint8Array, most: number) {
    let cap = 64;
    while (cap < most * 2) cap *= 2;
    this.L = L; this.kind = kind; this.state = state;
    this.keys = new Float64Array(cap); this.slot = new Int32Array(cap).fill(-1);
    this.up = new Int32Array(L.count); this.dead = new Uint8Array(L.count);
    for (let g = 0; g < L.count; g++) this.up[g] = g;
  }

  join(from: number, to: number) {
    const { keys, slot, up, kind, state, L: { src: { b }, used, home } } = this, mask = slot.length - 1;
    for (let i = from; i < to; i++) {
      const g = home[i];
      if (state[g] !== LIVE) continue;
      const o = used[i] * S, key = keyAt(b, o, kind ? kind[g] : kindAt(b, o));
      for (let h = hashOf(key) & mask; ; h = (h + 1) & mask) {
        const s = slot[h];
        if (s < 0) { slot[h] = g; keys[h] = key; break; }
        if (keys[h] !== key) continue;
        if (s !== g) { const r = find(up, s), q = find(up, g); if (r < q) up[q] = r; else up[r] = q; }
        break;
      }
    }
  }

  spoil(near: Uint8Array, lo: number[], hi: number[]) {
    const { keys, slot, up, dead, kind, L: { src: { b }, used, home } } = this, mask = slot.length - 1;
    const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
    for (let i = 0; i < used.length; i++) {
      const g = home[i];
      if (!near[g]) continue;
      const o = used[i] * S, x = b[o], y = b[o + 1], z = b[o + 2];
      if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
      const key = keyAt(b, o, kind ? kind[g] : kindAt(b, o));
      for (let h = hashOf(key) & mask; slot[h] >= 0; h = (h + 1) & mask) if (keys[h] === key) { dead[find(up, slot[h])] = 1; break; }
    }
  }

  groups(): Islands | null {
    const { L, up, dead, state } = this, { count, start, box: A } = L;
    const joined = new Int32Array(count).fill(-1), sizes = new Int32Array(count);
    let groups = 0, n = 0;
    for (let g = 0; g < count; g++) {
      if (state[g] !== LIVE) continue;
      const r = find(up, g);
      if (dead[r]) continue;
      const q = (joined[g] = r === g ? groups++ : joined[r]), len = start[g + 1] - start[g];
      sizes[q] += len; n += len;
    }
    if (!groups) return null;
    const tri = new Int32Array(n), of = new Int32Array(n);
    for (let i = 0, w = 0; i < L.n; i++) {
      const q = joined[L.of[i]];
      if (q >= 0) { tri[w] = L.tri[i]; of[w++] = q; }
    }
    const W = new Islands(L.src, L.k, tri, of, groups, sizes, L.used, L.home), B = W.box;
    W.joined = joined;
    for (let g = 0; g < count; g++) {
      if (joined[g] < 0) continue;
      const o = g * 6, k = joined[g] * 6;
      for (let j = 0; j < 6; j += 2) { if (A[o + j] < B[k + j]) B[k + j] = A[o + j]; if (A[o + j + 1] > B[k + j + 1]) B[k + j + 1] = A[o + j + 1]; }
    }
    return W;
  }
}

export function* welded(L: Islands, room: Room): Steps<Islands | null> {
  const { count, box, start } = L, kind = kindsOf(L), state = new Uint8Array(count), near = new Uint8Array(count);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], most = 0, plain = true;
  for (let g = 0, o = 0; g < count; g++, o += 6) {
    if (box[o] < -3.9 || box[o + 1] > 4 || box[o + 2] < -0.9 || box[o + 3] > 7 || box[o + 4] < -7.9) plain = false;
    if (kind && kind[g] !== 2 && kind[g] !== 4) { state[g] = BARE; continue; }
    if (box[o] < -room.x || box[o + 1] > room.x || box[o + 4] < room.za || box[o + 5] > room.zb || box[o + 3] - box[o + 2] > room.tall || box[o + 3] > room.top) continue;
    state[g] = LIVE; most += 3 * (start[g + 1] - start[g]);
    for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], box[o + j * 2] - 0.01); hi[j] = Math.max(hi[j], box[o + j * 2 + 1] + 0.01); }
  }
  if (!most) return null;
  if (!plain) { lo = [-Infinity, -Infinity, -Infinity]; hi = [Infinity, Infinity, Infinity]; }
  for (let g = 0, o = 0; g < count; g++, o += 6) {
    if (state[g] === DEAD && box[o] <= hi[0] && box[o + 1] >= lo[0] && box[o + 2] <= hi[1] && box[o + 3] >= lo[1] && box[o + 4] <= hi[2] && box[o + 5] >= lo[2]) near[g] = 1;
  }
  yield;
  const W = new Welder(L, kind, state, Math.min(most, L.used.length)), nu = L.used.length;
  for (let i = 0, e; i < nu; i = e) { e = Math.min(nu, i + pace(15000)); W.join(i, e); yield; }
  W.spoil(near, lo, hi);
  yield;
  return W.groups();
}
