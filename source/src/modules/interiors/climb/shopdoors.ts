
import type { Building, Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward, type SpatialHash } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../heroes/api.ts';
import '../../landmarks/api.ts';
import type { Storefront } from '../../signage/api.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { isService } from '../far-doors.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { area, edgeDist, inPoly, inRect, inset, overlaps, polyArea, rArea, rd, rectOf, rw, segDist, straighten, type Rect } from '../geom.ts';
import { fittingOf, siteName } from '../hero-site.ts';
import { covers, type HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind, type Use } from '../kinds.ts';
import { footprintOf, generate } from '../layout.ts';
import { Partition } from '../partition.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Exit, type PRoom } from '../plan.ts';
import { normalise } from '../prepare.ts';
import { doorY } from '../threshold.ts';
import { whileLaying } from './exitpick.ts';
import { fitShopExits, gap, holder, isFrontRoom, namedFor, strength, type ShopDoor } from './shopdoors-exits.ts';
import { UNFIT } from './shopdoors-table.ts';

interface Threshold { b: Building; e: Entrance; at: { x: number; y: number; z: number } }
interface Hosted { spec: HeroSpec; broken: boolean }
export interface ShopHost {
  ctx: Ctx;
  tenants: Map<string, Business[]>;
  heroes: { of(id: string): readonly Hosted[] };
  doors: Pick<SpatialHash<Threshold>, 'insert'>;
  entrances(b: Building): Entrance[];
  free(id: string): boolean;
  exitFor?(P: Plan, e: Entrance): Exit | undefined;
  refresh?(): void;
}

const BESIDE = 2.5;
const HOST_KINDS = /^(academic|research|dorm|library|dining|stadium|arena|hospital|union|mall|food_court|parking|religious|utility)$/;
const HOST_USES = new Set<Use>(['union', 'library', 'dining', 'stadium', 'arena', 'dorm', 'parking', 'worship', 'academic', 'research']);
const COMMON = /resid|apartment|apts|lobby|garage|loading|service|rear|back|staff|employee|tunnel|bridge|\bvia\b|passage|stair/i;

const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0] + p[1]);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ahead = (at: XZ, yaw: number, d: number): XZ => { const [x, z] = yawForward(yaw); return [at[0] + x * d, at[1] + z * d]; };
const isPublic = (e: Entrance) => isWayIn(e) && !isService(e) && !/\b(rear|back)\b/i.test(e.name ?? '');

export const onStreet = (t: Business) => !!t?.name && isXZ(t.at) && !!tenantKind(t) && t.category !== 'campus_dining'
  && !Math.round(Number(t.level) || 0) && !/interior|upper|basement|kiosk|mobile/.test(t.storefront ?? '');

function fills(b: Building, t: Business, tenants: Business[]) {
  if (t.storefront === 'whole_building') return true;
  const shops = tenants.filter(onStreet), parts = (b.name ?? '').split(/\s*(?:\/|&|\+|\band\b)\s*/i).filter(Boolean);
  return shops.length === 2 && parts.length === 2 && shops.every((q) => parts.some((p) => strength(p, q) >= 2));
}

interface DrawnDoor { drawn: boolean; at: XZ; yaw: number; width?: number; front?: { center: XZ; yaw: number; width: number } }
const fronted = (s: Storefront | undefined, b: Building): s is Storefront => !!s && (s.mode === 'full' || s.mode === 'office') && s.buildingId === b.id && isXZ(s.door) && isXZ(s.center) && Number.isFinite(s.yaw) && s.width > 1.5;

export function drawnDoor(ctx: Ctx, b: Building, t: Business, exact = true): ShopDoor | undefined {
  const G = ctx.services.signage, s = G?.get(t.id);
  if (!fronted(s, b)) return undefined;
  const told = (s as Storefront & { drawnDoor?: DrawnDoor }).drawnDoor;
  if (told && !told.drawn) return undefined;
  let at = told?.at ?? ahead(s.door, s.yaw, -1), width = told?.width || 1.2;
  const yaw = told?.yaw ?? s.yaw, f = told?.front ?? s;
  if (!told && exact && G?.survey) {
    const v = G.survey(t.id).find((q) => !q.side && q.buildingId === b.id);
    if (v && !v.door) return undefined;
    if (v?.door) {
      const m = (v.door[0] + v.door[1]) / 2, k = (2 * m) / v.width, q: XZ = [v.left[0] + (v.center[0] - v.left[0]) * k, v.left[1] + (v.center[1] - v.left[1]) * k];
      if (gap(q, at) < 1.5) { at = q; width = v.door[1] - v.door[0]; }
    }
  }
  const [fx, fz] = yawForward(f.yaw), h = f.width / 2, [cx, cz] = f.center;
  return { t, a: [cx + fz * h, cz - fx * h], b: [cx - fz * h, cz + fx * h], width: f.width, door: { at: [r2(at[0]), r2(at[1])], yaw, name: t.name, kind: 'storefront', width: r2(width) } };
}

const air = (ctx: Ctx, b: Building, y: number) => (x: number, z: number) => !ctx.geo.buildingsNear(x, z, 0).some((o) => o !== b && o.kind !== 'canopy' && o.baseY + o.height > y + 1 && inPoly(o.polygon, x, z));

function authored(ctx: Ctx, list: readonly Hosted[], s: ShopDoor) {
  const inside = ahead(s.door.at, s.door.yaw, -2.5);
  return list.some(({ spec }) => {
    const F = fittingOf(spec), ids = ctx.assets?.get?.(spec.id)?.extra?.businesses;
    if (Array.isArray(ids) && ids.includes(s.t.id)) return true;
    if ([siteName(spec), spec.layout.name, spec.id.replace(/^int_/, '').replace(/_/g, ' ')].some((n) => strength(n, s.t) >= 2)) return true;
    if ([...spec.exits.map((x) => x.door), ...(F?.added ?? []), ...(F?.taken ?? [])].some((d) => gap(d.at, s.door.at) < 3.5)) return true;
    return spec.levels.some((l) => l.level === 0 && covers({ ...spec, partial: true }, { at: inside, level: 0 }));
  });
}

export function candidates(H: ShopHost, b: Building, all = false): ShopDoor[] {
  const { ctx } = H, tenants = H.tenants.get(b.id);
  if (!tenants?.length || !b.polygon?.[0]?.length || HOST_KINDS.test(b.kind ?? '') || b.landmark) return [];
  const shops = tenants.filter((t) => (all || !UNFIT.has(t.id)) && onStreet(t) && fronted(ctx.services.signage?.get(t.id), b));
  if (!shops.length || !H.free(b.id)) return [];
  const hosted = H.heroes.of(b.id);
  if (hosted.some((h) => !fittingOf(h.spec)?.only || h.spec.b.id !== b.id)) return [];
  if (ctx.services.heroes?.get?.(b.id) || ctx.services.landmarks?.get?.(b.id)) return [];
  if (HOST_USES.has(useOf(b, tenants, polyArea(b.polygon)))) return [];
  const ents = H.entrances(b), ways = ents.filter(isPublic), named = new Map(ways.map((e) => [e, namedFor(e.name, tenants, e.at)]));
  const open = air(ctx, b, Number.isFinite(b.baseY) ? b.baseY : 0), out: ShopDoor[] = [];
  for (const t of shops) {
    if (fills(b, t, tenants) || ways.some((e) => named.get(e) === t)) continue;
    const rough = drawnDoor(ctx, b, t, false);
    if (!rough || ents.some((e) => gap(e.at, rough.door.at) < BESIDE - 0.7)) continue;
    const s = drawnDoor(ctx, b, t);
    if (!s || ents.some((e) => gap(e.at, s.door.at) < BESIDE) || out.some((o) => gap(o.door.at, s.door.at) < 1.8)) continue;
    if (ways.some((e) => !named.get(e) && !COMMON.test(e.name ?? '') && segDist(e.at[0], e.at[1], s.a, s.b).d < 1.5 && Math.cos((e.yaw || 0) - s.door.yaw) > 0.7)) continue;
    const step = ahead(s.door.at, s.door.yaw, 1.8);
    if (inPoly(b.polygon, ...step) || !open(...step) || !open(...ahead(s.door.at, s.door.yaw, 0.8))) continue;
    if (hosted.length && authored(ctx, hosted, s)) continue;
    out.push(s);
  }
  return out;
}


function exitOf(P: Plan, e: Entrance): Exit | undefined {
  const tied = seatedExit(P, e);
  if (tied) return tied;
  const far = P.exits.every((q) => exitGap(q, e) > 15);
  const rank = (q: Exit) => {
    const k = P.rooms[q.door.a].kind;
    return (far ? gap(e.at, P.frame.toWorld(...q.door.at)) + (isCirculation(k) ? -6 : isBackstage(k) && isWayIn(e) ? 10 : 0) : exitGap(q, e)) + ((doorY(e) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}
const landing = (P: Plan, x: Exit): PRoom => P.rooms[P.cellRoom[P.grid.idx(...(x.land ?? x.spot))]] ?? P.rooms[x.door.a];

interface Site { H: ShopHost; b: Building; tenants: Business[]; ents: Entrance[]; generated: boolean }
function planOf({ H, b, ents, generated }: Site, L: InteriorLayout, f: InteriorFloor) {
  return new Plan(L, L.floors.indexOf(f), b, frameFor(f, footprintOf(b)), ents, generated, air(H.ctx, b, (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y));
}
function arrivals(S: Site, L: InteriorLayout, P: Plan) {
  const out: { e: Entrance; x: Exit; r: PRoom; who?: Business }[] = [];
  for (const e of S.ents) {
    if (!S.generated && entryFloor(L, S.ents, e, S.b.entrances) !== P.floor) continue;
    const x = S.H.exitFor ? S.H.exitFor(P, e) : exitOf(P, e);
    if (!x) continue;
    const r = landing(P, x);
    out.push({ e, x, r, who: holder(r.src, S.tenants) });
  }
  return out;
}

function behind(f: InteriorFloor, e: Entrance, from = 0.3, to = 6) {
  const rooms = f.rooms.filter((r) => r.kind !== 'void').map((r) => ({ r, size: polyArea(r.polygon) })).sort((m, n) => m.size - n.size);
  for (let d = from; d <= to; d += 0.3) {
    const [x, z] = ahead(e.at, e.yaw, -d), hit = rooms.find((q) => inPoly(q.r.polygon, x, z));
    if (hit) return { ...hit, d };
  }
  return undefined;
}
const fronts = (L: InteriorLayout, r: InteriorRoom, size = polyArea(r.polygon)) => isFrontRoom(r, normKind(r.kind, L.kind), size);

function seated(S: Site, L: InteriorLayout, s: ShopDoor) {
  const f = groundFloor(L), q = behind(f, s.door);
  if (q && holder(q.r, S.tenants) === s.t && fronts(L, q.r, q.size) && q.size >= 12) return true;
  return false;
}

function widen(S: Site, L: InteriorLayout, s: ShopDoor) {
  const f = groundFloor(L), q = behind(f, s.door);
  if (!q || q.size >= 30 || q.r.tenant !== s.t.id || q.r.polygon[0].length !== 4 || f.rooms.some((r) => r !== q.r && r.tenant === s.t.id)) return;
  const F = frameFor(f, footprintOf(S.b)), box = rectOf(F.polyToLocal(q.r.polygon)[0]);
  if (rArea(box) > q.size * 1.03) return;
  const [fx, fz] = yawForward(s.door.yaw - F.angle), alongX = Math.abs(fx) > Math.abs(fz);
  const deep = alongX ? rw(box) : rd(box), wide = alongX ? rd(box) : rw(box);
  for (const o of f.rooms) {
    if (o === q.r || !o.tenant || !fronts(L, o) || o.polygon.length !== 1) continue;
    const size = polyArea(o.polygon), p = F.polyToLocal(o.polygon), ob = rectOf(p[0]);
    if (size < 100 || !overlaps(inset(box, -0.1), ob)) continue;
    const cut: Rect = alongX ? { x0: box.x0, x1: box.x1, z0: ob.z0 - 1, z1: ob.z1 + 1 } : { x0: ob.x0 - 1, x1: ob.x1 + 1, z0: box.z0, z1: box.z1 };
    const span = alongX ? rd(ob) : rw(ob);
    if (span - wide > Math.max(6, s.width) || span < wide + 1) continue;
    const lo = alongX ? Math.abs(box.x0 - ob.x0) < 0.1 : Math.abs(box.z0 - ob.z0) < 0.1, hi = alongX ? Math.abs(box.x1 - ob.x1) < 0.1 : Math.abs(box.z1 - ob.z1) < 0.1;
    if (lo === hi) continue;
    if (alongX) { if (lo) cut.x0 -= 1; else cut.x1 += 1; } else if (lo) cut.z0 -= 1; else cut.z1 += 1;
    const P = new Partition(p, [cut.x0, cut.x1], [cut.z0, cut.z1]), parts = P.merge(P.pieces.map((c) => (inRect(cut, c.cx, c.cz) ? 1 : 0)));
    const rest = parts.get(0), got = parts.get(1);
    if (rest?.length !== 1 || got?.length !== 1) continue;
    const whole = unite(F.polyToLocal(q.r.polygon), got[0]);
    if (!whole || polyArea(whole) < deep * span * 0.97 || polyArea(rest[0]) < 60) continue;
    const mine = F.polyToWorld(whole);
    const others = [...S.ents, ...(blocks.get(S.b.id) ?? []).map((d) => d.door)].filter((e) => e !== s.door);
    if (others.some((e) => inPoly(mine, ...ahead(e.at, e.yaw, -1.5)) || edgeDist(mine, ...e.at) < 1.5)) continue;
    if (f.rooms.some((r) => r !== o && r.tenant === o.tenant && r.polygon[0].some((v) => edgeDist(mine, ...v) < 0.2))) continue;
    q.r.polygon = mine; o.polygon = F.polyToWorld(rest[0]);
    return;
  }
}

function relay(S: Site, L: InteriorLayout, list: ShopDoor[]): InteriorLayout {
  if (list.every((s) => seated(S, L, s))) return L;
  const g = generate({ building: S.b, tenants: S.tenants, homes: [], entrances: [...S.ents, ...list.map((s) => s.door)] }) as InteriorLayout;
  const was = L.floors.find((f) => !f.basement), now = g.floors?.find((f) => f.level === was?.level);
  if (!was || !now) return L;
  const N = normalise(g, was.y);
  if (!N || N.floors.length !== L.floors.length) return L;
  const low = groundFloor(N), extra = list.map((s) => s.door.at);
  low.openings = low.openings.filter((o) => o.kind !== 'exit' || !extra.some((p) => gap(p, o.at) < 3 && S.ents.every((e) => gap(e.at, o.at) > gap(p, o.at))));
  for (const s of list) widen(S, N, s);
  const score = (M: InteriorLayout) => list.filter((s) => seated(S, M, s)).length;
  if (score(N) <= score(L)) return L;
  const held = (M: InteriorLayout) => new Set(groundFloor(M).rooms.filter((r) => r.tenant && fronts(M, r)).map((r) => r.tenant));
  const kept = held(N);
  if ([...held(L)].some((t) => !kept.has(t))) return L;
  const A = arrivals(S, L, planOf(S, L, groundFloor(L))), B = arrivals(S, N, planOf(S, N, groundFloor(N)));
  const sort = (k: Kind) => (isCirculation(k) ? 'hall' : isBackstage(k) ? 'back' : 'room');
  const same = A.every((a) => {
    const n = B.find((q) => q.e === a.e);
    if (!n) return false;
    if (a.who) return n.who === a.who;
    return sort(a.r.kind) === sort(n.r.kind) && !n.who;
  });
  return same ? N : L;
}

function unite(A: Polygon, B: Polygon): Polygon | null {
  if (A.length !== 1 || B.length !== 1) return null;
  const pts: XZ[] = [];
  const snap = (p: XZ) => { const i = pts.findIndex((q) => gap(p, q) < 0.2); return i >= 0 ? i : pts.push(p) - 1; };
  const rings = [A[0], B[0]].map((r) => (area(r) < 0 ? r.slice().reverse() : r).map(snap));
  const edges = new Map<string, [number, number]>();
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const u = r[i], v = r[(i + 1) % r.length], len = gap(pts[u], pts[v]);
    if (u === v) continue;
    const mid = pts.map((p, k) => ({ k, ...segDist(p[0], p[1], pts[u], pts[v]) })).filter((q) => q.k !== u && q.k !== v && q.d < 0.15 && q.t * len > 0.1 && (1 - q.t) * len > 0.1).sort((m, n) => m.t - n.t).map((q) => q.k);
    const run = [u, ...mid, v];
    for (let j = 1; j < run.length; j++) {
      const back = `${run[j]},${run[j - 1]}`;
      if (edges.has(back)) edges.delete(back); else edges.set(`${run[j - 1]},${run[j]}`, [run[j - 1], run[j]]);
    }
  }
  const next = new Map<number, number>();
  for (const [u, v] of edges.values()) { if (next.has(u)) return null; next.set(u, v); }
  const start = next.keys().next().value;
  if (start === undefined) return null;
  const ring: XZ[] = [];
  let k = start;
  do { ring.push(pts[k]); const n = next.get(k); if (n === undefined || ring.length > next.size) return null; k = n; } while (k !== start);
  if (ring.length !== next.size || Math.abs(Math.abs(area(ring)) - polyArea(A) - polyArea(B)) > 1.5) return null;
  return [straighten(ring, 0.05)];
}

function absorb(S: Site, L: InteriorLayout, f: InteriorFloor, s: ShopDoor) {
  const q = behind(f, s.door, 0.3, 2);
  if (!q || q.size > 45 || q.r.tenant || q.r.name || q.r.unit || q.r.home || q.r.space || q.r.verified || normKind(q.r.kind, L.kind) !== 'storage') return false;
  let past: ReturnType<typeof behind>;
  for (let d = q.d + 0.3; d < q.d + 4.5; d += 0.3) { const o = behind(f, s.door, d, d); if (o && o.r !== q.r) { past = o; break; } }
  if (!past || holder(past.r, S.tenants) !== s.t || !fronts(L, past.r, past.size) || past.size < q.size * 2) return false;
  const i = L.floors.indexOf(f);
  if ([...(f.links ?? []), ...(L.floors[i - 1]?.links ?? [])].some((l) => inPoly(q.r.polygon, ...l.at))) return false;
  if (S.ents.some((e) => edgeDist(q.r.polygon, ...e.at) < 3)) return false;
  const joined = unite(past.r.polygon, q.r.polygon);
  if (!joined) return false;
  const gone = q.r.id, into = past.r.id;
  past.r.polygon = joined;
  f.rooms = f.rooms.filter((r) => r !== q.r);
  f.openings = f.openings.flatMap((o) => {
    if (!o.between?.includes(gone)) return [o];
    return o.between.includes(into) ? [] : [{ ...o, between: o.between.map((id) => (id === gone ? into : id)) }];
  });
  return true;
}

export function fit(H: ShopHost, b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, list: ShopDoor[]): ShopDoor[] {
  const S: Site = { H, b, tenants: H.tenants.get(b.id) ?? [], ents, generated }, f = groundFloor(L);
  fitShopExits(f, null);
  if (!list.length || f.basement || f.level !== 0 || f.under?.length || L.provenance?.status === 'fixture') return [];
  const P = planOf(S, L, f), was = arrivals(S, L, P);
  if (!was.length) return [];
  const W = (Q: Plan, x: Exit) => Q.frame.toWorld(...x.door.at);
  const served = (s: ShopDoor) => was.some((a) => a.who === s.t && isPublic(a.e) && (!namedFor(a.e.name, S.tenants, a.e.at) || namedFor(a.e.name, S.tenants, a.e.at) === s.t) && !COMMON.test(a.e.name ?? ''));
  const want = list.filter((s) => !served(s));
  if (!want.length) return [];
  const used = was.map((a) => W(P, a.x));
  const keep = { rooms: f.rooms.map((r) => [r, r.polygon] as const), openings: f.openings };
  let changed = false;
  for (const s of want) if (!seated(S, L, s) && absorb(S, L, f, s)) changed = true;
  const hosted = H.heroes.of(b.id);
  const attempt = (doors: ShopDoor[]) => {
    fitShopExits(f, { doors, tenants: S.tenants, used });
    const Q = planOf(S, L, f), now = arrivals(S, L, Q);
    const steady = was.every((a) => { const n = now.find((q) => q.e === a.e); return !!n && gap(W(Q, n.x), W(P, a.x)) < 0.3 && n.r.src.id === a.r.src.id; });
    const ok = doors.filter((s) => {
      const x = Q.exits.find((q) => q.out === s.door);
      if (!x || x.also?.length) return false;
      const r = landing(Q, x);
      if (!r.reached || holder(r.src, S.tenants) !== s.t || gap(x.spot, x.door.at) > 4) return false;
      return !hosted.some((h) => covers({ ...h.spec, partial: true }, { at: Q.frame.toWorld(...x.spot), level: f.level }));
    });
    return steady ? ok : [];
  };
  let ok = attempt(want);
  if (ok.length && ok.length < want.length) ok = attempt(ok);
  if (!ok.length) {
    fitShopExits(f, null);
    if (changed) { f.rooms = keep.rooms.map(([r, p]) => { r.polygon = p; return r; }); f.openings = keep.openings; }
    return [];
  }
  fitShopExits(f, { doors: ok, tenants: S.tenants, used });
  return ok;
}


let host: ShopHost | null = null;
const blocks = new Map<string, ShopDoor[]>();
const gone = new WeakSet<Entrance>(), mine = new WeakSet<Entrance>();

export function offerShopDoors(H: ShopHost) {
  host = H; blocks.clear();
  if (!H.ctx.services.signage) return;
  for (const id of H.tenants.keys()) {
    const b = H.ctx.geo.buildings.get(id);
    if (!b) continue;
    try {
      const list = candidates(H, b);
      if (!list.length) continue;
      for (const s of list) {
        const [x, z] = s.door.at;
        mine.add(s.door);
        H.doors.insert({ b, e: s.door, at: { x, y: H.ctx.geo.height(x, z), z } }, { minX: x, minZ: z, maxX: x, maxZ: z });
      }
      blocks.set(id, list);
    } catch (err) { console.warn(`[interiors] could not find shop doors in ${id}`, err); }
  }
}

export const shopDoorsOf = (id: string) => (blocks.get(id) ?? []).filter((s) => !gone.has(s.door));
export const withShopDoors = (id: string, list: Entrance[]) => (blocks.has(id) ? [...list, ...shopDoorsOf(id).map((s) => s.door)] : list);
export const withoutShopDoors = (list: Entrance[]) => (blocks.size && list.some((e) => mine.has(e)) ? list.filter((e) => !mine.has(e)) : list);
export function dropUnfit(near: Set<Threshold>) { if (blocks.size) for (const t of near) if (gone.has(t.e)) near.delete(t); }

export function seatShops(L: InteriorLayout, b: Building, ents: Entrance[]): InteriorLayout {
  const list = blocks.get(b.id);
  if (!host || !list || host.heroes.of(b.id).length) return L;
  try { return relay({ H: host, b, tenants: host.tenants.get(b.id) ?? [], ents, generated: true }, L, list); }
  catch (err) { console.warn(`[interiors] could not seat shops in ${b.id}`, err); return L; }
}

export function openShopDoors(b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, skip: boolean) {
  const list = blocks.get(b.id);
  if (!host || !list) return;
  let ok: ShopDoor[] = [];
  const H = host;
  if (!skip) try { ok = whileLaying(b, L, () => fit(H, b, L, ents, generated, list)); } catch (err) { console.warn(`[interiors] could not open shop doors in ${b.id}`, err); fitShopExits(groundFloor(L), null); }
  let moved = false;
  for (const s of list) {
    const off = !ok.includes(s);
    if (off === gone.has(s.door)) continue;
    moved = true;
    if (off) gone.add(s.door); else gone.delete(s.door);
  }
  if (moved) host.refresh?.();
}
