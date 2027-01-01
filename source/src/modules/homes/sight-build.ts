
import { findPanes } from './hifi-panes.ts';
import { emptyBox, patch, patching, STRIDE, widen, type Patch } from './sight-depth.ts';
import { cutFaces, cutsOf, lengthen, type Cut } from './sight-slits.ts';

const SHELL_LEAST = 0.0004, SHELL_MOST = 24000, OUT_LEAST = 0.08, OUT_MOST = 3000;
const BESIDE_LEAST = 0.25;
const PAD = 0.1;

export interface Shape { pos: Float32Array; idx: Uint16Array | Uint32Array | null }
export interface Glazed { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }
export interface Placed { g: Shape; m: number[] }

export interface Copies { box: number[]; at: Float32Array; m: number[] }

export const WALL = 0, OUTER = 1, DOOR = 2;
export type Kind = typeof WALL | typeof OUTER | typeof DOOR;
export interface Solid extends Placed { flip: boolean; both: boolean; kind: Kind; floor: number; door: number }

export interface Job {
  solids: Solid[];
  windows: Glazed[];
  glass: Placed[];
  floors: { y: number; clear: number }[];
  doors: { floor: number; m: number[]; mirrored: boolean }[];
  judged: (Placed | Copies)[];
}

export interface Built {
  fixed: [number, Patch[]][];
  coarse: [number, Patch[]][];
  cuts: [number, Cut[]][];
  doors: { door: number; patches: Patch[]; cuts: Cut[] }[];
  box: Float64Array;
  pieces: (Pieces | null)[];
}

function placed(g: Shape, e: ArrayLike<number>) {
  const P = g.pos, n = P.length, W = new Float32Array(n);
  for (let k = 0; k < n; k += 3) {
    const x = P[k], y = P[k + 1], z = P[k + 2];
    W[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return W;
}

const STEP = 15000;

export class Faces {
  t = new Float32Array(9 * 2048);
  q = new Float32Array(2048);
  two = new Uint8Array(2048);
  n = 0;

  *add(g: Shape, M: ArrayLike<number>, flip: boolean, both: boolean, least: number): Generator<void> {
    const W = placed(g, M), idx = g.idx, n = idx ? idx.length : W.length / 3, two = both ? 1 : 0, floor = 4 * least * least;
    for (let i = 0; i + 2 < n; i += 3) {
      if (i % STEP === STEP - 3) yield;
      const a = (idx ? idx[i] : i) * 3, p = (idx ? idx[i + 1] : i + 1) * 3, r = (idx ? idx[i + 2] : i + 2) * 3, b = flip ? r : p, c = flip ? p : r;
      const ux = W[b] - W[a], uy = W[b + 1] - W[a + 1], uz = W[b + 2] - W[a + 2], vx = W[c] - W[a], vy = W[c + 1] - W[a + 1], vz = W[c + 2] - W[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
      if (!(q >= floor)) continue;
      if (this.n === this.q.length) this.grow();
      const k = this.n++, T = this.t, f = k * 9;
      T[f] = W[a]; T[f + 1] = W[a + 1]; T[f + 2] = W[a + 2]; T[f + 3] = W[b]; T[f + 4] = W[b + 1]; T[f + 5] = W[b + 2]; T[f + 6] = W[c]; T[f + 7] = W[c + 1]; T[f + 8] = W[c + 2];
      this.q[k] = q; this.two[k] = two;
    }
  }

  private grow() {
    const t = new Float32Array(this.t.length * 2), q = new Float32Array(this.n * 2), w = new Uint8Array(this.n * 2);
    t.set(this.t); q.set(this.q); w.set(this.two); this.t = t; this.q = q; this.two = w;
  }

  larger(least: number) {
    const f = new Faces(), floor = 4 * least * least;
    for (let i = 0; i < this.n; i++) {
      if (this.q[i] < floor) continue;
      if (f.n === f.q.length) f.grow();
      f.t.set(this.t.subarray(i * 9, i * 9 + 9), f.n * 9); f.q[f.n] = this.q[i]; f.two[f.n++] = this.two[i];
    }
    return f;
  }

  *clear(openings: Openings): Generator<void> {
    const T = this.t;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      if (i % 4000 === 3999) yield;
      const o = i * 9;
      if (openings.hold(T, o)) continue;
      if (k !== i) { T.copyWithin(k * 9, o, o + 9); this.q[k] = this.q[i]; this.two[k] = this.two[i]; }
      k++;
    }
    this.n = k;
  }

  patches(most: number, size?: number): Generator<void, Patch[]> { return patching(this.t, this.two, this.n, most, size); }
}

const DEEP = 0.45, RIM = 0.05;

class Opening {
  x: number; y: number; z: number; r2: number;
  private nx: number; private nz: number; private hw: number; private hh: number;
  constructor(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
    this.x = x; this.y = y; this.z = z; this.nx = nx; this.nz = nz; this.hw = w / 2 + RIM; this.hh = h / 2 + RIM;
    this.r2 = this.hw * this.hw + this.hh * this.hh + DEEP * DEEP;
  }
  holds(T: ArrayLike<number>, o: number) {
    const dx = T[o] - this.x, dy = T[o + 1] - this.y, dz = T[o + 2] - this.z;
    return Math.abs(dy) <= this.hh && Math.abs(dx * this.nx + dz * this.nz) <= DEEP && Math.abs(dz * this.nx - dx * this.nz) <= this.hw;
  }
}

const SPAN = 4;
const spanKey = (x: number, z: number) => (Math.floor(x / SPAN) + 8192) * 16384 + Math.floor(z / SPAN) + 8192;

class Openings {
  private at = new Map<number, Opening[]>();
  add(q: Opening) {
    const r = Math.sqrt(q.r2);
    for (let x = Math.floor((q.x - r) / SPAN); x <= Math.floor((q.x + r) / SPAN); x++) for (let z = Math.floor((q.z - r) / SPAN); z <= Math.floor((q.z + r) / SPAN); z++) {
      const k = (x + 8192) * 16384 + z + 8192, l = this.at.get(k);
      if (l) l.push(q); else this.at.set(k, [q]);
    }
  }
  hold(T: ArrayLike<number>, o: number) {
    const l = this.at.get(spanKey(T[o], T[o + 2]));
    if (l) for (let i = 0; i < l.length; i++) { const q = l[i]; if (q.holds(T, o) && q.holds(T, o + 3) && q.holds(T, o + 6)) return true; }
    return false;
  }
}

function* openingsOf(job: Job): Generator<void, Openings> {
  const out = new Openings();
  for (const w of job.windows) out.add(new Opening(w.x, w.y, w.z, w.nx, w.nz, w.w, w.h));
  for (const { g, m } of job.glass) {
    for (const q of findPanes(placed(g, m), g.idx, { min: 0.1, gap: 0.15, both: true })) {
      if (q.n[1] === 0 && q.h >= 0.3) out.add(new Opening(q.c[0], q.c[1], q.c[2], q.n[0], q.n[2], q.w, q.h));
    }
    yield;
  }
  return out;
}

export interface Pieces { boxes: Float32Array; n: number }

const PIECE = 2, MOST_PIECES = 48;

export function* piecesOf(g: Shape, M: ArrayLike<number>, pad: number): Generator<void, Pieces | null> {
  const W = placed(g, M), idx = g.idx, count = Math.floor((idx ? idx.length : W.length / 3) / 3);
  if (!count) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < W.length; i += 3) {
    const x = W[i], y = W[i + 1], z = W[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
  let size = PIECE;
  while ((sx / size + 1) * (sz / size + 1) * (sy / (size * 1.5) + 1) > 4096) size *= 1.5;
  const nx = Math.floor(sx / size) + 1, ny = Math.floor(sy / (size * 1.5)) + 1, nz = Math.floor(sz / size) + 1, cells = nx * ny * nz;
  const G = new Float32Array(cells * 6), used = new Int32Array(cells).fill(-1), list: number[] = [];
  for (let t = 0; t < count; t++) {
    if (t % (STEP / 3) === STEP / 3 - 1) yield;
    const i = t * 3, a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
    const ax = Math.min(W[a], W[b], W[c]), bx = Math.max(W[a], W[b], W[c]), ay = Math.min(W[a + 1], W[b + 1], W[c + 1]), by = Math.max(W[a + 1], W[b + 1], W[c + 1]);
    const az = Math.min(W[a + 2], W[b + 2], W[c + 2]), bz = Math.max(W[a + 2], W[b + 2], W[c + 2]);
    const k = (Math.min(nz - 1, Math.floor(((az + bz) / 2 - z0) / size)) * ny + Math.min(ny - 1, Math.floor(((ay + by) / 2 - y0) / (size * 1.5)))) * nx + Math.min(nx - 1, Math.floor(((ax + bx) / 2 - x0) / size));
    let u = used[k];
    if (u < 0) { u = used[k] = list.length * 6; list.push(k); G[u] = ax; G[u + 1] = ay; G[u + 2] = az; G[u + 3] = bx; G[u + 4] = by; G[u + 5] = bz; continue; }
    if (ax < G[u]) G[u] = ax; if (ay < G[u + 1]) G[u + 1] = ay; if (az < G[u + 2]) G[u + 2] = az;
    if (bx > G[u + 3]) G[u + 3] = bx; if (by > G[u + 4]) G[u + 4] = by; if (bz > G[u + 5]) G[u + 5] = bz;
  }
  let boxes = G.slice(0, list.length * 6);
  if (list.length > MOST_PIECES) boxes = gather(boxes, list.length, MOST_PIECES);
  for (let i = 0; i < boxes.length; i += 6) for (let d = 0; d < 3; d++) { boxes[i + d] -= pad; boxes[i + 3 + d] += pad; }
  return { boxes, n: boxes.length / 6 };
}

function eachCopy({ box: B, at: A, m: M }: Copies, pad: number): Pieces {
  const n = A.length / 16, boxes = new Float32Array(n * 6), e = new Float64Array(16);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) e[c + r] = M[r] * A[i * 16 + c] + M[4 + r] * A[i * 16 + c + 1] + M[8 + r] * A[i * 16 + c + 2] + M[12 + r] * A[i * 16 + c + 3];
    const o = i * 6;
    boxes[o] = boxes[o + 1] = boxes[o + 2] = Infinity; boxes[o + 3] = boxes[o + 4] = boxes[o + 5] = -Infinity;
    for (let k = 0; k < 8; k++) {
      const x = B[k & 1 ? 3 : 0], y = B[k & 2 ? 4 : 1], z = B[k & 4 ? 5 : 2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      for (let d = 0; d < 3; d++) {
        const v = (e[d] * x + e[4 + d] * y + e[8 + d] * z + e[12 + d]) * w;
        if (v - pad < boxes[o + d]) boxes[o + d] = v - pad;
        if (v + pad > boxes[o + 3 + d]) boxes[o + 3 + d] = v + pad;
      }
    }
  }
  return { boxes, n };
}

function gather(B: Float32Array, n: number, most: number) {
  const bound = (ids: number[]) => {
    const r = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const i of ids) for (let d = 0; d < 3; d++) { r[d] = Math.min(r[d], B[i * 6 + d]); r[d + 3] = Math.max(r[d + 3], B[i * 6 + d + 3]); }
    return r;
  };
  const span = (r: number[]) => Math.max(r[3] - r[0], r[4] - r[1], r[5] - r[2]);
  const all = Array.from({ length: n }, (_, i) => i), groups = [{ ids: all, r: bound(all) }];
  while (groups.length < most) {
    let best = -1, wide = 0;
    for (let i = 0; i < groups.length; i++) { const s = groups[i].ids.length > 1 ? span(groups[i].r) : 0; if (s > wide) { wide = s; best = i; } }
    if (best < 0) break;
    const { ids, r } = groups[best], e = [r[3] - r[0], r[4] - r[1], r[5] - r[2]], d = e.indexOf(Math.max(...e));
    ids.sort((i, j) => B[i * 6 + d] + B[i * 6 + d + 3] - B[j * 6 + d] - B[j * 6 + d + 3]);
    const l = ids.slice(0, ids.length >> 1), h = ids.slice(ids.length >> 1);
    groups[best] = { ids: l, r: bound(l) }; groups.push({ ids: h, r: bound(h) });
  }
  return Float32Array.from(groups.flatMap((g) => g.r));
}

const CELL = 0.04, INSET = 1;

export function doorCover(F: Faces, M: ArrayLike<number>, mirrored: boolean, inset = INSET): Patch[] {
  const { t: T, n, two } = F;
  if (!n) return [];
  const b = emptyBox();
  for (let i = 0; i < n * 9; i++) { const d = i % 3; if (T[i] < b[d]) b[d] = T[i]; if (T[i] > b[d + 3]) b[d + 3] = T[i]; }
  const u = b[3] - b[0] >= b[5] - b[2] ? 0 : 2, w = 2 - u, mid = (b[w] + b[w + 3]) / 2;
  const nx = Math.ceil((b[u + 3] - b[u]) / CELL), ny = Math.ceil((b[4] - b[1]) / CELL);
  if (nx < 4 || ny < 4 || nx * ny > 20000 || b[w + 3] - b[w] > 0.5) return [];
  const S = nx * 2, cover = [new Uint8Array(S * ny * 2), new Uint8Array(S * ny * 2)], k = 2 / CELL;
  for (let i = 0, f = 0; f < n; f++, i += 9) {
    const ax = (T[i + u] - b[u]) * k, ay = (T[i + 1] - b[1]) * k, bx = (T[i + 3 + u] - b[u]) * k, by = (T[i + 4] - b[1]) * k, cx = (T[i + 6 + u] - b[u]) * k, cy = (T[i + 7] - b[1]) * k;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    const e = -1e-3 * Math.abs(area), sg = area > 0 ? 1 : -1, C = cover[sg > 0 ? 0 : 1], D = two[f] ? cover[sg > 0 ? 1 : 0] : C;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(ny * 2 - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (((bx - ax) * (py - ay) - (by - ay) * (px - ax)) * sg >= e && ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * sg >= e && ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * sg >= e) C[y * S + x] = D[y * S + x] = 1;
    }
  }
  const out: number[] = [];
  const put = (x: number, y: number) => {
    const a = b[u] + x * CELL, X = u === 0 ? a : mid, Y = b[1] + y * CELL, Z = u === 0 ? mid : a, k = 1 / (M[3] * X + M[7] * Y + M[11] * Z + M[15]);
    out.push((M[0] * X + M[4] * Y + M[8] * Z + M[12]) * k, (M[1] * X + M[5] * Y + M[9] * Z + M[13]) * k, (M[2] * X + M[6] * Y + M[10] * Z + M[14]) * k);
  };
  cover.forEach((C, side) => {
    const full = new Uint8Array(nx * ny), keep = new Uint8Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * 2 * S + x * 2; full[y * nx + x] = C[i] & C[i + 1] & C[i + S] & C[i + S + 1]; }
    for (let y = inset; y < ny - inset; y++) for (let x = inset; x < nx - inset; x++) {
      let on = 1;
      for (let j = -inset; j <= inset && on; j++) for (let i = -inset; i <= inset; i++) if (!full[(y + j) * nx + x + i]) { on = 0; break; }
      keep[y * nx + x] = on;
    }
    const ccw = (side === 0) !== mirrored;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      if (!keep[y * nx + x]) continue;
      let x1 = x + 1, y1 = y + 1;
      while (x1 < nx && keep[y * nx + x1]) x1++;
      rows: for (; y1 < ny; y1++) for (let i = x; i < x1; i++) if (!keep[y1 * nx + i]) break rows;
      for (let j = y; j < y1; j++) keep.fill(0, j * nx + x, j * nx + x1);
      if ((x1 - x) * (y1 - y) < 16) continue;
      const l = ccw ? x : x1, r = ccw ? x1 : x;
      put(l, y); put(r, y); put(r, y1); put(l, y); put(r, y1); put(l, y1);
    }
  });
  if (!out.length) return [];
  const c = out.length / 9;
  return patch(Float32Array.from(out), new Uint8Array(c), c, Infinity, 1e4);
}

export function* build(job: Job): Generator<void, Built> {
  const faces = new Map<number, Faces>(), out = new Faces(), leaves = new Map<number, Faces>();
  for (const s of job.solids) {
    if (s.kind === DOOR) {
      let d = leaves.get(s.door);
      if (!d) leaves.set(s.door, (d = new Faces()));
      yield* d.add(s.g, s.m, s.flip, s.both, 1e-6);
      continue;
    }
    if (s.kind === OUTER) yield* out.add(s.g, s.m, s.flip, s.both, OUT_LEAST);
    else {
      let f = faces.get(s.floor);
      if (!f) faces.set(s.floor, (f = new Faces()));
      yield* f.add(s.g, s.m, s.flip, s.both, SHELL_LEAST);
    }
    yield;
  }
  const fixed = new Map<number, Patch[]>(), coarse: [number, Patch[]][] = [], cuts: [number, Cut[]][] = [], box = emptyBox();
  const doors: (Built['doors'][number] & { whole: Float32Array })[] = [], pieces: (Pieces | null)[] = [];
  const result = (): Built => ({ fixed: [...fixed], coarse, cuts, doors: doors.map(({ door, patches, cuts }) => ({ door, patches, cuts })), box, pieces });
  const openings = yield* openingsOf(job);
  yield* out.clear(openings);
  for (const [k, f] of faces) {
    yield* f.clear(openings);
    const patches = yield* f.patches(SHELL_MOST);
    fixed.set(k, patches);
    for (const p of patches) widen(box, p.box);
    if (k >= 0 && faces.size > 1) coarse.push([k, yield* f.larger(BESIDE_LEAST).patches(SHELL_MOST)]);
    yield;
  }
  if (!fixed.size) return result();
  fixed.set(-1, [...(fixed.get(-1) ?? []), ...(yield* out.patches(OUT_MOST, 8))]);
  yield;
  for (const [i, f] of leaves) {
    const { floor, m, mirrored } = job.doors[i], patches = doorCover(f, m, mirrored);
    if (!patches.length) continue;
    const all = floor >= 0 && faces.has(floor) ? doorCover(f, m, mirrored, 0) : [], whole = new Float32Array(all.reduce((n, p) => n + p.n, 0) * 9);
    let k = 0;
    for (const p of all) for (let j = 0; j < p.n; j++, k++) whole.set(p.t.subarray(j * STRIDE, j * STRIDE + 9), k * 9);
    doors.push({ door: i, patches, whole, cuts: [] });
    yield;
  }
  for (const [o, f] of faces) {
    if (o < 0) continue;
    const l = job.floors[o], made: Cut[] = [], n = f.n + out.n, t = new Float32Array(n * 9), two = new Uint8Array(n);
    t.set(f.t.subarray(0, f.n * 9)); t.set(out.t.subarray(0, out.n * 9), f.n * 9); two.set(f.two.subarray(0, f.n)); two.set(out.two.subarray(0, out.n), f.n);
    for (const c of cutsOf(l.y, l.clear)) { made.push(cutFaces(t, two, n, c.y, c.lo, c.hi)); yield; }
    for (const d of doors) if (job.doors[d.door].floor === o) {
      const side = new Uint8Array(d.whole.length / 9);
      d.cuts = made.map((c) => lengthen(cutFaces(d.whole, side, side.length, c.y, c.lo, c.hi), 0.06));
      d.whole = new Float32Array(0);
    }
    cuts.push([o, made]);
  }
  for (const j of job.judged) { pieces.push('at' in j ? eachCopy(j, PAD) : yield* piecesOf(j.g, j.m, PAD)); yield; }
  return result();
}

type Series = Float32Array | Float64Array | Uint8Array;
type Slot = [Record<string, Series>, string];

export function pack(b: Built): ArrayBuffer {
  const slots: Slot[] = [], add = (o: object, ...keys: string[]) => { for (const k of keys) slots.push([o as Record<string, Series>, k]); };
  const patches = (l: Patch[]) => { for (const p of l) add(p, 't', 'box'); }, cuts = (l: Cut[]) => { for (const c of l) add(c, 's', 'two', 'groups'); };
  add(b, 'box');
  for (const [, l] of b.fixed) patches(l);
  for (const [, l] of b.coarse) patches(l);
  for (const [, l] of b.cuts) cuts(l);
  for (const d of b.doors) { patches(d.patches); cuts(d.cuts); }
  for (const p of b.pieces) if (p) add(p, 'boxes');
  const room = (a: Series) => Math.ceil(a.byteLength / 8) * 8;
  let size = 0, at = 0;
  for (const [o, k] of slots) size += room(o[k]);
  const buf = new ArrayBuffer(size), bytes = new Uint8Array(buf);
  for (const [o, k] of slots) {
    const a = o[k];
    bytes.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    o[k] = new (a.constructor as Float32ArrayConstructor)(buf, at, a.length);
    at += room(a);
  }
  return buf;
}
