
import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import { RISER, SILL, TREAD, steps, type Step } from './walkin-dh.ts';
import { flights, stairs, type Flight } from './walkin-dh-view-hook.ts';

const CELL = 0.05;
const HALF = 0.2;
const SOFT = 0.1, GENTLE = 0.5;
const JOIN = 0.6;
export const BEYOND = 0.4;
const NEAR = 1.5, DEEP = 3.5;
const FINE = 0.06;
const CLIMB = 2.6, SLOWEST = 3.4;

interface V3 { x: number; y: number; z: number }

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function blur(a: Float64Array, half: number) {
  const n = Math.max(1, Math.round(half / CELL)), out = new Float64Array(a.length), last = a.length - 1;
  let sum = 0;
  for (let k = -n; k <= n; k++) sum += a[clamp(k, 0, last)];
  for (let i = 0; i <= last; i++) {
    out[i] = sum / (2 * n + 1);
    sum += a[Math.min(last, i + n + 1)] - a[Math.max(0, i - n)];
  }
  return out;
}

export class Stair {
  readonly f: Flight;
  readonly at: number[];
  readonly top: number[];
  readonly hi: number; readonly lo: number;
  readonly far: number; readonly deep: number;
  readonly half: number;
  readonly low: number; readonly high: number;
  readonly pace: number;
  readonly slope: boolean;
  private from: number;
  private body: Float64Array;
  private eyes: Float64Array;

  constructor(f: Flight) {
    this.f = f;
    const R = [...f.risers].filter((r) => Number.isFinite(r.t) && Number.isFinite(r.y)).sort((a, b) => b.t - a.t);
    this.at = R.map((r) => r.t); this.top = R.map((r) => r.y);
    this.half = Math.max(0.3, f.width / 2);
    this.low = Math.min(f.outY, f.inY, ...this.top); this.high = Math.max(f.outY, f.inY, ...this.top);
    const n = R.length, first = n ? this.at[0] : 0, last = n ? this.at[n - 1] : 0;
    let tall = 0;
    for (let i = 0; i < n; i++) tall = Math.max(tall, Math.abs(this.top[i] - (i ? this.top[i - 1] : f.outY)));
    this.slope = n > 1 ? tall < FINE : tall <= SILL + 1e-6;
    const gap = (i: number) => (i >= 0 && i < n - 1 ? this.at[i] - this.at[i + 1] : Infinity);
    const most = this.slope && n > 1 ? 1 : HALF;
    const reach = (i: number, side: number) => Math.min(most, (Number.isFinite(gap(side)) ? gap(side) : Math.min(gap(side === i ? i - 1 : i), 2 * most)) / 2);
    const up = R.map((_, i) => reach(i, i - 1)), down = R.map((_, i) => reach(i, i));
    this.hi = first + (up[0] ?? 0) + SOFT; this.lo = last - (down[n - 1] ?? 0) - SOFT;
    const soft = clamp((this.hi - this.lo) * 0.4, GENTLE, 0.9);
    this.far = this.hi + 2 * soft; this.deep = this.lo - 2 * soft;
    const count = Math.ceil((this.far - this.deep) / CELL) + 1, raw = new Float64Array(count);
    this.from = this.deep;
    for (let k = 0; k < count; k++) {
      const t = this.from + k * CELL;
      let y = f.outY, was = f.outY;
      for (let i = 0; i < n; i++) {
        const a = this.at[i] + up[i], b = this.at[i] - down[i];
        y += (this.top[i] - was) * clamp((a - t) / Math.max(1e-3, a - b), 0, 1);
        was = this.top[i];
      }
      raw[k] = y;
    }
    this.body = blur(raw, SOFT);
    this.eyes = blur(blur(this.body, soft), soft);
    let steep = 0;
    for (let k = 4; k < count; k++) steep = Math.max(steep, Math.abs(this.body[k] - this.body[k - 4]) / (4 * CELL));
    this.pace = n > 1 && steep > 0.2 ? Math.max(SLOWEST, CLIMB / steep) : Infinity;
  }

  get empty() { return !this.at.length; }
  get sill() { return this.slope && this.at.length < 2; }
  along(x: number, z: number) { const f = this.f; return (x - f.x) * f.nx + (z - f.z) * f.nz; }
  aside(x: number, z: number) { const f = this.f; return (z - f.z) * f.nx - (x - f.x) * f.nz; }
  point(t: number, s: number, y: number): V3 { const f = this.f; return { x: f.x + f.nx * t - f.nz * s, y, z: f.z + f.nz * t + f.nx * s }; }

  tread(t: number) {
    if (this.slope) return this.floor(t);
    let y = this.f.outY;
    for (let i = 0; i < this.at.length && t < this.at[i]; i++) y = this.top[i];
    return y;
  }
  private read(a: Float64Array, t: number) {
    const k = clamp((t - this.from) / CELL, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(k));
    return a[i] + (a[i + 1] - a[i]) * (k - i);
  }
  floor(t: number) { return this.read(this.body, t); }
  eye(t: number) { return this.read(this.eyes, t); }
  holds(x: number, y: number, z: number, more = 0, whole = false) {
    const t = this.along(x, z), hi = whole ? Math.max(this.hi, 0) : this.hi, lo = whole ? Math.min(this.lo, 0) : this.lo;
    return t <= hi + more && t >= lo - more && Math.abs(this.aside(x, z)) <= this.half + more && y > this.low - 1 && y < this.high + 1;
  }
}

const made = new WeakMap<Flight, Stair>();
export function stairOf(f: Flight): Stair | null {
  let s = made.get(f);
  if (!s) made.set(f, (s = new Stair(f)));
  return s.empty ? null : s;
}
const planned = new WeakMap<Step, { f: Flight | null; key: string; by: unknown }>();
function planOf(s: Step) {
  const key = `${s.outY}|${s.inY}|${s.outRun}|${s.inRun}|${s.width}`, had = planned.get(s);
  if (had && had.key === key && had.by === stairs.plan) return had.f;
  let f: Flight | null = null;
  try { f = stairs.plan?.(s) ?? null; } catch (e) { console.warn('[walkin] steps', e); }
  planned.set(s, { f, key, by: stairs.plan });
  return f;
}
export const anyStairs = () => flights.size > 0 || (!!stairs.plan && steps.size > 0);

export function stairAt(x: number, z: number, nx: number, nz: number, kind?: Flight['kind'], y?: number): Stair | null {
  if (!anyStairs()) return null;
  let best: Stair | null = null, low = Infinity;
  const score = (f: Pick<Flight, 'x' | 'z' | 'nx' | 'nz' | 'kind' | 'width' | 'outY' | 'inY'>) => {
    const dx = f.x - x, dz = f.z - z;
    if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || (kind && f.kind !== kind) || f.nx * nx + f.nz * nz < 0.8) return Infinity;
    if (y !== undefined && Math.abs(y - f.inY) > 2 && Math.abs(y - f.outY) > 2) return Infinity;
    const t = Math.abs(dx * nx + dz * nz), s = Math.abs(dz * nx - dx * nz);
    return t > DEEP || s > Math.max(NEAR, f.width / 2) ? Infinity : s * 2 + t * 0.5;
  };
  for (const f of flights.values()) { const k = score(f); if (k < low) { const s = stairOf(f); if (s) { best = s; low = k; } } }
  if (!best && stairs.plan) for (const q of steps.values()) {
    if (flights.has(q.id)) continue;
    const k = score(q);
    if (k < low) { const f = planOf(q), s = f && stairOf(f); if (s) { best = s; low = k; } }
  }
  return best;
}

const GRID = 8;
let grid = new Map<number, Stair[]>(), seen = -1;
const cell = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
function index() {
  seen = stairs.version; grid = new Map();
  for (const f of flights.values()) {
    const s = stairOf(f);
    if (!s) continue;
    const a = Math.max(s.hi, 0), b = Math.min(s.lo, 0), c = s.point((a + b) / 2, 0, 0), r = Math.hypot((a - b) / 2 + JOIN + 0.2, s.half + 0.5);
    for (let i = Math.floor((c.x - r) / GRID); i <= Math.floor((c.x + r) / GRID); i++) for (let j = Math.floor((c.z - r) / GRID); j <= Math.floor((c.z + r) / GRID); j++) {
      const k = cell(i, j), l = grid.get(k);
      if (l) l.push(s); else grid.set(k, [s]);
    }
  }
}
let live: Stair | null = null;
export function stairUnder(x: number, y: number, z: number, more = 0, whole = false): Stair | null {
  if (flights.size) {
    if (seen !== stairs.version) index();
    const l = grid.get(cell(Math.floor(x / GRID), Math.floor(z / GRID)));
    if (l) for (let i = 0; i < l.length; i++) if (l[i].holds(x, y, z, more, whole)) return l[i];
  }
  return live?.holds(x, y, z, more, whole) ? live : null;
}
export function leaveSteps(w: Way | null) { if (w && live && laid.get(w)?.s === live) live = null; }
export const treading = () => live !== null || flights.size > 0;

interface Laid { s: Stair; off: number; out: number; in: number; a: V3; b: V3; pace: number | undefined; na?: V3; nb?: V3; np?: number; floor: Way['floor']; free: Way['free'] }
const laid = new WeakMap<Way, Laid>();
export const stairOn = (w: Way | null | undefined) => (w ? laid.get(w)?.s ?? null : null);
export function spanOn(w: Way) { const L = laid.get(w); return L ? { hi: L.s.hi + L.off, lo: L.s.lo + L.off } : null; }

export function reachOver(s: Stair, x: number, z: number, nx: number, nz: number) {
  const off = (s.f.x - x) * nx + (s.f.z - z) * nz;
  if (s.sill) return { out: 0, in: 0 };
  return { out: Math.max(0, s.hi + off + BEYOND), in: Math.max(0, -(s.lo + off) + BEYOND) };
}

export function liftOff(w: Way) {
  const L = laid.get(w);
  if (!L) return;
  laid.delete(w);
  if (live === L.s) live = null;
  if (w.a === L.na) { w.out = L.out; w.a = L.a; }
  if (w.b === L.nb) { w.in = L.in; w.b = L.b; }
  if (w.pace === L.np) { if (L.pace === undefined) delete w.pace; else w.pace = L.pace; }
  if (L.floor === undefined) delete w.floor; else w.floor = L.floor;
  if (L.free === undefined) delete w.free; else w.free = L.free;
}

export function layOver(w: Way, s: Stair, ground?: (x: number, y: number, z: number) => number | undefined) {
  liftOff(w);
  if (w.nx === undefined || w.nz === undefined) return false;
  const nx = w.nx, nz = w.nz, m = w.m, off = (s.f.x - m.x) * nx + (s.f.z - m.z) * nz;
  const L: Laid = { s, off, out: w.out, in: w.in, a: w.a, b: w.b, pace: w.pace, floor: w.floor, free: w.free };
  laid.set(w, L);
  const hi = s.hi + off, lo = s.lo + off;
  const end = (e: V3, len: number, dir: number, edge: number, y: number): [V3, number] => {
    if (s.sill || len >= edge * dir + BEYOND - 0.05) return [e, len];
    const side = (e.z - m.z) * nx - (e.x - m.x) * nz;
    for (const more of [BEYOND, BEYOND / 2, 0]) {
      const want = edge * dir + more, t = want * dir;
      if (want <= len) break;
      const p = { x: m.x + nx * t - nz * side, y, z: m.z + nz * t + nx * side };
      if (!ground) return [p, want];
      const g = ground(p.x, y, p.z);
      if (g !== undefined) { p.y = g; return [p, want]; }
    }
    return [e, len];
  };
  const top = s.top[s.top.length - 1];
  [w.a, w.out] = end(w.a, w.out, 1, hi, s.f.outY);
  [w.b, w.in] = end(w.b, w.in, -1, lo, top);
  const from = -w.in - 0.5, n = Math.ceil((w.out + 0.5 - from) / CELL) + 1, ys: number[] = [];
  const da = w.a.y - s.floor(Math.min(w.out, hi) - off), db = w.b.y - s.floor(Math.max(-w.in, lo) - off);
  for (let i = 0; i < n; i++) {
    const t = from + i * CELL;
    let y = s.floor(t - off);
    const ja = clamp(w.out - hi, JOIN, 2 * JOIN), jb = clamp(lo + w.in, JOIN, 2 * JOIN);
    if (Math.abs(da) > 0.005) y += da * clamp((t - (w.out - ja)) / ja, 0, 1);
    if (Math.abs(db) > 0.005) y += db * clamp((-w.in + jb - t) / jb, 0, 1);
    ys.push(y);
  }
  w.floor = { from, step: CELL, y: ys };
  if (s.pace < Infinity) w.pace = Math.min(L.pace ?? Infinity, s.pace);
  L.na = w.a; L.nb = w.b; L.np = w.pace;
  const free = L.free;
  if (free) w.free = (x, y, z) => !s.holds(x, y, z) && free(x, y, z);
  live = s;
  return true;
}

 
const STRAY = 0.35;
export function eyeLift(w: Way | null | undefined, x: number, y: number, z: number) {
  const L = w && laid.get(w);
  if (!L) return 0;
  const s = L.s, t = s.along(x, z);
  if (t > s.far || t < s.deep || y < s.low - 0.5 || y > s.high + 0.8) return 0;
  const side = clamp(1 - (Math.abs(s.aside(x, z)) - s.half) / 1, 0, 1);
  return clamp(s.eye(t) - s.floor(t), -STRAY, STRAY) * side;
}

export class Lift {
  private w: Way | null = null;
  private owed = 0;
  private last = 0;
  step(w: Way | null | undefined, p: V3, dt: number) {
    const now = w && laid.has(w) ? w : null;
    if (now !== this.w) { this.owed += this.last - eyeLift(now, p.x, p.y, p.z); this.w = now; }
    this.owed *= Math.exp(-5 * Math.max(0, dt));
    if (Math.abs(this.owed) < 1e-3) this.owed = 0;
    return (this.last = eyeLift(now, p.x, p.y, p.z) + this.owed);
  }
  get idle() { return !this.w && !this.owed; }
  reset() { this.w = null; this.owed = this.last = 0; }
}

 
export function treadUnder(x: number, y: number, z: number): number | undefined {
  const s = stairUnder(x, y, z, 0.1, true);
  if (!s) return undefined;
  const h = s.tread(s.along(x, z));
  return Math.abs(h - y) < 0.45 ? h : undefined;
}
export function walkUnder(x: number, y: number, z: number): number | undefined {
  const s = stairUnder(x, y, z, 0, true);
  return s ? s.floor(s.along(x, z)) : undefined;
}

export function evenFlight(s: Step, landing = 0.3): Flight {
  const rise = s.inY - s.outY, n = Math.max(1, Math.ceil(Math.abs(rise) / RISER - 1e-6)), run = (n - 1) * TREAD;
  const start = s.outRun >= run + landing ? landing + run : -landing;
  return { id: s.id, kind: s.kind, x: s.x, z: s.z, nx: s.nx, nz: s.nz, width: s.width, outY: s.outY, inY: s.inY, risers: Array.from({ length: n }, (_, i) => ({ t: start - i * TREAD, y: s.outY + (rise * (i + 1)) / n })) };
}
