import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { inPoly } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { LEAST_CLEAR, LID, THIN_LID, deepAt, dipsOver, shared, type Authored, type Low, type Stair } from './walkstair-dips.ts';
import { tallOf } from './tall-plan.ts';
import { landOf } from './walkstair-fit.ts';

export { LEAST_CLEAR, LEAST_RISE, LID, sunkRooms, type Authored } from './walkstair-dips.ts';

export const BED = 1, THIN = 0.3;
const SLIVER = 1, FREE = 99;

export interface Lid {
  y: number;
  clear: number; roof: number; bed: number;
  under?: string;
  was: { height: number; stack?: InteriorFloor['stack'] };
}
interface Around { authored: Authored[]; base: number; lid?: Lid; pinned?: boolean; by?: number[]; sunk?: Polygon[]; low?: Low[]; out?: Polygon[]; top?: number; next?: number }
type Marked = InteriorFloor & { walkLid?: Lid; walkAround?: Around };
export const lidOn = (f: InteriorFloor | undefined): Lid | undefined => (f as Marked | undefined)?.walkLid;
export const markLid = (f: InteriorFloor, lid: Lid | null) => { if (lid) (f as Marked).walkLid = lid; else delete (f as Marked).walkLid; };
const aroundOf = (f: InteriorFloor | undefined) => (f as Marked | undefined)?.walkAround;

export const lidded = (f: InteriorFloor) => (lidOn(f)?.clear ?? FREE) < FREE;

export const holdsDown = (lid: Lid, top: number) => lid.clear < top - 1e-3 || lid.bed < BED - 1e-3;

export function offerLid(f: InteriorFloor, lid: Lid, top: number, authored: Authored[], base: number, by: number[], pinned: boolean, dips: { sunk: Polygon[]; low: Low[]; out: Polygon[] }, next = -Infinity) {
  const m = f as Marked;
  m.walkAround = { authored, base, lid, by, pinned, ...dips, top, next };
  if (holdsDown(lid, top) || dips.low.some((q) => !q.margin)) take(f, lid);
}
function take(f: InteriorFloor, lid: Lid) {
  if (lid.clear < f.height) f.height = lid.clear;
  if (f.stack && f.stack.lid > f.y + lid.clear) f.stack = { ...f.stack, lid: f.y + lid.clear };
  markLid(f, lid);
}

export function noteAround(f: InteriorFloor, authored: Authored[], base: number) { (f as Marked).walkAround = { authored, base }; }

export function undoLid(f: InteriorFloor) {
  const m = f as Marked, lid = m.walkLid;
  if (lid) {
    f.height = lid.was.height;
    if (lid.was.stack) f.stack = lid.was.stack; else delete f.stack;
  }
  delete m.walkLid;
  if (m.walkAround) m.walkAround = { authored: m.walkAround.authored, base: m.walkAround.base };
}

export function refuseLids(L: InteriorLayout, f: InteriorFloor) {
  undoLid(f);
  for (const q of L.floors) {
    const a = aroundOf(q);
    if (!a?.by || a.pinned) continue;
    a.by = a.by.filter((n) => n !== f.level);
    if (!a.by.length) undoLid(q);
  }
}
export function clearLids(L: InteriorLayout) {
  for (const f of L.floors) { undoLid(f); delete (f as Marked).walkAround; }
}

export function authoredAround(level: number, y: number, rooms: Polygon[], all0: readonly Authored[], stairs: readonly Stair[], h = LEAST_CLEAR + LID) {
  const authored = deepAt(level, y, h, all0);
  const beside = authored.filter((a) => a.level === level && !a.void && !a.dip).map((a) => a.poly[0]);
  const own = stairs.flatMap((w) => [[landOf(w)], ...(w.up && !w.level ? [[w.well]] : [])] as Polygon[]);
  const under = [...beside, ...stairs.filter((w) => w.up && !w.level).map((w) => w.well)], all = [...rooms, ...own];
  let below: Authored | null = null;
  for (const a of authored.slice().sort((m, n) => n.hi - m.hi)) {
    if (a.void || a.dip || a.flight || a.level >= level || a.lo >= y - 0.05) continue;
    if (shared(a.poly, all, under) >= SLIVER || own.some((o) => shared(a.poly, [o], under) > 0.2)) { below = a; break; }
  }
  return { ...dipsOver(level, y, rooms, authored, stairs), below };
}

export const sunkOn = (f: InteriorFloor): Polygon[] => aroundOf(f)?.sunk ?? [];
const NONE: Low[] = [], lows = new WeakMap<object, { low: Low[]; list: Low[] }>();
export function lowOn(f: InteriorFloor): Low[] {
  const low = aroundOf(f)?.low ?? NONE, over = tallOf(f)?.over;
  if (!over?.length) return low;
  const had = lows.get(over);
  if (had?.low === low) return had.list;
  const list = [...low, ...over.map((q): Low => ({ poly: q.poly, name: q.name, top: q.lo, clear: Math.max(LEAST_CLEAR, q.lo - THIN_LID), rake: true }))].sort((a, b) => a.top - b.top);
  lows.set(over, { low, list });
  return list;
}
export const outOn = (f: InteriorFloor): Polygon[] => aroundOf(f)?.out ?? [];
export const lidTop = (f: InteriorFloor) => { const lid = lidOn(f) ?? aroundOf(f)?.lid; return lid && lid.clear < FREE ? lid.clear + lid.roof : Infinity; };
export const authoredOn = (f: InteriorFloor) => aroundOf(f)?.authored ?? [];
export const baseOn = (f: InteriorFloor) => aroundOf(f)?.base ?? 0;
export const keepOut = (f: InteriorFloor, more: Polygon[]) => { const a = aroundOf(f); if (a?.lid && more.length) a.out = [...(a.out ?? []), ...more]; };

export function refitLid(f: InteriorFloor, authored: Authored[], stairs: readonly Stair[]) {
  const a = aroundOf(f);
  if (!a) return;
  if (!a.lid) { a.authored = authored; return; }
  const y = a.base + a.lid.y, rooms = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length > 2).map((r) => r.polygon);
  const { above, below, sunk, low, out } = authoredAround(f.level, y, rooms, authored, stairs, a.lid.was.height);
  undoLid(f);
  offerLid(f, lidFor(f, y, a.base, above, below, a.next ?? -Infinity), a.top ?? f.height, authored, a.base, a.by ?? [], !!a.pinned, { sunk, low, out }, a.next);
}

export function lidFor(f: InteriorFloor, y: number, base: number, above: Authored | null, below: Authored | null, next: number): Lid {
  const over = above ? above.lo - y - LID : FREE, gen = next > y ? Math.max(LEAST_CLEAR, next - y - LID) : FREE;
  const bed = below ? Math.min(BED, Math.max(THIN, y - below.hi)) : BED;
  return { y: y - base, clear: Math.min(over, gen), roof: LID, bed, ...(above && over <= gen ? { under: above.name } : {}), was: { height: f.height, ...(f.stack && { stack: f.stack }) } };
}

const pinned = new WeakSet<InteriorFloor>();
export const holdLidAt = (f: InteriorFloor) => { pinned.add(f); };

export const liddedByWalk = (f: InteriorFloor) => !!aroundOf(f)?.pinned;
export function followLids(L: InteriorLayout) {
  for (const f of L.floors) {
    const a = aroundOf(f);
    if (!a?.lid || a.pinned || a.lid.y === f.y) continue;
    a.lid.y = f.y;
    refitLid(f, a.authored, []);
  }
}

export function keepLids(L: InteriorLayout) {
  for (const f of L.floors) {
    const lid = lidOn(f);
    if (!lid) continue;
    if (!pinned.has(f)) f.y = lid.y;
    if (f.height > lid.clear) f.height = lid.clear;
  }
}

export const lidClear = (f: InteriorFloor, h: number) => { const lid = lidOn(f); return lid ? Math.min(h, lid.clear) : h; };

export function flightBlocked(L: InteriorLayout, i: number, at: XZ, reach = 1.5, room?: Polygon, alone = false) {
  const lo = L.floors[i], hi = L.floors[i + 1], a = aroundOf(lo) ?? aroundOf(hi);
  if (lo && hi && tallOf(lo)?.over?.some((t) => shared(t.poly, [[[[at[0] - reach, at[1] - reach], [at[0] + reach, at[1] - reach], [at[0] + reach, at[1] + reach], [at[0] - reach, at[1] + reach]]]], []) > 0.5)) return true;
  if (lo && hi && [lo, hi].some((f) => tallOf(f)?.rooms.some((t) => (t.sky || t.drum) && shared(t.poly, [[[[at[0] - reach, at[1] - reach], [at[0] + reach, at[1] - reach], [at[0] + reach, at[1] + reach], [at[0] - reach, at[1] + reach]]]], []) > 0.5))) return true;
  if (!lo || !hi || !a) return false;
  const y0 = a.base + lo.y, y1 = a.base + Math.max(hi.y, lo.y + 2.5);
  const own = (f: InteriorFloor) => f.rooms.find((r) => r.kind !== 'void' && r.polygon?.[0]?.length > 2 && inPoly(r.polygon, at[0], at[1]) && /stair/i.test(r.kind));
  const cores = alone && room ? [room] : [...[own(lo), own(hi)].filter((r) => !!r).map((r) => r!.polygon), ...(room ? [room] : [])];
  const foot: Polygon = [[[at[0] - reach, at[1] - reach], [at[0] + reach, at[1] - reach], [at[0] + reach, at[1] + reach], [at[0] - reach, at[1] + reach]]];
  const top = Math.max(y1 + 2.1, y0 + 5.5);
  if (outOn(lo).some((o) => shared(o, cores.length ? cores : [foot], []) > 0.5)) return true;
  return a.authored.some((r) => !r.void && !r.flight && r.hi > y0 + 0.3 && r.lo < top && shared(r.poly, cores.length ? cores : [foot], []) > 0.5);
}

const locks = new WeakMap<object, { top: number }>();
function lock<K extends string>(o: { [k in K]: number }, k: K, top: number) {
  const had = locks.get(o);
  if (had) { had.top = Math.min(had.top, top); o[k] = o[k]; return; }
  const lock = { top };
  let v = Math.min(o[k], top);
  locks.set(o, lock);
  Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set: (n: number) => { v = Math.min(n, lock.top); } });
}

export function holdLid(p: Plan) {
  const f = p.floor, a = aroundOf(f);
  if (!lidOn(f) && a?.lid && holdsDown(a.lid, Math.max(p.height, ...p.rooms.map((r) => r.h)))) take(f, a.lid);
  const lid = lidOn(f), low = lowOn(f).filter((q) => !q.margin).map((q) => ({ ...q, poly: p.frame.polyToLocal(q.poly) }));
  if ((!lid || lid.clear >= FREE) && !low.length) return;
  if (!lid && !tallOf(f)?.over?.length) return;
  const clear = lid?.clear ?? FREE;
  if (clear < FREE) lock(p, 'height', clear);
  for (const r of p.rooms) {
    const top = Math.min(clear, ...low.filter((q) => shared(q.poly, [r.poly], []) > 0.05).map((q) => q.clear));
    if (top < FREE) lock(r, 'h', top);
  }
  const gone = new Set<unknown>();
  for (const w of p.walls) {
    const top = Math.min(p.rooms[w.left]?.h ?? Infinity, p.rooms[w.right]?.h ?? Infinity, clear);
    w.cuts = w.cuts.filter((c) => {
      if (c.y1 <= top) return true;
      const t = c.kind === 'window' ? top - 0.1 : top;
      if (c.kind === 'window' && t - c.y0 < 0.5) { gone.add(c); return false; }
      c.y1 = Math.max(c.y0, t);
      return true;
    });
  }
  for (const d of p.doors) d.h = Math.min(d.h, p.rooms[d.a]?.h ?? clear, p.rooms[d.b]?.h ?? clear);
  const kept = (d: Plan['windows'][number]) => {
    const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
    return d.wall.cuts.some((c) => c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01);
  };
  if (gone.size) {
    p.windows = p.windows.filter(kept);
    for (const r of p.rooms) r.windows = r.windows.filter(kept);
  }
  for (const d of p.windows) d.h = Math.min(d.h, clear, p.rooms[d.wall.left]?.h ?? FREE, p.rooms[d.wall.right]?.h ?? FREE);
}

export function underWalkLid<T extends { y: number; h: number; room: number; kind: string; model?: string; solid?: boolean; parts?: unknown }>(p: Plan, items: T[]): T[] {
  const lid = lidOn(p.floor);
  if (!lid && !tallOf(p.floor)?.over?.length) return items;
  const clear = lid?.clear ?? FREE;
  if (clear >= FREE && !lowOn(p.floor).length) return items;
  return items.filter((it) => {
    const top = Math.min(p.rooms[it.room]?.h ?? clear, clear);
    if (it.y + it.h <= top + 0.01) return true;
    if (/column|pillar|pier/.test(it.kind) && !it.model) { it.h = top - it.y; return it.h > 0; }
    if (it.y > 0.3 && !it.solid && it.h < top - 1.8) { it.y = top - it.h - 0.02; return true; }
    if (!it.model && !it.parts && top - it.y > 1) { it.h = top - it.y - 0.05; return true; }
    return false;
  });
}
