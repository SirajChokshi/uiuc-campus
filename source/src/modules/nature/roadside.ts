import type { Bounds, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable } from '../../core/geo.ts';
import type { Carriageways } from '../world/api.ts';
import { FIT, Fitter, reshape, type Profile } from './fit.ts';
import type { Layout, Tree } from './layout.ts';
import { Grid, hash2, isSoft, ringDist, roadWidth } from './site.ts';
import { MIX, SPECIES, isConifer, pickSpecies } from './species.ts';
import type { Outcome } from './treeclear.ts';
import { WalkSkirts, skirtOf, type Skirt } from './triage/walk-skirts.ts';
import type { Solids } from './volumes.ts';

export const LANE_CLEAR = 3.5, EDGE_CLEAR = 2.5;
const KERB = 0.3;
const FAR = 22;

interface Piece { ax: number; az: number; dx: number; dz: number; len: number; half: number; left: number; right: number; clear: number; y0: number; y1: number; mark: number }
interface Knot { poly: XZ[][]; b: Bounds; clear: number; y: number; mark: number }
let gen = 0;

export function mappedWays(roads: Road[]): Carriageways {
  return { junctions: [], ways: roads.filter((r) => isDrivable(r) && r.points?.length > 1 && !r.tunnel && (r.layer ?? 0) >= 0).map((r) => {
    const half = roadWidth(r) / 2, minor = r.kind === 'service', lane = minor ? half : Math.min(half, 1.75 * Math.max(2, r.lanes ?? 2));
    return { points: r.points, half, left: lane, right: lane, minor };
  }) };
}

export class Lanes {
  private pieces = new Grid<Piece>(16);
  private knots = new Grid<Knot>(16);
  private coarse = new Set<number>();

  constructor(c: Carriageways) {
    for (const w of c.ways) for (let i = 0; i + 1 < w.points.length; i++) {
      const [ax, az] = w.points[i], [bx, bz] = w.points[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-3) continue;
      const y0 = w.deck?.[i] ?? NaN, y1 = w.deck?.[i + 1] ?? NaN, n = Math.ceil(len / 32), l = len / n;
      for (let k = 0; k < n; k++) {
        const p: Piece = { ax: ax + ((bx - ax) * k) / n, az: az + ((bz - az) * k) / n, dx: (bx - ax) / len, dz: (bz - az) / len, len: l, half: w.half, left: Math.min(w.left, w.half), right: Math.min(w.right, w.half),
          clear: w.minor ? EDGE_CLEAR : LANE_CLEAR, y0: y0 + ((y1 - y0) * k) / n, y1: y0 + ((y1 - y0) * (k + 1)) / n, mark: 0 };
        const x1 = p.ax + p.dx * l, z1 = p.az + p.dz * l, h = w.half;
        this.index(this.pieces, p, Math.min(p.ax, x1) - h, Math.min(p.az, z1) - h, Math.max(p.ax, x1) + h, Math.max(p.az, z1) + h);
      }
    }
    for (const j of c.junctions) {
      const ring = j.ring as XZ[], b = boundsOf(ring);
      this.index(this.knots, { poly: [ring], b, clear: j.minor ? EDGE_CLEAR : LANE_CLEAR, y: j.deck ?? NaN, mark: 0 }, b.minX, b.minZ, b.maxX, b.maxZ);
    }
  }
  private index<T>(g: Grid<T>, v: T, a: number, b: number, c: number, d: number) {
    g.add(v, a, b, c, d);
    for (let i = Math.floor((a - FAR) / 32); i <= Math.floor((c + FAR) / 32); i++) for (let j = Math.floor((b - FAR) / 32); j <= Math.floor((d + FAR) / 32); j++) this.coarse.add(Grid.key(i, j));
  }

  around(x: number, y: number, z: number, r: number): Near | null {
    if (!this.coarse.has(Grid.key(Math.floor(x / 32), Math.floor(z / 32)))) return null;
    r = Math.min(r, FAR);
    const list: { p: Piece; up: number; gap: number }[] = [], knots: { k: Knot; up: number; gap: number }[] = [];
    let gap = Infinity, ux = 0, uz = 0;
    gen++;
    this.pieces.each(x, z, r, (p) => {
      if (p.mark === gen) return;
      p.mark = gen;
      const t = Math.max(0, Math.min(p.len, (x - p.ax) * p.dx + (z - p.az) * p.dz)), cx = p.ax + p.dx * t - x, cz = p.az + p.dz * t - z, d = Math.hypot(cx, cz), g = d - p.half;
      if (g > r) return;
      list.push({ p, gap: g, up: Number.isNaN(p.y0) ? 0 : Math.max(0, p.y0 + ((p.y1 - p.y0) * t) / p.len - y) });
      if (g < gap) { gap = g; ux = d > 1e-3 ? cx / d : -p.dz; uz = d > 1e-3 ? cz / d : p.dx; }
    });
    this.knots.each(x, z, r, (k) => {
      if (k.mark === gen) return;
      k.mark = gen;
      const b = k.b;
      if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r) return;
      const ring = k.poly[0], inside = inPolygon(k.poly, x, z), d = ringDist(ring, x, z, inside ? Infinity : r);
      if (!inside && d >= r) return;
      const g = inside ? -d : d;
      knots.push({ k, gap: g, up: Number.isNaN(k.y) ? 0 : Math.max(0, k.y - y) });
      if (g < gap && (inside || !list.length)) {
        gap = g;
        let best = Infinity;
        for (let i = 0; i < ring.length; i++) {
          const A = ring[i], B = ring[(i + 1) % ring.length], dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (z - A[1]) * dz) / l2)), cx = A[0] + dx * t - x, cz = A[1] + dz * t - z, e = Math.hypot(cx, cz);
          if (e < best && e > 1e-3) { best = e; ux = (inside ? -cx : cx) / e; uz = (inside ? -cz : cz) / e; }
        }
      } else if (g < gap) gap = g;
    });
    return list.length || knots.length ? new Near(x, z, list, knots, gap, ux, uz) : null;
  }
}

export class Near {
  readonly x: number; readonly z: number;
  readonly gap: number; readonly ux: number; readonly uz: number;
  private list: { p: Piece; up: number; gap: number }[];
  private knots: { k: Knot; up: number; gap: number }[];
  readonly most: number;
  constructor(x: number, z: number, list: Near['list'], knots: Near['knots'], gap: number, ux: number, uz: number) {
    let most = 0;
    for (const e of list) most = Math.max(most, e.up + e.p.clear);
    for (const e of knots) most = Math.max(most, e.up + e.k.clear);
    this.most = most;
    this.x = x; this.z = z; this.list = list; this.knots = knots; this.gap = gap; this.ux = ux; this.uz = uz;
  }

  need(ox: number, oz: number, d: number): number {
    let out = 0;
    const x = this.x + ox, z = this.z + oz;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i], p = e.p, up = e.up;
      if (e.gap > d) continue;
      const px = x - p.ax, pz = z - p.az, s = px * p.dx + pz * p.dz, t = s < 0 ? 0 : s > p.len ? p.len : s, ex = px - p.dx * t, ez = pz - p.dz * t, d2 = ex * ex + ez * ez;
      if (d2 >= p.half * p.half) continue;
      const lane = pz * p.dx - px * p.dz > 0 ? p.right : p.left, v = up + (d2 < lane * lane ? p.clear : EDGE_CLEAR);
      if (v > out) out = v;
    }
    for (let i = 0; i < this.knots.length; i++) {
      const e = this.knots[i], k = e.k, up = e.up, b = k.b;
      if (e.gap > d || up + k.clear <= out || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (inPolygon(k.poly, x, z)) out = up + k.clear;
    }
    return out;
  }
}

type Arr = ArrayLike<number>;
export interface CrownMesh { pos: Arr; tint: Arr; card?: Arr; idx?: Arr }

export interface Underside {
  foot: number; top: number; reach: number;
  base: number; span: number;
  pts: Float32Array;
  skirt?: Skirt;
}

const SECTORS = 16, LAYERS = 20, DEPTH = 0.7;
const BODY = 0.8;

export function undersideOf(meshes: CrownMesh[], trunk = 0, base = 0, span = 0): Underside {
  const seen = new Set<Arr>(), own = meshes.filter((m) => !seen.has(m.pos) && !!seen.add(m.pos));
  let top = 0.1, foot = Infinity, reach = 0.1;
  const at = (m: CrownMesh, i: number, k: number) => (m.card && m.tint[i * 4 + 3] > 0 ? m.pos[i * 3 + k] - m.card[i * 4 + k] * (1 - BODY) : m.pos[i * 3 + k]);
  for (const m of own) for (let i = 0; i < m.pos.length / 3; i++) {
    top = Math.max(top, m.pos[i * 3 + 1]);
    if (m.tint[i * 4 + 3] > 0) foot = Math.min(foot, at(m, i, 1));
    reach = Math.max(reach, Math.hypot(m.pos[i * 3], m.pos[i * 3 + 2]));
  }
  if (!Number.isFinite(foot)) foot = top * 0.3;
  const stem = trunk || top * 0.025, core = stem * 1.6 + 0.25, H = top * DEPTH, cells = SECTORS * LAYERS;
  const far = new Float64Array(cells).fill(-1), low = new Float64Array(cells).fill(Infinity), F = new Float32Array(cells * 4), W = new Float32Array(cells * 4);
  const put = (x: number, y: number, z: number) => {
    if (y >= H) return;
    const r = Math.sqrt(x * x + z * z), c = Math.max(0, Math.floor((y / H) * LAYERS)) * SECTORS + (Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS);
    if (r > far[c]) { far[c] = r; F[c * 4] = x; F[c * 4 + 1] = y; F[c * 4 + 2] = z; F[c * 4 + 3] = r; }
    const v = y - r * 0.5;
    if (r > core && v < low[c]) { low[c] = v; W[c * 4] = x; W[c * 4 + 1] = y; W[c * 4 + 2] = z; W[c * 4 + 3] = r; }
  };
  for (const m of own) {
    const P = m.pos, step = P.length > 3 * 60000 ? 2 : 1;
    for (let i = 0; i < P.length / 3; i += step) {
      if (P[i * 3 + 1] >= H + 2) continue;
      if (m.tint[i * 4 + 3] > 0) put(at(m, i, 0), at(m, i, 1), at(m, i, 2));
      else if (Math.hypot(P[i * 3], P[i * 3 + 2]) > core) put(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    }
    const I = m.idx;
    if (I) for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1];
      if (m.tint[a * 4 + 3] > 0) continue;
      const n = Math.floor(Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) / 0.6);
      for (let k = 1; k <= Math.min(n, 8); k++) {
        const f = k / (Math.min(n, 8) + 1), x = P[a * 3] + (P[b * 3] - P[a * 3]) * f, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * f;
        if (Math.hypot(x, z) > core) put(x, P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * f, z);
      }
    }
  }
  const list: number[][] = [];
  for (let c = 0; c < cells; c++) {
    if (far[c] >= 0) list.push([...F.subarray(c * 4, c * 4 + 4)]);
    if (low[c] < Infinity && (W[c * 4] !== F[c * 4] || W[c * 4 + 1] !== F[c * 4 + 1])) list.push([...W.subarray(c * 4, c * 4 + 4)]);
  }
  list.sort((a, b) => a[1] - b[1]);
  return { foot, top, reach, base, span: span || top, pts: Float32Array.from(list.flat()), skirt: skirtOf(own, top) };
}


export const USUAL = 2.7, SHARE = 0.45;
const Q = 20, MAX_LIFT = 12.5;

export const packLift = (foot: number, to: number, top: number) => Math.round(foot * Q) + Math.ceil(to * Q - 1e-6) * 256 + Math.min(255, Math.max(1, Math.round(top * 4))) * 65536;
export function unpackLift(v: number): [number, number, number] {
  const f = Math.floor(v), top = Math.floor(f / 65536), to = Math.floor((f - top * 65536) / 256);
  return [(f - top * 65536 - to * 256) / Q, to / Q, top / 4];
}

export interface Stand { x: number; y: number; z: number; yaw: number; wide: number; tall: number; lift: number; fit: Float32Array; fitAt: number }

export function remap(u: Pick<Underside, 'base' | 'span'>, tall: number, lift: number): [number, number, number] {
  if (lift > 0) {
    const [b, to, top] = unpackLift(lift), base = Math.max(b, 0.05);
    return [base, to, Math.max(top, base + 0.1, to + 0.1)];
  }
  if (u.base <= 0) return [1, 1, 2];
  const base = Math.max(u.base * tall, 0.01), top = Math.max(Math.max(1, u.span) * tall, base + 0.1);
  return [base, Math.max(base, Math.min(USUAL, top * SHARE)), top];
}

export const drawnY = (u: Underside, y: number, tall: number, lift: number) => bend(remap(u, tall, lift), y * tall);
function bend(m: [number, number, number], h: number) {
  const b = m[0], to = m[1];
  return h <= 0 ? h : h < b ? (h * to) / b : to + ((h - b) * (m[2] - to)) / (m[2] - b);
}

export function clears(u: Underside, s: Stand, near: Near): boolean {
  const P = u.pts, c = Math.cos(s.yaw), n = Math.sin(s.yaw), fitted = s.fit[s.fitAt + 7] > 0;
  const m = remap(u, s.tall, s.lift);
  for (let i = 0; i < P.length; i += 4) {
    const d = P[i + 3] * s.wide;
    if (d <= near.gap) continue;
    const y = bend(m, P[i + 1] * s.tall);
    if (y >= near.most) break;
    let ox = (P[i] * c + P[i + 2] * n) * s.wide, oz = (P[i + 2] * c - P[i] * n) * s.wide;
    if (fitted) [ox, oz] = reshape(s.fit, s.fitAt, ox, P[i + 1] * s.tall, oz);
    if (y < near.need(ox, oz, d)) return false;
  }
  return true;
}

function liftFor(u: Underside, s: Stand, near: Near, knee: number, most: number): number {
  if (clears(u, s, near)) return 0;
  most = Math.min(most, MAX_LIFT, u.top * s.tall - 1);
  if (most <= knee) return -1;
  let lo = Math.round(knee * Q), hi = Math.ceil(most * Q - 1e-6);
  const at = (q: number) => packLift(knee, q / Q, u.top * s.tall);
  const t = { ...s, lift: at(hi) };
  if (!clears(u, t, near)) return -1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; t.lift = at(m); if (clears(u, t, near)) hi = m; else lo = m; }
  return at(hi);
}

export interface Kind { height: number; radius: number; under?: Underside;   later?: boolean; shape?: Profile; authored?: { height: number; weight: number; words: string; trunk?: number } }

export function pickModel(t: Tree, list: number[], models: readonly Kind[]): number {
  if (!models[list[0]].authored) return list[t.variant % list.length];
  let total = 0;
  const w = list.map((k) => {
    const a = models[k].authored!;
    const fit = Math.exp(-Math.pow(Math.log(t.height / a.height) / 0.2, 2)) + 1e-4;
    const genus = a.words.split(' ').filter((x) => x.length > 3 && x !== 'tree');
    const named = t.taxon ? genus.filter((x) => t.taxon!.includes(x)).length : 0;
    const v = a.weight * fit * (1 + named * named * 20);
    total += v;
    return v;
  });
  let r = hash2(t.roll, 3, 9) * total;
  return list[Math.max(0, w.findIndex((x) => (r -= x) <= 0))];
}

export function scaleOf(t: Pick<Tree, 'height' | 'radius'>, m: Kind): [number, number] {
  const sy = t.height / m.height, lim = m.authored ? 1.2 : 1.4;
  return [Math.min(sy * lim, Math.max(sy / lim, t.radius / m.radius)), sy];
}
export const stemOf = (t: Pick<Tree, 'height' | 'sp'>, m: Kind, wide: number) => (m.authored?.trunk ? m.authored.trunk * wide : Math.max(0.12, t.height * SPECIES[t.sp].girth));

export interface Worn { model: number; wide: number; tall: number; lift: number;
  shaped?: boolean }
export interface Tally { raised: number; trimmed: number; retyped: number; moved: number; dropped: number; changed: number }

const BROAD = MIX.street.filter(([id]) => !isConifer(id));
const SUNK = 0.05;

export type Late = (i: number, fits: Float32Array, final: boolean) => Worn | null | undefined;

export interface Roads {
  lift(i: number, x: number, y: number, z: number, wide: number, tall: number, fit: Float32Array): number;
  holds(i: number, x: number, y: number, z: number, wide: number, tall: number, lift: number, fit: Float32Array): boolean;
  fell(i: number): void;
  mend?(i: number, o: Outcome, again: (w: Worn) => Outcome): Outcome;
}
export type Dressed = ReturnType<typeof dress>;
export interface DressArgs { L: Layout; lanes: Lanes; models: readonly Kind[]; bySpecies: number[][]; solids: Solids; ground: (x: number, z: number) => number; rest: unknown[] }
export const dressing: { by: ((a: DressArgs, now: () => Dressed) => Dressed | null) | null } = { by: null };

const roadsOf = new WeakMap<Late, Roads>();
export const roadsFor = (late: Late) => roadsOf.get(late)!;

export function dress(L: Layout, lanes: Lanes, models: readonly Kind[], bySpecies: number[][], solids: Solids, ground: (x: number, z: number) => number, heroes?: ReadonlyMap<number, number>): { worn: Worn[]; fits: Float32Array; tally: Tally; late: Late; felled: ReadonlySet<number> } {
  const fitter = new Fitter(), site = L.site, drop = new Set<Tree>(), done: Worn[] = [], all = new Float32Array(L.trees.length * FIT), buf = new Float32Array(FIT);
  const tally: Tally = { raised: 0, trimmed: 0, retyped: 0, moved: 0, dropped: 0, changed: 0 };
  const leafy = (tall: boolean) => BROAD.filter(([id, w]) => w > 0 && (!tall || id !== 'redbud') && bySpecies[SPECIES.findIndex((s) => s.id === id)]?.length);
  const TALL = leafy(true), ANY = leafy(false);
  if (dressing.by) {
    const by = dressing.by, rest = Array.prototype.slice.call(arguments, 6) as unknown[];
    dressing.by = null;
    try {
      const got = by({ L, lanes, models, bySpecies, solids, ground, rest }, () => (dress as (...a: unknown[]) => Dressed)(L, lanes, models, bySpecies, solids, ground, ...rest));
      if (got) return got;
    } finally { dressing.by = by; }
  }

  const gone = new Set<number>(), walks = new WalkSkirts(L, L.roads, models, bySpecies, { remap, pack: packLift, unpack: unpackLift, pick: pickModel, scale: scaleOf });
  const settle = (t: Tree, m0: number, held: boolean, stay = false): Worn | null => {
    const sp0 = t.sp, r0 = t.radius;

    let stemFits = true, how = '';
    const attempt = (k: number, sp: number, x: number, z: number): Worn | null => {
      const m = models[k], [wide, sy] = scaleOf(t, m), y = x === t.x && z === t.z ? t.y : ground(x, z), u = m.under;
      how = ''; stemFits = true; buf.fill(0);
      const near = lanes.around(x, y, z, (u?.reach ?? m.radius) * wide + 0.5);
      if (near && near.gap < stemOf({ height: t.height, sp }, m, wide) + KERB) { stemFits = false; return null; }
      const fit = m.shape ? fitter.fit(m.shape, { x, y: y - SUNK, z, yaw: t.yaw, wide, tall: sy }, [solids], buf, 0) : 1;
      const w: Worn = { model: k, wide, tall: sy * (fit || 1), lift: 0 };
      if (!held && near && !u && m.later && !t.taxon && isConifer(SPECIES[sp].id) && near.gap < Math.min(4, m.radius * wide * 0.7)) return null;
      if (!near || !u || near.gap >= u.reach * wide) return w;
      const s: Stand = { x, y: y - SUNK, z, yaw: t.yaw, wide, tall: w.tall, lift: 0, fit: buf, fitAt: 0 };
      if (clears(u, s, near)) return w;
      const H = u.top * w.tall, knee = Math.min(12, Math.max(0.25, Math.floor((u.foot * w.tall) * Q) / Q)), id = SPECIES[sp].id, conifer = isConifer(id);
      const most = id === 'spruce' ? 0 : conifer ? Math.min(H * 0.35, knee + H * 0.25, t.taxon ? Infinity : knee * 3) : Math.min(H * 0.5, knee + H * 0.3);
      const lift = liftFor(u, s, near, knee, most);
      if (lift >= 0) return { ...w, lift };
      if (buf[7]) return null;
      how = 'trimmed';
      if (trim(u, s, near, conifer ? 0.25 : 0.4)) return w;
      if (most > knee + 0.2 && H - most > 1) {
        s.lift = packLift(knee, Math.min(most, knee + H * 0.25), H);
        if (trim(u, s, near, conifer ? 0.25 : 0.4)) return { ...w, lift: s.lift };
      }
      return null;
    };

    let w = attempt(m0, sp0, t.x, t.z), moved = false;
    if (!w && site.grounds?.moved.has(t.id)) {
      const m = models[m0], [wide, sy] = scaleOf(t, m);
      buf.fill(0);
      const fit = m.shape ? fitter.fit(m.shape, { x: t.x, y: t.y - SUNK, z: t.z, yaw: t.yaw, wide, tall: sy }, [solids], buf, 0) : 1;
      return { model: m0, wide, tall: sy * (fit || 1), lift: 0 };
    }
    if (!w && stay) return null;
    if (!w) {
      const near = lanes.around(t.x, t.y, t.z, FAR)!, ok0 = stemFits;
      const wall0 = site.wallGap(t.x, t.z), keep0 = site.keepGap(t.x, t.z), zone0 = site.areaAt(t.x, t.z)?.item;
      const roomy = (x: number, z: number) => {
        if (!site.inBounds(x, z, 1) || site.wallGap(x, z) < Math.min(1.5, Math.max(0.8, wall0)) || site.keepGap(x, z) < Math.min(0.3, keep0)) return false;
        if (site.treeless(x, z) || site.onPrint(x, z, 0.6) || ((t.source !== 'data' || !t.taxon) && site.crowds(x, z))) return false;
        if (site.roadGap(x, z, false) < t.trunk + 0.1) return false;
        const g = site.areaAt(x, z);
        if (g && (g.item.kind === 'water' || ((g.ground === 'blocked' || g.ground === 'turf') && g.item !== zone0))) return false;
        if (!site.roots(x, z, Math.min(0.5, t.trunk)) || site.blocked(x, z, 0.6)) return false;
        return !L.near(x, z, 4).some((o) => o !== t && !drop.has(o) && Math.hypot(o.x - x, o.z - z) < Math.max(2.2, t.trunk + o.trunk + 1));
      };
      const stem = stemOf(t, models[m0], scaleOf(t, models[m0])[0]), a0 = Math.atan2(-near.uz, -near.ux);
      const first = ok0 ? 1 : Math.max(0.3, stem + KERB - near.gap + 0.1);
      const back = (k: number, sp: number, far: number, from = first): Worn | null => {
        for (let d = from; d <= from + far; d += 0.75) for (const o of d > 5 ? [0, 0.8, -0.8] : [0, 0.6, -0.6, 1.2, -1.2]) {
          const x = t.x + Math.cos(a0 + o) * d, z = t.z + Math.sin(a0 + o) * d;
          const r = roomy(x, z) ? attempt(k, sp, x, z) : null;
          if (r) {
            if (held) L.grid.remove(t, t.x, t.z);
            t.x = x; t.z = z; t.y = ground(x, z); L.grid.add(t, x, z); moved = true; return r;
          }
        }
        return null;
      };
      const other = (sp: number, skip: number): Worn | null => {
        for (const k of bySpecies[sp]) if (k !== skip && Math.abs(Math.log(t.height / models[k].height)) < 0.6) { const r = attempt(k, sp, t.x, t.z); if (r) return r; }
        return null;
      };
      const mix = t.height > 9 ? TALL : ANY;
      if (held) w = back(m0, sp0, t.taxon ? 7 : 4, first);
      else if (isConifer(SPECIES[sp0].id) && !t.taxon && mix.length) {
        w = back(m0, sp0, 1.6);
        if (!w) {
          t.sp = pickSpecies(mix, hash2(t.roll, 5, 11));
          t.radius = Math.max(r0, t.height * SPECIES[t.sp].spread * 0.85);
          const k = pickModel(t, bySpecies[t.sp], models);
          w = attempt(k, t.sp, t.x, t.z) ?? other(t.sp, k) ?? back(k, t.sp, 4);
        }
      } else {
        w = (ok0 && !isConifer(SPECIES[sp0].id) ? other(sp0, m0) : null) ?? back(m0, sp0, t.taxon ? 7 : 4);
      }
      if (!w) { t.sp = sp0; t.radius = r0; drop.add(t); tally.dropped++; tally.changed++; return null; }
    }
    const how0 = how, w1 = walks.mend(t, w, buf, held, (k, sp) => attempt(k, sp, t.x, t.z));
    if (w1.model === w.model) how = how0;
    w = w1;
    if (moved) tally.moved++;
    if (t.sp !== sp0) tally.retyped++;
    if (w.lift) tally.raised++;
    if (how) tally.trimmed++;
    if (moved || t.sp !== sp0 || w.model !== m0 || w.lift || how) tally.changed++;
    if (w.lift || how) w.shaped = true;
    return w;
  };

  L.trees.forEach((t, i) => {
    const m0 = heroes?.get(i) ?? pickModel(t, bySpecies[t.sp], models), w = settle(t, m0, false);
    if (w) all.set(buf, i * FIT);
    done.push(w ?? { model: m0, wide: 1, tall: 1, lift: 0 });
  });
  let worn = done, fits = all;
  if (drop.size || tally.moved) {
    const kept: Worn[] = [], f = new Float32Array((L.trees.length - drop.size) * FIT);
    L.trees.forEach((t, i) => { if (drop.has(t)) return; f.set(all.subarray(i * FIT, (i + 1) * FIT), kept.length * FIT); kept.push(done[i]); });
    L.resettle(drop); drop.clear();
    worn = kept; fits = f;
  }
  const late: Late = (i, out, final) => {
    const t = L.trees[i], w = settle(t, worn[i].model, true, !final);
    if (!w) {
      if (!final) return undefined;
      L.grid.remove(t, t.x, t.z); gone.add(i);
      return null;
    }
    out.set(buf, i * FIT); worn[i] = w;
    return w;
  };
  roadsOf.set(late, walks.over({
    lift(i, x, y, z, wide, tall, fit) {
      const t = L.trees[i], m = models[worn[i].model], u = m.under, near = lanes.around(x, y, z, (u?.reach ?? m.radius) * wide + 0.5);
      if (!near) return 0;
      if (near.gap < stemOf(t, m, wide) + KERB && (x !== t.x || z !== t.z)) return -1;
      if (!u || near.gap >= u.reach * wide) return 0;
      const s: Stand = { x, y: y - SUNK, z, yaw: t.yaw, wide, tall, lift: 0, fit, fitAt: 0 };
      if (clears(u, s, near)) return 0;
      const H = u.top * tall, knee = Math.min(12, Math.max(0.25, Math.floor((u.foot * tall) * Q) / Q)), id = SPECIES[t.sp].id;
      const was = worn[i].lift ? unpackLift(worn[i].lift)[1] : 0;
      const most = Math.max(was, id === 'spruce' ? 0 : isConifer(id) ? Math.min(H * 0.35, knee + H * 0.25) : Math.min(H * 0.5, knee + H * 0.3));
      return liftFor(u, s, near, knee, most);
    },
    holds(i, x, y, z, wide, tall, lift, fit) {
      const t = L.trees[i], u = models[worn[i].model].under, near = u && lanes.around(x, y, z, u.reach * wide + 0.5);
      return !u || !near || clears(u, { x, y: y - SUNK, z, yaw: t.yaw, wide, tall, lift, fit, fitAt: 0 }, near);
    },
    fell(i) { const t = L.trees[i]; L.grid.remove(t, t.x, t.z); gone.add(i); },
  }, L, worn));
  return { worn, fits, tally, late, felled: gone };
}

function trim(u: Underside, s: Stand, near: Near, share: number): boolean {
  const f = s.fit, o = s.fitAt, P = u.pts, c = Math.cos(s.yaw), n = Math.sin(s.yaw), core = Math.min(0.6, Math.max(0.1, near.gap * 0.6));
  let full = 0, ceil = -Infinity;
  const fu = near.uz, fv = -near.ux;
  for (let i = 0; i < P.length; i += 4) {
    const ox = (P[i] * c + P[i + 2] * n) * s.wide, oz = (P[i + 2] * c - P[i] * n) * s.wide, v = ox * near.ux + oz * near.uz, d = P[i + 3] * s.wide;
    if (d <= near.gap || v <= 0) continue;
    const raw = P[i + 1] * s.tall, need = near.need(ox, oz, d);
    if (drawnY(u, P[i + 1], s.tall, s.lift) >= need) continue;
    ceil = Math.max(ceil, raw); full = Math.max(full, v);
  }
  if (!full || full - core < 0.1) return false;
  for (let i = 0; i < P.length; i += 4) if (P[i + 1] * s.tall <= ceil) full = Math.max(full, ((P[i] * c + P[i + 2] * n) * near.ux + (P[i + 2] * c - P[i] * n) * near.uz) * s.wide);
  let want = Math.min(full, near.gap - 0.05);
  for (let k = 0; k < 6; k++, want -= 0.15 + full * 0.05) {
    if (want < full * (1 - share) || want <= core) break;
    f.set([0, 0, (full - want) / (full - core), 0, fu, fv, ceil + 0.01, core], o);
    if (clears(u, s, near)) return true;
  }
  f.fill(0, o, o + FIT);
  return false;
}
