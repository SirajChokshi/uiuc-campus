import { yawFromDir } from '../../../core/geo.ts';
import { cover, cutSpans, inPiece, linings, meet, piece as region, type Piece } from '../carve.ts';
import { SURF, pt2 } from '../mesh.ts';
import { compass, inMass, isOpen, type City, type Mass, type Model, type Wall } from '../model.ts';
import { isBay, storeyLines, type Hollow } from '../place.ts';
import type { Edge } from '../poly.ts';
import { dim, hash, paint } from './mf-parts-core.ts';
import type { Side, SiteKit } from './mf-site-kit.ts';
import { G, cast, clamp, fitOf, groundOf, hostOf, level, piece, turned, type Frame, type GarageOpts, type Host, type Surf, type Tool, type XZ } from './mf-craft-garage-core.ts';


export interface Bay {
  wall: Wall; mass: number; s0: number; s1: number;
    y: number; top: number;
  depth: number;
    left: boolean; right: boolean; back: boolean;
}

export interface BayOpts {
    side?: Side;
    at?: XZ;
    wall?: Wall;
    part?: number;
    s0?: number; s1?: number; width?: number;
    depth?: number | 'through';
    h?: number;
    walk?: boolean;
    clearDoors?: boolean;
}

const bays = new WeakMap<Model, Bay[]>();
const MINOR = /chimney|smokestack|silo|spire|cupola|penthouse|_tower|turret/;
const carvable = (m: Model, q: Mass, i: number) => q.y0 - m.base < 2.25 && q.y1 - q.y0 > 2.6 && !isOpen(q) && !MINOR.test(q.kind) && m.detail![i].style.arch !== 'canopy';
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const outward = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz;

function findWall(m: Model, o: BayOpts): { w: Wall; mi: number } | undefined {
  let best: { w: Wall; mi: number } | undefined, score = -Infinity;
  const f = m.front ?? [0, 1], d: XZ | undefined = !o.side ? undefined : o.side === 'front' ? f : o.side === 'back' ? [-f[0], -f[1]] : compass(o.side);
  m.masses.forEach((q, mi) => {
    if (!carvable(m, q, mi) || (o.part !== undefined && q.part !== o.part)) return;
    for (const w of m.detail![mi].walls) {
      if (w.arc || (o.wall && w !== o.wall) || (d && w.e.nx * d[0] + w.e.nz * d[1] < 0.7)) continue;
      const open = w.runs.reduce((t, r) => t + (r.hide === -Infinity ? r.s1 - r.s0 : 0), 0);
      if (open < 1.5 && !o.wall) continue;
      const s = o.at ? along(w.e, o.at) : 0;
      const v = o.at ? -Math.hypot(outward(w.e, o.at), Math.max(0, -s, s - w.e.len)) : open;
      if (v > score) { score = v; best = { w, mi }; }
    }
  });
  return best;
}

export function wallAt(m: Model, at: XZ) { const r = findWall(m, { at }); return r && { wall: r.w, s: along(r.w.e, at) }; }

function widest(a: number, b: number, gaps: [number, number][]): [number, number] {
  let best: [number, number] = [a, a], t = a;
  for (const [p, q] of [...gaps, [b, b] as [number, number]].sort((x, y) => x[0] - y[0])) {
    if (Math.min(p, b) - t > best[1] - best[0]) best = [t, Math.min(p, b)];
    t = Math.max(t, q);
  }
  return best;
}

function reachOf(m: Model, e: Edge, s: number) {
  const solid = (d: number) => { const [x, z] = pt2(e, s, -d); return m.masses.some((q, i) => inMass(q, x, z) && carvable(m, q, i)); };
  let d = 0.25;
  while (d < 150 && solid(d + 0.5)) d += 0.5;
  let lo = d, hi = d + 0.5;
  for (let i = 0; i < 6; i++) { const c = (lo + hi) / 2; if (solid(c)) lo = c; else hi = c; }
  return lo;
}

function dropHollows(m: Model, w: Wall, s0: number, s1: number) {
  const gone = new Set<Piece>();
  for (const d of m.detail!) for (const h of d.hollows ?? []) if (!h.road && cutSpans(w.e, h.pieces).some(([a, b]) => Math.min(b, s1) - Math.max(a, s0) > 0.5)) for (const k of h.pieces) gone.add(k);
  if (!gone.size) return;
  const old = [...gone];
  for (const d of m.detail!) {
    if (!d.hollows?.some((h) => h.pieces.some((k) => gone.has(k)))) continue;
    d.hollows = d.hollows.filter((h) => !h.pieces.some((k) => gone.has(k)));
    const kept = d.hollows.flatMap((h) => h.pieces);
    for (const x of d.walls) {
      if (!x.fit) continue;
      const hit = (p: { s0: number; s1: number }) => { const c = pt2(x.e, (p.s0 + p.s1) / 2, -0.2); return old.some((k) => inPiece(k, ...c)) && !kept.some((k) => inPiece(k, ...c)); };
      const out = x.fit.portals.filter(hit);
      x.fit.portals = x.fit.portals.filter((p) => !out.includes(p));
      x.fit.cuts = x.fit.cuts.filter((c) => c.coat || !out.some((p) => p.s0 === c.s0 && p.s1 === c.s1 && p.top === c.y1));
    }
    if (!d.hollows.length) d.hollows = undefined;
  }
}

export function openBay(city: City, m: Model, o: BayOpts): Bay | undefined {
  const at = findWall(m, o);
  if (!at) return undefined;
  const { w, mi } = at, e = w.e, q = m.masses[mi];
  const mid = o.at ? clamp(along(e, o.at), 0, e.len) : e.len / 2, half = (o.width ?? e.len * 2) / 2;
  let s0 = clamp(o.s0 ?? mid - half, 0, e.len), s1 = clamp(o.s1 ?? mid + half, 0, e.len);
  const goes = (d: NonNullable<Model['doors']>[number]) => isBay(d.src) || (!!o.clearDoors && !d.main);
  const gaps: [number, number][] = [...w.taken, ...w.runs.filter((r) => r.hide > q.y0 + 0.5).map((r): [number, number] => [r.s0, r.s1])];
  for (const d of m.doors ?? []) if (d.wall === w && !goes(d)) gaps.push([d.s - d.w / 2 - 0.6, d.s + d.w / 2 + 0.6]);
  [s0, s1] = widest(s0, s1, gaps);
  if (s1 - s0 < 2.4) return undefined;

  const floor = city.groundY(...pt2(e, (s0 + s1) / 2, 1)), storey = storeyLines(q, w.style)[0];
  const clear = o.h ?? clamp(storey[1] - storey[0] - 0.35, 2.5, 3.6);
  const top = Math.min(q.y1 - 0.3, Math.max(q.y0, floor) + clear);
  if (top - floor < 2.1) return undefined;

  const reach = Math.min(reachOf(m, e, s0 + 0.5), reachOf(m, e, (s0 + s1) / 2), reachOf(m, e, s1 - 0.5));
  if (reach < 2) return undefined;
  const want = o.depth === 'through' ? Infinity : o.depth ?? 6, through = want > reach - 0.8, depth = through ? reach : Math.max(1.5, want);
  const left = s0 < 0.8, right = s1 > e.len - 0.8;
  if (left) s0 = 0;
  if (right) s1 = e.len;
  const a = left ? -20 : s0, b = right ? e.len + 20 : s1, far = depth + (through ? 6 : 0);
  const ks = [region([pt2(e, a, 3), pt2(e, b, 3), pt2(e, b, -far), pt2(e, a, -far)])];
  dropHollows(m, w, s0, s1);

  m.masses.forEach((x, j) => {
    if (!carvable(m, x, j)) return;
    const d = m.detail![j], had = d.hollows ?? [], old = had.flatMap((h) => h.pieces);
    if (j !== mi && !cover(x.poly, ks).length) return;
    const roof = cover(x.poly, ks, old);
    if (!roof.length) return;
    const near = had.filter((h) => meet(h.pieces, ks)), ceil = Math.min(top, x.y1 - 0.3, ...near.map((h) => h.top));
    for (const h of near) h.sides = linings(x.poly, h.pieces, [...old.filter((k) => !h.pieces.includes(k)), ...ks]);
    const h: Hollow = { ground: city.groundY, kind: through ? 'passage' : 'tuck_under', top: ceil, floor, pieces: ks, roof, sides: linings(x.poly, ks, old), posts: [], postSurf: G.concrete };
    d.hollows = [...had, h];
    for (const y of d.walls) for (let [p, r] of cutSpans(y.e, ks)) {
      if (r - p < 0.2) continue;
      if (p < 0.3) p = 0;
      if (r > y.e.len - 0.3) r = y.e.len;
      const fit = fitOf(y);
      fit.cuts.push({ s0: p, s1: r, y0: -1e4, y1: ceil });
      if (o.walk !== false) fit.portals.push({ s0: p, s1: r, top: ceil, arch: false, vault: y === w ? depth : 0, trim: false });
      fit.panels = fit.panels.filter((k) => Math.abs(k.depth) <= 0.01 || k.y0 >= ceil || k.s1 <= p || k.s0 >= r);
      fit.bands = fit.bands.filter((k) => k.y0 >= ceil || k.s1 <= p || k.s0 >= r);
      if (m.doors) m.doors = m.doors.filter((k) => k.wall !== y || k.s < p || k.s > r || !goes(k));
    }
  });
  const bay: Bay = { wall: w, mass: mi, s0, s1, y: floor - m.base, top: top - m.base, depth, left, right, back: through };
  bays.set(m, [...(bays.get(m) ?? []), bay]);
  return bay;
}

export function baysOf(k: Model | SiteKit): Bay[] {
  const m = 'raw' in k ? k.raw.model : k, out = [...(bays.get(m) ?? [])], seen = new Set<Piece>();
  m.detail?.forEach((d, mi) => {
    for (const w of d.walls) for (const p of w.fit?.portals ?? []) {
      const c = pt2(w.e, (p.s0 + p.s1) / 2, -0.3), h = d.hollows?.find((x) => x.pieces.some((r) => inPiece(r, ...c)));
      if (!h || h.road || h.pieces.length !== 1 || seen.has(h.pieces[0]) || out.some((b) => b.wall === w && b.s0 < p.s1 && b.s1 > p.s0)) continue;
      seen.add(h.pieces[0]);
      const deep = -Math.min(...h.pieces[0].pts.map((r) => outward(w.e, r))), through = h.kind === 'passage' || (p.vault > 0 && deep > p.vault + 1);
      out.push({ wall: w, mass: mi, s0: p.s0, s1: p.s1, y: h.floor - m.base, top: h.top - m.base, depth: p.vault || (through ? deep - 6 : deep), left: p.s0 < 0.3, right: p.s1 > w.e.len - 0.3, back: through });
    }
  });
  return out;
}


export interface Stall { x: number; z: number; yaw: number; width: number; length: number; at: XZ; face: number }

export interface StallOpts extends GarageOpts {
    width?: number; length?: number;
    from?: number;
    line?: Surf;
    stops?: boolean | Surf;
    accessible?: number;
    curb?: boolean;
    stains?: boolean;
    lift?: number;
  seed?: number;
}

type Floor = (s: number, o: number) => number;

function floorOf(f: Frame, o: GarageOpts, lift = 0): Floor {
  const off = o.o ?? 0;
  return o.y !== undefined ? () => o.y! + lift : (s, d) => groundOf(f, s, d + off) + lift;
}

function mark(g: Tool, F: Floor, s0: number, s1: number, o0: number, o1: number, ao = 1) {
  const n = g.lod ? 1 : Math.max(1, Math.ceil(Math.max(s1 - s0, o1 - o0) / 3)), lng = o1 - o0 > s1 - s0;
  for (let i = 0; i < n; i++) {
    const a = lng ? s0 : s0 + ((s1 - s0) * i) / n, b = lng ? s1 : s0 + ((s1 - s0) * (i + 1)) / n;
    const c = lng ? o0 + ((o1 - o0) * i) / n : o0, d = lng ? o0 + ((o1 - o0) * (i + 1)) / n : o1;
    g.quad([a, F(a, c), c, b, F(b, c), c, b, F(b, d), d, a, F(a, d), d], 0, 1, 0, ao);
  }
}

function wheelStop(g: Tool, s: number, y: number, o: number, len = 1.8) {
  const a = s - len / 2, b = s + len / 2;
  if (g.lod) { g.front(a, b, y - 0.05, y + 0.13, o + 0.1); g.flat(a, b, y + 0.13, o - 0.1, o + 0.1); return; }
  g.cheek([[o - 0.11, y - 0.06], [o + 0.11, y - 0.06], [o + 0.11, y + 0.07], [o + 0.07, y + 0.13], [o - 0.07, y + 0.13], [o - 0.11, y + 0.07]], a, b, 1, true);
}

function row(g: Tool, F: Floor, s0: number, s1: number, o0: number, len: number, dir: number, o: StallOpts, ao = 1, seed = 0, ends = true) {
  const n = Math.max(1, Math.round((s1 - s0) / (o.width ?? 2.7))), w = (s1 - s0) / n, o1 = o0 + dir * len;
  const lo = Math.min(o0, o1), hi = Math.max(o0, o1), acc = o.accessible;
  if (g.lod > 1) return;
  g.use(o.line ?? G.white);
  for (let i = ends ? 0 : 1; i <= (ends ? n : n - 1); i++) mark(g, F, s0 + i * w - 0.06, s0 + i * w + 0.06, lo, hi, ao);
  if (acc !== undefined && acc >= 0 && acc < n) {
    const c = s0 + (acc + 0.5) * w, mid = o0 + dir * len * 0.55, up: Floor = (s, d) => F(s, d) + 0.008;
    g.use(G.blue); mark(g, F, c - 0.6, c + 0.6, mid - 0.6, mid + 0.6, ao);
    if (g.hi) {
      g.use(G.white);
      mark(g, up, c - 0.2, c - 0.08, mid - 0.3, mid + 0.1); mark(g, up, c - 0.2, c + 0.18, mid - 0.02, mid + 0.1);
      mark(g, up, c + 0.1, c + 0.2, mid + 0.1, mid + 0.32); mark(g, up, c - 0.21, c - 0.07, mid - 0.48, mid - 0.35);
      mark(g, up, c - 0.32, c + 0.02, mid + 0.26, mid + 0.36); mark(g, up, c - 0.34, c - 0.25, mid - 0.05, mid + 0.3);
    }
    if (acc + 1 < n) {
      g.use(G.blue);
      const a = s0 + (acc + 1) * w + 0.1, b = a + w - 0.2;
      for (let t = 0.3; t + 1.2 < len; t += g.hi ? 0.9 : 1.8) {
        const p = o0 + dir * t, q = p + dir * 1.1;
        g.quad([a, F(a, p), p, b, F(b, q), q, b, F(b, q + dir * 0.16), q + dir * 0.16, a, F(a, p + dir * 0.16), p + dir * 0.16], 0, 1, 0, ao);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (acc !== undefined && i === acc + 1) continue;
    const c = s0 + (i + 0.5) * w, at = o0 + dir * Math.min(0.75, len * 0.15);
    if (o.stops !== false) { g.use(typeof o.stops === 'object' ? o.stops : G.concrete, ao); wheelStop(g, c, F(c, at) - 0.02, at, Math.min(1.8, w - 0.7)); }
    if (o.stains !== false && g.close && i !== acc && hash(seed + i, 3.1) > 0.35) {
      const m = o0 + dir * 1.7, r = 0.25 + hash(seed + i, 7) * 0.3, y = F(c, m) - 0.008, pts: [number, number, number][] = [];
      for (let j = 0; j < 7; j++) { const t = (j / 7) * 6.283, k = r * (0.7 + 0.5 * hash(seed + i, j)); pts.push([c + Math.cos(t) * k, y, m + Math.sin(t) * k * 1.3]); }
      g.use(paint(0x3c3c3d, SURF.concrete)).face(pts, [0, 1, 0], ao);
    }
  }
  if (o.curb) {
    g.use(G.concrete);
    const k = Math.max(1, Math.ceil((s1 - s0) / 4));
    for (let i = 0; i < k; i++) {
      const a = s0 + ((s1 - s0) * i) / k, b = s0 + ((s1 - s0) * (i + 1)) / k, y = F((a + b) / 2, o0);
      g.solidBox(a, b, y - 0.3, y + 0.13, Math.min(o0, o0 - dir * 0.18), Math.max(o0, o0 - dir * 0.18), 1, 1, 0);
    }
  }
}

function stallsIn(f: Frame, off: number, s0: number, s1: number, o0: number, len: number, dir: number, width = 2.7): Stall[] {
  const n = Math.max(1, Math.round((s1 - s0) / width)), w = (s1 - s0) / n, yaw = yawFromDir(-f.e.nx * dir, -f.e.nz * dir), face = Math.round((360 - (yaw * 180) / Math.PI) % 360) % 360;
  return Array.from({ length: n }, (_, i) => { const [x, z] = pt2(f.e, s0 + (i + 0.5) * w, o0 + off + (dir * len) / 2); return { x, z, yaw, width: w, length: len, at: [+x.toFixed(2), +z.toFixed(2)], face }; });
}

export function stalls(h: Host, s0: number, s1: number, o: StallOpts = {}): Stall[] {
  const f = hostOf(h), o0 = o.from ?? 0, len = o.length ?? 5.4, F = floorOf(f, o, o.lift ?? 0.05), y = F((s0 + s1) / 2, o0);
  if (s1 - s0 < 2) return [];
  if (!f.k.col && level(f) < 2 && !piece(h, [s0, s1, y, y + 0.2, o0, o0 + len], o, (g) => row(g, F, s0, s1, o0, len, 1, o, 1, (o.seed ?? 0) + f.e.a[0]))) return [];
  return stallsIn(f, o.o ?? 0, s0, s1, o0, len, 1, o.width);
}


export interface ParkingOpts extends StallOpts {
    top?: number; depth?: number;
    left?: boolean; right?: boolean; back?: boolean;
    spacing?: number; columns?: number[];
    post?: number; shape?: 'square' | 'round';
    rows?: number[];
  column?: Surf; wall?: Surf; ceiling?: Surf; floor?: Surf | false;
    band?: Surf | false;
    header?: boolean;
    beams?: boolean;
  lights?: 'strip' | 'round' | false; glow?: number;
    pipes?: boolean;
    stalls?: boolean;
    shell?: boolean;
    cast?: boolean;
}

export function parking(h: Host | SiteKit, bay: Bay, o?: ParkingOpts): Stall[];
export function parking(h: Host, s0: number, s1: number, o: ParkingOpts): Stall[];
export function parking(h: Host | SiteKit, a: Bay | number, b?: number | ParkingOpts, c?: ParkingOpts): Stall[] {
  if (typeof a === 'number') return dress(h as Host, a, b as number, c ?? {});
  const kit = 'masses' in h ? h : undefined;
  const host: Host | undefined = kit ? kit.walls.find((w) => w.raw === a.wall) ?? { garage: true, k: kit.raw, e: a.wall.e, wall: a.wall, kit: kit.walls[0], loose: true } : (h as Host);
  return dress(host, a.s0, a.s1, { top: a.top, depth: a.depth, left: a.left, right: a.right, back: a.back, ...(b as ParkingOpts) });
}

function dress(h: Host, s0: number, s1: number, o: ParkingOpts): Stall[] {
  const f = hostOf(h), W = s1 - s0, D = o.depth ?? 6, off = o.o ?? 0;
  if (W < 1.5 || D < 1) return [];
  const ground = floorOf(f, o), y = ground((s0 + s1) / 2, -Math.min(1, D / 2)), top = o.top ?? y + 2.8, H = top - y;
  const lift = o.lift ?? (o.y !== undefined ? 0.03 : 0.1), F: Floor = (s, d) => ground(s, d) + lift;
  const pw = (o.post ?? 0.45) / 2, mouth = -pw - 0.08;
  const sp = o.spacing ?? 8.2, n = sp > 0 ? Math.max(1, Math.round(W / sp)) : 0;
  const cols = o.columns ?? (n ? Array.from({ length: n + 1 }, (_, i) => s0 + (W * i) / n).filter((_, i) => (i > 0 || o.left) && (i < n || o.right)).map((s) => clamp(s, s0 + pw + 0.05, s1 - pw - 0.05)) : []);
  const inner = o.rows ?? (D > 9 && cols.length ? Array.from({ length: Math.floor((D - 3) / 7.5) }, (_, i) => (D * (i + 1)) / (Math.floor((D - 3) / 7.5) + 1)) : []);
  const lines = [mouth, ...inner.map((d) => -d), ...(o.back && cols.length ? [-D + pw + 0.08] : [])];

  const edges = [s0, ...cols.filter((s) => s > s0 + 1.5 && s < s1 - 1.5).sort((p, q) => p - q), s1];
  const len = Math.min(o.length ?? 5.4, D - 0.4), spans: [number, number][] = [];
  if (o.stalls !== false && len >= 3.5) for (let i = 1; i < edges.length; i++) {
    const p = edges[i - 1] + (i > 1 || o.left ? pw + 0.1 : 0.15), q = edges[i] - (i < edges.length - 1 || o.right ? pw + 0.1 : 0.15);
    if (q - p >= 2.3) spans.push([p, q]);
  }
  const heads: [number, number][] = [[-D + 0.15, 1]];
  if (D >= 2 * len + 6.5) heads.push([-0.9, -1]);
  const out = heads.flatMap(([d, dir]) => spans.flatMap(([p, q]) => stallsIn(f, off, p, q, d, len, dir, o.width)));

  const colS = o.column ?? o.surf ?? G.concrete, wallS = o.wall ?? paint(0xb4b0a6, SURF.block), ceilS = o.ceiling ?? paint(0xbdb9b0, SURF.concrete);
  const band = o.band === undefined ? G.yellow : o.band, shell = o.shell !== false, ins = 0.04, ceil = top - (shell ? 0.03 : 0);
  const deep = (d: number) => { const t = o.back ? Math.min(-d, D + d) : -d; return clamp(1 - t / 12, 0.3, 1); };
  const tone = (d: number) => 0.5 + 0.5 * deep(d);
  const beam = o.beams !== false && H > 2.5 ? 0.3 : 0;

  piece(h, [s0, s1, y, top, -D, 0], o, (g) => {
    const foot = y - 0.8, segs = g.lod ? 1 : Math.max(1, Math.ceil(D / 6));
    if (shell) {
      for (let i = 0; i < segs; i++) {
        const p = (-D * i) / segs, q = (-D * (i + 1)) / segs, A = deep(p), C = deep(q), k = tone((p + q) / 2);
        g.use(ceilS, k).lit([s0, ceil, p, s1, ceil, p, s1, ceil, q, s0, ceil, q], [0, -0.8, 0.7], [0, -1, 0], A, C);
        g.use(wallS, k);
        if (!o.left) g.lit([s0 + ins, foot, p, s0 + ins, ceil, p, s0 + ins, ceil, q, s0 + ins, foot, q], [1, 0, 0.4], [1, 0, 0], A, C);
        if (!o.right) g.lit([s1 - ins, foot, p, s1 - ins, ceil, p, s1 - ins, ceil, q, s1 - ins, foot, q], [-1, 0, 0.4], [-1, 0, 0], A, C);
      }
      if (!o.back) {
        g.use(wallS, tone(-D)).front(s0, s1, foot, ceil, -D + ins, deep(-D), deep(-D) * 0.6);
        if (band && g.lod < 2) {
          g.use(dim(wallS, 0.6 * tone(-D))).front(s0, s1, foot, y + 1.0, -D + ins + 0.015, deep(-D));
          g.use(band, tone(-D)).front(s0, s1, y + 1.0, y + 1.15, -D + ins + 0.015, deep(-D));
        }
      }
    }
    if (o.floor !== false && (o.floor || o.y !== undefined || !f.wall)) {
      g.use(o.floor || G.asphalt);
      const ns = g.lod ? 1 : Math.ceil(W / 4), nd = g.lod ? 1 : Math.ceil(D / 4);
      for (let i = 0; i < ns; i++) for (let j = 0; j < nd; j++) {
        const p = s0 + (W * i) / ns, q = s0 + (W * (i + 1)) / ns, u = (-D * j) / nd, v = (-D * (j + 1)) / nd, dn = 0.02;
        g.quad([p, F(p, u) - dn, u, q, F(q, u) - dn, u, q, F(q, v) - dn, v, p, F(p, v) - dn, v], 0, 1, 0, deep(u), deep(v));
      }
    }
    for (const d of lines) {
      const k = tone(d), ao = deep(d);
      for (const s of cols) {
        const gy = ground(s, d);
        g.use(colS, k);
        if (o.shape === 'round') g.lathe(s, d, [[pw, gy - 0.4], [pw, ceil - beam]], 14, ao);
        else if (g.lod > 1) g.front(s - pw, s + pw, gy - 0.4, ceil, d + pw, ao);
        else g.solidBox(s - pw, s + pw, gy - 0.4, ceil - beam, d - pw, d + pw, 3, ao, 0.025);
        if (band && g.lod < 2) {
          g.use(band, k);
          if (o.shape === 'round') g.lathe(s, d, [[pw + 0.012, gy + 0.2], [pw + 0.012, gy + 1.0]], 14, ao);
          else g.solidBox(s - pw - 0.012, s + pw + 0.012, gy + 0.2, gy + 1.0, d - pw - 0.012, d + pw + 0.012, 3, ao, 0);
        }
      }
      if (beam && g.lod < 2 && (d !== mouth || o.header !== false)) {
        g.use(colS, k * 0.95);
        const u = d === mouth ? -0.03 : d + pw;
        g.solidBox(s0, s1, ceil - beam, ceil, d - pw, u, 2, ao, 0);
      }
    }
    if (g.lod > 1) return;
    if (beam && g.hi) for (const s of cols) g.use(colS, 0.85).solidBox(s - pw * 0.8, s + pw * 0.8, ceil - beam * 0.8, ceil, -D, mouth - pw, 2, 0.8, 0);

    heads.forEach(([d, dir], r) => spans.forEach(([p, q], i) => row(g, F, p, q, d, len, dir, { ...o, accessible: r || i ? undefined : o.accessible, curb: false }, deep(d + dir * len), (o.seed ?? 0) + i * 17 + r * 5 + f.e.a[0])));

    if (o.lights !== false) {
      const glow = o.glow === undefined ? G.light : paint(o.glow, SURF.lamp), ly = ceil - beam * 0.8;
      const nr = Math.max(1, Math.round(D / 5)), nc = Math.max(1, Math.round(W / 4.5));
      for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
        const s = s0 + (W * (i + 0.5)) / nc, d = (-D * (j + 0.5)) / nr;
        if (o.lights === 'round') { g.use(glow).lathe(s, d, [[0, ly - 0.08], [0.16, ly - 0.08], [0.18, ly - 0.04], [0.18, ceil]], 10); continue; }
        if (g.hi) { g.use(G.white, 0.8).solidBox(s - 0.64, s + 0.64, ly - 0.06, ceil, d - 0.1, d + 0.1, 2, 1, 0); }
        g.use(glow);
        if (g.hi) g.solidBox(s - 0.6, s + 0.6, ly - 0.11, ly - 0.06, d - 0.07, d + 0.07, 2, 1, 0); else g.flat(s - 0.6, s + 0.6, ly - 0.05, d - 0.1, d + 0.1, -1);
      }
    }
    if (o.pipes !== false && g.hi && D > 3) {
      const py = ceil - beam - 0.1, pd = -Math.min(D * 0.62, D - 0.5);
      g.use(G.pipe, 0.9).tube([[s0 + 0.1, py, pd], [s1 - 0.1, py, pd]], 0.05, 6, false);
      g.use(G.steel, 0.8).tube([[s0 + 0.1, py + 0.03, pd + 0.35], [s1 - 0.1, py + 0.03, pd + 0.35]], 0.025, 4, false);
      if (g.close) {
        g.use(G.pipe, 0.9);
        for (let s = s0 + 2; s < s1 - 1; s += 4) g.tube([[s, py, -1.2], [s, py, -D + 0.4]], 0.025, 4, false);
        if (!o.back) g.tube([[s0 + 0.4, y - 0.2, -D + 0.15], [s0 + 0.4, py, -D + 0.15], [s0 + 0.4, py, pd]], 0.06, 6, false);
      }
    }
  }, (g) => { for (const d of lines) for (const s of cols) g.solid(s - pw, s + pw, y - 0.8, top, d - pw, d + pw); }, true);
  if (o.cast !== false && o.lights !== false) cast(f, (s0 + s1) / 2, top - 0.6, off - Math.min(2.5, D / 2), o.glow ?? 0xeef2ff, 1.6, clamp(W * 0.7, 8, 16));
  return out;
}

export function backOf(h: Host | SiteKit, bay: Bay): Frame {
  const f: Frame = 'masses' in h ? { garage: true, k: h.raw, e: bay.wall.e, kit: h.walls[0], loose: true } : hostOf(h);
  return turned(f, 0, -bay.depth + 0.06, 1, 0, bay.wall.e.len);
}

