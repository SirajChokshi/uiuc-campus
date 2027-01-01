import { pressWear } from '../terrainfix/herofit/press.ts';
import type { XZ } from '../../../core/data.ts';
import { clipMesh } from '../cuts/clip.ts';
import type { Cuts } from '../cuts/plan.ts';
import { MOUTH, PEN_D, inPen, stands } from '../alleys.ts';
import { PAD_Y } from '../build-alleys.ts';
import { ROAD_Y, armPt, hwAt, inbound, isInner, isShared, laneAt, type Arm, type Junction, type Street } from '../layout.ts';
import { hasEdgeLine } from '../lane-paint.ts';
import { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { sample } from '../build-roads.ts';
import { L } from '../surfaces.ts';
import { Grid, Line, clamp, hashStr, inRing, lerp, noise, rng, smooth } from '../util.ts';
import { edgeSeed } from '../place-seed.ts';
import type { Terrain } from '../terrain.ts';
import { WearMarks } from '../nroad/marks.ts';
import { agedConcrete } from './roadwear-aged.ts';

export const STRIDE = 17;
export const SEG = 40;

export const M_LANE = 0, M_EDGE = 1, M_LINE = 2, M_STAIN = 3, M_PATCH = 4, M_SKID = 5, M_HALO = 6;
export const W_PATCH = 0, W_TAR = 1, W_ITEM = 2;
export const OIL = 0, DRIPS = 2, FATIGUE = 4, CRAZE = 6, STREAK = 8, SCUFF = 9, SMEAR = 10, MOTTLE = 11;
export const COVER = 0, GRATE = 3, VALVE = 5, HATCH = 6, SPALL = 7;

export const TAR_MIN = 0.015, TAR_MAX = 0.03;
export const TAR_SWELL = 0.2;
export const SEAM = 0.014;
export const COLLAR = 0.75;

const UNDER = 5.3, OVER = 6.6, LIFT = 0.003;
const LOOSELY = 30;

export interface Piece { v: Float32Array; i: Uint32Array; x: number; z: number; r: number }
type V4 = [number, number, number, number];

class Sheet extends Mesh {
  out: number[] = [];
  a: V4 = [0, 0, 0, 0]; b: V4 = [0, 0, 0, 0]; k: V4 = [1, 0, 1, UNDER];
  f: ((v: number) => number) | null = null;
  g: ((v: number) => [number, number]) | null = null;
  deck: ((x: number, z: number) => number) | null = null;
  constructor(t: Terrain) { super(t); this.snug = 0.001; this.bias = 5; }
  loose = false;
  set(a: V4, b: V4, bias = UNDER, f: Sheet['f'] = null) { this.a = a; this.b = b; this.k = [1, 0, 1, this.loose ? LOOSELY : bias]; this.f = f; this.g = null; return this; }
  override gv(x: number, y: number, z: number, u = x, w = z) {
    const { a, b, k } = this, g = this.g?.(w);
    this.out.push(x, y, z, u, w, a[0], a[1], a[2], a[3], this.f ? this.f(w) : b[0], g ? g[0] : b[1], g ? g[1] : b[2], b[3], k[0], k[1], k[2], k[3]);
    this.pos.push(x, y, z);
    return this.pos.length / 3 - 1;
  }
  override drape(p: number[][]) {
    if (!this.deck) return super.drape(p);
    const i0 = this.n;
    for (const q of p) this.gv(q[0], this.deck(q[0], q[1]) + q[4], q[1], q[2], q[3]);
    for (let k = 1; k < p.length - 1; k++) this.up(i0, i0 + k, i0 + k + 1);
  }
  quadAt(x: number, z: number, dx: number, dz: number, w: number, l: number, lift: number, uv: (p: number, q: number) => [number, number] = (p, q) => [p, q], flip = false) {
    const rx = -dz, rz = dx, s = flip ? -1 : 1;
    this.k = [rx * s, rz * s, s, this.k[3]];
    const P = (p: number, q: number) => { const [u, v] = uv(flip ? 1 - p : p, q); return [x + rx * (p - 0.5) * w + dx * (q - 0.5) * l, z + rz * (p - 0.5) * w + dz * (q - 0.5) * l, u, v, lift]; };
    const n = this.deck ? Math.ceil(l / 4) : 1;
    for (let k = 0; k < n; k++) this.drape([P(0, k / n), P(1, k / n), P(1, (k + 1) / n), P(0, (k + 1) / n)]);
  }
  ribbon(p: XZ[], h: number, lift: number, v0 = 0) {
    if (p.length < 2) return;
    const ln = new Line(p);
    let prev: number[][] | null = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l * h, nz = (b[0] - a[0]) / l * h, [x, z] = p[i], s = ln.s[i] + v0;
      const cur = [[x - nx, z - nz, -h, s, lift], [x + nx, z + nz, h, s, lift]];
      if (prev) this.drape([prev[0], prev[1], cur[1], cur[0]]);
      prev = cur;
    }
  }
  piece(): Piece | null {
    if (!this.idx.length) return null;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < this.pos.length; k += 3) { x0 = Math.min(x0, this.pos[k]); x1 = Math.max(x1, this.pos[k]); z0 = Math.min(z0, this.pos[k + 2]); z1 = Math.max(z1, this.pos[k + 2]); }
    return { v: new Float32Array(this.out), i: new Uint32Array(this.idx), x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
  }
}

const UNDER_LIT = 0, TONE = 1, OVER_LIT = 2;
export type Layers = (Piece | null)[];

function uncut(p: Piece | null, C: Cuts): Piece | null {
  const cells = p ? C.openings(p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r) : [];
  if (!p || !cells.length) return p;
  const n = p.v.length / STRIDE, pos = new Float32Array(n * 3), rest = new Float32Array(n * (STRIDE - 3));
  for (let k = 0; k < n; k++) { pos.set(p.v.subarray(k * STRIDE, k * STRIDE + 3), k * 3); rest.set(p.v.subarray(k * STRIDE + 3, (k + 1) * STRIDE), k * (STRIDE - 3)); }
  const m = clipMesh({ pos, rest, idx: p.i }, cells, C.grade)!;
  if (!m.idx.length) return null;
  const v = new Float32Array((m.pos.length / 3) * STRIDE);
  for (let k = 0; k < v.length / STRIDE; k++) { v.set(m.pos.subarray(k * 3, k * 3 + 3), k * STRIDE); v.set(m.rest.subarray(k * (STRIDE - 3), (k + 1) * (STRIDE - 3)), k * STRIDE + 3); }
  return { ...p, v, i: m.idx };
}

export const ASPHALT = 0, CONCRETE = 1, BRICK = 2, LOOSE = 3;
export function kindOf(st: { s: { layer: number } }) {
  const l = st.s.layer;
  return l === L.asphalt ? ASPHALT : l === L.concrete || l === L.sidewalk || l === L.cast || l === L.stone ? CONCRETE : l === L.pavers || l === L.pavers_grey || l === L.brick ? BRICK : l === L.gravel || l === L.dirt ? LOOSE : -1;
}

export function wears(st: Street) {
  const k = kindOf(st);
  return st.e.line.len - st.end[1].trim - st.end[0].trim >= 0.5 && !st.inLot && k >= 0 && !(st.minor && k === LOOSE) && !(st.e.kind === 'service' && st.e.tags.service === 'driveway');
}

export interface Lane { c: number; d: number }
export interface Character {
  kind: number;
  age: number;
  use: number;
  sealed: boolean;
  seed: number;
  lanes: Lane[];
  left: number; count: number;
}

const DEFAULT_USE: Record<string, number> = { primary: 0.95, secondary: 0.85, tertiary: 0.7, busway: 0.9, residential: 0.4, service: 0.3 };

export function characterOf(st: Street): Character {
  const e = st.e, way = (e.road.name ?? e.road.id).replace(/^(North|South|East|West) /, '');
  const [x, z] = e.line.pt(e.line.len / 2);
  const R = rng(hashStr(way) ^ Math.imul(Math.floor(x / 450) * 7919 + Math.floor(z / 450), 2654435761));
  const aadt = Number(e.tags.aadt) || 0, n = Math.max(1, st.nF + st.nB);
  const use = aadt > 0 ? clamp(0.15 + Math.log10(Math.max(100, (aadt / n) * (e.oneway ? 0.6 : 1)) / 100) * 0.45, 0.2, 1) : DEFAULT_USE[e.kind] ?? 0.3;
  const gentle = e.rank >= 4 ? 0.12 : 0, neglect = e.rank <= 1 ? 0.2 : 0;
  const r = R(), kind = kindOf(st), worn = clamp((r < 0.15 ? 0.08 + r : 0.3 + r * 0.6 - gentle) + neglect, 0.05, 1);
  const age = kind === CONCRETE && e.rank >= 3 ? (agedConcrete(e.road.name, z) ? 0.7 + r * 0.15 : worn * 0.5) : worn;
  const lanes: Lane[] = [], lw = st.laneW;
  let left: number, count: number;
  if (e.oneway) {
    left = st.mid - (st.nF * lw) / 2; count = st.nF;
    for (let i = 0; i < st.nF; i++) lanes.push({ c: left + (i + 0.5) * lw, d: 1 });
  } else if (e.hw < 2.6) {
    left = -lw / 2; count = 1; lanes.push({ c: 0, d: 0 });
  } else {
    left = st.mid - st.center - st.nB * lw; count = st.nB + st.nF + (st.center ? 1 : 0);
    for (let i = 0; i < st.nB; i++) lanes.push({ c: laneAt(st, -1, i), d: -1 });
    for (let i = 0; i < st.nF; i++) lanes.push({ c: laneAt(st, 1, i), d: 1 });
  }
  return { kind, age, use, sealed: R() < 0.5, seed: edgeSeed(e), lanes, left, count };
}

export function queueAt(st: Street, k: number): [number, number] {
  const c = st.end[k].ctl;
  if (c === 'none' || c === 'yield' || isInner(st)) return [0, 0];
  return c === 'signal' ? [45, 1] : [16, 0.75];
}
export const opens = (st: Street, k: number) => (!!st.end[k].junction && !(kindOf(st) === CONCRETE && kindOf(st.end[k].junction!) === CONCRETE)) || !!st.end[k].spur;
export const gaugeOf = (st: Street) => Math.min(0.82, st.laneW * 0.26);
export const JOINT = 4.57;
const aged = (C: Character) => C.kind === CONCRETE && C.age > 0.6;
export const jointsOf = (st: Street, C: Character) => (C.kind === CONCRETE && st.e.rank >= 3 && !st.minor ? ((C.seed % 100) / 100) * JOINT : -1);

export const MOST_CUTS = 4;
export interface Slabs {
    phase: number;
    cuts: number[];
    seed: number;
}

function stripes(st: Street): [number, boolean][] {
  const e = st.e, lw = st.laneW, C = st.center, out: [number, boolean][] = [];
  const first = st.mid - (e.oneway ? (st.nF * lw) / 2 : C + st.nB * lw);
  const left = st.bikes[0] ? st.bikes[0].inner + (st.bikes[0].gap ?? 0) : first, right = st.bikes[1] ? st.bikes[1].inner - (st.bikes[1].gap ?? 0) : first + (st.nF + st.nB) * lw + 2 * C;
  if (st.marked) {
    if (!e.oneway) for (const c of C ? [st.mid - C, st.mid + C] : [st.mid]) out.push([c, true]);
    if (e.oneway) for (let i = 1; i < st.nF; i++) out.push([first + i * lw, true]);
    else for (const d of [-1, 1]) for (let i = 1; i < (d < 0 ? st.nB : st.nF); i++) out.push([laneAt(st, d, i - 0.5), true]);
    for (const i of [0, 1]) if (hasEdgeLine(st, i, left, right)) out.push([i ? right : left, false]);
  }
  for (const i of [0, 1]) {
    const d = i ? 1 : -1, b = st.bikes[i];
    if (b) { out.push([b.inner, false], [b.inner + d * b.w, false]); if (b.gap) out.push([b.inner - d * b.gap, false]); }
    else if (st.park[i]) out.push([d * clamp((i ? right : -left) + 0.1, e.hw - 2.4, e.hw - 2.1), false]);
  }
  return out;
}

const slabbed = new WeakMap<Street, Slabs>();
const pourable = (st: Street) => st.s.layer === L.concrete && jointsOf(st, characterOf(st)) >= 0;
export function across(a: Arm): Arm | undefined {
  const j = a.st.end[a.end].junction;
  if (!j || j.y !== undefined || j.s.layer !== L.concrete) return undefined;
  const straightest = (p: Arm) => { let b: Arm | undefined, d = -0.9; for (const q of j.arms) { const c = p.dx * q.dx + p.dz * q.dz; if (c < d && pourable(q.st)) { d = c; b = q; } } return b; };
  const b = straightest(a);
  return b && straightest(b) === a ? b : undefined;
}
const onward = (st: Street, k: number) => {
  const { next, junction } = st.end[k];
  if (next) return pourable(next.st) ? next : undefined;
  const a = junction?.arms.find((q) => q.st === st && q.end === k);
  return a && across(a);
};

export function slabsOf(st: Street): Slabs | null {
  const had = slabbed.get(st);
  if (had || !pourable(st)) return had ?? null;
  const seen = new Set([st]);
  let root = st;
  for (const q of seen) {
    if (q.e.i < root.e.i) root = q;
    for (const k of [0, 1]) { const n = onward(q, k); if (n) seen.add(n.st); }
  }
  interface Part { st: Street; way: number; from: number }
  const run: Part[] = [{ st: root, way: 1, from: 0 }], done = new Set([root]);
  for (const fwd of [true, false]) for (let q = run[0]; ;) {
    const n = onward(q.st, fwd === (q.way > 0) ? 1 : 0);
    if (!n || done.has(n.st)) break;
    done.add(n.st);
    run.push(q = { st: n.st, way: (n.end === 0) === fwd ? 1 : -1, from: fwd ? q.from + q.st.e.line.len : q.from - n.st.e.line.len });
  }
  const total = run.reduce((t, q) => t + q.st.e.line.len, 0);
  let hw = 0, acc = 0;
  for (const q of [...run].sort((a, b) => a.st.e.hw - b.st.e.hw)) { hw = q.st.e.hw; if ((acc += q.st.e.line.len) >= total / 2) break; }
  const lines = run.flatMap((q) => stripes(q.st).map(([o, over]) => ({ o: o * q.way, over, w: q.st.e.line.len / total })));
  const n0 = 2 * hw < 4.4 ? 1 : Math.max(2, Math.round((2 * hw) / 3.5));
  const cuts: number[] = [], n = Math.min(n0, MOST_CUTS + 1), even = (2 * hw) / n;
  const crowd = (o: number) => lines.reduce((t, l) => { const d = Math.abs(o - l.o); return t + (l.over && d < 0.02 ? -1 : d < 0.5 ? 4 : d < 0.9 ? 2 * (0.9 - d) / 0.4 : 0) * l.w; }, 0);
  let prev = -hw;
  for (let i = 1; i < n; i++) {
    const want = -hw + i * even, tries = lines.filter((l) => l.over && Math.abs(l.o - want) < 0.9).map((l) => l.o);
    for (let k = 0; k <= 24; k++) tries.push(want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1);
    let o = want, low = Infinity;
    const least = Math.min(even * 0.8, 2.9);
    for (const t of tries) {
      if (t - prev < least || hw - t < least * (n - i) - 0.3) continue;
      const c = crowd(t) + 0.8 * Math.abs(t - want);
      if (c < low) { low = c; o = t; }
    }
    cuts.push(prev = o);
  }
  const C = characterOf(root), ph = jointsOf(root, C);
  for (const q of run) {
    const s = q.way > 0 ? ph - q.from : q.from + q.st.e.line.len - ph;
    const mine = cuts.filter((o) => Math.abs(o) < q.st.e.hw - 1.2).map((o) => o * q.way).sort((u, v) => u - v);
    slabbed.set(q.st, { phase: s - Math.floor(s / JOINT) * JOINT, cuts: mine, seed: C.seed % 97 });
  }
  return slabbed.get(st) ?? null;
}

export const jointSpan = (st: Street): [number, number] => [onward(st, 0) || st.end[0].junction ? st.end[0].trim - 1 : st.end[0].trim, st.e.line.len - st.end[1].trim + (onward(st, 1) || st.end[1].junction ? 1 : 0)];

const taper = (v0: number, len: number, k = 0.5) => (v: number) => clamp(Math.min(v - v0, v0 + len - v) / Math.min(k, len / 3), 0, 1);

function wander(R: () => number, a: XZ, b: XZ, amp: number, step = 0.45): XZ[] {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, n = Math.max(3, Math.ceil(l / step));
  const p1 = R() * 6, p2 = R() * 6, f1 = 0.5 + R() * 0.8, f2 = 1.7 + R() * 1.5, out: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = t * l, env = Math.sin(t * Math.PI) * 0.7 + 0.3;
    const o = (Math.sin(s * f1 + p1) * 0.6 + Math.sin(s * f2 + p2) * 0.3 + (R() - 0.5) * 0.5) * amp * env;
    out.push([a[0] + dx * t - (dz / l) * o, a[1] + dz * t + (dx / l) * o]);
  }
  return out;
}
export function bead(w: number, seed: number): (v: number) => [number, number] {
  const lo = TAR_MIN / (1 - TAR_SWELL), hi = TAR_MAX / (1 + TAR_SWELL), k = Math.floor(seed * 1000);
  return (v) => {
    const pour = noise(v * 0.6, 0.5, k) * 0.6 + noise(v * 2.3, 3.5, k) * 0.4, worn = noise(v * 0.45, 7.5, k) * 0.75 + noise(v * 1.9, 9.5, k) * 0.25;
    return [clamp(w * (0.7 + pour * 0.6), lo, hi), 0.7 + 0.3 * smooth(0.25, 0.65, worn)];
  };
}
const lengthOf = (p: XZ[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

interface Stop { s: number; side: number }

export class WearPlan {
  M: Model;
  detail: number;
  inlaid: (st: Street) => boolean = () => false;
  readonly marks: WearMarks;
  private chars = new Map<Street, Character>();
  private cache = new Map<string, Layers>();
  private stops = new Map<Street, Stop[]>();
  private covers = new Grid<XZ>(32);
  private drains = new Grid<XZ>(32);
  private rails = new Grid<XZ>(32);

  constructor(M: Model, detail = 1) {
    this.M = M; this.detail = detail; this.marks = new WearMarks(M, this);
    for (const c of M.covers) this.covers.add(c, c[0], c[1]);
    for (const p of M.input.props) if (p?.at && /storm_drain|manhole_drain/.test(p.kind)) this.drains.add(p.at, p.at[0], p.at[1]);
    for (const r of M.L.railX) this.rails.add([r.x, r.z], r.x, r.z);
    for (const s of M.input.stops ?? []) {
      if (!s?.at) continue;
      const h = M.g.near(s.at[0], s.at[1], 16, (e) => e.cls === 'drive' && !e.hidden && !M.L.streets[e.i].minor)[0];
      if (!h) continue;
      const st = M.L.streets[h.e.i], list = this.stops.get(st) ?? [];
      list.push({ s: h.s, side: h.off > 0 ? 1 : -1 });
      this.stops.set(st, list);
    }
  }
  char(st: Street) {
    let c = this.chars.get(st);
    if (!c) {
      c = characterOf(st);
      if (this.M.alleys?.streets.has(st)) { c.age = 0.8 + c.age * 0.2; c.use = Math.max(c.use, 0.6); }
      this.chars.set(st, c);
    }
    return c;
  }

  private sheets(): Sheet[] { return [new Sheet(this.M.t), new Sheet(this.M.t), new Sheet(this.M.t)]; }

  near(x: number, z: number, r: number): [string, () => Layers][] {
    const out: [string, () => Layers][] = [], M = this.M;
    for (const h of M.g.near(x, z, r + 10, (e) => e.cls === 'drive' && !e.hidden)) {
      const st = M.L.streets[h.e.i], lo = st.end[0].trim, hi = st.e.line.len - st.end[1].trim;
      if (!wears(st)) continue;
      const n = Math.ceil((hi - lo) / SEG);
      for (let k = 0; k < n; k++) {
        const a = lerp(lo, hi, k / n), b = lerp(lo, hi, (k + 1) / n);
        if (h.s < a - r - 20 || h.s > b + r + 20) continue;
        const [mx, mz] = st.e.line.pt((a + b) / 2);
        if (Math.hypot(mx - x, mz - z) < r + (b - a) / 2 + 10) out.push([`s${h.e.i}.${k}`, () => this.stretch(st, a, b, k, n)]);
      }
    }
    for (const j of M.L.jGrid.near(x, z, r)) if (!j.fill) out.push([`j${j.n.i}`, () => this.junction(j)]);
    const cell = 64;
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) out.push([`c${i}.${j}`, () => this.cell(i * cell, j * cell, cell)]);
    return out;
  }
  get(key: string, make: () => Layers) {
    let l = this.cache.get(key);
    if (l) { this.cache.delete(key); this.cache.set(key, l); return l; }
    this.marks.begin(); l = make(); this.marks.end(key);
    const C = this.M.cuts;
    if (C?.list.length) l = l.map((p) => uncut(p, C));
    if (this.M.input.press) l = l.map((p) => pressWear(p, this.M.input, STRIDE, (x, z) => this.M.t.at(x, z)));
    this.cache.set(key, l);
    if (this.cache.size > 900) this.cache.delete(this.cache.keys().next().value!);
    return l;
  }
  has(key: string) { return this.cache.has(key); }

  private stain(s: Sheet, slot: number, x: number, z: number, dx: number, dz: number, w: number, l: number, k: number, lift: number, flip = false, warm = 0) {
    s.set([M_STAIN, k, Math.floor(slot / 3), slot % 3], [warm, 0, 0, 0]);
    s.quadAt(x, z, dx, dz, w, l, lift, undefined, flip);
  }
  private item(s: Sheet, slot: number, x: number, z: number, dx: number, dz: number, w: number, l: number, lift: number, k = 1) {
    this.marks.item(slot, x, z, dx, dz, w, l);
    s.set([W_ITEM, slot, k, 0], [0, 0, 0, 0], OVER);
    s.quadAt(x, z, dx, dz, w, l, lift);
  }
  private cover(S: Sheet[], R: () => number, x: number, z: number, lift: number, kind: number, along: XZ, slot = -1) {
    const a = R() * 6.283, dx = Math.cos(a), dz = Math.sin(a), size = 0.78;
    if (slot < 0) slot = COVER + [0, 1, 2, 1, 0][Math.floor(R() * 5)];
    const ring = kind === ASPHALT && R() < 0.45;
    if (ring) {
      const u = R(), tone = 0.6 + R() * 0.35, round = R() < 0.7, half = round ? 0.5 + u * 0.1 : 0.52 + u * 0.14;
      this.patch(S, x, z, along[0], along[1], half, round ? half : half * 1.1, lift, tone, R() < 0.5 ? 1 : 0, round ? COLLAR : 0, R, ASPHALT);
    }
    const spread = 0.55 + R() * 0.5, grain = R() * 50;
    if (kind === CONCRETE) {
      this.patch(S, x, z, dx, dz, 0.75, 0.75, lift, 1.05, 0.4, COLLAR, () => grain / 50, CONCRETE);
    } else {
      S[TONE].set([M_HALO, 0.35, 0.36, spread], [grain, 0, 0, 0]);
      S[TONE].quadAt(x, z, dx, dz, 3, 3, lift, (p, q) => [(p - 0.5) * 3, (q - 0.5) * 3]);
    }
    this.item(S[OVER_LIT], slot, x, z, dx, dz, size, size, lift, 0.85 + R() * 0.3);
  }
  private under: [number, number, number] | null = null;
  private patch(S: Sheet[], x: number, z: number, dx: number, dz: number, hw: number, hl: number, lift: number, tone: number, seal: number, round: number, R: () => number, kind: number) {
    this.marks.patch(x, z, dx, dz, hw, hl, kind);
    const pad = 0.16, uv = (p: number, q: number): [number, number] => [(p * 2 - 1) * (hw + pad), (q * 2 - 1) * (hl + pad)], seed = R() * 90;
    if (kind === ASPHALT) {
      S[UNDER_LIT].set([W_PATCH, hw, hl, round], [tone, seal, round > 1 ? round - 1 : 0.15 + R() * 0.2, seed]);
      if (this.under) S[UNDER_LIT].k = [...this.under, UNDER];
      S[UNDER_LIT].quadAt(x, z, dx, dz, 2 * (hw + pad), 2 * (hl + pad), lift, uv);
    }
    else S[TONE].set([M_PATCH, hw, hl, round], [tone, seal, 0.1, seed]).quadAt(x, z, dx, dz, 2 * (hw + pad), 2 * (hl + pad), lift, uv);
  }
  private crack(S: Sheet[], p: XZ[], R: () => number, lift: number, sealed: boolean, k = 1) {
    const len = lengthOf(p), v0 = R() * 80;
    if (len < 0.4) return;
    if (sealed) {
      const w = 0.02 + R() * 0.004, tone = 1 + R() * 0.6, seed = R() * 60, m = S[UNDER_LIT];
      m.set([W_TAR, w, tone, seed], [1, w, 1, 0], UNDER, taper(v0, len, 0.3));
      m.g = bead(w, seed + v0);
      m.ribbon(p, TAR_MAX * 1.6 + 0.03, lift, v0);
    } else {
      const w = (0.007 + R() * 0.01) * k;
      S[TONE].set([M_LINE, (0.6 + R() * 0.25) * Math.min(1, k), w, R() * 60], [1, 1, 0, 0], UNDER, taper(v0, len, 0.5)).ribbon(p, 0.09, lift, v0);
    }
  }

  private stretch(st: Street, a: number, b: number, seg: number, segs: number): Layers {
    const M = this.M, lay = M.L, e = st.e, ln = e.line, C = this.char(st), kind = C.kind, S = this.sheets();
    const [, T, O] = S, len = ln.len, lo = st.end[0].trim, hi = len - st.end[1].trim;
    const R = rng(C.seed + seg * 7919), lift = (st.minor ? ROAD_Y - 0.008 : ROAD_Y) + LIFT, D = this.detail;
    if (st.prof) for (const s of S) s.deck = (x, z) => lay.deck(st, ln.probeAll(x, z).s);
    const paved = kind !== LOOSE, { age, use } = C;
    const soil = kind === CONCRETE && e.rank >= 3 ? (aged(C) ? 0.6 : 0.3) : 1;
    const at = (s: number, o: number) => ln.pt(s, o);
    const dir = (s: number, turn = 0): [number, number] => { const q = ln.at(s), c = Math.cos(turn), n = Math.sin(turn); return [q[2] * c - q[3] * n, q[3] * c + q[2] * n]; };
    const edge = (s: number, side: number) => hwAt(st, s) - (st.side[side > 0 ? 1 : 0].curb && !st.prof ? 0.42 : 0.1);
    const inside = (s: number, o: number, m = 0) => s >= lo + Math.min(m, 0.5) - 0.01 && s <= hi - Math.min(m, 0.5) + 0.01 && Math.abs(o) + m <= edge(s, o);
    const painted = (s: number, m: number) => st.cross.some((c) => c.style !== 'none' && Math.abs(c.s - s) < c.w / 2 + m);
    const blocked = (x: number, z: number) => (!!st.shared && !!lay.rival(st, x, z, 0.3, true)) || this.rails.some(x, z, 8, (r) => Math.hypot(r[0] - x, r[1] - z) < 8) || (!!st.minor && lay.onRoad(x, z, 0) && M.ground(x, z, -1e9).st !== st);
    const pick = () => C.lanes[Math.floor(R() * C.lanes.length)];
    const each = (every: number, f: (s: number) => void) => {
      if (!(every > 0) || !isFinite(every)) return;
      let n = (b - a) / every;
      while (R() < n) { f(a + R() * (b - a)); n -= 1; }
    };

    const queue = (s: number, d: number) => {
      let q = 0;
      for (const k of [0, 1]) {
        const en = st.end[k], [reach, w] = queueAt(st, k);
        if (!w || (d && d !== (k ? 1 : -1))) continue;
        const from = k ? len - en.stop - s : s - en.stop;
        if (from > -1) q = Math.max(q, (1 - smooth(4, reach, from)) * w);
      }
      return q;
    };
    const band = (m: Sheet, s0: number, s1: number, o0: (s: number) => number, o1: (s: number) => number, u0: number, u1: number, step = 6) => {
      const r = sample(st, s0, s1, step);
      const V = (i: number, o: number, u: number) => [r.p[i][0] + r.m[i][0] * o, r.p[i][1] + r.m[i][1] * o, u, r.s[i], lift];
      for (let i = 0; i < r.p.length - 1; i++) {
        const sa = r.s[i], sb = r.s[i + 1], A0 = o0(sa), A1 = o1(sa), B0 = o0(sb), B1 = o1(sb);
        const mid = at((sa + sb) / 2, (A0 + A1) / 2);
        if ((st.shared || st.minor) && blocked(mid[0], mid[1])) continue;
        m.drape([V(i, A0, u0), V(i, A1, u1), V(i + 1, B1, u1), V(i + 1, B0, u0)]);
      }
    };
    const ends = (s: number) => Math.min(opens(st, 0) ? smooth(lo, lo + 5, s) : 1, opens(st, 1) ? smooth(hi, hi - 5, s) : 1);
    const inlaid = this.inlaid(st);

    const gauge = gaugeOf(st), half = Math.min(st.laneW / 2, gauge + 0.75);
    if (!inlaid) C.lanes.forEach((l, i) => {
      const c0 = (s: number) => { const m = Math.max(0, hwAt(st, s) - 0.2); return [clamp(l.c - half, -m, m), clamp(l.c + half, -m, m)]; };
      const [p0, p1] = c0((a + b) / 2);
      if (p1 - p0 < 0.8) return;
      const k = (0.45 + use * 0.55) * (0.8 + ((C.seed >>> (i * 3)) & 7) / 20);
      T.set([M_LANE, k, gauge, (C.seed % 97) + i * 13.7], [0, kind, age, ends(a)], UNDER, (v) => queue(v, l.d));
      const from = T.out.length;
      const r = sample(st, a, b, 6, [lo + 2.5, lo + 5, hi - 5, hi - 2.5]);
      const V = (i: number, o: number) => [r.p[i][0] + r.m[i][0] * o, r.p[i][1] + r.m[i][1] * o, o - l.c, r.s[i], lift];
      for (let q = 0; q < r.p.length - 1; q++) {
        const [A0, A1] = c0(r.s[q]), [B0, B1] = c0(r.s[q + 1]), mid = at((r.s[q] + r.s[q + 1]) / 2, l.c);
        if ((st.shared || st.minor) && blocked(mid[0], mid[1])) continue;
        T.drape([V(q, A0), V(q, A1), V(q + 1, B1), V(q + 1, B0)]);
      }
      for (let v = from; v < T.out.length; v += STRIDE) T.out[v + 12] = ends(T.out[v + 4]);
    });
    const alley = !!M.alleys?.streets.has(st);
    if (!paved || (st.minor && !alley)) return S.map((s) => s.piece());

    for (const si of [0, 1]) {
      const d = si ? 1 : -1, curb = st.side[si].curb, w = curb ? 1.1 : 0.9;
      T.set([M_EDGE, (0.5 + age * 0.5) * (curb ? 1 : 1.3), w, (C.seed % 89) + si * 31], [0, kind, curb ? 1 : 0, 0]);
      const from = T.out.length, r = sample(st, a, b, 6, [lo + 3, hi - 3]);
      const V = (i: number, u: number) => { const o = d * (hwAt(st, r.s[i]) - u - (curb ? 0.02 : 0)); return [r.p[i][0] + r.m[i][0] * o, r.p[i][1] + r.m[i][1] * o, u, r.s[i], lift]; };
      for (let q = 0; q < r.p.length - 1; q++) {
        if (isShared(st, (r.s[q] + r.s[q + 1]) / 2, si)) continue;
        if (alley && st.minor && blocked(...at((r.s[q] + r.s[q + 1]) / 2, d * (hwAt(st, r.s[q]) - w / 2)))) continue;
        T.drape([V(q, 0), V(q, w), V(q + 1, w), V(q + 1, 0)]);
      }
      for (let v = from; v < T.out.length; v += STRIDE) T.out[v + 9] = ends(T.out[v + 4]);
    }

    for (const si of [0, 1]) if (st.park[si]) {
      const d = si ? 1 : -1, o = d * (e.hw - 1.25);
      T.set([M_LANE, 0.5, 0, (C.seed % 71) + si * 7], [0.25, kind, age, 1]);
      const p0 = Math.max(a, lo + 6), p1 = Math.min(b, hi - 6);
      if (p1 - p0 > 2) band(T, p0, p1, () => o - 0.8, () => o + 0.8, -0.8, 0.8, 10);
      for (let s = Math.ceil((p0 - 2) / 6.7) * 6.7 + 2; s < p1; s += 6.7) {
        const u = R(), v = R(), t = R();
        if (u > 0.55 * D * soil) continue;
        const [x, z] = at(s + (t - 0.5) * 2, o + (v - 0.5) * 0.3);
        this.stain(T, Math.floor(v * 4), x, z, ...dir(s), 0.9 + t * 0.4, 1.3 + v, 0.35 + u * 0.5, lift, t < 0.5, 0.5);
      }
    }

    for (const l of C.lanes) {
      if (!l.d) continue;
      const en = st.end[l.d > 0 ? 1 : 0];
      if (en.ctl !== 'signal' && en.ctl !== 'stop') continue;
      for (let q = 0; q < (en.ctl === 'signal' ? 6 : 2); q++) {
        const h = rng(C.seed + q * 31 + Math.round(l.c * 10)), s0 = en.stop + 2.2 + q * 6.3 + h(), s = l.d > 0 ? len - s0 : s0;
        if (s < a || s >= b || h() > 0.85 * soil) continue;
        const [x, z] = at(s, l.c + (h() - 0.5) * 0.3);
        const blotty = h() < 0.65;
        this.stain(T, (blotty ? OIL : DRIPS) + Math.floor(h() * 2), x, z, ...dir(s), 0.9 + h() * 0.4, blotty ? 1.8 + h() * 1.4 : 2.6, (blotty ? 0.5 : 0.42) * (1 - q * 0.1) * (0.6 + use * 0.5) * (soil < 1 ? 0.5 : 1), lift, h() < 0.5, 0.6);
        if (q === 0 && h() < 0.25 * use && s0 + 10 < len && D > 0.5) {
          const run = 4 + h() * 6, bend = (h() - 0.5) * 0.6, v0 = h() * 50;
          for (const g of [-1, 1]) {
            const pts = Array.from({ length: 7 }, (_, i) => at(s + l.d * -((6 - i) / 6) * run, l.c + g * gauge + bend * (1 - i / 6) ** 2));
            T.set([M_SKID, 0.22 + h() * 0.2, 0.12, h() * 50], [1, 0, 0, 0], OVER, (v) => smooth(0, run * 0.7, v - v0) * smooth(run, run - 0.3, v - v0)).ribbon(pts, 0.14, lift, v0);
          }
        }
      }
    }
    for (const p of this.stops.get(st) ?? []) {
      if (p.s < a || p.s >= b) continue;
      const mine = C.lanes.filter((l) => e.oneway || l.d === p.side), l = mine.reduce<Lane | null>((m, q) => (!m || q.c * p.side > m.c * p.side ? q : m), null);
      if (!l) continue;
      const d = l.d || 1;
      for (let q = 0; q < 4; q++) {
        const s = p.s - d * (1 + q * 3.3 + R());
        if (!inside(s, l.c, 1)) continue;
        const [x, z] = at(s, l.c + (R() - 0.5) * 0.4);
        this.stain(T, q % 2 ? STREAK : OIL + (q / 2), x, z, ...dir(s), q % 2 ? 2.4 : 1.5, 3.5, (q % 2 ? 0.35 : 0.6) * soil, lift, R() < 0.5, 0.6);
      }
    }
    each(110 / (D * soil), (s) => {
      const l = pick(), [x, z] = at(s, l.c + (R() - 0.5) * 0.4);
      if (!blocked(x, z)) this.stain(T, DRIPS + (R() < 0.5 ? 1 : 0), x, z, ...dir(s), 0.7, 2.5 + R() * 2, 0.25 + R() * 0.2, lift, R() < 0.5, 0.5);
    });
    each(28 / (D * soil), (s) => {
      const w = 2 + R() * 3, o = (R() * 2 - 1) * Math.max(0, e.hw - w / 2 - 0.5), [x, z] = at(s, o);
      if (!blocked(x, z)) this.stain(T, R() < 0.7 ? MOTTLE : SCUFF, x, z, ...dir(s, R() * 6.28), w, w * (1 + R()), 0.1 + age * 0.14, lift, R() < 0.5);
    });

    const taken: [number, number, number][] = [];
    const free = (x: number, z: number, r: number) => !taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + r) && !this.covers.some(x, z, r + 2, (c) => Math.hypot(c[0] - x, c[1] - z) < r + 1.5);
    const sealed = C.sealed && kind === ASPHALT;
    const path = (s0: number, o0: number, s1: number, o1: number, amp: number, step = 0.5) => {
      const w = wander(R, [0, s0], [o1 - o0, s1], amp, step);
      return w.length ? w.map(([o, s]) => { const ss = clamp(s, lo, hi), m = edge(ss, o + o0); return at(ss, clamp(o + o0, -m, m)); }) : [];
    };

    if (alley && kind !== BRICK) {
      const room = (s: number, w: number) => Math.max(0, edge(s, 1) - w / 2);
      const blot = (slot: number, s: number, o: number, w: number, l: number, k: number, warm = 0) => {
        w = Math.min(w, 2 * edge(s, 1));
        if (s - l / 2 < lo || s + l / 2 > hi) return;
        const [x, z] = at(s, clamp(o, -room(s, w), room(s, w)));
        if (!blocked(x, z)) this.stain(T, slot, x, z, ...dir(s), w, l, k, lift, R() < 0.5, warm);
      };
      for (const p of M.alleys!.byStreet.get(st) ?? []) {
        if (p.s < a || p.s >= b || !stands(p)) continue;
        blot(MOTTLE, p.s, p.side * e.hw, 2.2, 4, 0.4);
        blot(OIL + (R() < 0.5 ? 1 : 0), p.s + (R() - 0.5), p.side * (e.hw - 1), 1.5, 2.4, 0.7, 0.6);
        blot(DRIPS, p.s + 3, p.side * 0.4, 1.1, 4, 0.5, 0.5);
        T.loose = true;
        const [dx, dz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
        this.stain(T, MOTTLE, ...inPen(p, 0, -0.2), dx, dz, 2.8, 2.8, 0.45, PAD_Y + LIFT, R() < 0.5, 0.6);
        this.stain(T, OIL + 1, ...inPen(p, (R() - 0.5) * 0.8, -PEN_D + 0.3 - MOUTH / 2), dx, dz, 1.6, 1.3, 0.6, PAD_Y + LIFT, R() < 0.5, 0.6);
        T.loose = false;
      }
      each(9 / D, (s) => { const oil = R() < 0.6; blot((oil ? OIL : DRIPS) + (R() < 0.5 ? 1 : 0), s, (R() - 0.5) * e.hw, 1 + R() * 0.7, 1.8 + R() * 2, 0.5 + R() * 0.3, 0.6); });
      each(10 / D, (s) => blot(R() < 0.6 ? MOTTLE : SMEAR, s, (R() - 0.5) * e.hw, 2.5 + R() * 1.5, 3 + R() * 4, 0.25 + R() * 0.15));
      each(14 / D, (s) => blot((kind === ASPHALT ? FATIGUE : CRAZE) + (R() < 0.5 ? 1 : 0), s, (R() - 0.5) * e.hw * 1.2, 1.8 + R(), 2.5 + R() * 3, 0.7 + R() * 0.25));
      each(13 / D, (s) => {
        const across = R() < 0.3, m = edge(s, 1) - 0.15, hw = across ? m : 0.5 + R() * 0.7, hl = across ? 0.5 + R() * 0.6 : 0.8 + R() * 2.2;
        const o = across ? 0 : (R() * 2 - 1) * Math.max(0, m - hw), [x, z] = at(s, o);
        if (hw > m || !inside(s - hl, o, hw) || !inside(s + hl, o, hw) || painted(s, hl) || blocked(x, z) || !free(x, z, Math.min(hw, hl))) return;
        const tone = R() < 0.8 ? 0.5 + R() * 0.3 : 1.1 + R() * 0.1;
        this.patch(S, x, z, ...dir(s, (R() - 0.5) * 0.05), hw, hl, lift, tone, R() < 0.5 ? 1 : 0, 0, R, ASPHALT);
        taken.push([x, z, Math.min(hw, hl)]);
      });
      if (kind === CONCRETE) each(8 / D, (s) => {
        const m = edge(s, 1), [x, z] = at(s, 0);
        if (s > lo + 2 && s < hi - 2 && !blocked(x, z)) this.crack(S, path(s, -m, s + (R() - 0.5) * 3, m * R(), 0.3, 0.4), R, lift, false, 1.3);
      });
    }

    if (e.rank >= 3 || e.hw > 3) {
      const CR = rng(C.seed ^ 0x5bd1e995), one = CR() < 0.5;
      const off = pick1(C.lanes, CR).c + (CR() - 0.5) * 1.2;
      for (let s = lo + 8 + CR() * 50; s < hi - 6; s += 55 + CR() * 45) {
        const o = off + (CR() - 0.5) * 0.5, slot = Math.floor(CR() * 3);
        if (s < a || s >= b || painted(s, 1.2) || !inside(s, o, 0.8)) continue;
        const [x, z] = at(s, o);
        if (blocked(x, z) || !free(x, z, 1) || this.covers.some(x, z, 30, () => true)) continue;
        this.cover(S, R, x, z, lift, kind, dir(s), one ? COVER + slot : undefined);
        taken.push([x, z, 1.2]);
      }
      each(220 / D, (s) => {
        const o = pick().c + (R() - 0.5) * 2;
        for (let q = 0, n = 1 + Math.floor(R() * 3); q < n; q++) {
          const so = s + q * 0.55, oo = o + (q % 2) * 0.5;
          if (!inside(so, oo, 0.4) || painted(so, 0.5)) continue;
          const [x, z] = at(so, oo);
          if (!blocked(x, z) && free(x, z, 0.3)) this.item(O, VALVE, x, z, ...dir(so, R() * 6), 0.24, 0.24, lift, 0.8 + R() * 0.3);
        }
        taken.push([...at(s, o), 1]);
      });
      each(600 / D, (s) => {
        const o = pick().c + (R() - 0.5), [x, z] = at(s, o);
        if (inside(s, o, 1) && !painted(s, 1) && !blocked(x, z) && free(x, z, 1)) { this.item(O, HATCH, x, z, ...dir(s), 0.95, 1.2, lift); taken.push([x, z, 1]); }
      });
      for (const si of [0, 1]) {
        if (!st.side[si].curb || st.prof) continue;
        const d = si ? 1 : -1, spots: number[] = [], slot = GRATE + ((hashStr(e.road.name ?? e.road.id) & 3) === 0 ? 0 : 1);
        const ok = (s: number) => s > lo + 0.7 && s < hi - 0.7 && !isShared(st, s - 1, si) && !isShared(st, s, si) && !isShared(st, s + 1, si) && !painted(s, 0.8)
          && !st.cuts.some((c) => c.side === si && s > c.s0 - 1.5 && s < c.s1 + 1.5) && !(M.kerbs && [-0.6, 0.6].some((o) => M.kerbs!.cutOn(st, s + o, si) > 0));
        const seek = (s: number, way: number) => { for (let q = 0; q < 24; q += 1.5) if (ok(s + q * way)) return s + q * way; return -1; };
        for (const k of [0, 1]) {
          if (!st.end[k].junction) continue;
          const way = k ? -1 : 1, s0 = k ? hi - 1.2 : lo + 1.2, here = ln.pt(s0), back = ln.pt(clamp(s0 + way * 30, 0, len));
          if (rng(C.seed * 7 + k * 17 + si * 5)() < (M.t.at(here[0], here[1]) - M.t.at(back[0], back[1]) > 0.3 ? 0.35 : 0.85)) spots.push(seek(s0, way));
        }
        for (let s = lo + 75 + si * 9; s < hi - 40; s += 95) spots.push(seek(s, 1));
        const [mx, mz] = at((a + b) / 2, 0);
        for (const p of this.drains.near(mx, mz, 45)) { const h = ln.project(p[0], p[1]); if (Math.sign(h[2]) === d && h[1] < e.hw + 3 && ok(h[0])) spots.push(h[0]); }
        let prev = -99;
        for (const s of spots.sort((p, q) => p - q)) {
          if (s < 0 || s - prev < 15) continue;
          prev = s;
          if (s < a || s >= b) continue;
          const w = 0.5, l = slot === GRATE ? 0.78 : 0.9, hw = hwAt(st, s), [x, z] = at(s, d * (hw - w / 2 - 0.01)), [dx, dz] = dir(s);
          T.set([M_HALO, 0.35 * soil, 0.3, 0.8], [R() * 50, 0, 0, 0]);
          T.quadAt(...at(s, d * (hw - 0.6)), dx, dz, 1.2, 4, lift, (p, q) => [(d > 0 ? 1 - p : p) * 1.6, (q - 0.5) * 3.2]);
          this.item(O, slot, x, z, dx, dz, w, l, lift + 0.004, 0.85 + R() * 0.3);
        }
      }
    }

    const G = slabsOf(st), pitch = JOINT, ph = G ? G.phase : jointsOf(st, C), old = !!G && aged(C);
    if (ph >= 0 && (!inlaid || old)) {
      const joint = 0.55 + age * 0.3, [ja, jb] = G ? jointSpan(st) : [lo, hi];
      for (let s = Math.ceil((a - ph) / pitch) * pitch + ph; s < b; s += pitch) {
        if (s < ja + 1 || s > jb - 1 || blocked(...at(s, 0))) continue;
        if (!inlaid) T.set([M_LINE, joint, 0.009, (s * 3.1) % 60], [1, 0.15, 0, 0]).ribbon([at(s, -edge(s, -1)), at(s, 0), at(s, edge(s, 1))], 0.1, lift, s);
        if (!old || s + pitch > hi || R() > 0.16 * D) continue;
        const sides = [-e.hw + 0.45, ...G.cuts, e.hw - 0.45], i = Math.floor(R() * (sides.length - 1)), o0 = sides[i], o1 = sides[i + 1];
        if (o1 - o0 < 1.5) continue;
        if (R() < 0.7) this.patch(S, ...at(s + pitch / 2, (o0 + o1) / 2), ...dir(s + pitch / 2), (o1 - o0) / 2 - 0.02, pitch / 2 - 0.02, lift, R() < 0.6 ? 1.1 + R() * 0.08 : 0.86 + R() * 0.05, 0.7, 0, R, CONCRETE);
        else this.crack(S, path(s + 1 + R() * 2.5, o0, s + 1 + R() * 2.5, o1, 0.25, 0.18), R, lift, false, 0.7);
      }
      const along = [...(G?.cuts ?? [])];
      if (!G) for (let i = e.oneway ? 1 : 0; i < C.count - (e.oneway ? 0 : -1); i++) if (Math.abs(C.left + i * st.laneW) <= e.hw - 1.2) along.push(C.left + i * st.laneW);
      for (const o of inlaid ? [] : along) {
        T.set([M_LINE, joint, 0.009, o * 7], [1, 0.15, 0, 0]);
        band(T, a, b, () => o - 0.1, () => o + 0.1, -0.1, 0.1, 10);
      }
      if (old) each(160, (s) => {
        const l = pick(), [x, z] = at(s, l.c);
        if (s - 2 > lo && s + 2 < hi && !blocked(x, z) && free(x, z, 2) && !painted(s, 2)) this.patch(S, x, z, ...dir(s), 0.5 + R() * 0.6, 0.6 + R() * 1.2, lift, 0.6, 0, 0, R, ASPHALT);
      });
    }

    if (kind === ASPHALT) {
      const wear = 0.15 + age * 1.25;
      const repair = (s: number, o: number, hw: number, hl: number, round = 0, seal = R() < (sealed ? 0.9 : 0.45) ? 1 : 0) => {
        if (!inside(s - hl, o, hw) || !inside(s + hl, o, hw) || painted(s, hl + 0.3)) return;
        const [x, z] = at(s, o);
        if (blocked(x, z) || !free(x, z, Math.min(hw, hl))) return;
        const fresh = R();
        const tone = fresh < 0.6 ? 0.5 + fresh * 0.4 : fresh < 0.88 ? 0.76 + (fresh - 0.6) * 0.4 : 1.08 + (fresh - 0.88);
        this.under = inlaid && round <= 1 ? [o - C.left, st.laneW, C.count + (0.3 + use * 0.5) * (0.5 + fresh * 0.5)] : null;
        this.patch(S, x, z, ...dir(s, round > 1 ? (R() - 0.5) * 0.6 : (R() - 0.5) * 0.04), hw, hl, lift, tone, seal, round, R, ASPHALT);
        this.under = null;
        taken.push([x, z, Math.min(hw, hl)]);
      };
      each(110 / (wear * D), (s) => {
        const m0 = -edge(s, -1) + 0.1, m1 = edge(s, 1) - 0.1, cut = lerp(m0, m1, 0.3 + R() * 0.5), hl = 0.45 + R() * 0.5;
        if (R() < 0.5) repair(s, (m0 + m1) / 2, (m1 - m0) / 2, hl); else repair(s, (m0 + cut) / 2, (cut - m0) / 2, hl);
      });
      each(32 / (wear * D), (s) => { const l = pick(); repair(s, l.c + (R() < 0.6 ? gauge * (R() < 0.5 ? -1 : 1) : (R() - 0.5)), 0.35 + R() * 0.6, 0.5 + R() * 1.6); });
      each(160 / (wear * D), (s) => { const l = pick(), hl = 3 + R() * 7; repair(s, l.c + (R() - 0.5) * 0.4, st.laneW * (0.25 + R() * 0.22), hl); });
      each(70 / (wear * age * D), (s) => {
        const l = pick(), o = l.c + (R() - 0.5) * 2.4, r = 0.2 + R() * 0.3;
        if (age > 0.75 && R() < 0.3) { const [x, z] = at(s, o); if (inside(s, o, r) && !painted(s, r) && !blocked(x, z) && free(x, z, r)) { this.item(O, SPALL, x, z, ...dir(s, R() * 6), r * 1.8, r * 2.2, lift, 0.9); taken.push([x, z, r]); } }
        else repair(s, o, r, r * (1 + R() * 0.8), 2, 0);
      });

      const seal = () => (R() < 0.85 ? sealed : !sealed) && age > 0.25;
      if (age > 0.3) {
        const gap = 22 - age * 12;
        for (let s = (Math.floor(a / gap)) * gap; s < b; s += gap) {
          const h = rng(C.seed + Math.round(s) * 131), q = s + h() * gap * 0.7, u = h();
          if (q < a || q >= b || u > 0.35 + age * 0.6 || q < lo + 1 || q > hi - 1) continue;
          const [x, z] = at(q, 0);
          if (blocked(x, z)) continue;
          const m0 = -edge(q, -1), m1 = edge(q, 1), full = h() < 0.6, o0 = full || h() < 0.5 ? m0 : lerp(m0, m1, h() * 0.5), o1 = full || o0 > m0 ? m1 : lerp(o0, m1, 0.4 + h() * 0.5);
          const sl = (h() - 0.5) * 1.6, on = seal(), p = path(q, o0, q + sl, o1, on ? 0.16 : 0.22);
          this.crack(S, p, R, lift, on, alley ? 1.5 : 1);
          if (D > 0.5 && h() < 0.5 && p.length > 6) {
            const f = 0.2 + h() * 0.6, bs = q + sl * f, bo = lerp(o0, o1, f);
            this.crack(S, path(bs, bo, bs + (h() < 0.5 ? -1 : 1) * (0.8 + h() * 2.5), bo + (h() - 0.5) * 1.5, 0.1, 0.35), R, lift, on, 0.7);
          }
        }
      }
      if (age > 0.25) {
        const JR = rng(C.seed ^ 0x2545f491), o = C.left + st.laneW * (C.lanes.length > 1 ? 1 + Math.floor(JR() * (C.count - 1)) : 0.5) + (JR() - 0.5) * 0.7;
        if (R() < age * 0.8 && Math.abs(o) < e.hw - 1) {
          const s0 = a + R() * (b - a) * 0.3, s1 = Math.min(b, s0 + 8 + R() * 30), on = seal();
          for (let s = s0; s < s1 - 2; ) {
            const t = Math.min(s1, s + 3 + R() * 12), [x, z] = at((s + t) / 2, o);
            if (!blocked(x, z)) this.crack(S, path(s, o, t, o + (R() - 0.5) * 0.1, on ? 0.1 : 0.07, 0.7), R, lift, on);
            s = t + (R() < 0.6 ? 0 : R() * 3);
          }
        }
      }
      each(30 / (wear * age * (0.5 + use) * D), (s) => {
        const l = pick(), o = l.c + gauge * (R() < 0.5 ? -1 : 1), [x, z] = at(s, o), w = 1.1 + R() * 0.8, ll = 2 + R() * 4;
        if (!inside(s, o, w / 2) || blocked(x, z) || !free(x, z, 0.6)) return;
        if (sealed && R() < 0.6) this.crack(S, path(s - ll / 2, o, s + ll / 2, o + (R() - 0.5) * 0.3, 0.15), R, lift, true);
        else this.stain(T, FATIGUE + (R() < 0.5 ? 1 : 0), x, z, ...dir(s, (R() - 0.5) * 0.3), w * 1.3, ll * 1.3, 0.55 + R() * 0.3, lift, R() < 0.5);
      });
      each(50 / (wear * D), (s) => {
        const o = (R() * 2 - 1) * (e.hw - 1.8), [x, z] = at(s, o);
        if (e.hw > 2.5 && !blocked(x, z)) this.stain(T, CRAZE + (R() < 0.5 ? 1 : 0), x, z, ...dir(s, R() * 6.28), 2.6, 2.6 + R(), 0.6, lift, R() < 0.5);
      });
      for (const k of [0, 1]) {
        if ((k ? seg !== segs - 1 : seg !== 0) || !st.end[k].junction || R() > 0.35 + age * 0.5) continue;
        const s = k ? hi - 0.05 : lo + 0.05;
        this.crack(S, wander(R, at(s, -edge(s, -1) + 0.3), at(s, edge(s, 1) - 0.3), 0.04, 0.8), R, lift, sealed);
      }
    }
    return S.map((s) => s.piece());
  }

  private junction(j: Junction): Layers {
    const kind = kindOf(j), S = this.sheets(), [, T] = S, arms = j.arms.filter((a) => !a.st.minor);
    if (kind < 0 || kind === LOOSE || arms.length < 2) return [null, null, null];
    const top = j.arms.reduce((p, q) => (q.st.e.rank > p.st.e.rank ? q : p)).st, C = this.char(top), R = rng(hashStr(j.n.id) + 911), lift = ROAD_Y + LIFT;
    if (j.y !== undefined) for (const s of S) s.deck = () => j.y!;
    const held = (x: number, z: number, m: number) => [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([p, q]) => inRing(j.ring, x + p, z + q));
    const outs = (a: Arm, into: boolean) => this.char(a.st).lanes.filter((l) => !l.d || (l.d > 0) === (into === (a.end === 1))).map((l) => (a.end === 0 ? l.c : -l.c)).sort((p, q) => p - q);
    const through = (a: Arm, o0: number, b: Arm, o1: number, k: number, hold = false) => {
      const ta = a.st.end[a.end].trim, tb = b.st.end[b.end].trim, A = armPt(a, ta, o0), B = armPt(b, tb, o1), span = Math.hypot(A[0] - B[0], A[1] - B[1]);
      if (span < (hold ? 0.5 : 3)) return;
      const P1: XZ = [A[0] - a.dx * span * 0.45, A[1] - a.dz * span * 0.45], P2: XZ = [B[0] - b.dx * span * 0.45, B[1] - b.dz * span * 0.45];
      const pts: XZ[] = Array.from({ length: 9 }, (_, i) => { const t = i / 8, w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]; return [0, 1].map((c) => w[0] * A[c] + w[1] * P1[c] + w[2] * P2[c] + w[3] * B[c]) as XZ; });
      const len = lengthOf(pts), v0 = R() * 60;
      T.set([M_LANE, k, 0.8, R() * 90], [0, kind, C.age, 0]);
      const from = T.out.length;
      T.ribbon(pts, 1.5, lift, v0);
      for (let v = from; v < T.out.length; v += STRIDE) T.out[v + 12] = hold ? 1 : Math.sin(clamp((T.out[v + 4] - v0) / len, 0, 1) * Math.PI) * (kind === CONCRETE ? 0.5 : 1);
    };
    const used = new Set<Arm>();
    for (const a of arms) {
      if (!inbound(a) || used.has(a)) continue;
      const ia = outs(a, true), k = 0.35 + this.char(a.st).use * 0.5;
      for (const b of arms) {
        if (a === b) continue;
        const dot = a.dx * b.dx + a.dz * b.dz, ib = outs(b, false);
        if (!ib.length || dot > 0.3) continue;
        if (dot < -0.7) ia.forEach((o, i) => { const q = ib[ib.length - 1 - i]; if (q !== undefined) { if (kind === CONCRETE) through(a, o, b, q, 0.45 + this.char(a.st).use * 0.55, true); else through(a, o, b, q, k * 0.8); } });
        else if (R() < 0.55 * this.detail + 0.2 && ia.length) {
          const right = a.dx * b.dz - a.dz * b.dx < 0;
          through(a, right ? ia[0] : ia[ia.length - 1], b, right ? ib[ib.length - 1] : ib[0], k * 0.5);
        }
      }
      used.add(a);
    }
    for (const c of j.corners) {
      if (!c.sa.curb || !c.sb.curb || c.line.len < 2) continue;
      const pts = c.line.p.filter((_, i) => i % 2 === 0 || i === c.line.p.length - 1);
      if (pts.length < 3) continue;
      const from = T.out.length, len = lengthOf(pts);
      T.set([M_EDGE, 0.5 + C.age * 0.4, 1.1, R() * 80], [0, kind, 1, 0]);
      let prev: number[][] | null = null, s = 0;
      pts.forEach((p, i) => {
        const q = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        if (i) s += Math.hypot(p[0] - q[0], p[1] - q[1]);
        const nx = -(r[1] - q[1]) / l, nz = (r[0] - q[0]) / l, cur = [[p[0] + nx * 0.02, p[1] + nz * 0.02, 0, s, lift], [p[0] + nx * 1.1, p[1] + nz * 1.1, 1.1, s, lift]];
        if (prev) T.drape([prev[0], prev[1], cur[1], cur[0]]);
        prev = cur;
      });
      for (let v = from; v < T.out.length; v += STRIDE) T.out[v + 9] = Math.min(1, Math.sin(clamp(T.out[v + 4] / len, 0, 1) * Math.PI) * 2);
    }
    const spot = (m: number, spread = 4): XZ | null => { for (let i = 0; i < 5; i++) { const x = j.n.x + (R() - 0.5) * 2 * spread, z = j.n.z + (R() - 0.5) * 2 * spread; if (held(x, z, m)) return [x, z]; } return null; };
    const ex = arms.find((a) => a.st === top) ?? arms[0];
    let hole: XZ | null = null;
    if (R() < 0.7 && !this.covers.some(j.n.x, j.n.z, 20, () => true) && (hole = spot(1.3, 2.5))) this.cover(S, R, hole[0], hole[1], lift, kind, [ex.dx, ex.dz]);
    const away = (p: XZ | null, m: number): p is XZ => !!p && (!hole || Math.hypot(p[0] - hole[0], p[1] - hole[1]) > m);
    const worn = aged(C);
    for (let i = 0; i < (kind === CONCRETE && !worn ? 0 : 3 * this.detail); i++) { const p = spot(0.8); if (away(p, 1)) { const t = R() * 6.28; this.stain(T, i ? SMEAR + (i > 1 ? 1 : 0) : DRIPS, p[0], p[1], Math.cos(t), Math.sin(t), i ? 4 : 1.6, i ? 4 : 1.8, (i ? 0.12 + C.age * 0.12 : 0.4) * (worn ? 0.6 : 1), lift, false, 0.3); } }
    for (let i = 0; i < 2; i++) if ((kind === ASPHALT || worn) && R() < C.age * (worn ? 0.3 : 0.5)) {
      const hw = 0.5 + R() * 1.2, hl = 0.6 + R() * 1.8, p = spot(Math.max(hw, hl) + 0.5);
      if (away(p, Math.max(hw, hl) + 1)) this.patch(S, p[0], p[1], ex.dx, ex.dz, hw, hl, lift, worn ? 1.08 + R() * 0.08 : 0.6 + R() * 0.35, R() < 0.6 ? 1 : 0, 0, R, kind);
    }
    if (kind === ASPHALT || worn) for (let i = 0; i < 3; i++) if (R() < C.age * (worn ? 0.35 : 0.8) * this.detail) {
      const p = spot(0.5, 3);
      if (!p) continue;
      const t = R() * 6.28, dx = Math.cos(t), dz = Math.sin(t), reachIn = (sg: number) => { let m = 0; while (m < 9 && inRing(j.ring, p[0] + dx * sg * (m + 1.2), p[1] + dz * sg * (m + 1.2))) m += 0.6; return m; };
      const m0 = reachIn(-1) * (0.5 + R() * 0.5), m1 = reachIn(1) * (0.5 + R() * 0.5);
      if (m0 + m1 > 1.5) this.crack(S, wander(R, [p[0] - dx * m0, p[1] - dz * m0], [p[0] + dx * m1, p[1] + dz * m1], 0.25), R, lift, !worn && C.sealed);
    }
    return S.map((s) => s.piece());
  }

  private cell(x0: number, z0: number, n: number): Layers {
    const M = this.M, S = this.sheets(), own = (x: number, z: number) => x >= x0 && x < x0 + n && z >= z0 && z < z0 + n;
    for (const [x, z] of this.covers.box(x0, z0, x0 + n, z0 + n)) {
      if (!own(x, z) || this.modelled(x, z)) continue;
      const g = M.ground(x, z, -1e9), over = g.y - M.t.at(x, z), onRoad = !!g.st && Math.abs(over - ROAD_Y) < 0.012, kind = g.st ? kindOf(g.st) : CONCRETE;
      for (const s of S) s.loose = !onRoad;
      const way = g.st ? g.st.e.line.at(g.st.e.line.probeAll(x, z).s) : null;
      this.cover(S, rng(Math.round(x * 10) * 31 + Math.round(z * 10)), x, z, over + (onRoad && g.st!.minor ? -0.008 : 0) + LIFT, onRoad && (g.key === 'asphalt' || (kind === CONCRETE && g.st!.e.cls === 'drive' && !g.st!.minor)) ? kind : -2, way ? [way[2], way[3]] : [1, 0]);
    }
    S[TONE].loose = true;
    for (const zn of M.zones.grid.box(x0, z0, x0 + n, z0 + n)) {
      if (zn.a.kind !== 'parking' || zn.s.layer === L.gravel || zn.s.layer === L.dirt || zn.s.layer === L.grass) continue;
      for (const s of M.F.stalls(zn)) {
        if (!own(s.x, s.z)) continue;
        const R = rng(Math.round(s.x * 8) * 73856093 ^ Math.round(s.z * 8) * 19349663), u = R(), v = R(), a = s.yaw + (v - 0.5) * 0.6;
        if (u < 0.45) this.stain(S[TONE], Math.floor(v * 3.99), s.x - Math.sin(s.yaw) * (v - 0.2), s.z - Math.cos(s.yaw) * (v - 0.2), -Math.sin(a), -Math.cos(a), 1 + v * 0.5, 1.5 + u * 2, 0.45, zn.lift, u < 0.2, 0.5);
      }
    }
    return S.map((s) => s.piece());
  }
  private models: Set<string> | null = null;
  private modelled(x: number, z: number) {
    this.models ??= new Set(this.M.F.items.filter((i) => i.kind === 'manhole').map((i) => `${i.x},${i.z}`));
    return this.models.has(`${x},${z}`);
  }
}

const pick1 = <T>(l: T[], R: () => number) => l[Math.floor(R() * l.length)];
