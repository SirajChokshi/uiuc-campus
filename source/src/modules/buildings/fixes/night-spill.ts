
import { SURF } from '../mesh.ts';
import { MODE, ROOM } from '../style.ts';
import { MEMBER, PANE, SKIN } from '../realism/facades.ts';
import { LONE_BELOW, loneRows } from '../realism/lone-panes.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { isClad, unlift } from '../realism/fvl/save-tex/clad-tag.ts';

const LONE_CELL = 6, LONE_X = 7.13, LONE_Z = 3.71;
export const SPILL_TAG = 1 << 17;
export const RUN_TEXELS = 4, RUNS_PER_ROW = 256, RUN_ROWS = 64, RUN_MAX = 24;

const ROW = 32;

export interface SpillMesh { f: Float32Array; c: Uint8Array; idx: Uint32Array; from: number; to: number;   tagged?(v0: number, v1: number): void }

export class SpillTable {
  private styles: Float32Array;
  private data: Float32Array;
  private changed: (from: number, to: number) => void;
  private known = new Map<string, number>();
  private keys: string[] = [];
  private next = 0;
  readonly top: number;
  constructor(styles: Float32Array, all: Float32Array, top: number, changed: (from: number, to: number) => void) {
    this.styles = styles; this.top = top; this.changed = changed;
    const from = top * RUNS_PER_ROW * RUN_TEXELS * 4;
    this.data = all.subarray(from, from + RUN_ROWS * RUNS_PER_ROW * RUN_TEXELS * 4);
  }
  fit(m: SpillMesh) { return fitSpill(this, this.styles, m); }
  add(run: Run) {
    const key = `${Math.round(run.x * 50)},${Math.round(run.y * 50)},${Math.round(run.z * 50)},${run.ridX},${run.ridY},${run.span},${run.n},${run.mask},${run.seed.toFixed(2)}`;
    let i = this.known.get(key);
    if (i !== undefined) return i;
    i = this.next; this.next = (i + 1) % (RUNS_PER_ROW * RUN_ROWS);
    if (this.keys[i] !== undefined) this.known.delete(this.keys[i]);
    this.keys[i] = key; this.known.set(key, i);
    const code = run.room + run.span * 4 + (run.n - 1) * 64 + run.first * 2048;
    this.data.set([run.x, run.y, run.z, run.nx, run.nz, run.pitch, run.ridX, run.ridY, run.seed, run.lit, code, run.mask, run.hw, run.hh, run.reach, 0], i * 16);
    const row = this.top + Math.floor(i / RUNS_PER_ROW);
    this.changed(row, row + 1);
    return i;
  }
  read(i: number) { return this.data.subarray(i * 16, i * 16 + 16); }
}

const decked = new WeakSet<object>();
export const noteDeck = (model: object) => { decked.add(model); };
export const hasDecks = (model: object) => decked.has(model);

export const runOf = (bay: number) => (bay <= -SPILL_TAG ? -bay - SPILL_TAG : -1);

interface Run { x: number; y: number; z: number; nx: number; nz: number; pitch: number; ridX: number; ridY: number; first: number; span: number; n: number; mask: number; seed: number; lit: number; room: number; hw: number; hh: number; reach: number }

interface Grid {
  nx: number; nz: number; o: number; du: number; dv: number; bay: number; fh: number; w: number; h: number; sill: number;
  seed: number; lit: number; room: number; span: number; lone: boolean; cont: boolean; carved: boolean;
  cells: Map<number, Door>;
}
interface Door { g: Grid; i: number; j: number; x: number; y: number; z: number; hidden: boolean }
interface Face { v0: number; v1: number; nx: number; ny: number; nz: number; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; area: number; deck: boolean }
interface Nook { g: Grid; j: number; s0: number; s1: number; floor: number; ceil: number; depth: number; lo: number; hi: number }

const cellKey = (i: number, j: number) => (j + 512) * 8192 + i + 4096;
const SQ = 4, sq = (x: number, z: number, y: number) => ((x + 2048) * 4096 + z + 2048) * 256 + y + 64;
function put<T>(at: Map<number, T[]>, key: number, v: T) { const L = at.get(key); if (L) L.push(v); else at.set(key, [v]); }
const has = (g: Grid, i: number, j: number) => { const c = g.cells.get(cellKey(i, j)); return !!c && !c.hidden; };

function* fitSpill(t: SpillTable, d: Float32Array, m: SpillMesh): Generator<void> {
  const { f, idx, from: i0, to: end } = m;
  const usable = (id: number) => {
    const r = id * ROW;
    if (r + ROW > d.length) return false;
    const mode = Math.round(d[r + 4]), room = Math.round(d[r + 18]);
    return !(Math.round(d[r + 11]) & (SKIN | MEMBER)) && d[r + 17] > 0.05 && d[r + 2] > 0.7 && (d[r + 27] <= 0.01 || d[r + 1] > 0.75) && mode !== MODE.parking && mode !== MODE.store && mode !== MODE.round &&
      (d[r + 27] > 0.01 ? d[r + 17] <= LONE_BELOW && d[r + 2] > 1.1 && (room === ROOM.home || (room === ROOM.office && d[r + 2] > 1.8)) : room === ROOM.home);
  };
  let seen = 0, good = false;
  for (let k = i0; k < end && !good; k += 3) {
    const id = Math.floor(unlift(f[idx[k] * 10 + 9]));
    if (id > 0 && id !== seen) { seen = id; good = usable(id); }
  }
  if (!good) return;

  const grids = new Map<number, Grid[]>(), doors = new Map<number, Door[]>(), lone: Door[] = [];
  const SQY = 3, keyAt = (x: number, y: number, z: number) => sq(Math.floor(x / SQ), Math.floor(z / SQ), Math.floor(y / SQY));
  const open = (g: Grid, i: number, j: number) => {
    const key = cellKey(i, j);
    if (g.cells.has(key)) return;
    const s = g.du + (i + 0.5) * g.bay, c: Door = { g, i, j, x: s * g.nz + g.o * g.nx, y: g.dv + j * g.fh + g.sill + g.h / 2, z: g.o * g.nz - s * g.nx, hidden: false };
    g.cells.set(key, c); put(doors, keyAt(c.x, c.y, c.z), c);
    if (g.lone) lone.push(c);
  };

  const faces: Face[] = [];
  let last: Grid | undefined, floors = 0;
  for (let k = i0, pause = i0 + 9000; k < end;) {
    if (k > pause) { pause = k + 9000; yield; }
    const A = idx[k], a = A * 10, style = isClad(f[a + 9]) ? 0 : unlift(f[a + 9]);
    let lo = Math.min(A, idx[k + 1], idx[k + 2]), hi = Math.max(A, idx[k + 1], idx[k + 2]);
    const start = k; k += 3;
    while (k < end) {
      const p = idx[k], q = idx[k + 1], r = idx[k + 2], l2 = Math.min(p, q, r), h2 = Math.max(p, q, r);
      if (h2 < lo || l2 > hi) break;
      if (l2 < lo) lo = l2; if (h2 > hi) hi = h2; k += 3;
    }
    const to = (hi + 1) * 10;
    if (style !== 0 && !((style === FIN.enamel || style === FIN.zinc) && f[a + 4] < -0.4)) {
      const bay = f[a + 8];
      if (style < 1 || !(bay > 0.3) || Math.abs(f[a + 4]) > 0.05) continue;
      const id = Math.floor(style);
      if (id !== seen) { seen = id; good = usable(id); }
      if (!good) continue;
      const l = Math.sqrt(f[a + 3] ** 2 + f[a + 5] ** 2) || 1, nx = f[a + 3] / l, nz = f[a + 5] / l;
      const o = f[a] * nx + f[a + 2] * nz, du = f[a] * nz - f[a + 2] * nx - f[a + 6], dv = f[a + 1] - f[a + 7];
      let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      for (let v = lo * 10; v < to; v += 10) { const u = f[v + 6], w = f[v + 7]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (w < w0) w0 = w; if (w > w1) w1 = w; }
      const r = id * ROW, single = d[r + 27] > 0.01;
      const like = (g: Grid) => Math.abs(g.o - o) < 0.05 && Math.abs(g.du - du) < 0.02 && Math.abs(g.dv - dv) < 0.02 && Math.abs(g.bay - bay) < 1e-3 && g.fh === d[r] && g.lit === d[r + 17] && Math.abs(g.nx - nx) + Math.abs(g.nz - nz) < 1e-3;
      const gk = d[r + 16];
      let g = single ? undefined : last && last.seed === gk && like(last) ? last : grids.get(gk)?.find(like);
      if (!g) {
        const mode = Math.round(d[r + 4]), room = Math.round(d[r + 18]), cont = (mode === MODE.ribbon || mode === MODE.curtain) && d[r + 27] > -1.5;
        const span = Math.max(1, Math.floor((cont ? (room > 1.5 ? 8 : room < 0.5 ? 6 : 4.5) : 3.4) / bay + 0.5));
        if (span > 15) continue;
        g = { nx, nz, o, du, dv, bay, fh: d[r], w: d[r + 1], h: d[r + 2], sill: d[r + 3], seed: gk, lit: d[r + 17], room, span, lone: single, cont, carved: (Math.round(d[r + 11]) & PANE) !== 0, cells: new Map() };
        if (!single) put(grids, gk, g);
      }
      if (single) { if (w1 - w0 > g.h * 0.8) open(g, Math.floor((u0 + 0.05) / bay), Math.floor((w0 + 0.05) / g.fh)); continue; }
      last = g;
      const slack = g.carved ? Math.min(g.w, bay) * 0.3 : 0, mid = g.sill + g.h / 2;
      for (let j = Math.floor(w0 / g.fh); j * g.fh + mid <= w1; j++) {
        if (j * g.fh + mid < w0) continue;
        for (let i = Math.ceil((u0 - slack) / bay - 0.5); (i + 0.5) * bay <= u1 + slack; i++) open(g, i, j);
      }
      continue;
    }
    if (f[a + 8] < -1000) continue;
    const surf = m.c[A * 4 + 3];
    if (surf === SURF.lamp || surf === SURF.foliage || surf === SURF.solar) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let v = lo * 10; v < to; v += 10) {
      const x = f[v], y = f[v + 1], z = f[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    if (dx + dy + dz - Math.max(dx, dy, dz) < 0.2) continue;
    const l = Math.sqrt(f[a + 3] ** 2 + f[a + 4] ** 2 + f[a + 5] ** 2) || 1, ny = f[a + 4] / l;
    const broad = y1 - y0 < (ny > 0 ? 0.1 : 1.2) && Math.max(x1 - x0, z1 - z0) > 1 && x1 - x0 + z1 - z0 > 1.8;
    let area = 0;
    if (Math.abs(ny) > 0.7 && broad) for (let c = start; c < k; c += 3) {
      const p = idx[c] * 10, q = idx[c + 1] * 10, r = idx[c + 2] * 10;
      area += 0.5 * Math.abs((f[q] - f[p]) * (f[r + 2] - f[p + 2]) - (f[q + 2] - f[p + 2]) * (f[r] - f[p]));
    }
    const deck = ny > 0.95 && area > 0.9;
    if (deck) floors++;
    faces.push({ v0: lo, v1: hi + 1, nx: f[a + 3] / l, ny, nz: f[a + 5] / l, x0, x1, y0, y1, z0, z1, area, deck });
  }
  if (!floors || !doors.size) return;
  yield;

  const around = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, out: Door[]) => {
    out.length = 0;
    for (let a = Math.floor(x0 / SQ); a <= Math.floor(x1 / SQ); a++) for (let b = Math.floor(z0 / SQ); b <= Math.floor(z1 / SQ); b++)
      for (let c = Math.floor(y0 / SQY); c <= Math.floor(y1 / SQY); c++) { const L = doors.get(sq(a, b, c)); if (L) for (const q of L) out.push(q); }
    return out;
  };
  const near: Door[] = [];
  for (const c of lone) for (const q of around(c.x - 4, c.x + 4, c.z - 4, c.z + 4, c.y - 2, c.y + 2, near)) {
    const g = c.g, back = (c.x - q.x) * g.nx + (c.z - q.z) * g.nz;
    if (!q.g.lone && back > -0.01 && back < 0.8 && q.g.nx * g.nx + q.g.nz * g.nz > 0.95 && Math.abs((q.x - c.x) * g.nz - (q.z - c.z) * g.nx) < (q.g.w + g.w) / 2 - 0.1 && Math.abs(q.y - c.y) < (q.g.h + g.h) / 2) q.hidden = true;
  }

  const B = { s0: 0, s1: 0, o0: 0, o1: 0 };
  const measure = (F: Face, g: Grid) => {
    let s0 = Infinity, s1 = -Infinity, o0 = Infinity, o1 = -Infinity;
    for (let v = F.v0 * 10, to = F.v1 * 10; v < to; v += 10) {
      const s = f[v] * g.nz - f[v + 2] * g.nx, o = f[v] * g.nx + f[v + 2] * g.nz - g.o;
      if (s < s0) s0 = s; if (s > s1) s1 = s; if (o < o0) o0 = o; if (o > o1) o1 = o;
    }
    B.s0 = s0; B.s1 = s1; B.o0 = o0; B.o1 = o1;
  };
  const along = (g: Grid, i: number) => g.du + (i + 0.5) * g.bay;
  const height = (g: Grid, j: number) => g.dv + j * g.fh + g.sill;

  const nooks: Nook[] = [];
  for (const F of faces) {
    if (!F.deck || Math.max(F.x1 - F.x0, F.z1 - F.z0) > 80) continue;
    const y = F.y1;
    let best: Door | undefined, score = -Infinity;
    for (const c of around(F.x0 - 1, F.x1 + 1, F.z0 - 1, F.z1 + 1, y + 0.3, y + 2.8, near)) {
      const g = c.g, rise = c.y - g.h / 2 - y;
      if (c.hidden || rise < -0.2 || rise > (g.lone ? 0.5 : 1.35) || c.y - y > 2.8) continue;
      measure(F, g);
      const s = along(g, c.i), deep = B.o1 - Math.max(B.o0, 0);
      if (s < B.s0 + 0.2 || s > B.s1 - 0.2 || B.o0 > (g.carved ? 0.9 : 0.3) || B.o0 < -0.4 || deep < (g.lone ? 0.4 : 0.65) || deep > 8 || B.s1 - B.s0 < 1.1) continue;
      const sc = (g.lone ? 10 : 0) - rise - B.o0 * 2 - Math.abs(s - (B.s0 + B.s1) / 2) * 0.05;
      if (sc > score) { score = sc; best = c; }
    }
    if (!best) continue;
    const { g, j } = best;
    measure(F, g);
    let lo = best.i, hi = best.i;
    if (!g.lone) for (const dir of [-1, 1]) for (let gap = 1; gap <= 3;) {
      const i = dir < 0 ? lo - gap : hi + gap, s = along(g, i);
      if (s < B.s0 + 0.2 || s > B.s1 - 0.2 || Math.abs(i - (dir < 0 ? hi : lo)) >= RUN_MAX) break;
      if (has(g, i, j)) { if (dir < 0) lo = i; else hi = i; gap = 1; } else gap++;
    }
    nooks.push({ g, j, s0: B.s0, s1: B.s1, floor: y, ceil: Math.max(height(g, j) + g.h + 1.1, y + 2.7), depth: B.o1, lo, hi });
  }
  if (!nooks.length) return;
  yield;

  const buckets = new Map<number, Face[]>(), taken = new Set<Face>();
  for (const F of faces) {
    const a0 = Math.floor(F.x0 / SQ), a1 = Math.floor(F.x1 / SQ), b0 = Math.floor(F.z0 / SQ), b1 = Math.floor(F.z1 / SQ), c0 = Math.floor(F.y0 / SQY), c1 = Math.floor(F.y1 / SQY);
    if ((a1 - a0 + 1) * (b1 - b0 + 1) * (c1 - c0 + 1) > 120) continue;
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) put(buckets, sq(a, b, c), F);
  }
  const seenIn = new Map<Face, Nook>();
  let done = 0;
  for (const k of nooks) {
    if (++done % 6 === 0) yield;
    const g = k.g, deep = Math.min(k.depth, 6), mid = (k.s0 + k.s1) / 2, head = height(g, k.j) + g.h;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of [k.s0 - 0.3, k.s1 + 0.3]) for (const o of [g.o - 0.5, g.o + deep + 0.4]) {
      const x = s * g.nz + o * g.nx, z = o * g.nz - s * g.nx;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const list: Face[] = [];
    let roof = Infinity, over = Infinity;
    for (let a = Math.floor(x0 / SQ); a <= Math.floor(x1 / SQ); a++) for (let b = Math.floor(z0 / SQ); b <= Math.floor(z1 / SQ); b++)
      for (let c = Math.floor((k.floor - 0.1) / SQY); c <= Math.floor((k.floor + 4.2) / SQY); c++) for (const F of buckets.get(sq(a, b, c)) ?? []) {
        if (F.x1 < x0 || F.x0 > x1 || F.z1 < z0 || F.z0 > z1 || F.y1 < k.floor - 0.1 || F.y0 > k.floor + 4.2 || seenIn.get(F) === k) continue;
        seenIn.set(F, k); list.push(F);
        if (F.area > 0.6 && F.y0 > k.floor + 1.8 && F.y1 > head - 0.3) {
          measure(F, g);
          if (Math.min(B.s1, k.s1) - Math.max(B.s0, k.s0) < 0.4 * (k.s1 - k.s0) || B.o1 < 0.5 || B.o0 > 1) continue;
          if (F.ny < 0) roof = Math.min(roof, F.y1); else over = Math.min(over, F.y0);
        }
      }
    k.ceil = roof < Infinity ? roof : Math.min(k.ceil, over - 0.1);
    let tag = 0;
    for (const F of list) {
      if (taken.has(F) || F.y0 < k.floor - 0.08 || F.y1 > k.ceil + 0.08) continue;
      const ground = f[F.v0 * 10 + 8];
      if (ground && Math.abs(F.ny) < 0.5 && F.y0 - ground < 2.5) continue;
      measure(F, g);
      if (B.s0 < k.s0 - 0.3 || B.s1 > k.s1 + 0.3 || B.o1 < -0.1 || B.o0 > deep + 0.1) continue;
      const side = F.nx * g.nz - F.nz * g.nx, out = F.nx * g.nx + F.nz * g.nz;
      const take = F.ny > 0.7 ? F.y1 < k.ceil - 0.2 && B.o1 > 0.15
        : F.ny < -0.5 ? B.o1 > 0.15 && F.y0 > k.floor + 0.3
        : Math.abs(side) > 0.6 ? B.o1 > 0.2 && B.o0 > -0.5 && B.o1 < deep + 0.4 && (mid - (B.s0 + B.s1) / 2) * side > 0
        : out < -0.6 ? B.o0 > 0.4 : out > 0.9 && B.o1 < 0.8 && k.depth < 6;
      if (!take) continue;
      if (!tag) tag = -(SPILL_TAG + t.add(runFor(k)));
      taken.add(F);
      for (let v = F.v0 * 10 + 8; v < F.v1 * 10; v += 10) f[v] = tag;
      m.tagged?.(F.v0, F.v1);
    }
  }
}

function runFor(k: Nook): Run {
  const g = k.g, s = g.du + (k.lo + 0.5) * g.bay, id = Math.floor((k.lo + 0.5) / g.span);
  let seed = g.seed, ridY = k.j;
  if (g.lone) {
    const ox = g.du * g.nz + g.o * g.nx, oz = g.o * g.nz - g.du * g.nx;
    seed += Math.floor(ox / LONE_CELL) * LONE_X + Math.floor(oz / LONE_CELL) * LONE_Z;
    ridY += loneRows(1, g.lit, g.room, g.dv);
  }
  let mask = 0;
  for (let i = k.lo; i <= k.hi; i++) if (has(g, i, k.j)) mask += 2 ** (i - k.lo);
  return {
    x: s * g.nz + g.o * g.nx, y: g.dv + k.j * g.fh + g.sill + g.h / 2, z: g.o * g.nz - s * g.nx, nx: g.nx, nz: g.nz, pitch: g.bay,
    ridX: id, ridY, first: k.lo - id * g.span, span: g.span, n: k.hi - k.lo + 1, mask, seed, lit: g.lit, room: g.room,
    hw: (g.cont ? g.bay : Math.min(g.w, g.bay)) / 2, hh: g.h / 2, reach: Math.min(4, Math.max(2.8, k.depth + 1.4)),
  };
}
