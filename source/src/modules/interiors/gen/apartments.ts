import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { litBeds, litFaces, litRuns, relays, settleLight } from '../climb/beside-light.ts';
import { screenBaths } from '../fix/flats-privacy.ts';
import { holed, isUnit, reseed, secondChances } from '../fix/flats-rescue.ts';
import { cleanPoly, inPoly, inRect, inset, overlaps, polyArea, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { BuildingLooks } from '../looks/spec.ts';
import { Partition } from '../partition.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import { carveUnit, Solver, type Carving, type Face, type Outline, type Way } from './apartments-layout.ts';
import { carryLooks, described, divisible, survey, type Survey } from './apartments-looks.ts';
import { programOf, STUDIO, type Program } from './apartments-program.ts';

export interface Part {
  main: PRoom;
  unit: InteriorRoom;
  use: 'shared' | 'bedroom' | 'bathroom';
  n: number;
  of: number;
  prog: Program;
  made: [number, number];
  entry: Door | undefined;
  rects: Rect[];
  inner: Door[];
  seed: number;
}

const parts = new WeakMap<PRoom, Part>();
export const partOf = (r: PRoom) => parts.get(r);
export const adoptPart = (r: PRoom, p: Part) => { parts.set(r, p); };

export interface SplitOpts {
  keep?: XZ[];
  skip?: string[];
  homes?: { home: { id: string; level?: number; roomId?: string; roomIds?: string[] }; reserved: boolean }[];
  finishes?: InteriorLayout['finishes'];
  looks?: BuildingLooks;
  relay?: boolean;
}

const CLEAR = 0.36 + HALF * 0.6;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sideIn = (w: Wall, i: number) => (w.left === i ? 1 : -1);
const square = (n: XZ): XZ | null => (Math.abs(n[0]) > 0.995 ? [Math.sign(n[0]), 0] : Math.abs(n[1]) > 0.995 ? [0, Math.sign(n[1])] : null);

function squared(p: Polygon): Polygon | null {
  if (p.length !== 1) return null;
  const r = p[0];
  for (let i = 0; i < r.length; i++) {
    const u = r[i], v = r[(i + 1) % r.length];
    if (Math.abs(u[0] - v[0]) > 1e-4 && Math.abs(u[1] - v[1]) > 1e-4) return null;
  }
  return cleanPoly(p, 0.01);
}

export function splitApartments(plan: Plan, o: SplitOpts = {}): number {
  const steps = splitting(plan, o);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

export function* splitting(plan: Plan, o: SplitOpts = {}): Generator<void, number> {
  const cands = plan.rooms.filter((r) => r.kind === 'apartment' && isUnit(r) && r.reached && r.area >= STUDIO);
  if (!cands.length) return 0;
  const lit = litBeds(plan), relay = lit && !!o.relay && relays(plan);
  if (lit) settleLight(plan);
  const mine = o.homes ?? [], lv = plan.floor.level;
  if (mine.some((h) => !h.reserved && (h.home.level === undefined || Math.abs(h.home.level - lv) < 1 || cands.some((r) => h.home.roomIds?.includes(r.src.id))))) return 0;
  const skip = new Set([...(o.skip ?? []), ...mine.flatMap((h) => [...(h.home.roomIds ?? []), ...(h.home.roomId ? [h.home.roomId] : [])])]);
  const units = new Map<string, number>();
  for (const r of plan.rooms) if (r.src.unit) units.set(r.src.unit, (units.get(r.src.unit) ?? 0) + 1);
  const homes = plan.rooms.filter((r) => r.kind === 'reserved' || r.src.home);
  const keep: [number, number, number][] = [];
  for (const p of o.keep ?? []) keep.push([p[0], p[1], 1.6]);
  for (const l of plan.links) keep.push([l.spot[0], l.spot[1], 1.4], [l.at[0], l.at[1], 1.4]);
  for (const e of plan.exits) { keep.push([e.spot[0], e.spot[1], 1.3]); if (e.land) keep.push([e.land[0], e.land[1], 1.6]); }
  for (const k of plan.starts()) if (k >= 0) { const p = plan.pt(k); keep.push([p[0], p[1], 1.2]); }
  const C: Ctx = {
    finishes: o.finishes, looks: o.looks,
    spots: [...plan.exits.flatMap((e) => (e.land ? [e.spot, e.land] : [e.spot])), ...plan.links.map((l) => l.spot), ...(o.keep ?? [])],
    origin: new Map(), ids: new Set(plan.rooms.map((r) => r.src.id)), swap: new Map(), gone: new Set(), added: { walls: [], doors: [], windows: [] }, lit, relay,
  };
  const others = plan.rooms.slice(), memo: Memo = new Map(), g = plan.grid, cr = plan.cellRoom, rc = plan.reach;
  let done = 0;
  for (const r of cands) {
    const s = r.src;
    if (s.home || Array.isArray(s.furniture) || !divisible(r) || r.faces || (s.unit && (units.get(s.unit) ?? 0) > 1) || skip.has(s.id)) continue;
    const near = inset(r.box, -0.5);
    if (homes.some((h) => overlaps(near, h.box))) continue;
    const cross: XZ[] = [], i0 = Math.max(1, g.ci(r.box.x0) - 2), i1 = Math.min(g.w - 2, g.ci(r.box.x1) + 2), far = (m: number) => rc[m] === 1 && cr[m] !== r.i;
    for (let j = Math.max(1, g.cj(r.box.z0) - 2), j1 = Math.min(g.h - 2, g.cj(r.box.z1) + 2); j <= j1; j++) for (let k = j * g.w + i0, e = j * g.w + i1; k <= e; k++) {
      if (!rc[k] || cr[k] !== r.i || !(far(k + 1) || far(k - 1) || far(k + g.w) || far(k - g.w))) continue;
      const p = plan.pt(k);
      if (!cross.some((q) => dist(q, p) < 0.8)) cross.push(p);
    }
    const job = divide(plan, r, others, keep, cross, (o) => solve(o, r, memo), false, C);
    if (job && (commit(plan, r, job, C) || (job.plain && commit(plan, r, { ...job, cut: job.plain }, C)))) done++;
    else if (again(plan, r, others, keep, cross, C, !!job)) done++;
    yield;
  }
  if (done) {
    plan.walls = [...plan.walls.flatMap((w) => C.swap.get(w) ?? [w]), ...C.added.walls];
    plan.doors = [...plan.doors, ...C.added.doors];
    plan.windows = [...plan.windows.filter((d) => !C.gone.has(d)), ...C.added.windows];
  }
  return done;
}

type Solved = { cut: Carving; prog: Program; plain?: Carving } | null;
type Memo = Map<string, (Solved & { x: number; z: number }) | null>;

function solve(o: Outline, r: PRoom, memo: Memo): Solved {
  const b = rectOf(o.poly[0]), x = b.x0, z = b.z0, q = (v: number) => Math.round(v * 100), at = (p: XZ) => `${q(p[0] - x)},${q(p[1] - z)}`, { about, least } = described(r.src);
  const key = [o.poly[0].map(at).join(';'), o.ways.map((w) => `${at(w.at)}/${w.n}/${q(w.w)}/${q(w.depth)}`).join(';'), o.faces.map((w) => `${at(w.at)}/${w.n}/${q(w.w)}${w.glass ? 'g' : ''}`).join(';'),
    o.keep.map((k) => at([k[0], k[1]])).join(';'), at(o.entry), about.name ?? '', about.use ?? '', about.capacity ?? '', least, o.lit ?? 0].join('|');
  const hit = memo.get(key);
  if (hit === null) return null;
  if (hit) return { prog: hit.prog, cut: shift(hit.cut, x - hit.x, z - hit.z), plain: hit.plain && shift(hit.plain, x - hit.x, z - hit.z) };
  const S = Solver.of(o);
  let res: Solved = null;
  if (S) { const prog = programOf(about, r.area, S.usable, least), cut = prog.baths ? carveUnit(S, prog) : null; if (cut) { const hid = screenBaths(cut, o); res = hid === cut ? { prog, cut } : { prog, cut: hid, plain: cut }; } }
  memo.set(key, res && { ...res, x, z });
  return res;
}

function shift(c: Carving, dx: number, dz: number): Carving {
  const p = (v: XZ): XZ => [v[0] + dx, v[1] + dz], rc = (v: Rect): Rect => ({ x0: v.x0 + dx, z0: v.z0 + dz, x1: v.x1 + dx, z1: v.z1 + dz });
  return {
    rooms: c.rooms.map((m) => ({ ...m, rect: rc(m.rect), door: { ...m.door, at: p(m.door.at) } })), rects: c.rects.map(rc),
    seams: c.seams.map((m) => ({ ...m, a: p(m.a), b: p(m.b) })), cutX: c.cutX.map((v) => v + dx), cutZ: c.cutZ.map((v) => v + dz),
    owner: (x, z) => c.owner(x - dx, z - dz),
  };
}

interface Job { plain?: Carving; poly: Polygon; cut: Carving; prog: Program; entry: Door | undefined; walls: Wall[]; seen: Survey | null; loose?: boolean }

function divide(plan: Plan, r: PRoom, all: PRoom[], keep: [number, number, number][], cross: XZ[], solver: (o: Outline) => Solved, loose: boolean, C: Ctx): Job | null {
  const poly = squared(r.poly) ?? (loose ? holed(r.poly) : null);
  if (!poly) return null;
  const core = inset(r.box, 0.2);
  if (all.some((q) => q !== r && overlaps(core, q.box) && tangle(r.poly, q.poly))) return null;
  const walls = [...new Set(r.walls)];
  const ways: Way[] = [], faces: Face[] = [];
  let entry: Door | undefined, rank = Infinity;
  for (const d of r.doors) {
    const n0: XZ = d.a === r.i ? d.n : [-d.n[0], -d.n[1]], n = square(n0);
    if (!n) return null;
    const o = plan.rooms[d.a === r.i ? d.b : d.a], k = d.kind === 'exit' ? 1 : o && isCirculation(o.kind) ? 0 : o?.kind === 'stairs' ? 2 : 3;
    if (k < rank) { rank = k; entry = d; }
    ways.push({ at: d.at, n, w: Math.min(d.w, 6), depth: (d.kind === 'exit' ? 2.2 : 1.5) + d.gap });
  }
  const held = keep.filter(([x, z, m]) => inRect(r.box, x, z, m) && (inPoly(poly, x, z) || inPoly(poly, x + m, z) || inPoly(poly, x - m, z) || inPoly(poly, x, z + m) || inPoly(poly, x, z - m)));
  for (const w of walls) {
    const sg = sideIn(w, r.i), n = square([-w.dz * sg, w.dx * sg]);
    const at = (t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
    for (const c of w.cuts) if (c.y0 < 0.1) {
      const p = at((c.t0 + c.t1) / 2);
      if (r.doors.some((d) => dist(d.at, p) < (c.t1 - c.t0) / 2 + d.gap + 0.2)) continue;
      if (!n) return null;
      ways.push({ at: p, n, w: c.t1 - c.t0, depth: 1.5 });
    }
    if (!C.lit && n && (w.left < 0 || w.right < 0)) faces.push({ at: at(w.len / 2), n, w: w.len, glass: false });
  }
  if (C.lit) faces.push(...litFaces(plan, r, C.relay));
  else for (const d of r.windows) { const n = square(d.n); if (n) faces.push({ at: d.at, n, w: d.w, glass: true }); }
  for (const p of cross) if (!ways.some((w) => dist(w.at, p) < w.w / 2 + 1.2) && !held.some((h) => dist([h[0], h[1]], p) < 1.2)) held.push([p[0], p[1], 1.2]);
  if (held.length > 10) return null;
  const from: XZ | undefined = entry?.at ?? ways[0]?.at ?? (held[0] && [held[0][0], held[0][1]]);
  if (!from) return null;
  const lit = !C.lit ? 0 : C.relay ? 1.5 : Math.max(0.5, Math.min(1.1, ...r.windows.map((d) => d.w - 0.2)));
  const got = solver({ poly, ways, faces, keep: held, entry: from, ...(lit && { lit }) });
  return got && { poly, ...got, entry, walls, seen: survey(plan, r) };
}

function again(plan: Plan, r: PRoom, all: PRoom[], keep: [number, number, number][], cross: XZ[], C: Ctx, tried: boolean) {
  let won = false;
  divide(plan, r, all, keep, cross, (o) => {
    const { about, least } = described(r.src), walls = [...new Set(r.walls)];
    const entry = r.doors.find((d) => d.at === o.entry);
    try {
      for (const got of secondChances(o, (a, u) => programOf(about, a, u, least), tried, (x, z) => !!plan.reach[plan.grid.idx(x, z)])) if (commit(plan, r, { poly: o.poly, ...got, entry, walls, seen: survey(plan, r), loose: true }, C)) { won = true; break; }
    } catch (err) { console.warn('[interiors] could not divide', r.src.id, err); }
    return null;
  }, true, C);
  return won;
}

function tangle(a: Polygon, b: Polygon) {
  const deep = (p: Polygon, q: Polygon) => {
    const r = p[0], c = rCenter(rectOf(r));
    for (let i = 0; i < r.length; i++) {
      const u = r[i], v = r[(i + 1) % r.length], l = dist(u, v) || 1;
      const m: XZ = [(u[0] + v[0]) / 2 - ((v[1] - u[1]) / l) * 0.2, ((v[0] - u[0]) / l) * 0.2 + (u[1] + v[1]) / 2];
      if (inPoly(q, m[0], m[1])) return true;
    }
    return inPoly(p, c[0], c[1]) && inPoly(q, c[0], c[1]);
  };
  return deep(a, b) || deep(b, a);
}

interface Ctx { finishes: SplitOpts['finishes']; looks: SplitOpts['looks']; spots: XZ[]; origin: Map<Wall, Wall>; ids: Set<string>; swap: Map<Wall, Wall[]>; gone: Set<Door>; added: { walls: Wall[]; doors: Door[]; windows: Door[] }; lit: boolean; relay: boolean }

interface Piece { w: Wall; t0: number; t1: number; l: number }

function wall(a: XZ, b: XZ, left: number, right: number): Wall {
  const len = dist(a, b);
  return { a, b, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, left, right, cuts: [] };
}

function commit(plan: Plan, r: PRoom, job: Job, C: Ctx): boolean {
  const { poly, cut, prog } = job, cells = cut.rooms, base = plan.rooms.length;
  const idx = (l: number) => (l ? base + l - 1 : r.i);
  const owner = cut.owner, ends = cut.seams.flatMap((q) => [q.a, q.b]);
  const P = new Partition(poly, cut.cutX, cut.cutZ);
  const merged = P.merge(P.pieces.map((p) => owner(p.cx, p.cz))), polys: Polygon[] = [];
  let sum = 0;
  for (let l = 0; l <= cells.length; l++) {
    const q = merged.get(l);
    if (!q || q.length !== 1 || (q[0].length !== 1 && (l || poly.length === 1))) return false;
    polys.push(q[0]); sum += polyArea(q[0]);
  }
  if (Math.abs(sum - polyArea(poly)) > 0.5) return false;
  if (job.loose && cells.some((c, i) => polyArea(polys[i + 1]) < (c.rect.x1 - c.rect.x0) * (c.rect.z1 - c.rect.z0) * 0.85)) return false;

  const splits = new Map<Wall, Piece[]>(), after: (() => void)[] = [], fresh: Door[] = [];
  const wins: Door[][] = polys.map(() => []);
  for (const w of job.walls) {
    const sg = sideIn(w, r.i), along = (p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
    const at = (t: number, s = 0): XZ => [w.a[0] + w.dx * t - w.dz * sg * s, w.a[1] + w.dz * t + w.dx * sg * s];
    const mine = r.windows.filter((d) => d.wall === w);
    const off = [0.15, 0.35, 0.6, 0.9].find((s) => inPoly(poly, ...at(w.len / 2, s)));
    if (off === undefined) { if (w.len > 0.5 && !w.gap) return false; wins[0].push(...mine); continue; }
    const ts = ends.map(along).filter((t) => t > 0.02 && t < w.len - 0.02).sort((a, b) => a - b);
    const runs: { t0: number; t1: number; l: number }[] = [];
    [0, ...ts].forEach((t0, i) => {
      const t1 = ts[i] ?? w.len;
      if (t1 - t0 < 0.005) { if (i === ts.length && runs.length) runs[runs.length - 1].t1 = t1; return; }
      const l = owner(...at((t0 + t1) / 2, off)), prev = runs[runs.length - 1];
      if (prev && prev.l === l) prev.t1 = t1; else runs.push({ t0, t1, l });
    });
    if (runs.length === 1 && !runs[0].l) { wins[0].push(...mine); continue; }
    const ps: Piece[] = runs.map((q) => {
      const nw = wall(q.t0 ? at(q.t0) : w.a, q.t1 === w.len ? w.b : at(q.t1), w.left, w.right);
      if (w.gap) nw.gap = w.gap;
      if (sg > 0) nw.left = idx(q.l); else nw.right = idx(q.l);
      return { ...q, w: nw };
    });
    for (const c of w.cuts) {
      const on = ps.filter((p) => c.t0 < p.t1 - 1e-6 && c.t1 > p.t0 + 1e-6), mid = (c.t0 + c.t1) / 2;
      const put = (p: Piece, t0: number, t1: number): Cut => { const k = { ...c, t0: t0 - p.t0, t1: t1 - p.t0 }; p.w.cuts.push(k); return k; };
      if (c.kind !== 'window') {
        if (on.length !== 1 || on[0].l) return false;
        const p = on[0]; put(p, c.t0, c.t1);
        for (const d of r.doors) if (d.wall === w && Math.abs(along(d.at) - mid) < 0.05) after.push(() => (d.wall = p.w));
        continue;
      }
      const d = mine.find((q) => Math.abs(along(q.at) - mid) < 0.05);
      if (!d) continue;
      after.push(() => C.gone.add(d));
      for (const p of on) {
        if (p.l && cells[p.l - 1].use === 'bathroom') continue;
        const t0 = c.t0 < p.t0 + 0.25 && p.t0 > 0 ? p.t0 + 0.3 : c.t0, t1 = c.t1 > p.t1 - 0.25 && p.t1 < w.len ? p.t1 - 0.3 : c.t1;
        if (t1 - t0 < 0.8 && (t0 !== c.t0 || t1 !== c.t1)) continue;
        put(p, t0, t1);
        const nw: Door = { ...d, at: at((t0 + t1) / 2), w: t1 - t0, a: idx(p.l), wall: p.w };
        fresh.push(nw); wins[p.l].push(nw);
      }
    }
    if ((w.left < 0 || w.right < 0) && mine.length) for (const p of ps) {
      if ((p.l && cells[p.l - 1].use !== 'bedroom') || p.w.len < (p.l ? 2.4 : 1.8) || p.w.cuts.length) continue;
      if (p.l ? wins[p.l].length : !w.cuts.some((c) => c.kind === 'window' && c.t1 > p.t0 - 1.5 && c.t0 < p.t1 + 1.5)) continue;
      const c = w.cuts.find((q) => q.kind === 'window')!, t = (p.t0 + p.t1) / 2, ww = Math.min(c.t1 - c.t0, 1.6, p.w.len - 0.8);
      const [x, z] = at(t), probe: XZ = [x + w.dz * sg * 1.5, z - w.dx * sg * 1.5];
      if (plan.roomAt(probe[0], probe[1]) >= 0 || mine.every((m) => Math.abs(along(m.at) - t) > 6)) continue;
      if (C.lit && !litRuns(plan, p.w).some(([a, b]) => a <= t - p.t0 - ww / 2 + 0.01 && b >= t - p.t0 + ww / 2 - 0.01)) continue;
      p.w.cuts.push({ ...c, t0: t - ww / 2 - p.t0, t1: t + ww / 2 - p.t0 });
      const nw: Door = { ...mine[0], at: [x, z], w: ww, a: idx(p.l), wall: p.w };
      fresh.push(nw); wins[p.l].push(nw);
    }
    splits.set(w, ps);
  }
  if (C.lit && cells.some((c, i) => c.use === 'bedroom' && !wins[i + 1].length && !(C.relay && [...splits.values()].some((ps) => ps.some((p) => p.l === i + 1 && litRuns(plan, p.w).length > 0))))) return false;
  if (r.doors.some((d) => { const s = (d.a === r.i ? 1 : -1) * (0.3 + d.gap); return owner(d.at[0] + d.n[0] * s, d.at[1] + d.n[1] * s) > 0; })) return false;

  const inner: Wall[] = [], doors: Door[] = [];
  for (const q of cut.seams) {
    const has = (l: number, o: number) => l > 0 && !doors[l - 1] && cells[l - 1].host === o && segDist(cells[l - 1].door.at[0], cells[l - 1].door.at[1], q.a, q.b).d < 1e-3;
    const l = has(q.left, q.right) ? q.left : has(q.right, q.left) ? q.right : 0, c = l ? cells[l - 1].door : null;
    const flip = !!c && c.along[0] * (q.b[0] - q.a[0]) + c.along[1] * (q.b[1] - q.a[1]) < 0;
    const w = flip ? wall(q.b, q.a, idx(q.right), idx(q.left)) : wall(q.a, q.b, idx(q.left), idx(q.right));
    inner.push(w);
    if (!c) continue;
    const t = (c.at[0] - w.a[0]) * w.dx + (c.at[1] - w.a[1]) * w.dz, h = Math.min(2.2, r.h);
    w.cuts.push({ t0: t - c.w / 2, t1: t + c.w / 2, y0: 0, y1: h, kind: 'door' });
    doors[l - 1] = { at: c.at, n: c.n, w: c.w, h, kind: 'door', a: idx(l), b: idx(cells[l - 1].host), wall: w, gap: 0 };
  }
  for (let i = 0; i < cells.length; i++) if (!doors[i]) return false;

  const g = plan.grid, region = r.box, was: number[] = [];
  const i0 = Math.max(1, g.ci(r.box.x0) - 3), i1 = Math.min(g.w - 2, g.ci(r.box.x1) + 3), j0 = Math.max(1, g.cj(r.box.z0) - 3), j1 = Math.min(g.h - 2, g.cj(r.box.z1) + 3);
  const sw = i1 - i0 + 1, oldB = new Uint8Array(sw * (j1 - j0 + 1)), oldR = new Uint8Array(oldB.length);
  for (let j = j0; j <= j1; j++) {
    const row = j * g.w, o = (j - j0) * sw;
    oldB.set(plan.block.subarray(row + i0, row + i1 + 1), o); oldR.set(plan.reach.subarray(row + i0, row + i1 + 1), o);
    for (let k = row + i0; k <= row + i1; k++) {
      if (plan.cellRoom[k] !== r.i) continue;
      if (plan.reach[k]) was.push(k);
      plan.cellRoom[k] = idx(owner(g.cx(k), g.cz(k)));
    }
  }
  const undo = () => {
    for (let j = j0; j <= j1; j++) {
      const row = j * g.w, o = (j - j0) * sw;
      plan.block.set(oldB.subarray(o, o + sw), row + i0); plan.reach.set(oldR.subarray(o, o + sw), row + i0);
      for (let k = row + i0; k <= row + i1; k++) if (plan.cellRoom[k] >= base) plan.cellRoom[k] = r.i;
    }
    return false;
  };
  const ours = (c: number) => c === r.i || c >= base;
  for (const w of inner) for (const [t0, t1] of plan.solids(w)) {
    const e = rectOf([[w.a[0] + w.dx * t0, w.a[1] + w.dz * t0], [w.a[0] + w.dx * t1, w.a[1] + w.dz * t1]]);
    g.forRect(inset(e, -CLEAR), (k) => {
      if (plan.block[k] || !ours(plan.cellRoom[k])) return;
      const x = g.cx(k), z = g.cz(k), dx = Math.max(e.x0 - x, 0, x - e.x1), dz = Math.max(e.z0 - z, 0, z - e.z1);
      if (dx * dx + dz * dz < CLEAR * CLEAR) plan.block[k] = 1;
    });
  }
  const lanes: number[] = [];
  for (const d of doors) for (let s = -0.6; s <= 0.6; s += g.cell / 2) for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
    const k = g.idx(d.at[0] + d.n[0] * s - d.n[1] * o, d.at[1] + d.n[1] * s + d.n[0] * o);
    if (k >= 0 && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b)) { plan.block[k] = 0; lanes.push(k); }
  }
  const W = g.w, R = plan.reach, cr = plan.cellRoom;
  const out = (m: number) => R[m] === 1 && !ours(cr[m]);
  const gates = was.filter((k) => out(k + 1) || out(k - 1) || out(k + W) || out(k - W));
  const root = gates.find((k) => cr[k] === r.i && !plan.block[k]) ?? plan.starts().find((k) => cr[k] === r.i && !plan.block[k]);
  if (root === undefined) return undo();
  for (const k of was) R[k] = 0;
  const todo = [root]; R[root] = 1;
  const go = (m: number) => { if (!R[m] && !plan.block[m] && ours(cr[m])) { R[m] = 1; todo.push(m); } };
  for (let h = 0; h < todo.length; h++) { const k = todo[h]; go(k + 1); go(k - 1); go(k + W); go(k - W); }
  if (job.loose && !reseed(was, W, R, plan.block, (k) => { const h0 = todo.length; go(k); for (let h = h0; h < todo.length; h++) { const c = todo[h]; go(c + 1); go(c - 1); go(c + W); go(c - W); } }, (k) => cr[k] === r.i && gates.includes(k))) return undo();
  if (gates.some((k) => !R[k])) {
    const live = gates.filter((k) => R[k]).map((k) => plan.pt(k));
    if (gates.some((k) => !R[k] && !live.some((p) => dist(p, plan.pt(k)) < 0.9))) return undo();
  }
  for (const p of C.spots) {
    if (!inRect(region, p[0], p[1])) continue;
    const k = g.idx(p[0], p[1]);
    if (k >= 0 && ours(plan.cellRoom[k]) && (plan.cellRoom[k] !== r.i || (!plan.reach[k] && was.includes(k)))) return undo();
  }
  const boxes = [cut.rects[0], ...cells.map((c) => c.rect)], spots: XZ[] = [];
  for (let l = 0; l <= cells.length; l++) {
    const [x, z] = rCenter(boxes[l]), i = idx(l);
    const k = plan.nearest(x, z, Math.max(rw(boxes[l]), rd(boxes[l])), (q) => plan.cellRoom[q] === i && !!plan.reach[q]);
    if (k < 0) return undo();
    spots.push(plan.pt(k));
  }
  for (const k of lanes) plan.lanes.add(k);

  const src = r.src, unit = src.unit ?? src.id, seed = hash(src.id);
  const nBeds = cells.filter((c) => c.use === 'bedroom').length, made: [number, number] = [nBeds, cells.length - nBeds];
  const main: InteriorRoom = { ...src, unit, polygon: plan.frame.polyToWorld(polys[0]) };
  r.src = main; r.poly = polys[0]; r.box = rectOf(polys[0][0]); r.area = polyArea(polys[0]); r.inner = cut.rects[0]; r.spot = spots[0]; r.windows = wins[0];
  const shared: Part = { main: r, unit: src, use: 'shared', n: 0, of: 1, prog, made, entry: job.entry, rects: cut.rects, inner: [], seed };
  parts.set(r, shared);
  const name = src.name || (src.number ? `Apartment ${src.number}` : '');
  const fin = (src.finish && C.finishes?.[src.finish]) || {}, ceil = src.ceilingMaterial || fin.ceiling;
  const seen = { bedroom: 0, bathroom: 0 };
  cells.forEach((c, i) => {
    const n = seen[c.use]++, of = c.use === 'bedroom' ? made[0] : made[1];
    let id = `${src.id}-${c.use === 'bedroom' ? 'bed' : 'bath'}${n + 1}`;
    while (C.ids.has(id)) id += '_';
    C.ids.add(id);
    const label = (c.use === 'bedroom' ? 'Bedroom' : 'Bathroom') + (of > 1 ? ` ${n + 1}` : '');
    const room: InteriorRoom = { id, kind: c.use, unit, polygon: plan.frame.polyToWorld(polys[i + 1]) };
    if (name) room.name = `${name}: ${label}`;
    if (src.number) room.number = src.number;
    if (src.use) room.use = src.use;
    if (c.use === 'bedroom') {
      if (src.finish) room.finish = src.finish;
      if (src.floorMaterial) room.floorMaterial = src.floorMaterial;
      if (src.wallMaterial) room.wallMaterial = src.wallMaterial;
      if (src.wallColor) room.wallColor = src.wallColor;
      if (src.ceilingMaterial) room.ceilingMaterial = src.ceilingMaterial;
    } else {
      room.floorMaterial = 'ceramic_tile';
      room.wallMaterial = 'painted_drywall';
      room.wallColor = '#e6e6e1';
      room.ceilingMaterial = ceil && !/sky|glass|open|wood|acoustic/.test(ceil) && /paint|drywall|plaster/.test(ceil) ? ceil : 'painted_drywall';
    }
    const pr: PRoom = { i: idx(i + 1), src: room, kind: c.use, poly: polys[i + 1], box: rectOf(polys[i + 1][0]), area: polyArea(polys[i + 1]), inner: c.rect, doors: [], windows: wins[i + 1], walls: [], spot: spots[i + 1], label: room.name ?? label, reached: true, h: r.h };
    plan.rooms.push(pr);
    plan['rh'].insert(pr, { minX: pr.box.x0, minZ: pr.box.z0, maxX: pr.box.x1, maxZ: pr.box.z1 });
    parts.set(pr, { ...shared, use: c.use, n, of, entry: doors[i], rects: [c.rect], inner: [] });
  });
  for (const f of after) f();
  C.added.windows.push(...fresh);
  r.walls = [];
  for (const w of job.walls) {
    const ps = splits.get(w);
    if (!ps) { r.walls.push(w); continue; }
    const list = ps.map((p) => p.w);
    const from = C.origin.get(w), v = from && C.swap.get(from);
    if (v) v.splice(v.indexOf(w), 1, ...list); else C.swap.set(w, list);
    for (const q of list) C.origin.set(q, from ?? w);
    const o = plan.rooms[w.left === r.i ? w.right : w.left];
    if (o) o.walls = o.walls.flatMap((q) => (q === w ? list : [q]));
    for (const d of r.doors) if (d.wall === w) d.wall = (ps.find((p) => !p.l) ?? ps[0]).w;
    for (const p of ps) plan.rooms[idx(p.l)].walls.push(p.w);
  }
  for (const w of inner) { plan.rooms[w.left].walls.push(w); plan.rooms[w.right].walls.push(w); C.added.walls.push(w); }
  for (const d of doors) { plan.rooms[d.a].doors.push(d); plan.rooms[d.b].doors.push(d); C.added.doors.push(d); parts.get(plan.rooms[d.b])!.inner.push(d); }
  const added = plan.rooms.slice(base);
  carryLooks(plan, job.seen, src, r, added.filter((q) => q.kind === 'bedroom'), added.filter((q) => q.kind === 'bathroom'), C.looks);
  return true;
}
