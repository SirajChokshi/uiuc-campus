
import type { Facade, XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { outside, union } from '../carve.ts';
import { carryCuts, type Arc } from '../curve.ts';
import { gablesOf, heightOn, type GableEnd } from '../gable.ts';
import { at, type Cut, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { forced, isOpen, type Colonnade, type Detail, type Door, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { locate, type Balcony, type Band, type Fit, type Panel, type Shade } from '../place.ts';
import type { Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { MODE, hasWindows, type Style } from '../style.ts';

type Span = [number, number];
interface Rect { s0: number; s1: number; y0: number; y1: number }

const NEAR = 0.065, FAR = 0.12;
const flush = (e: Edge, f: Edge, s0: number, s1: number) => {
  const a = stand(e, f, s0), b = stand(e, f, s1);
  return Math.max(Math.abs(a), Math.abs(b)) <= FAR && (a * b <= 0 || Math.min(Math.abs(a), Math.abs(b)) <= NEAR);
};
const PROUD = 0.05;
const MIN_L = 0.5, MIN_H = 1, EPS = 1e-3;

interface Side { mi: number; q: Mass; d: Detail; w: Wall; top: number;   holes: Rect[]; ends?: GableEnd[] }
interface Pair { A: Side; B: Side }
interface Cell extends Rect { ra: Run; rb: Run }
interface Given extends Rect { from: Side; to: Side; low: boolean; high: boolean}

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const ahead = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const point = (e: Edge, s: number, o = 0): XZ => [e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o];
const meet = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const meets = (a: Rect, b: Rect, k = 0.01) => meet(a.s0, a.s1, b.s0, b.s1) > k && meet(a.y0, a.y1, b.y0, b.y1) > k;
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const foot = (S: Side, r: Run) => Math.max(S.q.y0, r.hide);

function shift(f: Edge, e: Edge, s: number) { const p = point(f, s); return along(e, p[0], p[1]) - s; }
function stand(e: Edge, f: Edge, s: number) {
  const a = along(e, f.a[0], f.a[1]), b = along(e, f.b[0], f.b[1]), o0 = ahead(e, f.a[0], f.a[1]), o1 = ahead(e, f.b[0], f.b[1]);
  return b - a > EPS ? o0 + ((o1 - o0) * (s - a)) / (b - a) : o0;
}


const cache = new WeakMap<Model, { d: Detail[]; pairs: Pair[]; given: Given[] }>();

function pairsOf(m: Model): Pair[] {
  const D = m.detail!;
  if (m.masses.length < 2 || m.arch === 'canopy') return [];
  const had = cache.get(m);
  if (had?.d === D) return had.pairs;
  const pairs: Pair[] = [], sides: Side[][] = m.masses.map((q, mi) => {
    const d = D[mi];
    if (isOpen(q) || d.style.arch === 'canopy') return [];
    const top = q.y1 + (d.roof.shape === 'flat' ? Math.max(0, d.style.parapet) : 0);
    return d.walls.filter((w) => w.e.len >= MIN_L).map((w) => ({ mi, q, d, w, top, holes: [] }));
  });
  for (let i = 0; i < m.masses.length; i++) for (let j = i + 1; j < m.masses.length; j++) {
    const p = m.masses[i], q = m.masses[j];
    if (!sides[i].length || !sides[j].length || meet(p.y0, sides[i][0].top, q.y0, sides[j][0].top) < MIN_H) continue;
    if (meet(p.box.minX, p.box.maxX, q.box.minX, q.box.maxX) < -FAR || meet(p.box.minZ, p.box.maxZ, q.box.minZ, q.box.maxZ) < -FAR) continue;
    for (const A of sides[i]) for (const B of sides[j]) {
      const e = A.w.e, f = B.w.e;
      if (e.nx * f.nx + e.nz * f.nz < 0.99) continue;
      const s0 = Math.max(0, along(e, f.a[0], f.a[1])), s1 = Math.min(e.len, along(e, f.b[0], f.b[1]));
      if (s1 - s0 < MIN_L) continue;
      const o0 = stand(e, f, s0), o1 = stand(e, f, s1);
      if ((o0 > NEAR && o1 > NEAR) || (o0 < -NEAR && o1 < -NEAR)) continue;
      if (cellsOf(A, B).length) pairs.push({ A, B });
    }
  }
  cache.set(m, { d: D, pairs, given: [] });
  return pairs;
}

export const sharesWalls = (m: Model) => pairsOf(m).length > 0;

function less(r: Rect, cut: Rect): Rect[] {
  if (!meets(r, cut, 0)) return [r];
  const a = Math.max(r.s0, cut.s0), b = Math.min(r.s1, cut.s1), out: Rect[] = [];
  if (a > r.s0 + EPS) out.push({ ...r, s1: a });
  if (b < r.s1 - EPS) out.push({ ...r, s0: b });
  if (cut.y0 > r.y0 + EPS) out.push({ s0: a, s1: b, y0: r.y0, y1: cut.y0 });
  if (cut.y1 < r.y1 - EPS) out.push({ s0: a, s1: b, y0: cut.y1, y1: r.y1 });
  return out;
}

function cellsOf(A: Side, B: Side): Cell[] {
  const out: Cell[] = [], e = A.w.e, f = B.w.e;
  for (const ra of A.w.runs) {
    const ya = foot(A, ra);
    if (ya >= A.top - 0.05) continue;
    for (const rb of B.w.runs) {
      const yb = foot(B, rb);
      if (yb >= B.top - 0.05) continue;
      const y0 = Math.max(ya, yb), y1 = Math.min(A.top, B.top);
      if (y1 - y0 < MIN_H || meet(ya, A.q.y1, yb, B.q.y1) < MIN_H) continue;
      let p = point(f, rb.s0);
      let s0 = Math.max(ra.s0, along(e, p[0], p[1]));
      p = point(f, rb.s1);
      let s1 = Math.min(ra.s1, along(e, p[0], p[1]));
      if (s1 - s0 < MIN_L || !flush(e, f, s0, s1)) continue;
      if (s0 - ra.s0 < 0.02) s0 = ra.s0;
      if (ra.s1 - s1 < 0.02) s1 = ra.s1;
      const k = shift(e, f, (s0 + s1) / 2);
      let left: Rect[] = [{ s0, s1, y0, y1 }];
      for (const h of [...A.holes, ...B.holes.map((h) => ({ ...h, s0: h.s0 - k, s1: h.s1 - k }))]) left = left.flatMap((r) => less(r, h));
      for (const r of left) if (r.s1 - r.s0 >= MIN_L * 0.5 && r.y1 - r.y0 >= MIN_H * 0.5) out.push({ ...r, ra, rb });
    }
  }
  return out.sort((a, b) => a.s0 - b.s0);
}

function depthBehind(S: Side, s0: number, s1: number) {
  const e = S.w.e;
  const one = (s: number) => {
    const inside = (d: number) => inPolygon(S.q.poly, ...point(e, s, -d));
    for (const d of [0.03, 0.1, 0.2, 0.35, 0.6, 1, 1.5]) if (!inside(d)) return d;
    return 2;
  };
  return [0.25, 0.5, 0.75].map((t) => one(s0 + (s1 - s0) * t)).sort((a, b) => a - b)[1];
}


const SHUT = /chimney|smokestack|silo|spire/;
const BELFRY = /^(cupola|bell_tower|steeple|clock_tower)$/;

function doorRect(o: Door): Rect {
  const half = o.kind === 'porch' || o.kind === 'portico' || o.cols ? Math.max(o.w, o.span) / 2 : o.w / 2 + (o.kind === 'surround' || o.kind === 'arch' ? 0.4 : 0.1);
  let s0 = o.s - half, s1 = o.s + half;
  if (o.cols) { s0 = Math.min(s0, o.cols.at[0] - o.cols.r); s1 = Math.max(s1, o.cols.at[o.cols.at.length - 1] + o.cols.r); }
  if (o.room) { s0 = Math.min(s0, o.room[0]); s1 = Math.max(s1, o.room[1]); }
  return { s0: Math.max(0, s0), s1: Math.min(o.wall.e.len, s1), y0: o.ground - 5, y1: o.ground + o.rise + o.h };
}
const colRect = (k: Colonnade): Rect => ({ s0: (k.arc ? k.arc.o[0] : k.at[0] - k.r), s1: (k.arc ? k.arc.o[1] : k.at[k.at.length - 1] + k.r), y0: k.y0, y1: k.y0 + k.h });
const deckRect = (b: Balcony): Rect => ({ s0: b.s0, s1: b.s1, y0: b.y, y1: b.y + Math.max(b.h, 0.5) });
const shadeRect = (s: Shade): Rect => ({ s0: s.s0, s1: s.s1, y0: s.y - 0.3, y1: s.y + 0.3 });
const deep = (p: Panel) => Math.abs(p.depth) > 0.01;
const lower = (p: Panel): number => p.loft?.from ?? p.y1;

const doorsOn = (m: Model, S: Side): { o: Door; r: Rect }[] => {
  const A = S.w.arc;
  if (!A) return m.doors!.filter((o) => o.wall === S.w).map((o) => ({ o, r: doorRect(o) }));
  const i = A.facets.indexOf(S.w), off = A.s[i];
  return m.doors!.filter((o) => o.wall.arc === A).map((o) => ({ o, r: { ...doorRect(o), s0: o.s - off - o.w / 2 - 0.2, s1: o.s - off + o.w / 2 + 0.2 } }));
};
const freeCols = (m: Model, S: Side) => (m.columns ?? []).filter((k) => k.wall === S.w && !k.door && k.at.length);

function holds(S: Side, r: Rect, slack = 0.15) {
  if (r.s0 < -slack || r.s1 > S.w.e.len + slack || r.y1 > S.top + slack) return false;
  const a = Math.max(0, r.s0 + slack), b = Math.min(S.w.e.len, r.s1 - slack), y = Math.max(r.y0, S.q.y0);
  if (!S.q.grounded && r.y0 < S.q.y0 - 0.3) return false;
  for (const run of S.w.runs) if (meet(a, b, run.s0, run.s1) > 0 && run.hide > y + 0.3) return false;
  return !S.holes.some((h) => meets(h, { s0: a, s1: b, y0: y, y1: r.y1 })) && !(S.w.fit?.portals.some((p) => meets({ ...p, y0: -1e4, y1: p.top }, { s0: a, s1: b, y0: y, y1: r.y1 })));
}
const moved = <T extends { s0: number; s1: number }>(r: T, k: number): T => ({ ...r, s0: r.s0 + k, s1: r.s1 + k });

function canHost(m: Model, S: Side, o: Door, r: Rect) {
  if (S.w.arc || o.wall.arc || !S.q.grounded || S.q.y1 - S.q.y0 < 2.2 || SHUT.test(S.q.kind) || o.seat || o.cols?.path) return false;
  const here = { ...r, y0: S.q.y0 }, c = along(S.w.e, ...point(o.wall.e, o.s));
  if (m.doors!.some((x) => x.wall === S.w && Math.abs(x.s - c) < (x.w + o.w) / 2)) return false;
  return c - o.w / 2 > -0.1 && c + o.w / 2 < S.w.e.len + 0.1 && holds(S, here, 0.25) && !S.w.fit?.panels.some((p) => deep(p) && p.s1 > here.s0 + 0.2 && p.s0 < here.s1 - 0.2 && meets(p, here, 0.2));
}

const plainStack = (m: Model, S: Side) => (SHUT.test(S.q.kind) || (S.q.kind === 'penthouse' && S.q.grounded)) && (!facadeSrc(m, S)?.windowStyle || facadeSrc(m, S)!.windowStyle === 'none');
const alike = (a: Style, b: Style) => a.wall.c === b.wall.c && a.wall.s === b.wall.s && a.pattern === b.pattern && a.glass === b.glass;
function aside(m: Model, S: Side, o: Door, g: Rect): number | undefined {
  const into = meet(o.s - o.w / 2, o.s + o.w / 2, g.s0, g.s1);
  if (o.cols || o.seat || o.kind === 'porch' || o.kind === 'portico' || into >= o.w * 0.3) return undefined;
  if (into < -0.1) return o.s;
  const to = o.s < (g.s0 + g.s1) / 2 ? g.s0 - o.w / 2 - 0.15 : g.s1 + o.w / 2 + 0.15;
  const run = S.w.runs.find((x) => to >= x.s0 && to <= x.s1 && x.hide < S.q.y0 + 1);
  if (!run || to - o.w / 2 < run.s0 || to + o.w / 2 > run.s1 || S.w.fit?.panels.some((p) => deep(p) && meet(p.s0, p.s1, to - o.w / 2, to + o.w / 2) > 0 && p.y0 < o.ground + o.rise + o.h)) return undefined;
  if (S.w.fit?.portals.some((p) => meet(p.s0, p.s1, to - o.w / 2, to + o.w / 2) > -0.2) || S.w.taken.some(([a, b]) => meet(a, b, to - o.w / 2, to + o.w / 2) > 0 && meet(a, b, o.s - o.w / 2, o.s + o.w / 2) <= 0)) return undefined;
  return m.doors!.some((x) => x !== o && x.wall === S.w && Math.abs(x.s - to) < (x.w + o.w) / 2 + 0.3) ? undefined : to;
}

const facadeSrc = (m: Model, S: Side): Partial<Facade> | undefined => (S.q.part >= 0 ? m.b.parts?.[S.q.part]?.facade : undefined);

function gableAt(S: Side, s: number) {
  const e = S.w.e, p = point(e, s);
  S.ends ??= gablesOf(S.d.roof);
  let y = S.q.y1;
  for (const g of S.ends) {
    if (g.e.nx * e.nx + g.e.nz * e.nz < 0.98 || Math.abs(ahead(e, g.e.a[0], g.e.a[1])) > 0.3) continue;
    const t = along(g.e, p[0], p[1]);
    if (t > g.s0 && t < g.s1) y = Math.max(y, heightOn(g, t));
  }
  return y;
}
const gableOver = (S: Side, s0: number, s1: number) => gableAt(S, (s0 + s1) / 2) > S.q.y1 + 0.8;

interface Pinned { w: Wall; s: number; y: number }
function pinnedSigns(m: Model): Pinned[] {
  const out: Pinned[] = [];
  for (const g of Array.isArray(m.b.signs) ? m.b.signs : []) {
    if (!g || !Number.isFinite(g.part) || /roof|monument/.test(g.style ?? '')) continue;
    const y = Number.isFinite(g.mountHeight) ? m.base + g.mountHeight! : undefined;
    const spot = locate(m, { side: g.side, yaw: g.yaw, along: g.along, at: g.at, part: g.part }, y);
    if (spot) out.push({ w: spot.wall, s: spot.s, y: y ?? Math.max(m.masses[spot.mass].y0, m.base) + 3 });
  }
  return out;
}

function claim(m: Model, S: Side, T: Side, cells: Rect[], k: number, signs: Pinned[]) {
  const hit = (r: Rect) => cells.some((c) => meets(c, r));
  const theirs = (r: Rect) => moved(r, k);
  const cover = (r: Rect) => cells.reduce((t, c) => t + Math.max(0, meet(c.s0, c.s1, r.s0, r.s1)) * Math.max(0, meet(c.y0, c.y1, r.y0, r.y1)), 0);
  const area = cells.reduce((t, c) => t + (c.s1 - c.s0) * (c.y1 - c.y0), 0) || 1;
  const F = S.w.fit, G = T.w.fit;
  let hard = 0, soft = 0;

  for (const { o, r } of doorsOn(m, S)) {
    if (!hit(r)) continue;
    if (!S.w.arc && cells.every((c) => !meets(c, r) || aside(m, S, o, c) !== undefined)) continue;
    if (!canHost(m, T, o, theirs(r))) hard += 4;
    else soft += 1;
  }
  for (const c of freeCols(m, S)) if (hit(colRect(c))) { if (c.out < 0) hard += 5; else soft += 1; }
  if (S.w.arc && !T.w.arc) soft += 4;
  if (BELFRY.test(S.q.kind) && !BELFRY.test(T.q.kind)) soft += 6;
  for (const g of signs) if (g.w === S.w && hit({ s0: g.s - 0.5, s1: g.s + 0.5, y0: g.y - 0.3, y1: g.y + 0.3 })) hard += 2;

  if (F) {
    let own = 0;
    for (const p of F.panels) {
      const r = { ...p, y1: lower(p) };
      if (!hit(r)) continue;
      if ((p.entered && p.depth < -0.01) || (p.loft && p.win)) hard += 3;
      if (deep(p) && !holds(T, { ...theirs(r), y0: Math.max(r.y0, T.q.y0) }, 0.3)) soft += 6;
      if (!G?.panels.some((o) => o.index === p.index && meets(o, theirs(r)))) {
        const share = Math.min(1, cover(r) / Math.max(1e-6, (p.s1 - p.s0) * (r.y1 - Math.max(r.y0, S.q.y0))));
        own += (p.win ? 6 : deep(p) ? 4 : 2) * (0.4 + 0.6 * share) + Math.min(1, cover(r) / area) * 2;
      }
      if (p.loft) soft += 3;
    }
    soft += Math.min(14, own);
    for (const b of F.balconies) if (hit(deckRect(b))) { if (b.access) hard += 5; else if (!holds(T, theirs(deckRect(b)))) hard += 1; else soft += 2; }
    for (const b of F.bows) if (hit(b)) { if (!holds(T, theirs(b))) hard += 3; else soft += 4; }
    for (const s of F.shades) if (hit(shadeRect(s))) { if (s.curved && !holds(T, theirs(shadeRect(s)))) hard += 1; else if (!G?.shades.some((o) => meets(shadeRect(o), theirs(shadeRect(s))))) soft += 1; }
    soft += Math.min(3, F.bands.filter((b) => hit(b) && !G?.bands.some((o) => meets(o, theirs(b)))).length * 1.5);
    for (const [a, b] of F.crossings) if (hit({ s0: a, s1: b, y0: S.q.y1 - 1, y1: S.q.y1 })) hard += 2;
    for (const c of F.crests) if (c.kind !== 'railing' && hit({ s0: c.s0, s1: c.s1, y0: S.q.y1 - 1, y1: c.y + 1 })) soft += 8;
    for (const c of F.dormers) if (hit({ s0: c.s0, s1: c.s1, y0: c.y - 1.5, y1: c.head + 1 })) soft += 2;
  }

  if (S.w.bays) {
    const run = S.w.runs.find((r) => forced(S.w, r) || (S.w.style.ground && forced(S.w, r, S.w.style.ground)) || (S.w.style.top && forced(S.w, r, S.w.style.top)));
    if (run) {
      const lost = union(cells.map((c): Span => [Math.max(c.s0, run.s0), Math.min(c.s1, run.s1)]).filter(([a, b]) => b > a)).reduce((t, [a, b]) => t + b - a, 0), L = run.s1 - run.s0;
      if (lost > L * 0.2) soft += lost > L * 0.6 ? 9 : 5;
    }
  }

  const src = facadeSrc(m, S), other = facadeSrc(m, T);
  if (S.w.side !== undefined && T.w.side === undefined) soft += 4;
  if (src?.sides && S.w.side !== undefined && !other?.sides) soft += 2;
  const mine = hasWindows(src) || !!src?.ground || !!src?.top, also = hasWindows(other) || !!other?.ground || !!other?.top;
  if (mine && !also) soft += 3;
  const main = cells.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a)), t = theirs(main);
  const mat = src?.material;
  if (mat && mat !== T.q.facade.material && S.w.style.wall.s !== T.w.style.wall.s && S.q.area < T.q.area && S.q.grounded && T.q.grounded && Math.abs(S.q.y1 - T.q.y1) < 1 && main.s1 - main.s0 > S.w.e.len * 0.8) soft += 14;
  if (gableOver(S, main.s0, main.s1) && !gableOver(T, t.s0, t.s1)) soft += 2;
  return { hard, soft };
}

function choose(m: Model, A: Side, B: Side, cells: Cell[], signs: Pinned[]) {
  const main = cells.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a)), mid = (main.s0 + main.s1) / 2, k = shift(A.w.e, B.w.e, mid);
  const da = depthBehind(A, main.s0, main.s1), db = depthBehind(B, main.s0 + k, main.s1 + k);
  if (da <= 0.2 && db >= 1) return -1;
  if (db <= 0.2 && da >= 1) return 1;
  const a = claim(m, A, B, cells, k, signs), b = claim(m, B, A, cells.map((c) => moved(c, k)), -k, signs);
  if (a.hard !== b.hard) return a.hard - b.hard;
  if (plainStack(m, A) !== plainStack(m, B)) return plainStack(m, A) ? -1 : 1;
  let s = a.soft - b.soft;
  const dy = A.q.y1 - B.q.y1;
  if (Math.abs(dy) > 0.05) s += Math.sign(dy) * (8 + Math.min(8, Math.abs(dy) * 2));
  else if (Math.abs(A.top - B.top) > 0.05) s += Math.sign(A.top - B.top) * 6;
  const down = foot(A, main.ra) - foot(B, main.rb);
  if (Math.abs(down) > 0.3) s -= Math.sign(down) * 12;
  const o = stand(A.w.e, B.w.e, mid);
  if (Math.abs(o) >= PROUD && (o > 0 ? db < 2 && da >= 2 : da < 2 && db >= 2) && !alike(A.w.style, B.w.style)) s -= Math.sign(o) * 40;
  s += 0.05 * ((main.ra.s1 - main.ra.s0) - (main.rb.s1 - main.rb.s0));
  return s || B.mi - A.mi;
}


export function shareWalls(m: Model) {
  const pairs = pairsOf(m);
  if (!pairs.length) return;
  const state = cache.get(m)!, given = state.given, signs = pinnedSigns(m);
  const size = (p: Pair) => cellsOf(p.A, p.B).reduce((t, c) => t + (c.s1 - c.s0) * (c.y1 - c.y0), 0);
  const counted = new Map<Side, Run>();
  for (const p of pairs) for (const S of [p.A, p.B]) if (S.w.bays) {
    const r = S.w.runs.find((r) => forced(S.w, r) || (S.w.style.ground && forced(S.w, r, S.w.style.ground)) || (S.w.style.top && forced(S.w, r, S.w.style.top)));
    if (r) counted.set(S, { ...r });
  }
  for (const { p } of pairs.map((p) => ({ p, n: size(p) })).sort((a, b) => b.n - a.n)) {
    const cells = cellsOf(p.A, p.B);
    if (!cells.length) continue;
    const flip = choose(m, p.A, p.B, cells, signs) < 0;
    const [to, from] = flip ? [p.B, p.A] : [p.A, p.B];
    for (const c of cells) {
      const r = moved({ s0: c.s0, s1: c.s1, y0: c.y0, y1: c.y1 }, flip ? 0 : shift(p.A.w.e, p.B.w.e, (c.s0 + c.s1) / 2));
      for (const g of aroundOpenings(from, to, r)) give(m, g, given);
    }
  }
  carryBays(counted, given);
  const touched = new Set(given.map((g) => g.from));
  for (const g of given) seam(m, g, given);
  for (const g of given) trimEaves(g);
  for (const S of touched) {
    const list = given.filter((g) => g.from === S), F = fitOf(S.w);
    for (const g of list) F.cuts.push({ s0: g.s0, s1: g.s1, y0: g.low ? -1e4 : g.y0, y1: g.high ? 1e4 : g.y1 });
    yields.set(S.w.e, list.map((g) => ({ s0: g.s0, s1: g.s1, y0: g.low ? -1e4 : g.y0, y1: g.high ? 1e4 : g.y1, high: g.high })));
    if (S.w.arc) carryCuts(S.w.arc);
  }
  for (const g of given) if (g.to.w.arc) carryCuts(g.to.w.arc);
}

function aroundOpenings(from: Side, to: Side, r: Rect): Given[] {
  const k = shift(from.w.e, to.w.e, (r.s0 + r.s1) / 2);
  const open = (to.w.fit?.portals ?? []).map((p) => ({ s0: p.s0 - k, s1: p.s1 - k, y0: r.y0, y1: p.top }))
    .filter((p) => meets(p, r, 0.05) && !from.w.fit?.portals.some((o) => meet(o.s0, o.s1, p.s0, p.s1) > 0.5 * meet(p.s0, p.s1, r.s0, r.s1) && o.top > p.y1 - 0.5) && depthBehind(from, Math.max(p.s0, r.s0), Math.min(p.s1, r.s1)) > 0.2);
  let left: Rect[] = [r];
  const out: Given[] = [];
  for (const p of open) left = left.flatMap((x) => less(x, p));
  for (const x of left) if (x.s1 - x.s0 > 0.05 && x.y1 - x.y0 > 0.05) out.push({ ...x, from, to, low: false, high: false });
  return out;
}

function lift(runs: Run[], s0: number, s1: number, y: number): Run[] {
  const out: Run[] = [];
  const put = (r: Run) => {
    const l = out[out.length - 1];
    if (l && l.hide === r.hide && l.own === r.own && r.hide !== -Infinity && mine.has(l) === mine.has(r)) l.s1 = r.s1; else out.push(r);
  };
  for (const r of runs) {
    let a = Math.max(r.s0, s0), b = Math.min(r.s1, s1);
    if (b - a < EPS || r.hide >= y - EPS) { put(r); continue; }
    if (a - r.s0 < 0.03) a = r.s0;
    if (r.s1 - b < 0.03) b = r.s1;
    const part = (p: number, q: number) => { const o = { ...r, s0: p, s1: q }; if (mine.has(r)) mine.add(o); put(o); };
    if (a > r.s0) part(r.s0, a);
    const up = { ...r, s0: a, s1: b, hide: y, own: true, clear: 0 };
    mine.add(up);
    put(up);
    if (b < r.s1) part(b, r.s1);
  }
  return out;
}

function onArcRuns(w: Wall, s0: number, s1: number, y: number) {
  const A = w.arc as Arc, off = A.s[A.facets.indexOf(w)];
  A.wall.runs = lift(A.wall.runs, off + s0, off + s1, y);
}

function give(m: Model, g: Given, given: Given[]) {
  const S = g.from, mid = (g.s0 + g.s1) / 2, run = S.w.runs.find((r) => mid >= r.s0 && mid <= r.s1) ?? S.w.runs[0];
  if (Math.abs(g.s0 - run.s0) < 0.03) g.s0 = run.s0;
  if (Math.abs(run.s1 - g.s1) < 0.03) g.s1 = run.s1;
  g.s0 = Math.max(0, g.s0); g.s1 = Math.min(S.w.e.len, g.s1);
  g.low = g.y0 <= foot(S, run) + 0.05;
  g.high = g.y1 >= S.top - 0.05;
  carry(m, g);
  if (g.low) {
    const y = g.high ? Math.max(g.y1, S.q.y1) : g.y1;
    S.w.runs = lift(S.w.runs, g.s0, g.s1, y);
    if (S.w.arc) onArcRuns(S.w, g.s0, g.s1, y);
  } else S.holes.push({ s0: g.s0, s1: g.s1, y0: g.y0, y1: g.high ? 1e4 : g.y1 });
  given.push(g);
}

const mine = new WeakSet<Run>();
const yields = new WeakMap<Edge, (Rect & { high: boolean })[]>();


function split(r: Rect, g: Given): { inside?: Rect; rest: Rect[] } {
  const c: Rect = { s0: g.s0, s1: g.s1, y0: g.low ? -Infinity : g.y0, y1: g.high ? Infinity : g.y1 };
  if (!meets(r, c, 0.02)) return { rest: [r] };
  const a = r.s0 > c.s0 - 0.05 ? r.s0 : c.s0, b = r.s1 < c.s1 + 0.05 ? r.s1 : c.s1;
  const lo = r.y0 > c.y0 - 0.05 ? r.y0 : c.y0, hi = r.y1 < c.y1 + 0.05 ? r.y1 : c.y1;
  const rest: Rect[] = [];
  if (a > r.s0) rest.push({ ...r, s1: a });
  if (b < r.s1) rest.push({ ...r, s0: b });
  if (lo > r.y0) rest.push({ s0: a, s1: b, y0: r.y0, y1: lo });
  if (hi < r.y1) rest.push({ s0: a, s1: b, y0: hi, y1: r.y1 });
  return { inside: { s0: a, s1: b, y0: lo, y1: hi }, rest: rest.filter((x) => x.s1 - x.s0 > 0.08 && x.y1 - x.y0 > 0.05) };
}

function carry(m: Model, g: Given) {
  const S = g.from, T = g.to, k = shift(S.w.e, T.w.e, (g.s0 + g.s1) / 2);
  const there = (r: Rect): Rect => ({ s0: Math.max(0, r.s0 + k), s1: Math.min(T.w.e.len, r.s1 + k), y0: r.y0, y1: r.y1 });
  const reach: Rect = { s0: g.s0, s1: g.s1, y0: g.low ? -1e5 : g.y0, y1: g.high ? S.top : g.y1 };

  if (g.low && !S.w.arc && !T.w.arc) for (const o of m.doors ?? []) {
    if (o.wall !== S.w) continue;
    const r = doorRect(o);
    if (meet(r.s0, r.s1, g.s0, g.s1) < Math.min(0.3, (g.s1 - g.s0) / 2) && !(o.s >= g.s0 && o.s <= g.s1)) continue;
    const to = aside(m, S, o, g);
    if (to !== undefined) { if (to !== o.s) slide(o, to - o.s); continue; }
    moveDoor(o, T, k);
  }
  for (const c of freeCols(m, S)) {
    const r = colRect(c);
    if (c.path || c.under || c.out < 0 || T.w.arc || !T.q.grounded || !meets(r, reach) || meet(r.s0, r.s1, g.s0, g.s1) < (r.s1 - r.s0) / 2 || !holds(T, there(r), 0.4)) continue;
    moveCols(c, T, k);
  }

  const F = S.w.fit;
  if (!F) return;
  const used = new Set<Cut>(), taken: { at: number; cut: Cut }[] = [], back = new Map<Cut, Cut[]>();
  const take = (test: (c: Cut) => boolean) => { const c = F.cuts.find((c) => !used.has(c) && test(c)); if (c) used.add(c); return c; };
  const send = (c: Cut, r: Rect) => taken.push({ at: F.cuts.indexOf(c), cut: { ...c, ...there(r) } });
  const same = (c: Cut, o: { s0: number; s1: number }) => Math.abs(c.s0 - o.s0) < EPS && Math.abs(c.s1 - o.s1) < EPS;

  const panels: Panel[] = [];
  for (const p of F.panels) {
    const top = lower(p), r: Rect = { s0: p.s0, s1: p.s1, y0: p.y0, y1: top };
    const { inside, rest } = top - p.y0 > 0.01 ? split(r, g) : { inside: undefined, rest: [r] };
    if (!inside || (inside.s1 - inside.s0 < 0.1 && !rest.length) || (p.entered && p.depth < -0.01)) { panels.push(p); continue; }
    const cut = take((c) => same(c, p) && c.y1 === top && !!c.coat === (!deep(p) && !p.win));
    const dst = there(inside);
    dst.y0 = Math.max(T.q.y0, inside.y0 <= S.q.y0 + 0.01 ? g.y0 : inside.y0);
    dst.y1 = Math.min(T.top, inside.y1);
    const twin = T.w.fit?.panels.some((o) => o.index === p.index && meet(o.s0, o.s1, dst.s0, dst.s1) > (dst.s1 - dst.s0) * 0.5 && meet(o.y0, lower(o), dst.y0, dst.y1) > 0.05);
    if (!twin && dst.s1 - dst.s0 >= 0.1 && dst.y1 - dst.y0 >= 0.05) {
      const o = piece(p, { ...dst, s0: dst.s0 - k, s1: dst.s1 - k }, k);
      const ground = T.q.grounded && o.y0 <= T.q.y0 + 0.01;
      fitOf(T.w).panels.push(o);
      if (cut) taken.push({ at: F.cuts.indexOf(cut), cut: cutFor(o, ground, cut, o.y1) });
    }
    const kept: Cut[] = [];
    for (const x of rest) {
      const keep = piece(p, x, 0);
      if (cut) kept.push(cutFor(keep, S.q.grounded && keep.y0 <= S.q.y0 + 0.01, cut, x.y1));
      if (p.loft && x.y1 >= top - EPS) { keep.y1 = p.y1; keep.loft = p.loft; }
      panels.push(keep);
    }
    if (p.loft && inside.y1 >= top - EPS) panels.push({ ...p, s0: inside.s0, s1: inside.s1, y0: top });
    if (cut) back.set(cut, kept);
  }
  F.panels = panels;

  const bands: Band[] = [];
  for (const b of F.bands) {
    const mid = (b.y0 + b.y1) / 2, { inside } = split({ ...b, y0: mid - 0.05, y1: mid + 0.05 }, g);
    if (!inside) { bands.push(b); continue; }
    const cut = b.depth <= 0.005 ? take((c) => !!c.coat && same(c, b) && c.y1 === b.y1) : undefined;
    const kept = outside(b.s0, b.s1, [[inside.s0, inside.s1]]).filter(([x, y]) => y - x > 0.1);
    bands.push(...kept.map(([s0, s1]) => ({ ...b, s0, s1 })));
    if (cut) back.set(cut, kept.map(([s0, s1]) => ({ ...cut, s0, s1 })));
    const dst = there({ ...b, s0: inside.s0, s1: inside.s1 });
    dst.y1 = Math.min(dst.y1, T.top);
    if (dst.y1 - dst.y0 < 0.02 || dst.y0 < T.q.y0 - (T.q.grounded ? 2 : 0.05)) continue;
    const G = fitOf(T.w), busy = union(G.bands.filter((o) => meet(o.y0, o.y1, dst.y0, dst.y1) > -0.1).map((o): Span => [o.s0, o.s1]));
    for (const [s0, s1] of outside(dst.s0, dst.s1, busy)) if (s1 - s0 > 0.2) {
      G.bands.push({ ...b, s0, s1, y1: dst.y1 });
      if (cut) taken.push({ at: F.cuts.indexOf(cut), cut: { ...cut, s0, s1, y1: dst.y1 } });
    }
  }
  F.bands = bands;

  F.bows = F.bows.filter((b) => {
    if (!meets(b, reach) || meet(b.s0, b.s1, g.s0, g.s1) < (b.s1 - b.s0) / 2) return true;
    const cut = take((c) => !!c.coat && same(c, b) && c.y1 === b.y1);
    fitOf(T.w).bows.push({ ...moved(b, k), outline: b.outline.map(([s, o]): XZ => [s + k, o]) });
    if (cut) { back.set(cut, []); send(cut, b); }
    return false;
  });
  F.balconies = F.balconies.filter((b) => {
    const r = deckRect(b);
    if (b.access || !meets(r, reach) || meet(b.s0, b.s1, g.s0, g.s1) < (b.s1 - b.s0) / 2) return true;
    const o = moved(b, k), G = fitOf(T.w), cut = b.kind === 'loggia' ? take((c) => !c.coat && same(c, b) && Math.abs(c.y0 - b.y) < EPS) : undefined;
    if (cut) back.set(cut, []);
    if (b.kind !== 'loggia' && G.balconies.some((x) => x.kind === b.kind && meet(x.s0, x.s1, o.s0, o.s1) > (b.s1 - b.s0) * 0.3 && meet(x.y, x.y + x.h, b.y, b.y + b.h) > b.h * 0.4)) return false;
    G.balconies.push(o);
    if (cut) taken.push({ at: F.cuts.indexOf(cut), cut: moved(cut, k) });
    return false;
  });
  F.shades = F.shades.flatMap((s) => {
    const r = shadeRect(s);
    if (!meets(r, reach, 0.05)) return [s];
    const G = fitOf(T.w), fits = s.s0 >= g.s0 - 0.1 && s.s1 <= g.s1 + 0.1;
    if (s.curved && !fits && meet(s.s0, s.s1, g.s0, g.s1) < (s.s1 - s.s0) / 2) return [s];
    const [a, b] = fits || s.curved ? [s.s0, s.s1] : [Math.max(s.s0, g.s0), Math.min(s.s1, g.s1)];
    const part = (x: number, y: number, d: number): Shade => ({ ...s, s0: x + d, s1: y + d, posts: s.posts.filter((p) => p >= x - EPS && p <= y + EPS).map((p) => p + d) });
    const busy = union(G.shades.filter((o) => Math.abs(o.y - s.y) < 0.8).map((o): Span => [o.s0 - k, o.s1 - k]));
    for (const [x, y] of outside(a, b, busy)) if (y - x > Math.min(0.6, (b - a) * 0.9)) G.shades.push(part(x, y, k));
    return fits || s.curved ? [] : outside(s.s0, s.s1, [[a, b]]).filter(([x, y]) => y - x > 0.3).map(([x, y]) => part(x, y, 0));
  });

  for (const o of m.doors ?? []) {
    if (o.wall !== T.w || !carried.has(o)) continue;
    for (const c of F.cuts) if (!used.has(c) && c.coat && c.blank && c.s0 < o.s - k && c.s1 > o.s - k && c.s1 - c.s0 < o.w + 0.4 && c.y0 < o.ground + o.rise + o.h && c.y1 > o.ground + o.rise + o.h - 0.01) {
      used.add(c); back.set(c, []); send(c, c);
    }
  }
  if (back.size) F.cuts = F.cuts.flatMap((c) => back.get(c) ?? [c]);
  if (taken.length) {
    const G = fitOf(T.w);
    G.cuts.push(...taken.sort((a, b) => a.at - b.at).map((t) => t.cut));
    for (const p of G.portals) G.cuts.push({ s0: p.s0, s1: p.s1, y0: -1e4, y1: p.top });
  }
}

function cutFor(o: Panel, ground: boolean, was: Cut, y1: number): Cut {
  if (!deep(o) && !o.win) {
    if (ground) o.y0 = -1e4;
    return { s0: o.s0, s1: o.s1, y0: o.y0, y1, coat: was.coat ?? o.wall, blank: was.coat ? was.blank : true };
  }
  return { s0: o.s0, s1: o.s1, y0: ground && o.depth < -0.01 ? -1e4 : o.y0, y1 };
}

function piece(p: Panel, r: Rect, k: number): Panel {
  const o: Panel = { ...p, s0: r.s0 + k, s1: r.s1 + k, y0: r.y0, y1: r.y1, a: p.a + k };
  delete o.loft;
  if (p.holes) o.holes = p.holes.map((h) => moved(h, k));
  if (!p.win || !p.n) return o;
  const run = ((p.win.mode === MODE.ribbon || p.win.mode === MODE.curtain) && p.win.lift !== -2) || p.pattern === 'storefront';
  if (r.s1 - r.s0 < p.s1 - p.s0 - 0.01) {
    const L = r.s1 - r.s0, pad = run ? 0 : Math.max(0, (p.bw - p.win.w) / 2);
    const i0 = Math.max(0, Math.ceil((r.s0 - p.a - pad) / p.bw - 1e-3)), i1 = Math.min(p.n, Math.floor((r.s1 - p.a + pad) / p.bw + 1e-3));
    o.n = Math.max(0, i1 - i0);
    if (o.n) {
      const a = Math.max(r.s0, p.a + i0 * p.bw), b = Math.min(r.s1, p.a + i1 * p.bw);
      o.a = a + k; o.bw = (b - a) / o.n;
    } else if (run && L > 0.5) { o.n = Math.max(1, Math.round(L / p.bw)); o.bw = L / o.n; o.a = o.s0; }
  }
  const fh = p.win.floorH, j0 = Math.max(0, Math.ceil((r.y0 - p.base) / fh - 0.02));
  const j1 = r.y1 >= lower(p) - 0.01 ? p.rows : Math.min(p.rows, Math.floor((r.y1 - p.base) / fh + 0.02));
  o.base = p.base + j0 * fh; o.rows = Math.max(0, j1 - j0);
  if (!o.n || !o.rows) { delete o.win; o.id = 0; o.n = o.rows = 0; o.blank = true; o.pattern = 'none'; }
  return o;
}

const carried = new WeakSet<Door>();

function slide(o: Door, d: number) {
  o.s += d;
  if (o.room) o.room = [o.room[0] + d, o.room[1] + d];
  if (o.shade) o.shade = { ...o.shade, s0: o.shade.s0 + d, s1: o.shade.s1 + d, posts: o.shade.posts.map((p) => p + d) };
  if (o.cols) { o.cols.at = o.cols.at.map((s) => s + d); if (o.cols.arc) o.cols.arc = { ...o.cols.arc, o: [o.cols.arc.o[0] + d, o.cols.arc.o[1] + d, o.cols.arc.o[2]] }; }
}

function moveCols(c: Colonnade, T: Side, k: number) {
  c.at = c.at.map((s) => s + k);
  if (c.arc) c.arc = { ...c.arc, o: [c.arc.o[0] + k, c.arc.o[1] + k, c.arc.o[2]] };
  c.wall = T.w; c.mass = T.mi;
}

function moveDoor(o: Door, T: Side, k: number) {
  const L = T.w.e.len, edge = Math.min(o.w / 2 + 0.1, L / 2), want = o.s + k, s = Math.min(L - edge, Math.max(edge, want));
  slide(o, s - o.s);
  o.wall = T.w; o.mass = T.mi;
  if (o.cols) { o.cols.wall = T.w; o.cols.mass = T.mi; }
  carried.add(o);
}

function carryBays(counted: Map<Side, Run>, given: Given[]) {
  for (const [S, run] of counted) {
    const left = Math.max(0, ...S.w.runs.filter((r) => r.hide === -Infinity || (run.hide !== -Infinity && r.hide === run.hide)).map((r) => r.s1 - r.s0));
    if (left > (run.s1 - run.s0) * 0.4) continue;
    const g = given.filter((g) => g.from === S && g.low && meet(g.s0, g.s1, run.s0, run.s1) > (run.s1 - run.s0) * 0.5).sort((a, b) => b.s1 - b.s0 - (a.s1 - a.s0))[0];
    if (!g || g.to.w.bays || g.to.w.arc) continue;
    const T = g.to, mid = (g.s0 + g.s1) / 2 + shift(S.w.e, T.w.e, (g.s0 + g.s1) / 2), st = T.w.style, was = S.w.style;
    const host = T.w.runs.filter((r) => r.hide === -Infinity).sort((a, b) => b.s1 - b.s0 - (a.s1 - a.s0))[0];
    if (!host || mid < host.s0 || mid > host.s1 || Math.abs(host.s1 - host.s0 - (run.s1 - run.s0)) > (run.s1 - run.s0) * 0.35) continue;
    const n = S.w.bays!;
    if (n > 0 ? !(st.floors > 0 && st.win.mode) || (host.s1 - host.s0) / n < st.win.w : !((was.ground?.bays && st.ground?.bays === was.ground.bays) || (was.top?.bays && st.top?.bays === was.top.bays))) continue;
    T.w.bays = n;
    S.w.bays = undefined;
  }
}


interface Seam { pts: P3[]; n: P3; surf: Surf }
const seams = new WeakMap<Wall, Seam[]>();

function reachBehind(m: Model, S: Side, s: number, d: number) {
  const reach = Math.min(Math.abs(d), d > 0 ? S.w.e.len - s : s), a = Math.min(s, s + Math.sign(d) * reach), b = a + reach, F = S.w.fit;
  const near = (o: { s0: number; s1: number }) => meet(o.s0, o.s1, a, b) > 0.05;
  if (reach <= 0.1 || S.d.hollows || S.w.arc || m.b.basements || S.w.taken.some(([p, q]) => meet(p, q, a, b) > 0)) return 0;
  if (F && (F.portals.some(near) || F.panels.some((p) => p.depth < -0.01 && near(p)) || F.balconies.some((o) => o.kind === 'loggia' && near(o)) || F.cuts.some((c) => !c.coat && near(c) && !F.panels.some((p) => p.s0 === c.s0 && p.s1 === c.s1)))) return 0;
  if (S.w.runs.some((r) => near(r) && r.hide > S.q.y0)) return 0;
  if (m.doors!.some((o) => o.wall === S.w && meet(o.s - Math.max(o.w, o.span) / 2 - 0.5, o.s + Math.max(o.w, o.span) / 2 + 0.5, a, b) > 0)) return 0;
  return depthBehind(S, a, b) >= 0.6 ? reach : 0;
}

function seam(m: Model, g: Given, all: Given[]) {
  const S = g.from, e = S.w.e, f = g.to.w.e, O = (s: number) => stand(e, f, s);
  if (S.w.arc) return;
  const list = seams.get(S.w) ?? [];
  seams.set(S.w, list);
  const bottom = g.low && S.q.grounded && g.y0 <= S.q.y0 + 0.05 ? Math.min(S.q.y0, S.q.foot) - 1 : g.y0;
  const st = (O((g.s0 + g.s1) / 2) > 0 ? g.to : S).w.style, surf = st.ground?.wall ?? st.wall;
  const step = (pts: P3[], n: P3) => list.push({ pts, n, surf }, { pts, n: [-n[0], -n[1], -n[2]], surf });
  const back = (s0: number, lo: number, s1: number, hi: number) => {
    const o = (s: number) => Math.min(O(s), 0) - 0.02;
    list.push({ pts: [at(e, s0, lo, o(s0)), at(e, s1, lo, o(s1)), at(e, s1, hi, o(s1)), at(e, s0, hi, o(s0))], n: [e.nx, 0, e.nz], surf });
  };
  const yTop = Math.min(g.y1, S.top, g.to.top);
  for (const [s, dir] of [[g.s0, 1], [g.s1, -1]] as Span[]) {
    const beside = s - dir * 0.05, y = (Math.max(g.y0, S.q.y0) + yTop) / 2;
    if (beside < 0 || beside > e.len) continue;
    const r = S.w.runs.find((r) => beside >= r.s0 && beside <= r.s1);
    if (!r || r.hide >= yTop - 0.05 || all.some((x) => x !== g && x.from === S && beside > x.s0 && beside < x.s1 && y > x.y0 && y < x.y1)) continue;
    const lo = Math.max(bottom, r.hide > S.q.y0 ? r.hide : bottom), o = O(s);
    if (lo >= yTop) continue;
    if (Math.abs(o) > 0.002) step([at(e, s, lo), at(e, s, lo, o), at(e, s, yTop, o), at(e, s, yTop)], [e.tx, 0, e.tz]);
    const a0 = Math.max(0.08, reachBehind(m, S, s, -dir * 0.8)), a1 = Math.max(0.08, reachBehind(m, g.to, s + shift(e, f, s), dir * 0.8));
    back(Math.max(0, s - (dir > 0 ? a0 : a1)), lo, Math.min(e.len, s + (dir > 0 ? a1 : a0)), yTop);
  }
  const flat = (y: number): P3[] => [at(e, g.s0, y), at(e, g.s1, y), at(e, g.s1, y, O(g.s1)), at(e, g.s0, y, O(g.s0))];
  for (const y of [...(g.high ? [] : [g.y1]), ...(g.low ? [] : [g.y0])]) {
    if (Math.max(Math.abs(O(g.s0)), Math.abs(O(g.s1))) > 0.002) step(flat(y), [0, 1, 0]);
    back(g.s0, y - 0.06, g.s1, y + 0.06);
  }
}

type Eave = RoofPlan['eaves'][number];
function eaveOn(S: Side, v: Eave): Span | undefined {
  const e = S.w.e, [A, B, C] = v.q, a = along(e, A[0], A[2]), b = along(e, B[0], B[2]);
  return Math.abs(b - a) >= 0.1 && Math.abs(ahead(e, A[0], A[2])) < 0.5 && Math.abs(ahead(e, B[0], B[2])) < 0.5 && ahead(e, C[0], C[2]) > 0.01 ? [a, b] : undefined;
}
const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
const eaveY = (v: Eave, [a, b]: Span, s: number) => v.q[0][1] + ((v.q[1][1] - v.q[0][1]) * (s - a)) / (b - a);

const joined = new WeakMap<Edge, Span[]>();
export const midGutter = (e: Edge, s: number) => !!joined.get(e)?.some(([a, b]) => s > a && s < b);

function trimEaves(g: Given) {
  const k = shift(g.from.w.e, g.to.w.e, (g.s0 + g.s1) / 2);
  cutEaves(g.to, g.from, g.s0 + k, g.s1 + k, -k, false);
  cutEaves(g.from, g.to, g.s0, g.s1, k, true);
}

function cutEaves(S: Side, T: Side, s0: number, s1: number, k: number, second: boolean) {
  const R = S.d.roof;
  if (!R.eaves.length || SHUT.test(T.q.kind)) return;
  const mid = (s0 + s1) / 2 + k, run = T.w.runs.find((r) => mid >= r.s0 && mid <= r.s1);
  if (!run) return;
  R.eaves = R.eaves.flatMap((v) => {
    const on = eaveOn(S, v);
    if (!on) return [v];
    const lo = Math.min(...on), hi = Math.max(...on), x0 = s0 < 0.05 ? lo : Math.max(lo, s0), x1 = s1 > S.w.e.len - 0.05 ? hi : Math.min(hi, s1);
    if (x1 - x0 < 0.1) return [v];
    const probes = [0.2, 0.5, 0.8].map((f): Span => { const s = x0 + (x1 - x0) * f; return [eaveY(v, on, s), Math.min(T.w.e.len - 0.1, Math.max(0.1, s + k))]; });
    const across = probes.every(([y, t]) => foot(T, run) < y && Math.max(T.q.y1, gableAt(T, t)) > y + 0.4);
    const twin = second && T.d.roof.eaves.some((o) => {
      const there = o.rake === v.rake ? eaveOn(T, o) : undefined;
      return !!there && meet(Math.min(...there), Math.max(...there), x0 + k, x1 + k) > (x1 - x0) * 0.7 && probes.every(([y, t]) => Math.abs(eaveY(o, there, t) - y) < 0.4);
    });
    if (!across && !twin) return [v];
    if (!across) joined.set(S.w.e, [...(joined.get(S.w.e) ?? []), [x0 - 5, x1 + 5]]);
    const [A, B, C, D] = v.q;
    return outside(lo, hi, [[x0, x1]]).filter(([x, y]) => y - x > 0.15).map(([x, y]): Eave => {
      const [t0, t1] = [(x - on[0]) / (on[1] - on[0]), (y - on[0]) / (on[1] - on[0])].sort((p, q) => p - q);
      return { ...v, q: [mix(A, B, t0), mix(A, B, t1), mix(D, C, t1), mix(D, C, t0)] };
    });
  });
}


export function closeJoints(m: MeshBuf, w: Wall, gr: number) {
  const list = seams.get(w);
  if (list) for (const s of list) m.paint(s.surf, 0, gr).faceTo(s.pts, s.n[0], s.n[1], s.n[2]);
}

export function sparesMoulding(w: Wall, y: number): boolean | undefined {
  if (!yields.has(w.e)) return undefined;
  let h = 0;
  const shut: Span[] = [];
  for (const r of w.runs) if (r.hide > y) { shut.push([r.s0, r.s1]); if (!mine.has(r)) h += r.s1 - r.s0; }
  return h > w.e.len * 0.5 || outside(0, w.e.len, union(shut)).every(([a, b]) => b - a < 0.1);
}

export function topGaps(ring: Wall[], i: number, depth: number, more: Span[] = []): Span[] {
  const w = ring[i], l = yields.get(w.e);
  if (!l) return more;
  const n = ring.length, L = w.e.len, mitre = (o: Edge) => (depth * (o.nx * w.e.tx + o.nz * w.e.tz)) / Math.max(0.35, 1 + o.nx * w.e.nx + o.nz * w.e.nz);
  const a = mitre(ring[(i + n - 1) % n].e), b = L + mitre(ring[(i + 1) % n].e), f = (x: number) => Math.min(1, Math.max(0, (x / L + (x - a) / (b - a)) / 2));
  return [...more, ...l.filter((g) => g.high).map((g): Span => [g.s0 <= 0.01 ? 0 : f(g.s0), g.s1 >= L - 0.01 ? 1 : f(g.s1)])];
}

export const keptRuns = (w: Wall) => (yields.has(w.e) ? w.runs.filter((r) => !mine.has(r)) : w.runs);
export const gaveWay = (r: Run) => mine.has(r);

export function lessGiven(w: Wall, spans: Span[]): Span[] {
  const gone = (yields.get(w.e) ?? []).filter((g) => g.high).map((g): Span => [g.s0 / w.e.len, g.s1 / w.e.len]);
  return gone.length ? spans.flatMap(([a, b]) => outside(a, b, union(gone, 0))) : spans;
}
