
import type { Copy } from '../../../nature/realism/planting-beds.ts';
import { SIZE, type Kind } from '../../../nature/realism/planting-grow.ts';
import { SPECIES, matchSpecies } from '../../../nature/species.ts';
import { Plant as Tuft, SCRUB, plant as tuft } from '../../infra/earthworks/shared.ts';
import { Grid, Line, bbox, clamp, densify, edgeDist, hash2, hashStr, inRing, lerp, noise, rng, smooth } from '../../util.ts';
import type { Bridge, Creek, Run, V3 } from '../build.ts';
import { BUDGET } from '../cost.ts';
import { RIM, SHORE, across, heightOn, soft, type Half, type Section } from '../course.ts';
import type { PlantKind, PlantUse } from '../greenery.ts';
import { RAILED } from '../seams.ts';
import { SEGMENTS } from '../segments.ts';
import type { Finish, Side, XZ } from '../types.ts';

const earthworks = (c: Creek) => c.quality !== 'low' && c.plan.protos.has('earthworks.rock') && !c.plan.failed.includes('earthworks') && [...c.plan.jobs.values()].some((l) => l.some((j) => j.part === 'earthworks'));
const onHalf = (q: Section, k: number, o: number): XZ => across(q.st, k ? o : -o);

export type PlantStock =
  | 'sedge' | 'grass' | 'reed' | 'prairie'
  | 'susan' | 'coneflower' | 'daisy' | 'salvia' | 'marigold' | 'annual'
  | 'hosta' | 'hosta_pale' | 'fern'
  | 'viburnum' | 'privet' | 'hydrangea' | 'yew' | 'boxwood'
  | 'cover' | 'trail';

export interface StockInfo {
  w: number; h: number;
  pitch: number;
  group: 'grass' | 'flower' | 'leaf' | 'shrub' | 'cover';
  tris: [number, number];
}

const stock = (group: StockInfo['group'], w: number, h: number, pitch: number, near: number, mid: number): StockInfo => ({ group, w, h, pitch, tris: [near, mid] });

export const STOCK: Record<PlantStock, StockInfo> = {
  sedge: stock('grass', 1.0, 0.6, 0.85, 820, 72),
  grass: stock('grass', 1.25, 0.9, 0.85, 820, 72),
  reed: stock('grass', 1.05, 1.3, 0.9, 830, 72),
  prairie: stock('grass', 2.4, 1.8, 0.8, 150, 30),
  susan: stock('flower', 0.8, 0.72, 0.85, 170, 45),
  coneflower: stock('flower', 0.8, 0.75, 0.85, 170, 45),
  daisy: stock('flower', 0.78, 0.66, 0.85, 170, 45),
  salvia: stock('flower', 0.7, 0.65, 0.85, 170, 45),
  marigold: stock('flower', 0.7, 0.46, 0.85, 170, 45),
  annual: stock('flower', 0.7, 0.44, 0.85, 170, 45),
  hosta: stock('leaf', 1.15, 0.55, 1.0, 1030, 100),
  hosta_pale: stock('leaf', 1.15, 0.55, 1.0, 1030, 100),
  fern: stock('leaf', 1.15, 0.62, 0.95, 520, 84),
  viburnum: stock('shrub', 1.65, 1.5, 0.95, 1510, 350),
  privet: stock('shrub', 1.45, 1.25, 0.95, 820, 300),
  hydrangea: stock('shrub', 1.6, 1.35, 0.95, 1630, 406),
  yew: stock('shrub', 1.6, 1.15, 0.95, 1240, 440),
  boxwood: stock('shrub', 1.25, 0.95, 0.95, 1360, 440),
  cover: stock('cover', 1.6, 0.3, 0.9, 220, 88),
  trail: stock('cover', 1.3, 0.5, 0.8, 350, 96),
};

export type Path = readonly (XZ | V3)[];
const flatOf = (l: Path): XZ[] => l.map((p) => (p.length > 2 ? [p[0], p[2] as number] : [p[0], p[1]]));

export interface PlantAt { stock: PlantStock; x: number; y: number; z: number; yaw: number; w: number; h: number; seed: number;   d?: number;   color?: number;   whole?: boolean }

export interface Plot {
  ground(x: number, z: number): number;
  ok?(x: number, z: number, r: number): boolean;
  ceiling?(x: number, z: number): number;
  shade?(x: number, z: number): boolean;
  ledge?(x: number, z: number): boolean;
  scale?: number;
}

export interface Strip { s0: number; s1: number; at(s: number, d: number): XZ; depth(s: number): number }

export function along(line: Path, depth: number | ((s: number) => number), side: 1 | -1 = 1, from = 0): Strip {
  const L = new Line(flatOf(line));
  return { s0: 0, s1: L.len, at: (s, d) => L.pt(s, side * (from + d)), depth: typeof depth === 'number' ? () => depth : depth };
}

export function between(front: Path, back: Path): Strip {
  const A = new Line(flatOf(front)), B = new Line(flatOf(back)), k = B.len / (A.len || 1);
  return { s0: 0, s1: A.len, depth: (s) => { const a = A.pt(s), b = B.pt(s * k); return Math.hypot(b[0] - a[0], b[1] - a[1]); },
    at: (s, d) => { const a = A.pt(s), b = B.pt(s * k), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; } };
}

export type PlantScheme = 'terrace' | 'cover' | 'meadow' | 'prairie' | 'shore' | 'wild' | 'rough' | 'shade' | 'formal' | 'grasses' | 'shrubs' | 'sedges' | 'thicket';
export type Weighted = PlantStock | [PlantStock, number];

interface Scheme {
  edge: Weighted[];
  mid: Weighted[];
  back: Weighted[];
  shrub: Weighted[];
  shrubs: number;
  gaps: number;
  drift: [number, number];
  under?: [number, number, number];
  sward?: [number, number];
  shaded?: boolean;
}

const SCHEMES: Record<PlantScheme, Scheme> = {
  terrace: { edge: [['sedge', 2], ['salvia', 2]], mid: [['susan', 3], ['coneflower', 3], ['grass', 1.5], ['salvia', 1.5]], back: [['reed', 2.5], ['susan', 1.5], ['coneflower', 1.5]], shrub: ['viburnum'], shrubs: 0.12, gaps: 0.06, drift: [4.5, 2.2] },
  cover: { edge: [['cover', 4], ['trail', 1]], mid: [['cover', 5], ['fern', 1.2], ['sedge', 0.8]], back: [['cover', 2], ['fern', 2], ['sedge', 1]], shrub: [], shrubs: 0, gaps: 0, drift: [4, 1.6], shaded: false },
  meadow: { edge: [['sedge', 2], ['susan', 1.5]], mid: [['grass', 2], ['susan', 4], ['coneflower', 1.5], ['salvia', 1]], back: [['reed', 1.5], ['grass', 1.5], ['coneflower', 1], ['susan', 2]], shrub: ['viburnum'], shrubs: 0.05, gaps: 0.12, drift: [6, 3], under: [2.6, 0.5, 0.5], sward: [0.65, 0.45], shaded: false },
  prairie: { edge: [['sedge', 2], ['susan', 1]], mid: [['grass', 3], ['susan', 2.5], ['salvia', 1.5]], back: [['reed', 3], ['grass', 2], ['susan', 1]], shrub: [], shrubs: 0, gaps: 0.08, drift: [7, 3.5], under: [3.2, 0.7, 0.3], sward: [0.9, 0.3], shaded: false },
  shore: { edge: [['sedge', 4], ['grass', 1]], mid: [['grass', 3], ['reed', 2], ['sedge', 1], ['salvia', 0.6]], back: [['reed', 3], ['grass', 2]], shrub: ['viburnum'], shrubs: 0.08, gaps: 0.22, drift: [5, 2], under: [2.8, 0.5, 0.1], shaded: false },
  wild: { edge: [['sedge', 2], ['fern', 1.5]], mid: [['grass', 3], ['fern', 2], ['reed', 1.5]], back: [['grass', 2], ['reed', 2], ['fern', 1]], shrub: ['viburnum'], shrubs: 0.3, gaps: 0.3, drift: [5, 3], under: [1.8, 0.45, 0.05], shaded: false },
  rough: { edge: [['sedge', 3], ['grass', 1]], mid: [['grass', 4], ['reed', 2], ['susan', 0.7]], back: [['reed', 3], ['grass', 2], ['susan', 0.5]], shrub: ['viburnum'], shrubs: 0.08, gaps: 0.15, drift: [5, 2.5], under: [3.4, 0.65, 0.2], shaded: false },
  shade: { edge: [['hosta', 2], ['fern', 1]], mid: [['fern', 3], ['hosta', 2]], back: [['fern', 3], ['hosta', 1]], shrub: ['viburnum'], shrubs: 0.1, gaps: 0.12, drift: [3.5, 2.2], shaded: false },
  formal: { edge: [['annual', 2], ['marigold', 1]], mid: [['salvia', 2], ['coneflower', 2], ['annual', 1], ['susan', 1]], back: [['reed', 2], ['coneflower', 1]], shrub: ['boxwood'], shrubs: 0.25, gaps: 0.05, drift: [3.5, 2] },
  grasses: { edge: ['sedge'], mid: [['grass', 3], ['sedge', 1]], back: [['reed', 2], ['grass', 1]], shrub: [], shrubs: 0, gaps: 0.1, drift: [5, 2.4], shaded: false },
  sedges: { edge: ['sedge'], mid: [['sedge', 4], ['grass', 1]], back: [['grass', 2], ['sedge', 2]], shrub: [], shrubs: 0, gaps: 0.05, drift: [6, 3], under: [3.5, 0.5, 0], sward: [0.6, 0], shaded: false },
  thicket: { edge: [['fern', 2], ['sedge', 1]], mid: [['viburnum', 1.5], ['fern', 2], ['grass', 1]], back: [['viburnum', 3], ['reed', 1]], shrub: ['viburnum'], shrubs: 0.7, gaps: 0.2, drift: [5, 3], under: [2, 0.6, 0.05], shaded: false },
  shrubs: { edge: [['sedge', 2], ['viburnum', 1]], mid: [['viburnum', 3], ['grass', 1]], back: ['viburnum'], shrub: ['viburnum'], shrubs: 0.6, gaps: 0.05, drift: [5, 2.5], shaded: false },
};
const UNDER: Weighted[] = [['fern', 3], ['hosta', 2]];

function pick<T>(list: readonly (T | [T, number])[], r: number): T {
  let total = 0;
  for (const e of list) total += Array.isArray(e) ? e[1] : 1;
  let t = r * total;
  for (const e of list) if ((t -= Array.isArray(e) ? e[1] : 1) < 0) return Array.isArray(e) ? e[0] : e;
  const e = list[0];
  return Array.isArray(e) ? e[0] : e;
}
const seedOf = (s: string | number | undefined) => (typeof s === 'number' ? s | 0 : hashStr(s ?? 'creek') % 100003);

export interface BedOptions {
  scheme?: PlantScheme;
  mix?: Weighted[];
  edge?: Weighted[];
  shrubs?: number;
  density?: number;
  gaps?: number;
  size?: number;
  maxHeight?: number;
  inset?: number;
  max?: number;
  spread?: 'masses' | 'spread';
  undergrowth?: number;
  taper?: number;
  drift?: number;
  seed?: string | number;
}

export class Planting {
  readonly plants: PlantAt[] = [];
  private taken = new Grid<{ x: number; z: number; r: number }>(2);
  readonly plot: Plot;
  sward = 0;
  constructor(plot: Plot) { this.plot = plot; }

  reserve(x: number, z: number, r: number) { this.taken.add({ x, z, r }, x, z); }
  room(x: number, z: number, r: number) { return !this.taken.some(x, z, r + 3, (t) => Math.hypot(t.x - x, t.z - z) < t.r + r); }

  put(st: PlantStock, x: number, z: number, k = 1, r = hash2(Math.round(x * 10), Math.round(z * 10), 7), maxH = Infinity): PlantAt | null {
    const S = STOCK[st], q = (r * 97.13) % 1;
    if (this.plot.ceiling) maxH = Math.min(maxH, this.plot.ceiling(x, z));
    let w = S.w * k, h = S.h * k * (0.88 + q * 0.24);
    if (this.sward && S.group === 'grass' && st !== 'prairie') { w *= 1 + 0.15 * this.sward; h *= 1 - 0.12 * this.sward; }
    if (st === 'prairie' && maxH < 2) return null;
    if (h > maxH) { const f = Math.max(0.7, maxH / h); h *= f; w *= Math.max(f, 0.8); if (h > maxH * 1.05) return null; }
    const rad = (w * S.pitch) / 2;
    if (!this.room(x, z, rad * 0.92) || (this.plot.ok && !this.plot.ok(x, z, w * 0.4))) return null;
    const g = this.plot.ground, e = w * 0.3, y0 = g(x, z);
    if (!Number.isFinite(y0)) return null;
    let lo = Math.min(y0, g(x + e, z), g(x - e, z), g(x, z + e), g(x, z - e));
    if (y0 - lo > Math.max(0.45, w * 0.6)) { if (!this.plot.ledge?.(x, z)) return null; lo = y0; }
    const p: PlantAt = { stock: st, x, y: y0 - Math.min(0.2, (y0 - lo) * 0.6) - 0.02, z, yaw: q * Math.PI * 2, w, h, seed: r };
    this.reserve(x, z, rad * 0.92);
    this.plants.push(p);
    return p;
  }

  place(p: PlantAt, r = 0) { if (r > 0) this.reserve(p.x, p.z, r); this.plants.push(p); return p; }
}

function cell(u: number, v: number, len: number, wid: number, seed: number): [number, number] {
  const a = (u + (noise(u / 2.3, v / 2.3, seed + 1) - 0.5) * 1.4) / len, b = (v + (noise(u / 2.1, v / 2.1, seed + 2) - 0.5) * 0.9) / wid;
  let best = 9, id = 0;
  for (let i = Math.floor(a) - 1; i <= Math.floor(a) + 1; i++) for (let j = Math.floor(b) - 1; j <= Math.floor(b) + 1; j++) {
    const d = Math.hypot(i + 0.15 + hash2(i, j, seed) * 0.7 - a, j + 0.15 + hash2(i, j, seed + 3) * 0.7 - b);
    if (d < best) { best = d; id = Math.floor(hash2(i, j, seed + 4) * 65536); }
  }
  return [id, Math.min(1, best / 0.8)];
}

const bed = (to: Plot | Planting) => (to instanceof Planting ? to : new Planting(to));

interface Spot { x: number; z: number; u: number; v: number; front: number; back: number; r: number; k?: number }

function sow(P: Planting, spots: Spot[], o: BedOptions): PlantAt[] {
  const S = SCHEMES[o.scheme ?? 'terrace'], seed = seedOf(o.seed), from = P.plants.length;
  const mid = o.mix?.length ? o.mix : S.mid, back = o.mix?.length ? o.mix : S.back;
  const edge = o.edge ?? (o.mix?.length ? [] : S.edge);
  const shrubs = o.shrubs ?? (o.mix?.length ? 0 : S.shrubs), gaps = o.gaps ?? S.gaps, size = o.size ?? 1, maxH = o.maxHeight ?? Infinity;
  const len = o.drift ?? clamp(Math.sqrt(spots.length) * 0.3, S.drift[0] * 0.55, S.drift[0]), wid = (S.drift[1] * len) / S.drift[0];
  const bush = S.shrub.length ? S.shrub : ['viburnum' as const];
  const cells = spots.map((q) => cell(q.u, q.v, len, wid, seed));
  const open = (q: Spot) => gaps > 0 && noise(q.u / 3.2, q.v / 3.2, seed + 9) * 0.8 + q.r * 0.2 < 0.18 + gaps * 0.7;
  const cap = o.max ?? Infinity;
  P.sward = S.under && !o.mix?.length ? 1 : 0;
  const ids = [...new Set(cells.map((c) => c[0]))].sort((a, b) => hash2(a, 1, seed) - hash2(b, 1, seed));
  const rank = new Map(ids.map((id, i) => [id, i]));
  if (shrubs > 0) {
    const deep = [...new Set(cells.filter((_, i) => spots[i].front > 0.9 && spots[i].back > 0.5).map((c) => c[0]))].sort((a, b) => hash2(a, 6, seed) - hash2(b, 6, seed));
    const chosen = new Set(deep.slice(0, Math.round(deep.length * shrubs + 0.25)));
    spots.forEach((q, i) => {
      const [id, c] = cells[i];
      if (P.plants.length - from >= cap || !chosen.has(id) || c > 0.6 || (q.k ?? 1) < 0.93 || q.front < 0.9 || q.back < 0.5 || open(q)) return;
      P.put(pick(bush, hash2(id, 2, seed)), q.x, q.z, size * (0.8 + q.r * 0.3), q.r, maxH);
    });
  }
  const offset = hash2(seed, 7, 1);
  spots.forEach((q, i) => {
    if (P.plants.length - from >= cap || open(q)) return;
    const [id, c] = cells[i], wob = (noise(q.u / 4, 0.5, seed + 5) - 0.5) * 0.8, depth = q.front + q.back;
    const rim = Math.min(0.8, depth * 0.3);
    let list: Weighted[];
    if (S.shaded !== false && !o.mix?.length && P.plot.shade?.(q.x, q.z)) list = UNDER;
    else if (edge.length && (q.front < rim + wob * 0.5)) list = edge;
    else if (depth > 2.6 && q.back < Math.min(depth * 0.4, 2.2) + wob) list = back;
    else list = mid;
    const roll = (offset + rank.get(id)! * 0.618034) % 1, mixIn = c > 0.7 && hash2(i, 4, seed) < 0.3;
    const st = pick(list, mixIn ? (roll + 0.37) % 1 : roll), k = size * (1.1 - c * 0.25) * (0.88 + q.r * 0.24) * (q.k ?? 1);
    if (!P.put(st, q.x, q.z, k, q.r, maxH)) {
      const lim = Math.min(maxH, P.plot.ceiling?.(q.x, q.z) ?? Infinity);
      if (STOCK[st].h * k > lim * 1.2) { const low = [...edge, ...mid].map((m) => (Array.isArray(m) ? m[0] : m)).find((m) => STOCK[m].h * k * 0.75 < lim); if (low) P.put(low, q.x, q.z, k, q.r, maxH); }
    }
  });
  P.sward = 0;
  return P.plants.slice(from);
}

function stepFor(P: Planting, o: BedOptions) {
  const dens = clamp((o.density ?? 1) * Math.min(1.1, P.plot.scale ?? 1), 0.2, 2);
  const pitch = (m: Weighted) => { const S = STOCK[Array.isArray(m) ? m[0] : m]; return S.w * S.pitch; };
  const base = o.mix?.length ? Math.min(...o.mix.map(pitch)) : o.scheme === 'cover' ? 1.05 : o.scheme === 'shrubs' ? 1.1 : o.scheme === 'thicket' ? 0.9 : 0.62;
  return (base * (o.size ?? 1)) / Math.sqrt(dens);
}

function usable(P: Planting, strip: Strip) {
  const L = strip.s1 - strip.s0, n = clamp(Math.round(L / 3), 6, 24);
  let A = 0;
  for (let i = 0; i < n; i++) {
    const s = strip.s0 + ((i + 0.5) / n) * L, D = Math.max(0, strip.depth(s));
    if (!D) continue;
    if (!P.plot.ok) { A += D; continue; }
    for (let j = 0; j < 4; j++) { const [x, z] = strip.at(s, ((j + 0.5) / 4) * D); if (P.plot.ok(x, z, 0.35)) A += D / 4; }
  }
  return (A * L) / n;
}

export function fill(to: Plot | Planting, strip: Strip, o: BedOptions = {}): PlantAt[] {
  const P = bed(to), seed = seedOf(o.seed), inset = o.inset ?? 0.3, spots: Spot[] = [];
  let step = stepFor(P, o);
  const L = strip.s1 - strip.s0;
  if (L <= 0) return [];
  let mass = 1, grow = 1;
  if (o.max) {
    const A = usable(P, strip);
    const room = (A * 0.6) / (step * step);
    if (room > o.max) {
      if (o.spread === 'spread') step *= Math.sqrt(room / o.max);
      else { grow = Math.min(1.2, Math.sqrt(room / o.max)); step *= grow; mass = clamp((o.max * step * step) / (A * 0.6), 0.12, 1); }
    }
  }
  const period = clamp(L / Math.max(1, Math.round(L / 12)), 6, 16), phase = hash2(seed, 3, 3) * 6.28;
  const swell = (s: number) => {
    if (mass >= 1) return 1;
    const u = (s - strip.s0) / period, wave = 0.5 + 0.5 * Math.sin(u * 6.28 + phase + 1.5 * noise(u * 0.7, 2, seed + 15));
    const floor = mass > 0.35 ? 0.45 : 0;
    return (floor + (2 - 2 * floor) * wave ** (mass > 0.35 ? 1 : 1.8) * (mass > 0.35 ? 1 : 1.4)) * mass;
  };
  const n = Math.max(1, Math.round(L / step));
  for (let i = 0; i < n; i++) {
    const s = strip.s0 + ((i + 0.5) / n) * L, full = strip.depth(s), m = swell(s);
    if (mass < 1 && m < 0.06) continue;
    const D = mass >= 1 ? full : Math.min(full, Math.max(0.9, full * m)), span = D - inset * 2;
    if (span < -0.2) continue;
    const rows = Math.max(1, Math.round(span / step) + 1);
    for (let j = 0; j < rows; j++) {
      const r = hash2(i, j, seed + 11), t = clamp(s + (((j & 1) - 0.5) * 0.5 + (hash2(i, j, seed + 12) - 0.5) * 0.9) * step, strip.s0, strip.s1);
      const d = rows === 1 ? D / 2 : clamp(inset + (j / (rows - 1)) * span + (hash2(i, j, seed + 13) - 0.5) * step * 0.9, inset * 0.6, D - inset * 0.6);
      const [x, z] = strip.at(t, d);
      const end = o.taper ? smooth(0, o.taper, Math.min(t - strip.s0, strip.s1 - t)) : 1;
      if (end < 1 && hash2(i, j, seed + 14) > 0.25 + end) continue;
      spots.push({ x, z, u: t, v: d, front: Math.min(d, end * 3 + (o.taper ? 0 : 99)), back: D - d, r, k: (0.8 + 0.2 * end) * grow * (mass < 1 ? 0.85 + 0.15 * clamp(m / (mass * 1.5), 0, 1) : 1) });
    }
  }
  return sow(P, spots, o);
}

export function fillArea(to: Plot | Planting, ring: XZ[], o: BedOptions & { front?: XZ[]; angle?: number } = {}): PlantAt[] {
  if (ring.length < 3) return [];
  const P = bed(to), seed = seedOf(o.seed), inset = o.inset ?? 0.3, b = bbox(ring), spots: Spot[] = [];
  let A = 0, cx = 0, cz = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; A += p[0] * q[1] - q[0] * p[1]; cx += p[0] / ring.length; cz += p[1] / ring.length; });
  A = Math.abs(A) / 2;
  let step = stepFor(P, o), mass = 1, grow = 1;
  const room = (A * 0.6) / (step * step);
  if (o.max && room > o.max) {
    if (o.spread === 'spread') step *= Math.sqrt(room / o.max);
    else { grow = Math.min(1.2, Math.sqrt(room / o.max)); step *= grow; mass = clamp((o.max * step * step) / (A * 0.6), 0.1, 1); }
  }
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of ring) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
  const ang = o.angle ?? 0.5 * Math.atan2(2 * sxz, sxx - szz), ca = Math.cos(ang), sa = Math.sin(ang);
  const F = o.front && o.front.length > 1 ? new Line(o.front) : null;
  const far = F ? Math.max(...ring.map(([x, z]) => F.project(x, z)[1])) : 0;
  for (let i = Math.floor(b.minX / step); i * step < b.maxX; i++) for (let j = Math.floor(b.minZ / step); j * step < b.maxZ; j++) {
    const x = (i + 0.2 + hash2(i, j, seed + 12) * 0.6) * step, z = (j + 0.2 + hash2(i, j, seed + 13) * 0.6) * step;
    if (!inRing(ring, x, z)) continue;
    const e = edgeDist([ring], x, z);
    if (e < inset) continue;
    const front = F ? F.project(x, z)[1] : e;
    spots.push({ x, z, u: x * ca + z * sa, v: z * ca - x * sa, front, back: F ? Math.max(e, far - front) : e + 1.5, r: hash2(i, j, seed + 11), k: grow });
  }
  if (mass < 1 && spots.length) {
    const val = spots.map((q) => noise(q.u / 9, q.v / 6, seed + 20) + 0.25 * noise(q.u / 3, q.v / 3, seed + 21) - (F ? (q.front / Math.max(1, far)) * 0.4 : 0));
    const cut = [...val].sort((a, b) => b - a)[Math.min(val.length - 1, Math.floor(val.length * mass * 1.1))];
    return sow(P, spots.filter((q, i) => { q.k = grow * (0.85 + 0.15 * smooth(0, 0.12, val[i] - cut)); return val[i] >= cut; }), o);
  }
  return sow(P, spots, o);
}

export function clump(to: Plot | Planting, x: number, z: number, st: PlantStock, o: { length?: number; width?: number; dir?: XZ; count?: number; size?: number; with?: PlantStock; seed?: string | number } = {}): PlantAt[] {
  const P = bed(to), S = STOCK[st], size = o.size ?? 1, R = rng(seedOf(o.seed ?? `${Math.round(x * 10)},${Math.round(z * 10)}`)), from = P.plants.length;
  const pitch = S.w * S.pitch * size, len = o.length ?? pitch * 5, wid = o.width ?? Math.max(pitch, len * 0.4);
  const [dx0, dz0] = o.dir ?? [1, 0], l = Math.hypot(dx0, dz0) || 1, dx = dx0 / l, dz = dz0 / l;
  const want = o.count ?? Math.max(1, Math.round((Math.PI * len * wid) / 4 / (pitch * pitch)));
  const bend = (R() - 0.5) * wid;
  const tries = Math.ceil(want * 1.6), a0 = R() * 6.28;
  for (let i = 0; i < tries && P.plants.length - from < want; i++) {
    const f = Math.sqrt((i + 0.3) / tries), a = a0 + i * 2.39996, u = Math.cos(a) * f, v = Math.sin(a) * f * (1 - 0.3 * Math.abs(u));
    const along = (u * len) / 2, across = (v * wid) / 2 + bend * (u * u - 0.3);
    const kind = o.with && f > 0.65 && R() < 0.45 ? o.with : st;
    P.put(kind, x + dx * along - dz * across, z + dz * along + dx * across, size * lerp(1.12, 0.82, f) * (0.92 + R() * 0.16), R());
  }
  return P.plants.slice(from);
}

export function clumps(to: Plot | Planting, strip: Strip, o: { mix?: Weighted[]; every?: number; length?: number; width?: number; band?: [number, number]; size?: number; max?: number; seed?: string | number } = {}): PlantAt[] {
  const P = bed(to), R = rng(seedOf(o.seed)), from = P.plants.length, mix = o.mix ?? ([['sedge', 3], ['grass', 2], ['reed', 1]] as Weighted[]);
  const every = o.every ?? 7, [b0, b1] = o.band ?? [0.15, 0.7];
  for (let s = strip.s0 + every * (0.2 + R() * 0.6); s < strip.s1; s += every * (0.6 + R() * 0.8)) {
    if (o.max && P.plants.length - from >= o.max) break;
    const D = strip.depth(s);
    if (D <= 0.3) continue;
    const d = D * lerp(b0, b1, R()), [x, z] = strip.at(s, d), [x1, z1] = strip.at(Math.min(strip.s1, s + 1), d), [x0, z0] = strip.at(Math.max(strip.s0, s - 1), d);
    const length = Math.min((o.length ?? 3.5) * (0.7 + R() * 0.6), 2 * Math.min(s - strip.s0, strip.s1 - s) + 1);
    clump(P, x, z, pick(mix, R()), { length, width: Math.min(o.width ?? 1.4, D), dir: [x1 - x0, z1 - z0], size: o.size, with: pick(mix, R()), seed: Math.floor(R() * 1e6) });
  }
  return P.plants.slice(from);
}

const BLOOMS: Partial<Record<PlantScheme, Weighted[]>> = { meadow: [['susan', 5], ['coneflower', 1.5], ['salvia', 0.6]], prairie: [['susan', 3], ['salvia', 1.5]] };

export function sward(to: Plot | Planting, spots: { x: number; z: number; u: number; v: number; edge: number; r: number }[], pitch: number, o: BedOptions & { height?: number; bloom?: number; sparse?: number } = {}): PlantAt[] {
  const P = bed(to), from = P.plants.length, seed = seedOf(o.seed), scheme = o.scheme ?? 'meadow', S = SCHEMES[scheme], [H0, B0] = S.sward ?? [0.6, 0.3];
  const H = Math.min(o.height ?? H0 * (o.size ?? 1), o.maxHeight ?? 9), bloom = o.bloom ?? B0, gaps = o.gaps ?? 0.04;
  const flowers = o.mix?.length ? o.mix : BLOOMS[scheme] ?? ['susan'];
  for (const q of spots) {
    if (P.plants.length - from >= (o.max ?? Infinity)) break;
    const n = noise(q.u / 7, q.v / 4, seed + 51) * 0.7 + noise(q.u / 2.5, q.v / 2, seed + 52) * 0.3;
    if (gaps > 0 && noise(q.u / 4, q.v / 3, seed + 53) < 0.12 + gaps) continue;
    const lim = Math.min(H, P.plot.ceiling?.(q.x, q.z) ?? 9), fade = 0.6 + 0.4 * smooth(0, 1.6, q.edge);
    const h = lim * (0.75 + 0.5 * n) * (0.88 + q.r * 0.24) * fade, w = (h / 0.9) * 1.1 * 1.3 * (0.92 + ((q.r * 7.7) % 1) * 0.16);
    if (!P.room(q.x, q.z, pitch * 0.3) || (P.plot.ok && !P.plot.ok(q.x, q.z, 0.3))) continue;
    const g = P.plot.ground, y0 = g(q.x, q.z), e = w * 0.3;
    if (!Number.isFinite(y0)) continue;
    let lo = Math.min(y0, g(q.x + e, q.z), g(q.x - e, q.z), g(q.x, q.z + e), g(q.x, q.z - e));
    if (y0 - lo > 0.6) { if (!P.plot.ledge?.(q.x, q.z)) continue; lo = y0; }
    const y = y0 - Math.min(0.25, (y0 - lo) * 0.6) - 0.03;
    const [id, c] = cell(q.u, q.v, o.drift ?? 6, 3.5, seed + 54);
    const inFlower = bloom > 0 && hash2(id, 1, seed + 55) < bloom * 1.5 && c < 0.35 + bloom * 0.7 + (q.r - 0.5) * 0.3;
    if (inFlower) {
      const st = pick(flowers, hash2(id, 2, seed + 55)), K = STOCK[st];
      const fw = clamp(pitch * 1.5, 1.2, 1.9);
      P.place({ stock: st, x: q.x, y: y + 0.04, z: q.z, yaw: q.r * 6.28, w: fw, h: clamp(h * 1.1, K.h * 0.9, K.h * 1.5), seed: q.r, whole: true }, pitch * 0.3);
    } else if (o.sparse && (q.r * 31.7) % 1 > o.sparse * (0.4 + 1.2 * n)) continue;
    else if (H > 0.75 && n > 0.5) P.place({ stock: 'reed', x: q.x, y, z: q.z, yaw: q.r * 6.28, w: w * 0.75, h: h * 1.2, seed: q.r }, pitch * 0.3);
    else P.place({ stock: 'grass', x: q.x, y, z: q.z, yaw: q.r * 6.28, w, h, seed: q.r }, pitch * 0.3);
  }
  return P.plants.slice(from);
}

export function cost(list: readonly PlantAt[]): { count: number; near: number; mid: number } {
  let near = 0, mid = 0;
  for (const p of list) { const k = p.whole ? 2.5 : 1; near += STOCK[p.stock].tris[0] * k; mid += STOCK[p.stock].tris[1] * k; }
  return { count: list.length, near, mid };
}


export type TreeKind = 'oak' | 'elm' | 'locust' | 'redbud' | 'ginkgo' | 'maple' | 'pine' | 'cypress' | 'spruce';

export const TREES: Record<TreeKind, { heights: [number, number]; share: number; spread: number; clear: number; tris: number }> = {
  oak: { heights: [7, 22], share: 1, spread: 0.46, clear: 0.24, tris: 17500 },
  elm: { heights: [11, 21], share: 1, spread: 0.42, clear: 0.26, tris: 16500 },
  locust: { heights: [7, 17], share: 1, spread: 0.4, clear: 0.3, tris: 13600 },
  redbud: { heights: [5.2, 7.5], share: 1, spread: 0.55, clear: 0.3, tris: 13400 },
  ginkgo: { heights: [7, 12.5], share: 1, spread: 0.27, clear: 0.22, tris: 8700 },
  maple: { heights: [14.5, 21], share: 0.45, spread: 0.36, clear: 0.24, tris: 19800 },
  pine: { heights: [11, 22], share: 0.6, spread: 0.27, clear: 0.2, tris: 16700 },
  cypress: { heights: [12, 20], share: 0, spread: 0.27, clear: 0.16, tris: 20000 },
  spruce: { heights: [9, 18], share: 0, spread: 0.25, clear: 0.06, tris: 25000 },
};

export type TreeMix = 'campus' | 'riparian' | 'park' | 'small';
export const MIXES: Record<TreeMix, [TreeKind, number][]> = {
  campus: [['oak', 4], ['locust', 3], ['elm', 3], ['redbud', 1.5], ['ginkgo', 0.5]],
  riparian: [['elm', 5], ['oak', 3], ['locust', 2.5], ['redbud', 1]],
  park: [['locust', 4], ['oak', 3], ['redbud', 2.5], ['elm', 1.5]],
  small: [['redbud', 5], ['locust', 1.5], ['ginkgo', 1]],
};

export interface TreeAt { kind: TreeKind; x: number; y: number; z: number; height: number; radius: number; yaw: number }
export interface StandingTree { id?: string; x: number; z: number; y?: number; height: number; radius?: number; species?: string }

export function treeOf(kind: TreeKind, t = 0.5, maxHeight = Infinity): { kind: TreeKind; height: number; radius: number } {
  let k = kind;
  if (TREES[k].heights[0] > maxHeight) k = maxHeight >= 7 ? 'locust' : 'redbud';
  const K = TREES[k], hi = Math.max(K.heights[0], Math.min(K.heights[1], maxHeight));
  const height = lerp(K.heights[0], hi, clamp(t, 0, 1));
  return { kind: k, height, radius: height * K.spread };
}

export function remodelled(t: StandingTree): { kind: TreeKind; height: number; radius: number } {
  const swap: Record<string, TreeKind> = { maple: t.height < 9 ? 'locust' : 'elm', cypress: 'elm', spruce: 'oak', pine: 'oak' };
  let k = (swap[t.species ?? ''] ?? t.species ?? 'oak') as TreeKind;
  if (!TREES[k]) k = 'oak';
  if (t.height < 7) k = 'redbud';
  else if (k === 'redbud' && t.height > 9) k = 'locust';
  else if ((k === 'elm' && t.height < 10) || (k === 'ginkgo' && t.height > 14)) k = 'locust';
  const [lo, hi] = TREES[k].heights, height = clamp(t.height, lo, hi);
  return { kind: k, height, radius: height * TREES[k].spread };
}

export interface Deck { line: XZ[]; half: number; y: number;   disc?: { at: XZ; r: number } }

export interface ClearOptions {
  margin?: number;
  approach?: number;
  headroom?: number;
  overhang?: number;
}

function deckGap(D: Deck, L: Line, x: number, z: number, approach: number) {
  const [s, , off] = L.project(x, z);
  let along = 0;
  if (s <= 1e-6) { const [px, pz, dx, dz] = L.at(0); along = Math.max(0, -((x - px) * dx + (z - pz) * dz)); }
  else if (s >= L.len - 1e-6) { const [px, pz, dx, dz] = L.at(L.len); along = Math.max(0, (x - px) * dx + (z - pz) * dz); }
  const gap = Math.hypot(Math.max(0, Math.abs(off) - D.half), Math.max(0, along - approach));
  return D.disc ? Math.min(gap, Math.max(0, Math.hypot(x - D.disc.at[0], z - D.disc.at[1]) - D.disc.r)) : gap;
}

export function crowdsDeck(t: StandingTree, D: Deck, o: ClearOptions = {}, L = new Line(D.line)): boolean {
  const K = TREES[t.species as TreeKind] ?? TREES.oak, r = t.radius ?? t.height * K.spread;
  const gap = deckGap(D, L, t.x, t.z, o.approach ?? 3);
  if (gap < (o.margin ?? 2) + Math.min(1.5, t.height * 0.06)) return true;
  const over = r * (1 - (o.overhang ?? 0.35));
  if (gap >= over) return false;
  const under = (t.y ?? D.y) + Math.max(Math.min(2.7, t.height * 0.45), t.height * K.clear);
  return under < D.y + (o.headroom ?? 3.5) || gap < r * 0.3;
}

export function deckOutline(D: Deck, margin = 2, approach = 3): XZ[] {
  const L = new Line(D.line), n = Math.max(1, Math.ceil(L.len / 4)), left: XZ[] = [], right: XZ[] = [];
  const at = (s: number, off: number): XZ => {
    const c = clamp(s, 0, L.len), [x, z, dx, dz] = L.at(c), e = s - c;
    return [x + dx * e - dz * off, z + dz * e + dx * off];
  };
  for (let i = 0; i <= n; i++) {
    const s = lerp(-approach, L.len + approach, i / n);
    left.push(at(s, -(D.half + margin))); right.push(at(s, D.half + margin));
  }
  return [...left, ...right.reverse()];
}

export function stepAside(t: StandingTree, decks: readonly Deck[], ok: (x: number, z: number) => boolean, o: ClearOptions = {}, reach = 8): XZ | null {
  const lines = decks.map((D) => new Line(D.line));
  for (let d = 1.5; d <= reach; d += 1) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
    if (ok(x, z) && !decks.some((D, k) => crowdsDeck({ ...t, x, z }, D, o, lines[k]))) return [x, z];
  }
  return null;
}

export interface GroveOptions {
  mix?: TreeMix | [TreeKind, number][];
  every?: number;
  band?: [number, number];
  size?: [number, number];
  maxHeight?: number;
  max?: number;
  existing?: readonly StandingTree[];
  decks?: readonly Deck[];
  ok?(x: number, z: number, radius: number): boolean;
  seed?: string | number;
}

export function grove(plot: Plot, strip: Strip, o: GroveOptions = {}): TreeAt[] {
  const R = rng(seedOf(o.seed ?? 'grove')), mix = typeof o.mix === 'object' ? o.mix : MIXES[o.mix ?? 'campus'];
  const every = o.every ?? 14, [b0, b1] = o.band ?? [0.3, 0.8], [z0, z1] = o.size ?? [0.2, 0.8], max = o.max ?? 12;
  const decks = (o.decks ?? []).map((D) => ({ D, L: new Line(D.line) })), out: TreeAt[] = [];
  const others: StandingTree[] = [...(o.existing ?? [])];
  let last: TreeKind | null = null;
  for (let s = strip.s0 + every * (0.25 + R() * 0.5); s < strip.s1 && out.length < max; s += every * (0.65 + R() * 0.7)) {
    const kind: TreeKind = last && R() < 0.4 ? last : pick(mix, R()), T = treeOf(kind, lerp(z0, z1, R()), o.maxHeight);
    for (let k = 0; k < 10; k++) {
      const t = clamp(s + (k ? (R() - 0.5) * every * 0.6 : 0), strip.s0, strip.s1), D = strip.depth(t);
      if (D <= 0) break;
      const [x, z] = strip.at(t, D * lerp(b0, b1, R())), y = plot.ground(x, z);
      const tree: TreeAt = { ...T, x, y, z, yaw: R() * Math.PI * 2 };
      if (!Number.isFinite(y) || (plot.ok && !plot.ok(x, z, 1)) || (o.ok && !o.ok(x, z, T.radius))) continue;
      if (decks.some((d) => crowdsDeck({ ...tree, species: T.kind }, d.D, { margin: 3 }, d.L))) continue;
      if (others.some((q) => Math.hypot(q.x - x, q.z - z) < Math.max(3, 0.75 * ((q.radius ?? q.height * 0.4) + T.radius)))) continue;
      out.push(tree); others.push(tree); last = kind;
      break;
    }
  }
  return out;
}

export function shadeOf(trees: readonly StandingTree[]) {
  const g = new Grid<{ x: number; z: number; r: number }>(16);
  for (const t of trees) { const r = (t.radius ?? t.height * 0.4) * 0.7; g.add({ x: t.x, z: t.z, r }, t.x - r, t.z - r, t.x + r, t.z + r); }
  return (x: number, z: number) => g.at(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.r * (0.8 + 0.4 * smooth(0.2, 0.8, noise(x / 3, z / 3, 21))));
}


const GROWN: Record<PlantStock, [Kind, number?]> = {
  sedge: ['fountain'], grass: ['fountain'], reed: ['reed'], prairie: ['reed'],
  susan: ['drift_cone', 0xc8a434], coneflower: ['drift_cone', 0xbc84ae], daisy: ['drift_shasta', 0xb0aea4],
  salvia: ['drift_salvia', 0x6a6290], marigold: ['drift_marigold', 0xccb03a], annual: ['drift_annual', 0x7c68b0],
  hosta: ['hosta'], hosta_pale: ['hosta_pale'], fern: ['fern'],
  viburnum: ['viburnum'], privet: ['privet'], hydrangea: ['hydrangea', 0xbcbeae], yew: ['yew'], boxwood: ['boxwood'],
  cover: ['cover'], trail: ['trail'],
};

export function copiesOf(list: readonly PlantAt[]): Copy[] {
  const out: Copy[] = [], used = new Set<PlantAt>(), g = new Grid<PlantAt>(2);
  for (const p of list) if (STOCK[p.stock].group === 'flower' && !p.whole) g.add(p, p.x, p.z);
  for (const p of list) {
    if (used.has(p)) continue;
    const [kind, color] = GROWN[p.stock], [W, H] = SIZE[kind], S = STOCK[p.stock], paint = color === undefined ? 0 : 1;
    if (p.whole) {
      const k = p.w / W;
      out.push({ kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, sx: k, sy: clamp(p.h / H, k * 0.7, k * 1.5), sz: k, seed: p.seed, color: p.color ?? color ?? 0xffffff, paint });
      continue;
    }
    if (S.group === 'flower') {
      const all = [p, ...g.near(p.x, p.z, 1.2).filter((q) => q !== p && q.stock === p.stock && !used.has(q) && Math.hypot(q.x - p.x, q.z - p.z) < p.w * 1.25 && Math.abs(q.y - p.y) < 0.2).slice(0, 2)];
      const avg = (f: (q: PlantAt) => number) => all.reduce((s, q) => s + f(q), 0) / all.length;
      for (const q of all) used.add(q);
      const k = avg((q) => q.w / S.w) * [0.72, 0.9, 1.05][all.length - 1];
      out.push({ kind, x: avg((q) => q.x), y: avg((q) => q.y), z: avg((q) => q.z), yaw: p.yaw, sx: k, sy: clamp(avg((q) => q.h) / H, k * 0.8, k * 1.2), sz: k, seed: p.seed, color: p.color ?? color!, paint });
      continue;
    }
    const sx = p.w / W;
    out.push({ kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, sx, sy: kind === 'cover' ? p.h / H : clamp(p.h / H, sx * (S.group === 'grass' ? 0.6 : 0.7), sx * 1.3), sz: p.d ? p.d / W : sx, seed: p.seed, color: color ?? 0xffffff, paint });
  }
  return out;
}

function plain(st: PlantStock): [PlantKind, number, PlantUse?] {
  const g = STOCK[st].group;
  switch (g) {
    case 'grass': return st === 'prairie' ? ['prairie', 0] : ['grasses', st === 'reed' ? 0 : 1];
    case 'flower': return ['flowers', st === 'salvia' ? 2 : st === 'daisy' ? 1 : st === 'coneflower' ? 3 : 0, 'native'];
    case 'leaf': return ['flowers', st === 'fern' ? 1 : 0, 'shade'];
    case 'shrub': return ['shrub', 1, st === 'yew' ? 'evergreen' : st === 'boxwood' ? 'round' : 'accent'];
    case 'cover': return ['cover', 0];
    default: { const never: never = g; return never; }
  }
}

export function sowInto(c: Creek, list: readonly PlantAt[]) {
  const S = sites.get(c), fixed = S?.fixed;
  if (S) S.fixed = false;
  if (!list.length) return;
  if (!S || S.late || fixed) { emit(c, list); return; }
  for (const p of list) S.held.push(p);
}

function emit(c: Creek, list: readonly PlantAt[]) {
  if (c.quality === 'low') {
    list.forEach((p, i) => {
      const [kind, tone, use] = plain(p.stock);
      if (kind !== 'shrub' && i % 3) return;
      c.plant(kind, p.x, p.z, { y: p.y + 0.02, w: p.w, h: p.h, yaw: p.yaw, tone, use });
    });
    return;
  }
  for (const p of list) if (p.stock === 'prairie') c.plant('prairie', p.x, p.z, { y: p.y + 0.02, w: p.w, h: p.h, yaw: p.yaw, tone: Math.floor(p.seed * 12) });
  c.copies(copiesOf(list.filter((p) => p.stock !== 'prairie')));
}


export function deckOf(b: Bridge): Deck {
  const n = Math.max(1, Math.ceil(b.len / 4)), mid = (b.outer[1] - b.outer[0]) / 2;
  return { line: Array.from({ length: n + 1 }, (_, i): XZ => { const p = b.at((b.len * i) / n, mid); return [p[0], p[2]]; }), half: (b.outer[0] + b.outer[1]) / 2, y: b.deck((b.over[0] + b.over[1]) / 2), ...(b.disc && { disc: { at: b.disc.at, r: b.disc.r } }) };
}

export function mappedTrees(c: Creek, reach = 30): StandingTree[] {
  const b = c.bounds, out: StandingTree[] = [];
  for (const p of c.M.input.props) {
    if (!p?.at || p.kind !== 'tree' || p.landmark) continue;
    const [x, z] = p.at;
    if (x < b.minX - reach || x > b.maxX + reach || z < b.minZ - reach || z > b.maxZ + reach) continue;
    const t = p.tags ?? {}, text = [t.species, t.genus, t.taxon, p.name].filter(Boolean).join(' ');
    if (/stump|vacant|no planting/i.test(text)) continue;
    const sp = text ? matchSpecies(text) : -1, height = Number(p.height) || 12;
    out.push({ id: p.id, x, z, height, radius: Number(p.radius) || height * 0.4, species: sp >= 0 ? SPECIES[sp].id : undefined });
  }
  return out;
}

interface Site { held: PlantAt[]; late: boolean; fixed: boolean; P: Planting; decks: { D: Deck; L: Line }[]; trees: StandingTree[]; added: TreeAt[]; ground(x: number, z: number): number; clear(x: number, z: number, r: number, loose?: boolean): boolean; avoid: ((x: number, z: number, r: number) => boolean)[]; over: { y?: (x: number, z: number) => number; ledge?: boolean; free?: boolean; wet?: number } }
const sites = new WeakMap<Creek, Site>();

function inChannel(r: Run, x: number, z: number): { h: Half; o: number; level: number; s: number; k: number } | null {
  const l = r.locate(x, z);
  if (l.s <= 0 || l.s >= r.len) return null;
  const q = r.section(l.s), h = q.halves[l.o < 0 ? 0 : 1], o = Math.abs(l.o);
  return o <= h.o[RIM] ? { h, o, level: q.level, s: l.s, k: l.o < 0 ? 0 : 1 } : null;
}
const patched = (c: Creek, x: number, z: number) => c.patches.some((p) => p.has(x, z));

function onExit(c: Creek, x: number, z: number, r: number) {
  for (const e of c.exits) {
    const l = e.run.locate(x, z);
    if (l.s < e.s0 - r - 0.5 || l.s > e.s2 + r + 0.8 || (l.o < 0) !== (e.side === 'left')) continue;
    const h = e.run.section(l.s).halves[l.o < 0 ? 0 : 1], d = Math.abs(l.o) - h.o[SHORE];
    if (d > -1.5 - r && d < h.o[RIM] - h.o[SHORE] + (l.s > e.s1 - 1 ? 2.5 : 0.3) + r) return true;
  }
  return false;
}
const built = (c: Creek, x: number, y: number, z: number, r: number) => onExit(c, x, z, r) || (c.walks.any && c.walks.near(x, z, r, Math.max(y, c.ground(x, z)) + 0.15));

function siteOf(c: Creek): Site {
  let S = sites.get(c);
  if (S) return S;
  const M = c.M, decks = c.bridges.map((b) => { const D = deckOf(b); return { D, L: new Line(D.line) }; });
  const trees = mappedTrees(c).filter((t) => c.mode === 'grade' || !c.runs.some((r) => inChannel(r, t.x, t.z)));
  const over: Site['over'] = {};
  const ground = (x: number, z: number) => {
    if (over.y) { const v = over.y(x, z); if (Number.isFinite(v)) return v; }
    const y = c.ground(x, z);
    if (c.mode !== 'grade' || patched(c, x, z)) return y;
    for (const r of c.runs) { const q = inChannel(r, x, z); if (q && q.o >= q.h.o[SHORE]) return Math.max(y, heightOn(q.h, q.o)); }
    return y;
  };
  const stuff = new Grid<XZ>(8);
  for (const it of c.items(40)) stuff.add([it.x, it.z], it.x, it.z);
  for (const b of M.input.buildings) for (const e of b.entrances ?? []) if (e.at && e.at[0] > c.bounds.minX - 40 && e.at[0] < c.bounds.maxX + 40 && e.at[1] > c.bounds.minZ - 40 && e.at[1] < c.bounds.maxZ + 40) for (let i = 0; i < 8; i++) { const p: XZ = [e.at[0] + Math.cos(i * 0.785) * 1.5, e.at[1] + Math.sin(i * 0.785) * 1.5]; stuff.add(p, p[0], p[1]); }
  const walls = new Grid<XZ>(4);
  const avoid: Site['avoid'] = [];
  const clear = (x: number, z: number, r: number, loose = false) => {
    if (avoid.some((f) => f(x, z, r))) return false;
    if (over.free) return true;
    if (c.onWay(x, z, r + 0.25) || M.F.inBuilding(x, z, r + 0.4)) return false;
    if (decks.some(({ D, L }) => deckGap(D, L, x, z, 2.5) < r + 0.6)) return false;
    if (c.walks.any && !over.y && c.walks.near(x, z, r, c.ground(x, z) + 0.15)) return false;
    if (S?.late && onExit(c, x, z, r)) return false;
    if (loose) return true;
    if (c.mode === 'lowered' && !over.y) {
      const r = c.runs.length > 1 ? c.nearest(x, z) : c.run, l = r.locate(x, z), q = r.section(l.s), h = q.halves[l.o < 0 ? 0 : 1];
      if ((Math.abs(l.o) <= h.o[RIM] || patched(c, x, z)) && ground(x, z) < q.level - (over.wet ?? -0.02)) return false;
    }
    const mine = patched(c, x, z) || c.runs.some((q) => inChannel(q, x, z));
    if (!mine) {
      const zn = M.zones.at(x, z);
      if ((zn && (zn.water || zn.hard)) || M.L.band(x, z)) return false;
      if (stuff.some(x, z, r + 0.8, (p) => Math.hypot(p[0] - x, p[1] - z) < r + 0.8)) return false;
      if (walls.some(x, z, r + 0.5, (p) => Math.hypot(p[0] - x, p[1] - z) < r + 0.4)) return false;
    }
    return true;
  };
  for (const w of c.walls(30)) if (!(BUDGET[c.key] && (w.kind === 'wall' || w.kind === 'curbwall'))) for (const p of densify(w.pts, 0.7)) walls.add(p, p[0], p[1]);
  const ceiling = decks.length ? (x: number, z: number) => { let g = 9; for (const { D, L } of decks) g = Math.min(g, deckGap(D, L, x, z, 3)); return g < 3 ? 0.75 + g * 0.15 : Infinity; } : undefined;
  const P = new Planting({ ground, ok: (x, z, r) => clear(x, z, r), shade: shadeOf(trees), ceiling, ledge: () => !!over.ledge, scale: c.scale });
  for (const t of trees) P.reserve(t.x, t.z, 0.5);
  const site: Site = (S = { held: [], late: false, fixed: false, P, decks, trees, added: [], ground, clear, avoid, over });
  sites.set(c, site);
  c.later(() => {
    site.late = true;
    const any = c.exits.length || c.walks.any;
    emit(c, any ? site.held.filter((p) => !built(c, p.x, p.y, p.z, Math.min(0.6, p.w * 0.35))) : site.held);
    site.held = [];
  });
  return site;
}

export const garden = (c: Creek): Planting => siteOf(c).P;
export const surfaceAt = (c: Creek, x: number, z: number) => siteOf(c).ground(x, z);
export function keepClear(c: Creek, where: [x: number, z: number, r: number] | Path | ((x: number, z: number, r: number) => boolean)) {
  const S = siteOf(c);
  if (typeof where === 'function') S.avoid.push(where);
  else if (typeof where[0] === 'number') { const [x, z, r] = where as [number, number, number]; S.avoid.push((a, b, m) => Math.hypot(a - x, b - z) < r + m); }
  else { const ring = flatOf(where as Path), b = bbox(ring); S.avoid.push((x, z, m) => x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m && (inRing(ring, x, z) || edgeDist([ring], x, z) < m)); }
}

export interface Seating {
  y?: number | ((x: number, z: number) => number);
  ledge?: boolean;
  wade?: number;
  anywhere?: boolean;
}

function heightAlong(l: Path): ((x: number, z: number) => number) | undefined {
  if (l.length < 2 || l[0].length < 3) return undefined;
  const L = new Line(flatOf(l));
  return (x, z) => { const s = L.project(x, z)[0], i = L.seg(s); return lerp(l[i][1], l[i + 1][1], clamp((s - L.s[i]) / (L.s[i + 1] - L.s[i] || 1), 0, 1)); };
}

function seated<T>(c: Creek, o: Seating, f: (S: Site) => T, line?: Path): T {
  const S = siteOf(c), y = o.y ?? (line && heightAlong(line));
  S.over.y = typeof y === 'number' ? () => y : y; S.over.ledge = o.ledge; S.over.free = o.anywhere; S.over.wet = o.wade;
  S.fixed = !!y || !!o.anywhere;
  try { return f(S); } finally { S.over.y = undefined; S.over.wet = undefined; S.over.ledge = S.over.free = false; }
}

const areaOf = (c: Creek) => SEGMENTS.find((s) => s.key === c.key)?.area ?? 'north';
const BY_KEY: Record<string, PlantScheme> = {
  'nc-loomis': 'rough', 'nc-goodwin': 'rough', 'nc-gregory': 'rough', 'nc-lincoln': 'shrubs',
  'ct-cycle': 'prairie', 'ct-third': 'prairie', 'ct-sixth': 'rough',
  'nb-univ': 'rough', 'nb-mid': 'rough',
  'ub-lincoln': 'thicket', 'ub-busey': 'thicket', 'ub-coler': 'thicket', 'ub-mccullough': 'rough', 'ub-race': 'terrace', 'ub-rail': 'sedges',
};
export function schemeFor(c: Creek): PlantScheme {
  const a = areaOf(c);
  return BY_KEY[c.key] ?? (a === 'north' ? 'cover' : a === 'campustown' ? 'meadow' : 'wild');
}

export interface Stretch { run?: Run; s0?: number; s1?: number }
type Sides = Side | 'both';
const sidesOf = (s: Sides): Side[] => (s === 'both' ? ['left', 'right'] : [s]);
const runsOf = (c: Creek, o: Stretch) => (o.run ? [o.run] : c.runs);

export interface BankBed extends BedOptions, Stretch, Seating {
  d0?: number; d1?: number;
  from?: 'shore' | 'rim';
  clear?: boolean;
}

export function bankStrip(run: Run, side: Side, d0: number | ((s: number) => number), d1: number | ((s: number) => number), o: Stretch = {}): Strip {
  const k = side === 'right' ? 1 : 0, f0 = typeof d0 === 'number' ? () => d0 : d0, f1 = typeof d1 === 'number' ? () => d1 : d1;
  return { s0: clamp(o.s0 ?? 0, 0, run.len), s1: clamp(o.s1 ?? run.len, 0, run.len), depth: (s) => f1(s) - f0(s), at: (s, d) => { const q = run.section(s); return onHalf(q, k, q.halves[k].o[SHORE] + f0(s) + d); } };
}

function outline(st: Strip): XZ[] {
  const n = Math.max(1, Math.ceil((st.s1 - st.s0) / 2)), a: XZ[] = [], b: XZ[] = [];
  for (let i = 0; i <= n; i++) { const s = lerp(st.s0, st.s1, i / n); a.push(st.at(s, 0)); b.push(st.at(s, Math.max(0.05, st.depth(s)))); }
  return [...a, ...b.reverse()];
}

function budget(c: Creek, area: number, share = 1) {
  const q = Math.min(1, c.scale), total = (BUDGET[c.key]?.plants ?? 450) * q, left = total - c.plants - (sites.get(c)?.held.length ?? 0);
  return Math.max(4, Math.round(Math.min(area * 1.6, total * 0.85, left) * share));
}
export const remaining = (c: Creek) => Math.max(0, Math.round((BUDGET[c.key]?.plants ?? 450) * Math.min(1, c.scale)) - c.plants - (sites.get(c)?.held.length ?? 0));
const areaOfStrip = (st: Strip) => { let A = 0; for (let i = 0; i < 12; i++) A += (Math.max(0, st.depth(lerp(st.s0, st.s1, (i + 0.5) / 12))) * (st.s1 - st.s0)) / 12; return A; };

function bedStrip(c: Creek, side: Side, run: Run, o: BankBed): Strip {
  const k = side === 'right' ? 1 : 0, width = (s: number) => { const h = run.section(s).halves[k]; return h.o[RIM] - h.o[SHORE]; };
  const mid = run.section(((o.s0 ?? 0) + (o.s1 ?? run.len)) / 2).halves[k];
  let open = 0;
  for (let j = SHORE; j < RIM; j++) if (!mid.riser[j]) open += mid.o[j + 1] - mid.o[j];
  const hard = !soft(mid.edge) && open < 1.5;
  const rim = o.from === 'rim' || (o.from === undefined && o.d0 === undefined && hard);
  const a = o.d0 ?? (rim ? 0.4 : 0.3), b = o.d1;
  const base = (s: number) => (rim ? width(s) : 0);
  return bankStrip(run, side, (s) => base(s) + a, (s) => base(s) + (b ?? (rim ? a + 3 : Math.max(a + 1.5, width(s) + 0.5))), o);
}

function sowTufts(c: Creek, S: Site, A: number, o: BedOptions, pickAt: (R: () => number) => [number, number, number] | null, over = 1) {
  const U = (o.mix?.length && o.undergrowth === undefined ? undefined : SCHEMES[o.scheme ?? 'terrace'].under) ?? (o.undergrowth ? [2, 0.55, 0.1] : undefined), k = o.undergrowth ?? 1;
  if (!U || k <= 0 || c.quality === 'low' || A < 1) return;
  if (!earthworks(c)) return;
  const seed = seedOf(o.seed), R = rng(seed + 77), n = Math.min(3000, Math.round(A * U[0] * k * (c.quality === 'medium' ? 0.6 : 1))), H = Math.min(U[1], o.maxHeight ?? 9);
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n * Math.min(4, over); i++) {
    const q = pickAt(R), r1 = R(), r2 = R(), r3 = R();
    if (!q) continue;
    const [x, z, m] = q, cl = noise(x / 6, z / 6, seed + 40);
    if (r1 > m * (SCHEMES[o.scheme ?? 'terrace'].sward ? 0.75 + 0.5 * cl : 0.35 + smooth(0.25, 0.6, cl)) || !S.clear(x, z, 0.2)) continue;
    const y = S.ground(x, z);
    if (!Number.isFinite(y)) continue;
    const lim = Math.min(H, S.P.plot.ceiling?.(x, z) ?? 9), green = U[2] === 0, cell = green ? (r3 < 0.15 ? Tuft.Seeded : Tuft.Grass) : r2 < U[2] * 0.25 ? Tuft.Goldenrod : r2 < U[2] * 0.6 ? Tuft.Forb : r3 < 0.06 ? Tuft.Dry : r3 < 0.3 ? Tuft.Seeded : Tuft.Grass;
    const key = `${Math.floor(x / 32)},${Math.floor(z / 32)}`;
    let g = groups.get(key); if (!g) groups.set(key, (g = []));
    g.push(x, y - 0.1, z, cell, r2 * 40, lim * (0.7 + ((r3 * 13.1) % 1) * 0.6) * (0.6 + 0.4 * m), cell >= Tuft.Goldenrod ? 1.1 : 1.4 + r1 * 0.6, 0.95 + 0.3 * ((r2 * 7.3) % 1));
  }
  for (const g of groups.values()) c.draw(g[0], g[2], (s) => {
    if (s.lod) return;
    const out = s.own(SCRUB);
    for (let i = 0; i < g.length; i += 8) if (!((c.exits.length || c.walks.any) && built(c, g[i], g[i + 1], g[i + 2], 0.2))) tuft(out, g[i], g[i + 1], g[i + 2], g[i + 3], g[i + 4], g[i + 5], g[i + 6], g[i + 7]);
  });
}

function undergrow(c: Creek, S: Site, st: Strip, o: BedOptions) {
  sowTufts(c, S, areaOfStrip(st), o, (R) => {
    const s = lerp(st.s0, st.s1, R()), D = st.depth(s), d = R() * D;
    if (D < 0.3) return null;
    const [x, z] = st.at(s, d), wob = (noise(s / 4, 1, 9) - 0.5) * 1.2;
    return [x, z, Math.min(smooth(0, 2.5, Math.min(s - st.s0, st.s1 - s)) * 0.8 + 0.2, 1 - smooth(D * 0.7, D + 0.2, d + wob))];
  });
}

export interface FieldOptions extends BedOptions, Seating {
  height?: number;
  bloom?: number;
  clear?: boolean;
}

const pitchFor = (c: Creek, A: number, max: number) => Math.max(0.85 / Math.min(1.1, c.scale), Math.sqrt((A * 0.92) / Math.max(4, max)));
const sparseFor = (c: Creek, o: FieldOptions) => (o.undergrowth === 0 || !earthworks(c) ? undefined : o.scheme === 'sedges' ? 0.65 : 0.5);

function swardOn(c: Creek, S: Site, st: Strip, o: FieldOptions, max: number): PlantAt[] {
  const A = usable(S.P, st), L = st.s1 - st.s0, seed = seedOf(o.seed);
  if (A < 0.5 || L < 0.5) return [];
  const pitch = pitchFor(c, A, max) / Math.sqrt(clamp(o.density ?? 1, 0.4, 1.6)), n = Math.max(1, Math.round(L / pitch)), spots: Parameters<typeof sward>[1] = [];
  for (let i = 0; i < n; i++) {
    const s = st.s0 + ((i + 0.5) / n) * L, D = st.depth(s);
    if (D < 0.4) continue;
    const rows = Math.max(1, Math.round(D / pitch));
    for (let j = 0; j < rows; j++) {
      const t = clamp(s + (hash2(i, j, seed + 61) - 0.5) * pitch * 0.8, st.s0, st.s1), d = clamp(((j + 0.15 + hash2(i, j, seed + 62) * 0.7) / rows) * D, Math.min(0.3, D / 2), Math.max(D / 2, D - 0.3));
      const [x, z] = st.at(t, d);
      spots.push({ x, z, u: t, v: d, edge: Math.min(d + 0.4, D - d, o.taper ? Math.min(t - st.s0, st.s1 - t) : 9), r: hash2(i, j, seed + 63) });
    }
  }
  undergrow(c, S, st, { ...o, mix: undefined, undergrowth: o.undergrowth ?? clamp(pitch, 1, 1.5) });
  return sward(S.P, spots, Math.min(pitch, 1.6), { ...o, max, sparse: sparseFor(c, o) });
}

function swardIn(c: Creek, S: Site, ring: XZ[], A: number, o: FieldOptions, max: number): PlantAt[] {
  const b = bbox(ring), seed = seedOf(o.seed), spots: Parameters<typeof sward>[1] = [];
  let open = 0;
  for (let i = 0; i < 64; i++) { const x = lerp(b.minX, b.maxX, hash2(i, 1, 5)), z = lerp(b.minZ, b.maxZ, hash2(i, 2, 5)); if (S.clear(x, z, 0.3)) open++; }
  const box = (b.maxX - b.minX) * (b.maxZ - b.minZ), pitch = pitchFor(c, Math.min(A, (box * open) / 64), max) / Math.sqrt(clamp(o.density ?? 1, 0.4, 1.6));
  for (let i = Math.floor(b.minX / pitch); i * pitch < b.maxX; i++) for (let j = Math.floor(b.minZ / pitch); j * pitch < b.maxZ; j++) {
    const x = (i + 0.1 + hash2(i, j, seed + 61) * 0.8) * pitch, z = (j + 0.1 + hash2(i, j, seed + 62) * 0.8) * pitch;
    if (!inRing(ring, x, z)) continue;
    const e = edgeDist([ring], x, z);
    if (e >= (o.inset ?? 0.25)) spots.push({ x, z, u: x, v: z, edge: e, r: hash2(i, j, seed + 63) });
  }
  tuftsIn(c, S, ring, A, { ...o, mix: undefined, undergrowth: o.undergrowth ?? clamp(pitch, 1, 1.5) });
  return sward(S.P, spots, Math.min(pitch, 1.6), { ...o, max, sparse: sparseFor(c, o) });
}

function tuftsIn(c: Creek, S: Site, ring: XZ[], A: number, o: BedOptions) {
  const b = bbox(ring);
  sowTufts(c, S, A, o, (R) => { const x = lerp(b.minX, b.maxX, R()), z = lerp(b.minZ, b.maxZ, R()); return inRing(ring, x, z) ? [x, z, smooth(0, 1.2, edgeDist([ring], x, z))] : null; }, ((b.maxX - b.minX) * (b.maxZ - b.minZ)) / Math.max(1, A));
}
const areaIn = (ring: XZ[]) => Math.abs(ring.reduce((A, p, i) => { const q = ring[(i + 1) % ring.length]; return A + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0));

export function field(c: Creek, where: Path | Strip, o: FieldOptions = {}): PlantAt[] {
  const strip = Array.isArray(where) ? null : (where as Strip), ring = strip ? (strip.s1 - strip.s0 >= 0.5 ? outline(strip) : []) : flatOf(where as Path);
  if (ring.length < 3) return [];
  if (o.clear) { c.clearGrass(ring); c.clearPlants(ring); }
  const A = strip ? areaOfStrip(strip) : areaIn(ring), own = schemeFor(c);
  const opt = { ...o, scheme: o.scheme ?? (SCHEMES[own].sward ? own : 'meadow'), seed: o.seed ?? `${c.key}f${Math.round(ring[0][0])},${Math.round(ring[0][1])}` }, max = o.max ?? budget(c, A);
  const out = seated(c, o, (S) => (strip ? swardOn(c, S, strip, opt, max) : swardIn(c, S, ring, A, opt, max)));
  sowInto(c, out);
  return out;
}

export function bank(c: Creek, side: Sides = 'both', o: BankBed = {}): PlantAt[] {
  const scheme = o.scheme ?? schemeFor(c);
  const list = runsOf(c, o).flatMap((run) => sidesOf(side).map((sd) => ({ run, sd, st: bedStrip(c, sd, run, o) }))).filter((q) => q.st.s1 - q.st.s0 >= 0.5);
  const out = seated(c, o, (S) => {
    const areas = list.map((q) => usable(S.P, q.st)), all = areas.reduce((n, a) => n + a, 0) || 1, total = o.max ?? budget(c, all);
    return list.flatMap(({ run, sd, st }, i) => {
      if (o.clear) { const ring = outline(st); c.clearGrass(ring); c.clearPlants(ring); }
      const max = Math.max(4, Math.round((total * areas[i]) / all));
      if (SCHEMES[scheme].sward && !o.mix?.length && o.spread !== 'masses') return swardOn(c, S, st, { ...o, scheme, seed: o.seed ?? `${c.key}${run.index}${sd}${st.s0}` }, max);
      undergrow(c, S, st, { ...o, scheme, seed: o.seed ?? `${c.key}${run.index}${sd}${st.s0}` });
      return fill(S.P, st, { taper: o.s0 !== undefined || o.s1 !== undefined ? 2 : 0, ...o, scheme, max, seed: o.seed ?? `${c.key}${run.index}${sd}${st.s0}` });
    });
  });
  sowInto(c, out);
  return out;
}

const earthy = (f: Finish | undefined) => !f || /grass|dirt|mulch|soil/.test(f.ground ?? '') || (!f.ground && (f.layer === 'earth' || f.layer === 'turf'));

function treadsOf(h: Half, paved = true): Map<number, [number, number, number]> {
  const out = new Map<number, [number, number, number]>();
  for (let j = SHORE + 1; j < RIM; j++) {
    if (h.riser[j] || h.o[j + 1] - h.o[j] < 0.02) continue;
    let p = j - 1;
    while (p > SHORE && !h.riser[p] && h.o[p + 1] - h.o[p] < 0.05) p--;
    if (!h.riser[p]) continue;
    let e = j + 1;
    while (e < RIM && !h.riser[e] && Math.abs(h.y[e + 1] - h.y[j]) < 0.3) e++;
    const w = h.o[e] - h.o[j];
    if (w >= 0.7 && Math.abs(h.y[e] - h.y[j]) < Math.max(0.3, w * 0.25)) {
      let a = j;
      while (a < e && !earthy(h.fin[a])) a++;
      if (a < e) out.set(j, [h.o[j], h.o[e], h.o[a] - h.o[j]]);
      else if (paved || h.bare) out.set(j, [h.o[j], h.o[e], 0]);
    }
    j = e - 1;
  }
  return out;
}

export interface TreadOptions extends BedOptions, Stretch, Seating {
  tiers?: number[];
  coping?: number;
  spill?: number;
  accents?: Weighted[];
  paved?: boolean;
}

function mat(P: Planting, st: Strip, o: TreadOptions, cap: number): PlantAt[] {
  const from = P.plants.length, seed = seedOf(o.seed), L = st.s1 - st.s0, front = o.coping ?? 0.15, spill = o.spill ?? 0.3;
  const A = areaOfStrip(st), grow = clamp(Math.sqrt((A / 2) / Math.max(4, cap * 0.8)), 1, 1.8);
  const len = 1.6 * grow, n = Math.max(1, Math.round(L / len)), runners: PlantAt[] = [], accents: [number, number, number, number][] = [];
  const depthAt = (s: number) => st.depth(clamp(s, st.s0, st.s1)) - front - 0.05;
  for (let i = 0; i < n; i++) {
    const s = st.s0 + ((i + 0.5) / n) * L, D = depthAt(s), half = L / n / 2;
    if (D < 0.4) continue;
    const edge = Math.min(depthAt(s - half * 1.5), depthAt(s + half * 1.5)), fit = edge < 0.4 ? 0.75 : 1;
    const rows = Math.max(1, Math.round(D / (1.4 * grow))), [ax, az] = st.at(Math.max(st.s0, s - 0.5), front), [bx, bz] = st.at(Math.min(st.s1, s + 0.5), front);
    const yaw = Math.atan2(bx - ax, bz - az);
    for (let j = 0; j < rows; j++) {
      const r = hash2(i, j, seed + 31), d = front + ((j + 0.5) / rows) * D, [x, z] = st.at(s, d), y = P.plot.ground(x, z);
      if (!Number.isFinite(y) || (P.plot.ok && !P.plot.ok(x, z, 0.2))) continue;
      if (P.plants.length - from >= cap) break;
      P.place({ stock: 'cover', x, y: y - 0.01, z, yaw, w: (D / rows) * 1.0 * fit, d: (L / n) * 1.05 * fit, h: 0.2 + r * 0.1, seed: r });
      if (noise(s / 4, d / 3, seed + 32) > 0.62 && r < 0.7 && D > 0.8) accents.push([x, z, r, s]);
    }
    const r = hash2(i, 9, seed + 33);
    if (spill > 0 && noise(s / 3, 7, seed + 34) > 0.72 - spill * 0.6) {
      const [x, z] = st.at(s, 0.35), [gx, gz] = st.at(s, front + 0.2), y = P.plot.ground(gx, gz);
      if (Number.isFinite(y) && !(P.plot.ok && !P.plot.ok(gx, gz, 0.2))) runners.push({ stock: 'trail', x, y: y + 0.02, z, yaw, w: 1.1 + r * 0.3, d: 1.5 + r * 0.5, h: 0.5 + r * 0.2, seed: r });
    }
  }
  const left = () => cap - (P.plants.length - from);
  const every = Math.max(1, Math.ceil(runners.length / Math.max(1, left() * 0.5)));
  runners.forEach((p, i) => { if (i % every === 0 && left() > 0) P.place(p); });
  const kinds: Weighted[] = o.accents ?? [['fern', 3], ['sedge', 2]];
  if (kinds.length) for (const [x, z, r, s] of accents) if (left() > 0) P.put(pick(kinds, hash2(Math.floor(s / 4), 1, seed)), x, z, 0.7 + r * 0.2, r, o.maxHeight ?? (o.accents ? 1 : 0.6));
  return P.plants.slice(from);
}

export function terraces(c: Creek, side: Sides = 'both', o: TreadOptions = {}): PlantAt[] {
  const list: { st: Strip; seed: string; coping?: number }[] = [];
  for (const run of runsOf(c, o)) for (const sd of sidesOf(side)) {
    const k = sd === 'right' ? 1 : 0, keys = new Map<number, number>();
    for (const q of run.secs) if (q.s >= (o.s0 ?? 0) - 4 && q.s <= (o.s1 ?? run.len) + 4) for (const [j, t] of treadsOf(q.halves[k], o.paved)) keys.set(j, Math.max(keys.get(j) ?? 0, t[2]));
    [...keys.keys()].sort((a, b) => a - b).forEach((j, n) => {
      if (o.tiers && !o.tiers.includes(n)) return;
      const tread = (s: number): [number, number] => { const h = run.section(s).halves[k], t = treadsOf(h, o.paved).get(j); return t ? [t[0] - h.o[SHORE], t[1] - h.o[SHORE]] : [0, -1]; };
      list.push({ st: bankStrip(run, sd, (s) => tread(s)[0], (s) => tread(s)[1], o), seed: `${c.key}${run.index}${sd}t${j}`, coping: keys.get(j) || undefined });
    });
  }
  const out = treads(c, list, o);
  sowInto(c, out);
  return out;
}

function treads(c: Creek, list: { st: Strip; seed: string; coping?: number }[], o: TreadOptions): PlantAt[] {
  const all = list.reduce((n, q) => n + areaOfStrip(q.st), 0) || 1, total = o.max ?? budget(c, all);
  const scheme = o.scheme ?? (BUDGET[c.key] ? 'cover' : c.key === 'ub-race' ? 'terrace' : areaOf(c) !== 'north' ? 'cover' : 'rough');
  return seated(c, { ledge: true, ...o }, (S) => list.flatMap(({ st, seed, coping }) => {
    const max = Math.max(4, Math.round((total * areaOfStrip(st)) / all)), cap = o.coping ?? coping ?? 0;
    const inner: Strip = cap > 0 ? { s0: st.s0, s1: st.s1, depth: (s) => st.depth(s) - cap, at: (s, d) => st.at(s, d + cap) } : st;
    if (SCHEMES[scheme].sward && !o.mix?.length) return swardOn(c, S, inner, { ...o, scheme, seed: o.seed ?? seed }, max);
    undergrow(c, S, inner, { ...o, scheme, seed: o.seed ?? seed });
    return scheme === 'cover' && !o.mix?.length ? mat(S.P, st, { ...o, coping: o.coping ?? (cap ? cap * 0.8 : undefined), seed: o.seed ?? seed }, max) : fill(S.P, inner, { inset: 0.3, maxHeight: 1, spread: 'spread', ...o, scheme, max, seed: o.seed ?? seed });
  }));
}

export function strip(c: Creek, st: Strip, o: TreadOptions & { clear?: boolean } = {}): PlantAt[] {
  if (st.s1 - st.s0 < 0.5) return [];
  if (o.clear) { const ring = outline(st); c.clearGrass(ring); c.clearPlants(ring); }
  const [x, z] = st.at(st.s0, 0);
  const out = treads(c, [{ st, seed: `${c.key}${Math.round(x)},${Math.round(z)}` }], { scheme: schemeFor(c), spill: 0, ...o });
  sowInto(c, out);
  return out;
}

export function beside(c: Creek, line: Path, depth: number | ((s: number) => number), o: TreadOptions & { side?: 1 | -1; from?: number; clear?: boolean } = {}): PlantAt[] {
  return line.length < 2 ? [] : strip(c, along(line, depth, o.side ?? 1, o.from ?? 0), o);
}

export function area(c: Creek, outlineOf: Path, o: BedOptions & Seating & { front?: Path; angle?: number; clear?: boolean } = {}): PlantAt[] {
  if (outlineOf.length < 3) return [];
  const ring = flatOf(outlineOf);
  if (o.clear) { c.clearGrass(ring); c.clearPlants(ring); }
  const b = bbox(ring), A = areaIn(ring);
  const opt = { scheme: schemeFor(c), max: budget(c, A), seed: `${c.key}${Math.round(b.minX)},${Math.round(b.minZ)}`, ...o, front: o.front && flatOf(o.front) };
  const out = seated(c, o, (S) => {
    if (SCHEMES[opt.scheme].sward && !o.mix?.length && o.spread !== 'masses') return swardIn(c, S, ring, A, opt, opt.max);
    tuftsIn(c, S, ring, A, opt);
    return fillArea(S.P, ring, opt);
  });
  sowInto(c, out);
  return out;
}

export function drift(c: Creek, x: number, z: number, stock: PlantStock, o: NonNullable<Parameters<typeof clump>[4]> & Seating = {}): PlantAt[] {
  const out = seated(c, o, (S) => clump(S.P, x, z, stock, o));
  sowInto(c, out);
  return out;
}

export function one(c: Creek, stock: PlantStock, x: number, z: number, size = 1, o: Seating = {}): PlantAt | null {
  const p = seated(c, o, (S) => S.P.put(stock, x, z, size));
  if (p) sowInto(c, [p]);
  return p;
}

export function row(c: Creek, line: Path, stock: PlantStock, o: Seating & { every?: number; size?: number; max?: number; jitter?: number } = {}): PlantAt[] {
  if (line.length < 2) return [];
  const L = new Line(flatOf(line)), S0 = STOCK[stock], n = Math.max(1, Math.min(o.max ?? 60, Math.round(L.len / (o.every ?? S0.w * 1.1)))), j = o.jitter ?? 0.1;
  const out = seated(c, o, (S) => {
    const from = S.P.plants.length;
    for (let i = 0; i < n; i++) {
      const r = hash2(i, Math.round(line[0][0]), 41), [x, z] = L.pt(((i + 0.5) / n) * L.len, (r - 0.5) * j * 2);
      S.P.put(stock, x, z, (o.size ?? 1) * (1 + (r - 0.5) * j * 2), r);
    }
    return S.P.plants.slice(from);
  }, line);
  sowInto(c, out);
  return out;
}

export function hedge(c: Creek, line: Path, o: Seating & { height?: number; width?: number; kind?: 'yew' | 'boxwood' } = {}) {
  if (line.length < 2) return;
  const L = new Line(flatOf(line)), n = Math.max(1, Math.round(L.len / 2)), h = o.height ?? 1.1, w = o.width ?? 0.8, kind: Kind = o.kind === 'boxwood' ? 'hedge_box' : 'hedge_yew';
  const list: Copy[] = [];
  seated(c, o, (S) => {
    for (let i = 0; i < n; i++) {
      const [x, z, dx, dz] = L.at(((i + 0.5) / n) * L.len);
      if (S.avoid.some((f) => f(x, z, w / 2))) continue;
      const y = S.ground(x, z) - 0.05, yaw = Math.atan2(dx, dz);
      S.P.reserve(x, z, w * 0.6);
      if (c.quality === 'low') c.plant('hedge', x, z, { y, w, h, d: L.len / n + 0.05, yaw, tone: 0 });
      else list.push({ kind, x, y, z, yaw, sx: w, sy: h + 0.05, sz: (L.len / n + 0.06) / 2, seed: hash2(i, 3, 43), color: 0xffffff, paint: 0 });
    }
  }, line);
  if (list.length) c.copies(list);
}

const IVY = ['ivy', 'ivy_wide', 'ivy_tall'] as const;

export function ivy(c: Creek, line: Path, o: { foot?: number | ((x: number, z: number) => number); height: number; face?: 1 | -1; cover?: number; hang?: boolean; seed?: string | number }) {
  if (line.length < 2 || c.quality === 'low') return;
  const L = new Line(flatOf(line)), n = Math.max(1, Math.round(L.len / (o.hang ? 2 : 2.8))), seed = seedOf(o.seed ?? `${c.key}ivy`), list: Copy[] = [];
  const at = o.foot ?? heightAlong(line) ?? ((x: number, z: number) => c.ground(x, z)), cover = o.cover ?? 0.5;
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n) * L.len, m = smooth(1 - cover - 0.1, 1 - cover + 0.25, noise(s / 9, 3, seed));
    if (m < 0.15) continue;
    const [x, z, dx, dz] = L.at(s), g = o.face ?? 1, nx = -dz * g, nz = dx * g, r = hash2(i, 5, seed);
    const y = typeof at === 'number' ? at : at(x, z), h = o.height * (0.45 + 0.55 * m) * (0.85 + r * 0.15);
    list.push({ kind: IVY[i % 3], x: x + nx * 0.06, y: o.hang ? y + 0.12 : y - 0.1, z: z + nz * 0.06, yaw: Math.atan2(-nx, -nz), sx: ((L.len / n) * 1.2) / 3.2, sy: o.hang ? -Math.max(0.25, h / 3.4) : h / 3.6, sz: o.hang ? 1.2 : 1, seed: r, color: 0xffffff, paint: 0 });
  }
  if (list.length) c.copies(list);
}

export interface WeedOptions extends Seating {
  density?: number;
  width?: number;
  size?: number;
  mix?: Weighted[];
  max?: number;
  seed?: string | number;
}

export function weeds(c: Creek, line: Path, o: WeedOptions = {}): PlantAt[] {
  if (line.length < 2) return [];
  const L = new Line(flatOf(line)), seed = seedOf(o.seed ?? `${c.key}w${Math.round(line[0][0])}`), R = rng(seed), W = o.width ?? 0.5, size = o.size ?? 0.55;
  const mix: Weighted[] = o.mix ?? [['sedge', 3], ['fern', 1]], max = o.max ?? Math.min(80, budget(c, L.len * 0.5));
  const step = Math.max(1 / ((o.density ?? 0.8) * Math.min(1, c.scale)), (L.len * 0.7) / max);
  const out = seated(c, { ledge: true, ...o }, (S) => {
    const from = S.P.plants.length;
    for (let s = R() * step; s < L.len && S.P.plants.length - from < max; s += step * (0.5 + R())) {
      const r = R(), v = R(), [x, z] = L.pt(s, W * R());
      if (noise(s / 6, 1, seed) < 0.32) continue;
      S.P.put(pick(mix, v), x, z, size * (0.7 + r * 0.6), r);
    }
    return S.P.plants.slice(from);
  }, line);
  sowInto(c, out);
  return out;
}

export interface OvergrowOptions extends Seating {
  wild?: number | ((s: number, x: number, z: number) => number);
  depth?: number;
  drop?: number;
  size?: number;
  max?: number;
  seed?: string | number;
}

function overgrowOn(c: Creek, S: Site, st: Strip, o: OvergrowOptions, max: number, dropAt: (s: number) => number): PlantAt[] {
  const seed = seedOf(o.seed), R = rng(seed), from = S.P.plants.length, L = st.s1 - st.s0, size = o.size ?? 1, hang: Copy[] = [];
  const wildAt = (s: number) => { if (typeof o.wild !== 'function') return o.wild ?? 0.7; const [x, z] = st.at(s, 0); return o.wild(s, x, z); };
  const step = Math.max(1.5 / Math.min(1.1, c.scale), (L * 1.6) / Math.max(4, max));
  const put = (stock: PlantStock, x: number, z: number, w: number, h: number, sink: number, r: number, d?: number, yaw = r * 6.28) => {
    if (S.P.plants.length - from >= max) return;
    const y = S.ground(x, z);
    if (Number.isFinite(y)) S.P.place({ stock, x, y: y - sink, z, yaw, w, h, seed: r, d }, 0.4);
  };
  for (let s = st.s0 + R() * step; s < st.s1; s += step * (0.6 + R() * 0.8)) {
    const w = wildAt(s), v = noise(s / 9, 3, seed), r = R(), q = R(), k = size * (0.8 + 0.5 * v + R() * 0.3);
    if (w <= 0 || R() > w * (0.5 + 0.9 * v)) continue;
    const [x, z] = st.at(s, 0.5 + 0.5 * k * 0.8 + q * 0.4), [bx, bz] = st.at(s, 1.6);
    if (!S.clear(bx, bz, 0.7) || !S.clear(x, z, 0.2)) continue;
    const lim = S.P.plot.ceiling?.(x, z) ?? 9;
    if (r < 0.22 || lim < 1.2) { const [fx, fz] = st.at(s, 0.45); put('fern', fx, fz, 1.5 * k, Math.min(lim, 0.85 * k), 0.08, q); }
    else if (r < 0.32) put('reed', x, z, 1.1, 1.1 + q * 0.5, 0.05, q);
    else put(r < 0.75 ? 'viburnum' : 'privet', x, z, 1.6 * k, 1.5 * k * (0.9 + q * 0.5), 0.25 + q * 0.4, q);
    const D = st.depth(s);
    if (D > 2.4 && R() < w) {
      const [ux, uz] = st.at(s, lerp(2, D, R())), u = R();
      if (S.clear(ux, uz, 0.8)) { if (u < 0.35 && lim > 1.5) put('viburnum', ux, uz, 1.8 * k, 2 * k, 0.1, u); else put('fern', ux, uz, 1.4 * k, 0.8 * k, 0.05, u); }
    }
    if (R() < 0.6 && S.clear(bx, bz, 0.8)) put('cover', bx, bz, 2.2, 0.2, -0.02, v);
    const drop = dropAt(s);
    if (drop > 1.2 && v < w * 0.6 && c.quality !== 'low') {
      const [fx, fz] = st.at(s, -0.05), [tx, tz] = st.at(s, 0.5), top = S.ground(tx, tz);
      if (Number.isFinite(top)) hang.push({ kind: IVY[Math.floor(q * 2)], x: fx, y: top + 0.1, z: fz, yaw: Math.atan2(tx - fx, tz - fz), sx: 0.45 + q * 0.3, sy: -Math.max(0.3, Math.min(drop - 0.8, 0.6 + r * 0.9) / 3.4), sz: 1.2, seed: q, color: 0xffffff, paint: 0 });
    }
  }
  if (hang.length) { if (S.late || S.fixed) c.copies(hang); else c.later(() => c.copies(hang.filter((p) => !built(c, p.x, p.y, p.z, 1)))); }
  return S.P.plants.slice(from);
}

export function overgrow(c: Creek, line: Path, o: OvergrowOptions & { side?: 1 | -1 } = {}): PlantAt[] {
  if (line.length < 2) return [];
  const st = along(line, o.depth ?? 4, o.side ?? 1), max = o.max ?? budget(c, st.s1 * 2);
  const out = seated(c, o, (S) => overgrowOn(c, S, st, { seed: `${c.key}o${Math.round(line[0][0])}`, ...o }, max, () => o.drop ?? 0));
  sowInto(c, out);
  return out;
}

export function scatter(c: Creek, side: Sides = 'both', o: Stretch & Seating & NonNullable<Parameters<typeof clumps>[2]> & { d0?: number; d1?: number; from?: 'shore' | 'rim' } = {}): PlantAt[] {
  const list = runsOf(c, o).flatMap((run) => sidesOf(side).map((sd) => ({ run, sd })));
  const max = Math.max(6, Math.round((o.max ?? Math.min(80, budget(c, 60))) / list.length));
  const out = seated(c, o, (S) => list.flatMap(({ run, sd }) => {
    const st = bedStrip(c, sd, run, { d0: o.d0 ?? 0.1, d1: o.d1 ?? (o.d0 ?? 0.1) + 1.6, run: o.run, s0: o.s0, s1: o.s1, from: o.from });
    const every = o.every ?? Math.max(7, ((st.s1 - st.s0) * 6) / max);
    return clumps(S.P, st, { seed: `${c.key}${run.index}${sd}c${st.s0}`, ...o, every, max });
  }));
  sowInto(c, out);
  return out;
}

export function dress(c: Creek, side: Sides = 'both', o: Stretch & { max?: number; scheme?: PlantScheme; rim?: number } = {}): PlantAt[] {
  const scheme = o.scheme ?? schemeFor(c), total = o.max ?? budget(c, 1e4), campus = !!BUDGET[c.key], jobs: ((max: number) => PlantAt[])[] = [], weight: number[] = [];
  const S = siteOf(c), add = (w: number, f: (max: number) => PlantAt[]) => { if (w > 1) { jobs.push(f); weight.push(w); } };
  const wildRim = scheme === 'thicket';
  if (c.mode === 'lowered') {
    let A = 0;
    for (const run of runsOf(c, o)) for (const sd of sidesOf(side)) for (let i = 0; i + 1 < run.secs.length; i++) {
      const q = run.secs[i];
      if (q.s >= (o.s0 ?? 0) && q.s <= (o.s1 ?? run.len)) for (const t of treadsOf(q.halves[sd === 'right' ? 1 : 0], false).values()) A += (t[1] - t[0]) * (run.secs[i + 1].s - q.s);
    }
    add(A, (max) => terraces(c, side, { run: o.run, s0: o.s0, s1: o.s1, paved: false, max, scheme: o.scheme }));
  }
  for (const run of runsOf(c, o)) for (const sd of sidesOf(side)) {
    const k = sd === 'right' ? 1 : 0, seed = `${c.key}${run.index}${sd}d`;
    const half = (s: number) => run.section(s).halves[k];
    const open = bankStrip(run, sd, 0.3, (s) => { const h = half(s); if (!soft(h.edge)) return 0; let j = SHORE; while (j < RIM && !(h.riser[j] && h.y[j + 1] - h.y[j] > 0.2)) j++; return Math.min(h.o[j] - h.o[SHORE] + (j < RIM ? -0.2 : 0.3), scheme === 'rough' ? 3 : 8); }, o);
    const kind: PlantScheme = o.scheme ?? (campus ? 'sedges' : scheme === 'thicket' ? 'wild' : scheme);
    add(usable(S.P, open), (max) => {
      const opt = { scheme: kind, seed, max };
      const out = seated(c, {}, (T) => { if (SCHEMES[kind].sward) return swardOn(c, T, open, opt, max); undergrow(c, T, open, opt); return fill(T.P, open, opt); });
      sowInto(c, out);
      return out;
    });
    const depth = o.rim ?? (wildRim ? 4 : campus ? 0 : 2);
    if (depth <= 0) continue;
    const rim = (s: number) => { const h = half(s); return h.o[RIM] - h.o[SHORE]; };
    const walled = (s: number) => { const h = half(s); return soft(h.edge) ? 0 : 1; };
    const railed = (s: number) => { if (RAILED.has(run.S.reach.id)) return true; const q = run.section(s), h = q.halves[k]; return h.y.some((y, j) => j < RIM && j >= SHORE && h.y[j + 1] - y > 1.2 && h.o[j + 1] - h.o[j] < 1) && c.onWay(...onHalf(q, k, h.o[RIM] + 1.5), 2.5); };
    if (wildRim) {
      const st = bankStrip(run, sd, rim, (s) => rim(s) + depth, o);
      add((st.s1 - st.s0) * 2 * walled((st.s0 + st.s1) / 2), (max) => {
        const out = seated(c, {}, (T) => overgrowOn(c, T, st, { seed, wild: (s) => (walled(s) && !railed(s) ? 0.7 : 0) }, max, (s) => { const q = run.section(s); return q.halves[k].y[RIM] - q.level; }));
        sowInto(c, out);
        return out;
      });
    } else {
      const st = bankStrip(run, sd, (s) => rim(s) + 0.4, (s) => rim(s) + 0.4 + depth * walled(s), o);
      add(usable(S.P, st) * 0.6, (max) => {
        const opt = { scheme, seed: seed + 'r', max, gaps: 0.35 };
        const out = seated(c, {}, (T) => fill(T.P, st, opt));
        sowInto(c, out);
        return out;
      });
    }
  }
  const all = weight.reduce((a, b) => a + b, 0) || 1;
  return jobs.flatMap((f, i) => f(Math.max(4, Math.floor((total * weight[i]) / all))));
}


const mixFor = (c: Creek): TreeMix => { const a = areaOf(c); return a === 'north' ? 'campus' : a === 'campustown' ? 'park' : 'riparian'; };

function standTree(c: Creek, S: Site, t: TreeAt) {
  c.tree(t.x, t.z, { species: t.kind, height: t.height, y: t.y });
  S.added.push(t);
  S.P.reserve(t.x, t.z, 0.6);
}

function level(S: Site, x: number, z: number, e = 0.8) {
  const y = S.ground(x, z);
  return [[e, 0], [-e, 0], [0, e], [0, -e]].every(([a, b]) => Math.abs(S.ground(x + a, z + b) - y) < e * 0.8);
}

function inCut(c: Creek, S: Site, x: number, z: number, margin = 1.5) {
  if (c.onWay(x, z, 0.8) || !level(S, x, z) || built(c, x, c.ground(x, z), z, 0.8)) return false;
  for (const r of c.runs) {
    const q = inChannel(r, x, z);
    if (!q) continue;
    if (patched(c, x, z)) return S.ground(x, z) > q.level + 0.4;
    return q.o > q.h.o[SHORE] + margin && S.ground(x, z) > q.level + 0.4;
  }
  return true;
}

const treeRoom = (c: Creek, S: Site, cut = false) => (x: number, z: number, r: number) => {
  if (!c.owns(x, z, 30) || c.M.F.inBuilding(x, z, Math.max(2.5, r * 0.5)) || S.avoid.some((f) => f(x, z, 1))) return false;
  const inside = c.runs.some((q) => inChannel(q, x, z));
  if (inside) return cut && c.mode === 'lowered' && inCut(c, S, x, z);
  if (patched(c, x, z)) return inCut(c, S, x, z);
  return c.free(x, z, 1.2);
};

export function tree(c: Creek, x: number, z: number, kind?: TreeKind, size = 0.5, o: { height?: number; force?: boolean } = {}): TreeAt | null {
  const S = siteOf(c), T = treeOf(kind ?? pick(MIXES[mixFor(c)], hash2(Math.round(x), Math.round(z), 3)), size);
  if (o.height) { T.height = o.height; T.radius = o.height * TREES[T.kind].spread; }
  const t: TreeAt = { ...T, x, y: S.ground(x, z), z, yaw: 0 };
  if (!o.force && (!treeRoom(c, S, true)(x, z, T.radius) || S.decks.some(({ D, L }) => crowdsDeck({ ...t, species: T.kind }, D, { margin: 3 }, L)))) return null;
  standTree(c, S, t);
  return t;
}

export function trees(c: Creek, side: Sides = 'both', o: GroveOptions & Stretch & { d0?: number; d1?: number; from?: 'shore' | 'rim' } = {}): TreeAt[] {
  const S = siteOf(c), out: TreeAt[] = [], room = treeRoom(c, S, o.from === 'shore');
  for (const run of runsOf(c, o)) for (const sd of sidesOf(side)) {
    const k = sd === 'right' ? 1 : 0, rim = (s: number) => { if (o.from === 'shore') return 0; const h = run.section(s).halves[k]; return h.o[RIM] - h.o[SHORE]; };
    const st = bankStrip(run, sd, (s) => rim(s) + (o.d0 ?? 2.5), (s) => rim(s) + (o.d1 ?? 10), o);
    const list = grove({ ground: S.ground }, st, {
      mix: mixFor(c), band: [0, 1], max: side === 'both' ? 3 : 4, seed: `${c.key}${run.index}${sd}g`, ...o,
      existing: [...S.trees, ...S.added, ...(o.existing ?? [])], decks: [...S.decks.map((d) => d.D), ...(o.decks ?? [])],
      ok: (x, z, r) => room(x, z, r) && (!o.ok || o.ok(x, z, r)),
    });
    for (const t of list) standTree(c, S, t);
    out.push(...list);
  }
  return out;
}

export interface BridgeClearing extends ClearOptions {
  only?: Bridge[];
  how?: 'remove' | 'move';
  keep?(t: StandingTree): boolean;
}

export function clearBridges(c: Creek, o: BridgeClearing = {}) {
  const S = siteOf(c), list = c.bridges.map((b, i) => ({ ...S.decks[i], b })).filter((q) => !o.only || o.only.includes(q.b));
  if (!list.length) return;
  const opt = (b: Bridge): ClearOptions => ({ headroom: b.cls === 'walk' ? 3.5 : 5, ...o });
  const hit = (t: StandingTree) => !o.keep?.(t) && list.some(({ D, L, b }) => crowdsDeck(t, D, opt(b), L));
  S.trees = S.trees.filter((t) => !hit({ ...t, y: c.grade(t.x, t.z) }));
  const room = treeRoom(c, S), moved: XZ[] = [];
  c.trees((t) => {
    if (!hit(t)) return;
    const to = o.how === 'move' ? stepAside(t, list.map((q) => q.D), (x, z) => room(x, z, t.radius) && !hit({ ...t, x, z }) && !moved.some((m) => Math.hypot(m[0] - x, m[1] - z) < 4), o) : null;
    if (to) { moved.push(to); t.move(to[0], to[1]); } else t.remove();
  }, 30);
}

export function keepTrees(c: Creek, o: { margin?: number; minHeight?: number; reach?: number; only?(t: StandingTree): boolean } = {}) {
  if (c.mode !== 'lowered') return;
  const S = siteOf(c), margin = o.margin ?? 1.5, room = treeRoom(c, S, true), moved: XZ[] = [];
  const fits = (t: StandingTree, x: number, z: number) => room(x, z, Math.min(4, t.radius ?? 4)) && inCut(c, S, x, z, Math.max(margin, t.height * 0.1)) && !built(c, x, c.ground(x, z), z, 1) && !S.decks.some(({ D, L }) => deckGap(D, L, x, z, 2) < 1.5);
  c.trees((t) => {
    if (t.height < (o.minHeight ?? 0) || (o.only && !o.only(t)) || patched(c, t.x, t.z)) return;
    for (const r of c.runs) {
      const q = inChannel(r, t.x, t.z);
      if (!q) continue;
      if (fits(t, t.x, t.z)) { t.move(t.x, t.z); return; }
      for (let d = 1; d <= (o.reach ?? 8); d += 1) for (const ds of [0, -2, 2, -4, 4]) {
        const at = r.section(clamp(q.s + ds, 0.5, r.len - 0.5)), h = at.halves[q.k];
        const [x, z] = onHalf(at, q.k, Math.max(q.o + d, h.o[SHORE] + Math.max(margin, t.height * 0.1) + 0.1 + (d - 1) * 0.5));
        if (fits(t, x, z) && !moved.some((m) => Math.hypot(m[0] - x, m[1] - z) < 3)) { moved.push([x, z]); t.move(x, z); return; }
      }
      t.remove();
      return;
    }
  }, 2);
}

export function clearEdges(c: Creek, o: { margin?: number; reach?: number } = {}) {
  const S = siteOf(c), e = o.margin ?? 0.9, room = treeRoom(c, S, true);
  c.trees((t) => {
    if (!(patched(c, t.x, t.z) || patched(c, t.x + e, t.z) || patched(c, t.x - e, t.z) || patched(c, t.x, t.z + e) || patched(c, t.x, t.z - e) || c.runs.some((r) => inChannel(r, t.x, t.z)))) return;
    if (level(S, t.x, t.z, e)) return;
    const to = stepAside(t, [], (x, z) => room(x, z, 3) && level(S, x, z, e), {}, o.reach ?? 5);
    if (to) t.move(to[0], to[1]); else t.remove();
  }, 40);
}

export function replant(c: Creek, o: { reach?: number; named?: boolean; max?: number; where?(t: StandingTree): boolean } = {}): TreeAt[] {
  const S = siteOf(c), reach = o.reach ?? 12, max = o.max ?? 12, named = new Set(S.trees.filter((t) => t.species).map((t) => t.id));
  const wants = (t: StandingTree) => c.owns(t.x, t.z, reach) && !c.onWay(t.x, t.z, 0.5) && (o.named || !named.has(t.id)) && (!o.where || o.where(t)) && !(t.species && TREES[t.species as TreeKind]?.share === 1);
  let n = 0;
  c.trees((t) => {
    if (n >= max || !wants(t) || (c.mode === 'lowered' && !patched(c, t.x, t.z) && c.runs.some((r) => inChannel(r, t.x, t.z)))) return;
    const T = remodelled(t);
    n++;
    t.replace({ species: T.kind, height: T.height });
  }, reach);
  return S.trees.filter(wants).slice(0, max).map((t) => ({ ...remodelled(t), x: t.x, y: S.ground(t.x, t.z), z: t.z, yaw: 0 }));
}
