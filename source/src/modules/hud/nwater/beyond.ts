import type { Bounds, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AuthoredOnward, AuthoredSurvey, InteriorLayout } from '../../interiors/api.ts';
import { legTo, type Leg } from '../indoor/goals.ts';
import { namingIn, type Named } from '../indoor/generated.ts';
import type { Built } from '../indoor/hero.ts';
import { generic } from '../indoor/names.ts';
import { gridOver, isCore, isPoly, isWay, makeRoom, nearPoly, squareYaw, union, walkable, type FloorPlan, type Grid, type Indoor, type PlanRoom, type PlanWay } from '../indoor/plan.ts';
import { dist } from '../util.ts';
import { doorLabel } from './tidy.ts';

export interface Dest { way: PlanWay; rooms: PlanRoom[]; name: string; at: XZ; box: Bounds; one: boolean }
export interface Beyond {
  rooms: PlanRoom[];
  dests: Dest[];
  of: Map<PlanRoom, Dest>;
  ways: PlanWay[];
  late: boolean;
}

const kept = new WeakMap<FloorPlan, Beyond>();
export const beyondOf = (p: FloorPlan | null | undefined) => (p ? kept.get(p) : undefined);

function cover(p: FloorPlan): (x: number, z: number) => boolean {
  const T = p.trace;
  if (T) return (x, z) => { const c = T.grid.index(x, z); return c >= 0 && T.cells[c] !== 0; };
  return (x, z) => p.rooms.some((r) => nearPoly(r.poly, r.box, x, z, 0));
}

function uncover(r: PlanRoom, g: Grid, hidden: (x: number, z: number) => boolean, strict: boolean) {
  let all = 0;
  const open: XZ[] = [];
  g.fill(r.poly, (k) => { all++; const q = g.center(k); if (!hidden(q[0], q[1])) open.push(q); });
  if (!all) return !hidden(r.at[0], r.at[1]);
  const share = open.length / all;
  if (share < (strict ? 0.45 : 0.25)) return false;
  if (share < 0.85 || hidden(r.at[0], r.at[1])) {
    const c: XZ = [open.reduce((a, q) => a + q[0], 0) / open.length, open.reduce((a, q) => a + q[1], 0) / open.length];
    r.at = open.reduce((m, q) => (dist(q, c) < dist(m, c) ? q : m));
  }
  return true;
}

function destName(o: AuthoredOnward, r: PlanRoom, way: PlanWay, n: Named) {
  const head = !o.one ? o.label : o.label.replace(/\s*(?:,|\band\b|&)\s+(?:the\s+)?[\w\s-]*\b(?:wing|hall|hallway|corridor|rooms|labs|spaces)\s*$/i, '').replace(/^.*?\b(?:wing|annex)(?: rooms)?(?:,|:| and) (?:the )?/i, '');
  const said = doorLabel(head, n.keep, '');
  if (!o.one) return said || way.name;
  if (said && (!r.name || !generic(said) || generic(r.name))) return said;
  return r.name || way.name;
}

export function addBeyond(p: FloorPlan, L: InteriorLayout, links: AuthoredOnward[], kindOf: AuthoredSurvey['kindOf'], n: Named = {}): Beyond | null {
  const mine = links.filter((o) => o.level === p.level);
  const f = mine.length ? L.floors?.find((q) => q?.level === mine[0].floor) : undefined;
  if (!f) return null;
  const wayFor = (o: AuthoredOnward) => p.ways.filter((w) => w.beyond && dist(w.at, o.at) < 1.6).sort((a, b) => dist(a.at, o.at) - dist(b.at, o.at))[0];
  const joined = mine.map((o) => ({ o, way: wayFor(o) })).filter((q): q is { o: AuthoredOnward; way: PlanWay } => !!q.way);
  if (!joined.length) return null;
  const wanted = new Set(joined.flatMap((q) => q.o.rooms));
  const all = (f.rooms ?? []).filter((r) => isPoly(r?.polygon) && r.kind !== 'void');
  if (!all.length) return null;
  const g = gridOver(all.flatMap((r) => r.polygon[0]), squareYaw(all.map((r) => r.polygon)), 0.5, 1, 30000), hidden = cover(p);
  const B: Beyond = { rooms: [], dests: [], of: new Map(), ways: [...new Set(joined.map((q) => q.way))], late: false };
  const byId = new Map<string, PlanRoom>();
  for (const r of all) {
    const kind = kindOf(r);
    if (kind === 'reserved' && !wanted.has(r.id)) continue;
    const room = makeRoom(r.tenant ? { ...r, tenant: n.tenant?.(r.tenant) } : r, kind, undefined, n);
    if (!uncover(room, g, hidden, !wanted.has(r.id))) continue;
    room.listed &&= !isCore(kind) && !isWay(kind);
    B.rooms.push(room); byId.set(r.id, room);
  }
  if (!B.rooms.length) return null;
  for (const { o, way } of joined.sort((a, b) => +b.o.one - +a.o.one)) {
    let rooms = o.rooms.map((id) => byId.get(id)).filter((r): r is PlanRoom => !!r);
    if (!rooms.length) continue;
    if (!o.one && rooms.some((r) => !B.of.has(r))) rooms = rooms.filter((r) => !B.of.has(r));
    const lead = rooms.find((r) => !B.of.has(r)) ?? rooms[0], name = destName(o, lead, way, n);
    const twin = B.dests.find((d) => d.rooms[0] === lead);
    const d: Dest = { way, rooms: [lead, ...rooms.filter((r) => r !== lead)], name: twin?.name ?? name, at: lead.at, box: union(rooms.map((r) => r.box)), one: o.one };
    if (!o.one && !twin && rooms.length > 1) {
      const c: XZ = [(d.box.minX + d.box.maxX) / 2, (d.box.minZ + d.box.maxZ) / 2];
      d.at = rooms.reduce((m, r) => (dist(r.at, c) < dist(m.at, c) ? r : m)).at;
    }
    if (o.one && !twin) { lead.name = name; lead.listed = true; }
    for (const r of d.rooms) if (!B.of.has(r)) B.of.set(r, d);
    B.dests.push(d);
  }
  p.bounds = union([p.bounds, ...B.rooms.map((r) => r.box)]);
  kept.set(p, B);
  return B;
}

const fetched = new Map<string, InteriorLayout>();

export function withBeyond(B: Built, ctx: Ctx, title: string, brands: readonly string[] = []): Built {
  const I = ctx.services.interiors, A = I?.authoredSurvey, st = I?.inside;
  if (!A?.inside || !A.partial || !A.onward || !st || !I.layout) return B;
  if (!A.ways.some((w) => w.beyond && w.to?.level === w.level)) return B;
  const id = st.building.id, waiting: FloorPlan[] = [];
  let links: AuthoredOnward[] | null = null, L = fetched.get(id), n: Named | null = null;
  const fill = (p: FloorPlan, late: boolean) => {
    try {
      links ??= A.onward!(L!);
      n ??= namingIn(title, [L!.name, st.building.name], (ctx.data.businesses ?? []).filter((b) => b.buildingId === id), undefined, brands);
      const got = addBeyond(p, L!, links, (r) => A.kindOf(r), n);
      if (got) got.late = late;
    } catch (e) { console.warn('[hud] floor plan', e); }
  };
  if (!L) void Promise.resolve().then(() => I.layout(id)).then((got) => {
    if (!got?.floors?.length || got === A.layout) return;
    if (fetched.size > 3) fetched.clear();
    fetched.set(id, (L = got as InteriorLayout));
    for (const p of waiting.splice(0)) fill(p, true);
  }).catch(() => {});
  return { ...B, plan(level, me, prompts) {
    const p = B.plan(level, me, prompts);
    if (p) { if (L) fill(p, false); else waiting.push(p); }
    return p;
  } };
}

export function arrived(p: FloorPlan) {
  const B = kept.get(p);
  if (!B?.late) return false;
  B.late = false;
  return true;
}

export function beyondAt(p: FloorPlan, x: number, z: number): PlanRoom | undefined {
  const B = kept.get(p);
  if (!B) return undefined;
  let best: PlanRoom | undefined;
  for (const r of B.rooms) if ((!best || r.area < best.area) && nearPoly(r.poly, r.box, x, z, 0)) best = r;
  return best;
}

export const destOf = (p: FloorPlan, way: PlanWay | undefined) => (way?.beyond ? kept.get(p)?.dests.find((d) => d.way === way) : undefined);

type Pointed = { room?: PlanRoom; way?: PlanWay } | undefined;
export const litFirst = (p: FloorPlan, all: Pointed[]) => litBeyond(p, all.find((t) => t?.room || t?.way));
export function litBeyond(p: FloorPlan, t: Pointed): PlanRoom[] {
  const B = kept.get(p);
  if (!B || !t) return [];
  if (t.way) return destOf(p, t.way)?.rooms ?? [];
  return t.room && B.rooms.includes(t.room) ? [t.room] : [];
}

export function legBeyond(I: Indoor, p: FloorPlan, r: PlanRoom | undefined): Leg | null {
  const B = r && kept.get(p);
  if (!B || !B.rooms.includes(r)) return null;
  const cost = (w: PlanWay) => dist(I.me, w.land) + dist(w.at, r.at) * 1.5 + (walkable(p, I.me, w.land) ? 0 : 1e4);
  const way = B.of.get(r)?.way ?? B.ways.reduce((m, w) => (cost(w) < cost(m) ? w : m));
  return { ...legTo(I, p, { at: way.land, level: I.level }), way };
}

export const namedBeyond = (p: FloorPlan, way: PlanWay) => !!destOf(p, way);
