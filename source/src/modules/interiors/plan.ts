import { fitHalls } from './fix/gyms-halls.ts';
import { capCeilings } from './gen/shellfit-ceilings.ts';
import type { Building, Entrance, Opening, Polygon, XZ } from '../../core/data.ts';
import { fitGalleries } from './fix/gyms-galleries.ts';
import { SpatialHash, yawFromDir } from '../../core/geo.ts';
import { inBowl } from './fix/doorsigns-bowl.ts';
import { enterPlan } from './climb/closedoff-hook.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from './api.ts';
import { fitVehicleDoors } from './fix/access-vehicledoors.ts';
import { hostVehicles } from './indoor-cars.ts';
import { enclosedGarage } from './fix/windowfix-garage.ts';
import { freeFlats, routeFlats } from './fix/access-flats.ts';
import { tuckLinks } from './fix/entries-rooms.ts';
import { openRampCores, siteDecks } from './fix/garages-deck.ts';
import { fitPavilions } from './fix/onward-pavilions.ts';
import { lookOf, type Look } from './character.ts';
import { noEntry, smoothFloor } from './fix/walls-smooth.ts';
import { besideGivenUp, givenUp, streetWalls } from './climb/ownshops-held.ts';
import { Frame2, Grid, clamp, cleanPoly, inPoly, inRect, maxRect, polyArea, edgeDist, rCenter, rd, rectOf, rw, segDist, type Rect } from './geom.ts';
import { unveilSuites, veilSuites } from './climb/suites.ts';
import type { Item } from './furnish.ts';
import { openBehindGlass } from './fix/windowfix-glass.ts';
import { openShared, routeShared } from './fix/access-shared.ts';
import { openNecks } from './climb/necks-hook.ts';
import { dress } from './looks/bind.ts';
import { fitPlan } from './looks/rooms.ts';
import { easeDoors, easeForced } from './gen/ease.ts';
import { holdLid, keepLids, lidClear } from './climb/walkstair-lid.ts';
import { blockWells, freeWells, shutWells } from './climb/walkstair-plan.ts';
import { blockTall, freeTall, shutTall } from './climb/tall-draw.ts';
import { blindBeside, edgeBeside, openOnward } from './climb/beside-edge.ts';
import { keepTall } from './climb/tall-plan.ts';
import { freeLinks, openCores } from './fix/cores-landing.ts';
import { layWays, routeWays } from './fix/access-ways.ts';
import { openWalkups } from './fix/cores-walkup.ts';
import { markNear, spread } from './climb/prep-grid.ts';
import { byWell } from './climb/walkstair-plan.ts';
import { closeGarages } from './fix/access-garage.ts';
import { isLateLift, keptEntries, landBeside, lateLifts, liftOn, sparedBeside, fitNow, stackWaits, overBeside, overKept } from './climb/beside-plan.ts';
import { coreServes, keepCores, mendCores } from './climb/staircore-keep.ts';
import { coresJoin } from './climb/staircore-plan.ts';
import { breaches, reachApart, sealPartyWalls, upper } from './fix/partywalls-seal.ts';
import { openGrandStairs, rehouse } from './gen/stairs.ts';
import { seatInCores } from './fix/cores-seat.ts';
import { lowerEntries, tidyExits } from './fix/entries-exits.ts';
import { seatExits } from './gen/exitseat.ts';
import { holdExits } from './climb/hallentry-pin.ts';
import { lowEntries } from './low-entries.ts';
import { layHalls, routeRooms } from './fix/access-rooms.ts';
import { cutShopExits } from './climb/shopdoors-exits.ts';
import { slideShopDoors } from './fix/windowfix-shopdoor.ts';
import { slideExits } from './gen/inline-slide.ts';
import { doorY } from './threshold.ts';
import { fitGarageDoors } from './fix/access-garagedoors.ts';
import { glazeLowered } from './fix/exits-lower.ts';
import { inTallRoom } from './fix/shell-voids.ts';
import { KINDS, isCirculation, normKind, type Kind } from './kinds.ts';
import { holdDoors, walkApart } from './climb/uptenants-hold.ts';
import { closeBlindWindows } from './gen/rebuilt-windows.ts';

export const HALF = 0.08;
const CLEAR = 0.36;

export interface Cut { t0: number; t1: number; y0: number; y1: number; kind: Opening['kind'] }
export interface Wall { a: XZ; b: XZ; dx: number; dz: number; len: number; left: number; right: number; cuts: Cut[];   gap?: number }
export interface Door { at: XZ;   n: XZ; w: number; h: number; kind: Opening['kind']; a: number; b: number; wall: Wall; gap: number }
export interface PRoom {
  i: number; src: InteriorRoom; kind: Kind; poly: Polygon; box: Rect; area: number; inner: Rect;
  doors: Door[]; windows: Door[]; walls: Wall[]; spot: XZ; label: string; reached: boolean;
  h: number;
  look?: Look;
  faces?: { door: Door; room: number };
}
export interface PLink { kind: 'stairs' | 'elevator' | 'ramp'; at: XZ; spot: XZ; n: XZ; up: boolean; down: boolean; room: number }
export interface Exit { door: Door; spot: XZ; out: Entrance;   also?: Entrance[];   land?: XZ;   look?: XZ }

const isVoid = (r: InteriorRoom) => r.kind === 'void';
const isStage = (r: PRoom) => r.src.kind === 'stage';
const BACKSTAGE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'workshop', 'stairs', 'restroom', 'elevator', 'bathroom']);
export const isBackstage = (k: Kind) => BACKSTAGE.has(k);
const SHOPS = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'laundry', 'fitness', 'clinic']);
const PRIVATE = new Set<Kind>(['restroom', 'bathroom', 'elevator']);
const words = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(the|and|of|entrance|entry|door|store|shop)$/.test(w));
function sameName(a: string | undefined, b: string | undefined) {
  const A = words(a), B = words(b);
  if (!A.length || !B.length) return false;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  return s.every((w) => l.includes(w)) || (s[0] === l[0] && s.filter((w) => l.includes(w)).length * 3 >= s.length * 2);
}

const key2 = (a: number, b: number) => a * 100000 + b;

export function snapRooms(polys: Polygon[], tol: number): Polygon[] {
  const maps = [0, 1].map((ax) => {
    const w = new Map<number, number>();
    for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], along = Math.abs(a[1 - ax] - b[1 - ax]), off = Math.abs(a[ax] - b[ax]);
      const wt = off < 0.15 ? along + 0.01 : 0.01;
      w.set(a[ax], (w.get(a[ax]) ?? 0) + wt); w.set(b[ax], (w.get(b[ax]) ?? 0) + wt);
    }
    const vals = [...w.keys()].sort((p, q) => p - q), out = new Map<number, number>();
    for (let i = 0; i < vals.length;) {
      let j = i, s = 0, sw = 0, top = vals[i];
      while (j < vals.length && vals[j] - vals[i] <= tol) { const v = vals[j++], wt = w.get(v)!; s += v * wt; sw += wt; if (wt > w.get(top)!) top = v; }
      const m = tol > 0.05 ? s / sw : top;
      for (; i < j; i++) out.set(vals[i], m);
    }
    return out;
  });
  return polys.map((p) => cleanPoly(p.map((r) => r.map((q): XZ => [maps[0].get(q[0])!, maps[1].get(q[1])!])), 0.01) ?? p);
}

export function frameFor(f: InteriorFloor, fallback: Polygon): Frame2 {
  const ring = f.outline?.[0] ?? fallback[0], c = rCenter(rectOf(ring));
  const edges: [number, number][] = [];
  for (const r of f.rooms) for (const g of r.polygon) for (let i = 0; i < g.length; i++) {
    const a = g[i], b = g[(i + 1) % g.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 0.5) edges.push([Math.atan2(a[1] - b[1], b[0] - a[0]), l]);
  }
  if (!edges.length) return Frame2.of(ring);
  edges.sort((p, q) => q[1] - p[1]);
  const diff = (a: number, b: number) => Math.atan2(Math.sin(4 * (a - b)), Math.cos(4 * (a - b))) / 4;
  let best = diff(edges[0][0], 0);
  for (const w of [0.06, 0.02, 0.01]) {
    let s = 0, sw = 0;
    for (const [t, l] of edges) { const d = diff(t, best); if (Math.abs(d) < w) { s += d * l * l; sw += l * l; } }
    if (sw) best += s / sw;
  }
  if (Math.abs(best) < 0.002) best = 0;
  return new Frame2(c[0], c[1], best);
}

export function floorLabel(f: InteriorFloor) {
  const n = f.name?.trim();
  if (!n) return f.level < 0 ? 'Basement' : `Floor ${f.level + 1}`;
  return /^(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth|Ground|\w+teenth|Twentieth|Twenty\S*)$/i.test(n) ? `${n} Floor` : n;
}

export function clearHeight(L: InteriorLayout, i: number, generated: boolean) {
  const f = L.floors[i], next = L.floors[i + 1];
  let h = Number.isFinite(f.height) && f.height > 0 ? f.height : 3.2;
  if (!generated && next && !f.basement && !f.stack?.fitted && next.y > f.y && Math.abs(next.y - f.y - h) < 0.05) h -= 0.3;
  return lidClear(f, clamp(h, 2.5, 14));
}
function rise(L: InteriorLayout, i: number, r: InteriorRoom, h: number) {
  const airy = (f: InteriorFloor | undefined) => f?.rooms.filter((q) => isVoid(q) && q.polygon?.[0] && /open to|volume/i.test(`${q.name ?? ''} ${q.use ?? ''}`)) ?? [];
  if (!airy(L.floors[i + 1]).length) return h;
  const b = rectOf(r.polygon[0]), pts: XZ[] = [];
  for (let u = 0; u < 5; u++) for (let v = 0; v < 5; v++) { const x = b.x0 + ((u + 0.5) / 5) * rw(b), z = b.z0 + ((v + 0.5) / 5) * rd(b); if (inPoly(r.polygon, x, z)) pts.push([x, z]); }
  let top = h;
  for (let j = i + 1; j < L.floors.length && pts.length; j++) {
    const up = airy(L.floors[j]);
    if (pts.filter((p) => up.some((q) => inPoly(q.polygon, p[0], p[1]))).length < pts.length * 0.6) break;
    top += L.floors[j].height || 3.2;
  }
  return Math.min(top, Math.max(h, 20));
}

export const groundFloor = (L: InteriorLayout) => L.floors.find((f) => f.level === 0 && !f.basement) ?? L.floors.find((f) => !f.basement) ?? L.floors[0];

export interface Entry { floor: InteriorFloor; at: XZ; doors: Entrance[] }
const entryCache = new WeakMap<Entrance[], { floors: InteriorFloor[]; opens: unknown[]; list: Entry[] }>();
export function otherEntries(L: InteriorLayout, entrances: Entrance[], recorded: Entrance[] = []): Entry[] {
  const hit = entryCache.get(entrances);
  const kept = keptEntries(L, entrances);
  if (kept) return kept;
  if (hit?.floors === L.floors && L.floors.every((f, i) => f.openings === hit.opens[i])) return hit.list;
  const list: Entry[] = [], g = groundFloor(L), gi = L.floors.indexOf(g);
  const exits = (f: InteriorFloor | undefined) => (f?.openings ?? []).filter((o) => o?.kind === 'exit' && o.at);
  const low = exits(g), other = [L.floors[gi + 1], L.floors[gi - 1]].filter((f) => f && exits(f).length);
  const span = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const stood = new Map<Entrance, XZ>();
  if (other.length) for (const e of entrances) {
    const was = (recorded ?? []).filter((q) => q?.at && (!e.name || q.name === e.name)).sort((m, n) => span(m.at, e.at) - span(n.at, e.at))[0];
    if (was && span(was.at, e.at) < (e.name ? 15 : 18) && (e.name || doorY(e) !== undefined)) stood.set(e, was.at);
  }
  const off = (e: Entrance, o: Opening) => Math.min(span(o.at, e.at), span(o.at, stood.get(e) ?? e.at));
  const street = (e: Entrance) => (!e.kind || e.kind === 'storefront') && !/tunnel|bridge|link|connection|connector|walkway|passage|loft|\bvia\b/i.test(e.name ?? '');
  const beside = (f: InteriorFloor, o: Opening) => {
    let best: InteriorRoom | undefined, bd = 18;
    for (const q of f.rooms) if (!isVoid(q) && q.polygon?.[0]) { const d = edgeDist(q.polygon, o.at[0], o.at[1]) - (isCirculation(normKind(q.kind, L.kind)) ? 0.5 : 0); if (d < bd) { bd = d; best = q; } }
    return best;
  };
  const open = other.map((f) => ({ f, list: exits(f).filter((o) => {
    const first = entrances.slice().sort((m, n) => off(m, o) - off(n, o))[0];
    if (!first || !street(first) || off(first, o) >= 8) return false;
    const side = beside(f, o);
    return !!side && !BACKSTAGE.has(normKind(side.kind, L.kind));
  }) }));
  const holds = (f: InteriorFloor, e: Entrance) => f.rooms.some((q) => !isVoid(q) && q.polygon?.[0] && (inPoly(q.polygon, e.at[0], e.at[1]) || edgeDist(q.polygon, e.at[0], e.at[1]) < 5));
  if (other.length) for (const e of entrances) {
    if (!street(e)) continue;
    const gap = (o: Opening) => off(e, o);
    let best: { f: InteriorFloor; o: Opening } | undefined, bd = 8;
    for (const { f, list: ls } of open) for (const o of ls) {
      const side = e.kind === 'storefront' ? beside(f, o) : undefined, d = side && (sameName(e.name, side.name) || sameName(e.name, side.tenant)) && gap(o) < 16 ? gap(o) - 10 : gap(o);
      if (d < bd) { bd = d; best = { f, o }; }
    }
    if (!best) continue;
    bd = Math.max(0, bd);
    const near = low.length ? Math.min(...low.map(gap)) : 20;
    if (near < bd + 6) continue;
    if (best.f.basement && e.main && (e.steps ?? 0) > 0 && holds(g, e)) continue;
    const { f, o } = best, had = list.find((q) => q.floor === f && q.at === o.at);
    if (had) had.doors.push(e); else list.push({ floor: f, at: o.at, doors: [e] });
  }
  if (list.length && low.length) for (const e of entrances) {
    if (list.some((q) => q.doors.includes(e)) || !street(e) || low.some((o) => off(e, o) < 30)) continue;
    const q = list.find((n) => n.doors.some((d) => span(d.at, e.at) < 25));
    if (q) q.doors.push(e);
  }
  const floors = [...new Set(list.map((q) => q.floor))];
  const reach = (f: InteriorFloor, e: Entrance) => f.rooms.reduce((m, q) => (isVoid(q) || !q.polygon?.[0] ? m : Math.min(m, inPoly(q.polygon, e.at[0], e.at[1]) ? 0 : edgeDist(q.polygon, e.at[0], e.at[1]))), Infinity);
  if (floors.length) for (const e of entrances) {
    if (list.some((q) => q.doors.includes(e)) || (e.kind !== 'service' && !street(e))) continue;
    if (reach(g, e) < 12) continue;
    const f = floors.find((n) => holds(n, e));
    if (!f) continue;
    const had = list.find((q) => q.floor === f && span(q.at, e.at) < 8);
    if (had) had.doors.push(e); else list.push({ floor: f, at: e.at, doors: [e] });
  }
  lowEntries(L, g, entrances, list);
  lowerEntries(L, g, entrances, list);
  for (const q of list) q.doors.sort((m, n) => +!!n.main - +!!m.main);
  entryCache.set(entrances, { floors: L.floors, opens: L.floors.map((f) => f.openings), list });
  return list;
}
export const entryFloor = (L: InteriorLayout, entrances: Entrance[], e: Entrance | undefined, recorded?: Entrance[]) =>
  (e && otherEntries(L, entrances, recorded).find((q) => q.doors.some((d) => d === e || (d.at[0] === e.at[0] && d.at[1] === e.at[1])))?.floor) || groundFloor(L);

export const exitGap = (x: Exit, e: Entrance) => Math.min(...[x.out, ...(x.also ?? [])].map((d) => Math.hypot(d.at[0] - e.at[0], d.at[1] - e.at[1])));

function leadsHome(L: InteriorLayout, i: number, street: number, at: XZ, dead = new Set<InteriorRoom>()): boolean {
  const d = street > i ? 1 : -1, j = i + d;
  if (j === street) return true;
  if (sparedBeside(L.floors[j], at)) return true;
  const gap = (q: XZ) => Math.hypot(q[0] - at[0], q[1] - at[1]);
  const onward = (L.floors[d > 0 ? j : j - 1]?.links ?? []).filter((l) => !lateLifts.has(l)).map((l) => l.at).sort((p, q) => gap(p) - gap(q));
  const ahead = onward.filter((q) => gap(q) < 2.5);
  if (ahead.length && leadsHome(L, j, street, ahead[0], dead)) return true;
  if (onward.length <= (ahead.length ? 1 : 0)) return false;
  type R = { r: InteriorRoom; b: Rect; in: boolean };
  const rooms: R[] = L.floors[j].rooms.filter((r) => !isVoid(r) && r.polygon?.[0]?.length > 2).map((r) => ({ r, b: rectOf(r.polygon[0]), in: false }));
  const off = (q: R, [x, z]: XZ, max: number) => (!inRect(q.b, x, z, max) ? max : inPoly(q.r.polygon, x, z) ? 0 : Math.min(max, edgeDist(q.r.polygon, x, z)));
  const first = rooms.map((q) => ({ q, d: off(q, at, 4) })).filter((o) => o.d < 4).sort((m, n) => m.d - n.d)[0]?.q;
  if (!first || dead.has(first.r)) return false;
  const near = (A: R, B: R) => A.r.polygon[0].some((p) => off(B, p, 0.4) < 0.4);
  const body = [first]; first.in = true;
  for (const m of body) {
    if (onward.some((q) => q !== ahead[0] && off(m, q, 1) < 1 && leadsHome(L, j, street, q, dead))) return true;
    for (const n of rooms) if (!n.in && m.b.x0 < n.b.x1 + 0.4 && n.b.x0 < m.b.x1 + 0.4 && m.b.z0 < n.b.z1 + 0.4 && n.b.z0 < m.b.z1 + 0.4 && (near(m, n) || near(n, m))) { n.in = true; body.push(n); }
  }
  for (const m of body) dead.add(m.r);
  return false;
}

export class Plan {
  frame: Frame2; floor: InteriorFloor; index: number; height: number;
  rooms: PRoom[] = []; walls: Wall[] = []; doors: Door[] = []; windows: Door[] = []; exits: Exit[] = []; links: PLink[] = [];
  grid: Grid; cellRoom: Int32Array;   block: Uint8Array; reach: Uint8Array;
  root = -1; bounds: Rect;
  wings: number[] = [];
  private home: 'up' | 'down' | null = null;
  items: Item[] = [];
  private rh = new SpatialHash<PRoom>(12);

  private open: (x: number, z: number) => boolean;

  family?: 'historic' | 'modern';
  host: string;

  constructor(layout: InteriorLayout, index: number, b: Building, frame: Frame2, entrances: Entrance[], generated: boolean, open: (x: number, z: number) => boolean = () => true) {
    if (stackWaits(layout.floors[index])) fitNow(layout.floors[index]);
    keepLids(layout);
    if (!generated) openCores(layout, index, () => new Plan(layout, index, b, frame, entrances, false, open));
    if (givenUp(layout.floors[index])) [open, entrances] = besideGivenUp(layout.floors[index], open, entrances);
    if (!generated) enterPlan(b, entrances);
    this.open = open; this.finishes = layout.finishes; this.family = layout.looks?.trim; this.host = String(layout.kind || b.kind || '').toLowerCase();
    const f = (this.floor = layout.floors[index]);
    veilSuites(layout);
    hostVehicles(this, layout, index, b);
    this.index = index; this.frame = frame;
    layHalls(layout, index, frame);
    const next = layout.floors[index + 1], prev = layout.floors[index - 1];
    freeFlats(layout, index, frame);
    this.height = clearHeight(layout, index, generated);
    openShared(layout, index, frame);
    const asked = entrances;
    layWays(layout, index, frame, () => new Plan(layout, index, b, frame, entrances, false, open));

    keepCores(layout, index, frame);
    keepTall(f);
    let src = f.rooms.filter((r) => r?.polygon && cleanPoly(r.polygon, 0.01));
    if (!generated) src = openRampCores(src, layout, this.voids);
    if (src.some(isVoid) && !src.every(isVoid)) { for (const r of src) if (isVoid(r)) this.voids.add(r.id); src = src.filter((r) => !isVoid(r)); }
    let polys = snapRooms(src.map((r) => cleanPoly(frame.polyToLocal(cleanPoly(r.polygon, 0.01)!), 0.01) ?? frame.polyToLocal(r.polygon)), generated ? 0.02 : 0.16);
    if (!generated) polys = smoothFloor(polys, src);
    polys = edgeBeside(f, polys, frame, (i) => src[i].kind === 'void' || this.voids.has(src[i].id));
    polys.forEach((poly, i) => {
      const r = src[i];
      let kind = normKind(r.kind, layout.kind);
      const area = polyArea(poly);
      if (kind === 'hall' && !r.unit && area > 30) kind = 'lobby';
      const numbered = r.number && !(r.name ?? '').includes(r.number) ? `${r.number} ${r.name ?? KINDS[kind].label}` : r.name;
      const label = numbered || (kind === 'corridor' ? 'Corridor' : KINDS[kind].label);
      const pr: PRoom = { i, src: r, kind, poly, box: rectOf(poly[0]), area, inner: rectOf(poly[0]), doors: [], windows: [], walls: [], spot: [0, 0], label, reached: false, h: this.height };
      if (!generated) pr.look = lookOf(b, r, kind);
      if (r.space) pr.look = dress(r.space, pr.look, kind, this.height);
      if ((!generated || r.space) && kind !== 'reserved' && kind !== 'stairs' && kind !== 'elevator') {
        pr.h = Math.max(this.height, pr.look?.height ?? 0, area > 30 ? rise(layout, index, r, this.height) : 0);
      }
      this.rooms.push(pr); this.rh.insert(pr, { minX: pr.box.x0, minZ: pr.box.z0, maxX: pr.box.x1, maxZ: pr.box.z1 });
    });
    holdLid(this);
    const all = (this.bounds = rectOf(this.rooms.flatMap((r) => r.poly[0])));
    const span = rw(all) * rd(all);
    this.grid = new Grid(all, Math.max(0.2, Math.sqrt(span / 400000)), 3);
    this.cellRoom = new Int32Array(this.grid.n).fill(-1);
    this.block = new Uint8Array(this.grid.n);
    this.reach = new Uint8Array(this.grid.n);
    for (const r of this.rooms.slice().sort((p, q) => q.area - p.area)) this.grid.fill(r.poly, (k) => (this.cellRoom[k] = r.i));

    const moved = generated ? [] : otherEntries(layout, entrances, b.entrances);
    this.first = entrances.slice(0, 8);
    this.others = moved.filter((q) => q.floor === f);
    if (groundFloor(layout) === f && moved.length) entrances = entrances.filter((e) => !moved.some((q) => q.doors.includes(e)));
    this.buildWalls(generated ? 0.03 : 0.12);
    this.buildDoors(generated, !!f.basement);
    if (groundFloor(layout) === f) { this.addExits(entrances, generated, layout.kind); if (!generated) this.openVestibules(); }
    else if (this.others.length) { this.mendExits([...this.bound.values()].flat(), this.walls.filter((w) => (w.left < 0 || w.right < 0) && w.len >= 1.4 && !this.sealed(Math.max(w.left, w.right))), layout.kind ?? ''); this.openVestibules(); }
    seatExits(this, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    holdExits(this, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    fitVehicleDoors(this, layout, b, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    cutShopExits(this, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    fitGarageDoors(this, layout, b, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    slideShopDoors(this);
    slideExits(this, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    if (!f.basement && f.level >= 0 && !f.under?.length) this.buildWindows(b);
    fitHalls(this, layout, b);
    if (!generated) openWalkups(this, layout, (...a) => this.addCut(...a));
    if (groundFloor(layout) === f || upper.has(f)) sealPartyWalls(this, layout, b, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    routeRooms(this, layout, (...a) => this.addCut(...a));
    if (f.basement) glazeLowered(this, b.id, open);
    easeDoors(this);
    closeGarages(this);
    if (layout.looks) fitPlan(this, layout.looks);
    routeFlats(this, layout, (...a) => this.addCut(...a));
    holdDoors(this, () => ({ cut: (...a) => this.addCut(...a), bound: this.bound, through: this.through, arrivals: this.arrivals, given: entrances, open }));
    if (!generated) openGrandStairs(this);
    routeShared(this, layout, (...a) => this.addCut(...a));
    routeWays(this, layout, (...a) => this.addCut(...a));
    openOnward(this);
    shutTall(this);
    shutWells(this);
    shutTall(this);
    blindBeside(this);
    holdLid(this);
    this.markWalls();
    blockWells(this);
    blockTall(this);
    this.placeAccess(prev, next, entrances);
    const street = layout.floors.indexOf(groundFloor(layout));
    this.computeReach(generated && !givenUp(f)?.floor.length ? null : (at) => leadsHome(layout, index, street, this.frame.toWorld(at[0], at[1])), street);
    easeForced(this);
    this.finishAccess(!!next, !!prev, generated);
    if (!generated) seatInCores(this, layout);
    unveilSuites(layout, this);
    freeLinks(this, layout);
    freeWells(this);
    mendCores(this);
    freeTall(this);
    if (!generated) tidyExits(this, entrances, this.bound);
    closeBlindWindows(this, layout);
    siteDecks(this, layout, b, entrances, open);
    fitPavilions(this);
    fitGalleries(this, layout, b, generated);
    capCeilings(this);
    shutTall(this);
    shutWells(this);
    shutTall(this);
    blindBeside(this);
    blockWells(this);
    blockTall(this);
    holdLid(this);
    if (!generated) return openNecks(layout, this, () => new Plan(layout, index, b, frame, asked, generated, open));
  }

  roomAt(x: number, z: number) {
    let best = -1, ba = Infinity;
    for (const r of this.rh.query(x, z)) if (r.area < ba && inRect(r.box, x, z) && inPoly(r.poly, x, z)) { best = r.i; ba = r.area; }
    return best;
  }

  private buildWalls(tol: number) {
    const verts: XZ[] = [], vh = new Map<number, number[]>(), C = 1;
    const hk = (x: number, z: number) => key2(Math.floor(x / C), Math.floor(z / C));
    const near = (x: number, z: number, r: number, f: (v: number) => void) => {
      for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) vh.get(key2(i, j))?.forEach(f);
    };
    const weld = (p: XZ) => {
      let hit = -1, hd = tol;
      near(p[0], p[1], tol, (v) => { const d = Math.hypot(verts[v][0] - p[0], verts[v][1] - p[1]); if (d <= hd) { hd = d; hit = v; } });
      if (hit >= 0) return hit;
      const k = hk(p[0], p[1]);
      (vh.get(k) ?? vh.set(k, []).get(k)!).push(verts.length);
      return verts.push(p) - 1;
    };
    const spatial = new SpatialHash<number>(4);
    const rings = this.rooms.map((r) => ({ r: r.i, rings: r.poly.map((g) => g.map(weld).filter((v, i, a) => v !== a[(i + a.length - 1) % a.length])) }));
    verts.forEach((v, i) => spatial.insert(i, { minX: v[0], minZ: v[1], maxX: v[0], maxZ: v[1] }));
    const segs = new Map<number, { a: number; b: number; l: number; r: number }>();
    for (const { r, rings: rs } of rings) for (const g of rs) for (let i = 0; i < g.length; i++) {
      const ia = g[i], ib = g[(i + 1) % g.length], A = verts[ia], B = verts[ib], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const on: [number, number][] = [[0, ia], [1, ib]];
      for (const v of spatial.query((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, L / 2 + tol)) {
        if (v === ia || v === ib) continue;
        const s = segDist(verts[v][0], verts[v][1], A, B);
        if (s.d <= tol && s.t * L > tol * 0.5 && (1 - s.t) * L > tol * 0.5) on.push([s.t, v]);
      }
      on.sort((p, q) => p[0] - q[0]);
      for (let k = 0; k + 1 < on.length; k++) {
        const u = on[k][1], w = on[k + 1][1], fwd = u < w, id = fwd ? u * 1e6 + w : w * 1e6 + u;
        let s = segs.get(id);
        if (!s) segs.set(id, (s = { a: fwd ? u : w, b: fwd ? w : u, l: -1, r: -1 }));
        if (fwd) s.l = r; else s.r = r;
      }
    }
    type E = { a: number; b: number; l: number; r: number; gap: number; used: boolean };
    const es: E[] = [];
    for (const s of segs.values()) {
      if (s.l === s.r) continue;
      const A = verts[s.a], B = verts[s.b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L, mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
      let { l, r } = s, gap = 0;
      if (l < 0 || r < 0) {
        const own = Math.max(l, r), sg = l < 0 ? 1 : -1;
        for (const d of [0.05, 0.2, 0.4, 0.65]) {
          const o = this.roomAt(mx + nx * sg * d, mz + nz * sg * d);
          if (o < 0 || o === own) continue;
          if (l < 0) l = o; else r = o;
          gap = d === 0.05 && inPoly(this.rooms[o].poly, mx - nx * sg * 0.3, mz - nz * sg * 0.3) ? -1 : d + 0.2;
          break;
        }
      }
      es.push({ a: s.a, b: s.b, l, r, gap, used: false });
    }
    const at = new Map<number, E[]>();
    for (const e of es) for (const v of [e.a, e.b]) (at.get(v) ?? at.set(v, []).get(v)!).push(e);
    for (const e of es) {
      if (e.used) continue;
      e.used = true;
      let A = e.a, B = e.b;
      const dx0 = verts[B][0] - verts[A][0], dz0 = verts[B][1] - verts[A][1], L0 = Math.hypot(dx0, dz0);
      const extend = (end: number, dir: number) => {
        for (;;) {
          const list = at.get(end)!;
          if (list.length !== 2) return end;
          const o = list.find((q) => !q.used);
          if (!o || !!o.gap !== !!e.gap) return end;
          const same = o.l === e.l && o.r === e.r, rev = o.l === e.r && o.r === e.l;
          const nxt = o.a === end ? o.b : o.a, fwd = (o.a === end) === dir > 0;
          if (!(fwd ? same : rev)) return end;
          const ex = verts[nxt][0] - verts[end][0], ez = verts[nxt][1] - verts[end][1], cr = (dx0 * ez - dz0 * ex) / L0 / Math.hypot(ex, ez);
          if (Math.abs(cr) > 0.01 || (dx0 * ex + dz0 * ez) * dir < 0) return end;
          o.used = true; e.gap = Math.max(e.gap, o.gap); end = nxt;
        }
      };
      B = extend(B, 1); A = extend(A, -1);
      const a = verts[A], b = verts[B], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const w: Wall = { a, b, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, left: e.l, right: e.r, cuts: [] };
      if (e.gap > 0) w.gap = e.gap;
      this.walls.push(w);
    }
  }

  private addCut(w: Wall, t: number, width: number, kind: Opening['kind'], h?: number, margin = 0.12): Door | null {
    if (w.len - margin * 2 < Math.min(width, 1)) margin = 0;
    width = Math.min(width, w.len - margin * 2);
    if (width < 0.75) return null;
    t = clamp(t, width / 2 + margin, w.len - width / 2 - margin);
    const t0 = t - width / 2, t1 = t + width / 2;
    if (w.cuts.some((c) => c.t0 < t1 + 0.05 && c.t1 > t0 - 0.05)) return null;
    const hh = Math.min(h ?? (kind === 'open' ? Math.min(this.height, width > 4 ? this.height : 2.7) : kind === 'exit' ? 2.4 : 2.2), this.height);
    w.cuts.push({ t0, t1, y0: 0, y1: hh, kind });
    const leftIn = w.left >= 0 && (w.right < 0 || !isCirculation(this.rooms[w.left].kind) || isCirculation(this.rooms[w.right].kind));
    const sg = leftIn ? 1 : -1;
    const d: Door = { at: [w.a[0] + w.dx * t, w.a[1] + w.dz * t], n: [-w.dz * sg, w.dx * sg], w: width, h: hh, kind, a: leftIn ? w.left : w.right, b: leftIn ? w.right : w.left, wall: w, gap: w.gap ?? 0 };
    this.doors.push(d);
    this.rooms[d.a].doors.push(d);
    if (d.b >= 0) this.rooms[d.b].doors.push(d);
    return d;
  }

  private sealed(i: number) { return i >= 0 && this.rooms[i].kind === 'reserved'; }

  private buildDoors(generated: boolean, basement: boolean) {
    const wh = new SpatialHash<Wall>(8), ids = new Map(this.rooms.map((r) => [r.src.id, r.i]));
    for (const w of this.walls) wh.insert(w, rectOfB(w));
    const parent = this.rooms.map((r) => r.i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const join = (d: Door | null) => { if (d && d.b >= 0) parent[find(d.a)] = find(d.b); return d; };
    for (const w of this.walls) if (w.left >= 0 && w.right >= 0 && !w.gap) {
      const A = this.rooms[w.left].kind, B = this.rooms[w.right].kind;
      if ((A === 'corridor' || A === 'lobby') && (B === 'corridor' || B === 'lobby') && (generated || (A === B)) && w.len > 1) join(this.addCut(w, w.len / 2, w.len, 'open', this.height, 0));
    }
    if (!generated) this.openStages(join);
    const authoredWindows: { w: Wall; t: number; width: number }[] = [];
    for (const o of this.floor.openings ?? []) {
      if (!o?.at) continue;
      const [x, z] = this.frame.toLocal(o.at[0], o.at[1]), kind = o.kind ?? 'door', ext = kind === 'exit' || kind === 'window';
      const entry = kind === 'exit' ? this.others.find((q) => q.at === o.at) : undefined;
      if ((basement && ext && !entry) || o.between?.some((id) => this.voids.has(id))) continue;
      const pair = o.between?.map((id) => ids.get(id)).filter((i) => i !== undefined) as number[] | undefined;
      let best: Wall | null = null, bs = ext ? 4 : 1.6, bt = 0;
      for (const w of wh.query(x, z, ext ? 4 : 2)) {
        if ((w.left < 0 || w.right < 0) !== ext || this.sealed(w.left) || this.sealed(w.right)) continue;
        if (pair?.length === 2 && !(pair.includes(w.left) && pair.includes(w.right))) continue;
        if (w.len < (ext ? 1.2 : 0.8)) continue;
        const s = segDist(x, z, w.a, w.b), sc = s.d + (w.len < 1.2 ? 0.4 : 0);
        if (sc < bs) { bs = sc; best = w; bt = s.t * w.len; }
      }
      if (!best) { if (entry) this.pending.push(entry); continue; }
      const width = Number(o.width) || 1.2;
      if (kind === 'window') { authoredWindows.push({ w: best, t: bt, width }); continue; }
      const m = best.left, n = best.right;
      if (kind !== 'exit' && !generated && this.doors.some((d) => (this.rooms[d.a]?.faces?.door === d || this.rooms[d.b]?.faces?.door === d) && (d.a === m || d.b === m) && (d.a === n || d.b === n))) continue;
      if (kind !== 'exit' && this.doors.some((d) => d.wall === best && Math.hypot(d.at[0] - x, d.at[1] - z) < d.w / 2 + 0.5)) continue;
      const cut = join(this.addCut(best, bt, kind === 'door' ? clamp(width, 1.2, 3) : kind === 'exit' ? clamp(width, 1.3, 3) : Math.max(width, 1.2), kind, o.height));
      if (entry && cut) this.bind(cut, entry.doors);
      else if (entry) this.pending.push(entry);
    }
    for (const q of this.others) if (!this.floor.openings?.some((o) => o?.at === q.at)) this.pending.push(q);
    for (const q of this.pending) {
      const [x, z] = this.frame.toLocal(q.at[0], q.at[1]), gap = (d: Door) => Math.hypot(d.at[0] - x, d.at[1] - z);
      let door: Door | null = this.doors.filter((d) => d.kind === 'exit' && gap(d) < 6).sort((m, n) => gap(m) - gap(n))[0] ?? null;
      const close = this.walls.filter((w) => w.left < 0 !== w.right < 0 && !this.sealed(Math.max(w.left, w.right))).map((w) => ({ w, ...segDist(x, z, w.a, w.b) })).filter((c) => c.d < 20);
      const cost = (c: { w: Wall; d: number }) => { const q = this.sideOf(c.w); return c.d + (BACKSTAGE.has(q.kind) ? 10 : isCirculation(q.kind) || q.area > 200 ? -3 : 0); };
      close.sort((m, n) => cost(m) - cost(n));
      for (const c of close) if ((door ??= this.addCut(c.w, c.t * c.w.len, 2, 'exit'))) break;
      door ??= this.doors.filter((d) => d.kind === 'exit').sort((m, n) => gap(m) - gap(n))[0] ?? null;
      if (door) this.bind(door, q.doors);
    }
    this.given = authoredWindows;
    const pairs = this.walls.filter((w) => w.left >= 0 && w.right >= 0 && !this.sealed(w.left) && !this.sealed(w.right) && w.len >= 0.8);
    const score = (w: Wall) => {
      const A = this.rooms[w.left], B = this.rooms[w.right];
      let s = Math.min(w.len, 6);
      if (isCirculation(A.kind) || isCirculation(B.kind)) s += 20;
      if (A.src.unit && A.src.unit === B.src.unit) s += 30; else if (A.src.unit && B.src.unit) s -= 25;
      for (const k of [A.kind, B.kind]) if (k === 'bathroom' || k === 'restroom' || k === 'elevator' || k === 'mechanical' || k === 'storage') s -= 10;
      return s;
    };
    pairs.sort((p, q) => score(q) - score(p));
    for (const w of pairs) {
      if (find(w.left) === find(w.right)) continue;
      const inn = isCirculation(this.rooms[w.left].kind) ? this.rooms[w.right] : this.rooms[w.left], def = KINDS[inn.kind];
      const open = !!def.open && (isCirculation(this.rooms[w.left].kind) || isCirculation(this.rooms[w.right].kind));
      const width = open ? clamp(w.len * 0.5, 1.6, 4) : def.door ?? 1.3;
      for (const f of [0.5, 0.25, 0.75]) if (join(this.addCut(w, w.len * f, width, open ? 'open' : 'door'))) break;
    }
    for (const d of this.doors.slice()) if (d.gap) for (const w of wh.query(d.at[0], d.at[1], d.w)) {
      if (w === d.wall || !w.gap || Math.abs(w.dx * d.wall.dx + w.dz * d.wall.dz) < 0.95) continue;
      if (!((w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a))) continue;
      const s = segDist(d.at[0], d.at[1], w.a, w.b);
      if (s.d > d.gap + 0.2) continue;
      const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz;
      w.cuts.push({ t0: Math.max(0, t - d.w / 2), t1: Math.min(w.len, t + d.w / 2), y0: 0, y1: d.h, kind: d.kind });
    }
  }
  private bound = new Map<Door, Entrance[]>();
  private others: Entry[];
  private first: Entrance[];
  private pending: Entry[] = [];
  private bind(d: Door, list: Entrance[]) {
    this.bound.set(d, [...(this.bound.get(d) ?? []), ...list].sort((m, n) => +!!n.main - +!!m.main));
  }
  private isBound(e: Entrance) { for (const l of this.bound.values()) if (l.includes(e)) return true; return false; }
  ceilOf(r: PRoom) { return (r.look?.ceiling || r.src.ceilingMaterial || (r.src.finish && this.finishes?.[r.src.finish]?.ceiling) || '').toLowerCase(); }
  private finishes: InteriorLayout['finishes'];
  private voids = new Set<string>();
  private entries = new Set<Door>();
  private given: { w: Wall; t: number; width: number }[] = [];

  private openStages(join: (d: Door | null) => unknown) {
    const rank = (k: Kind) => (k === 'theater' || k === 'lecture' ? 3 : k === 'worship' || k === 'music' ? 2 : ['ballroom', 'cafe', 'dining', 'bar', 'restaurant', 'lobby', 'concourse', 'lounge'].includes(k) ? 1 : 0);
    for (const s of this.rooms) {
      if (!isStage(s)) continue;
      const word = /(\w+) stage$/i.exec(s.src.name ?? '')?.[1].toLowerCase();
      let best: { w: Wall; o: PRoom; sc: number } | undefined;
      for (const w of this.walls) {
        if ((w.left !== s.i && w.right !== s.i) || w.left < 0 || w.right < 0 || w.gap || w.len < 3) continue;
        const o = this.rooms[w.left === s.i ? w.right : w.left];
        if (isStage(o) || !rank(o.kind)) continue;
        const named = !!word && (o.src.name ?? '').toLowerCase().includes(word);
        const sc = (named ? 5000 : 0) + rank(o.kind) * 1000 + o.area * 0.1 + w.len * 10;
        if (!best || sc > best.sc) best = { w, o, sc };
      }
      if (!best) continue;
      const { w, o } = best, width = Math.min(w.len - 0.8, w.len * 0.9, 26), h = Math.max(s.h, o.h);
      s.h = o.h = h;
      const top = Math.max(this.height, h > this.height + 1 ? Math.min(h - 1.5, Math.max(this.height, h * 0.75, 7)) : this.height);
      const d = this.addCut(w, w.len / 2, width, 'open', this.height);
      if (!d) continue;
      d.h = top; w.cuts[w.cuts.length - 1].y1 = top;
      join(d);
      s.faces = { door: d, room: o.i };
      if (!o.faces || o.faces.door.w < d.w) o.faces = { door: d, room: s.i };
    }
  }

  private sideOf(w: Wall) { return this.rooms[w.left >= 0 ? w.left : w.right]; }
  private addExits(entrances: Entrance[], generated: boolean, kind = '') {
    const exits = () => this.doors.filter((d) => d.kind === 'exit');
    const outer = streetWalls(this, this.walls.filter((w) => (w.left < 0 || w.right < 0) && w.len >= 1.4 && !this.sealed(Math.max(w.left, w.right))));
    if (!generated) { this.shopDoors(entrances, outer); this.mendExits(entrances, outer, kind); }
    const add = (x: number, z: number) => {
      let best: Wall | undefined, bs = Infinity, bt = 0;
      for (const w of outer) {
        const s = segDist(x, z, w.a, w.b), k = this.rooms[Math.max(w.left, w.right)].kind;
        const sc = s.d + (isCirculation(k) ? -4 : BACKSTAGE.has(k) ? 10 : 0);
        if (sc < bs && !noEntry(this, w)) { bs = sc; best = w; bt = s.t * w.len; }
      }
      if (best && (bs < 12 || !exits().length)) this.addCut(best, bt, 1.6, 'exit');
    };
    this.first.forEach((e) => {
      if (this.isBound(e) || !entrances.includes(e)) return;
      const [x, z] = this.frame.toLocal(e.at[0], e.at[1]);
      const gap = (d: Door) => Math.hypot(d.at[0] - x, d.at[1] - z);
      if (generated) { if (!exits().some((d) => gap(d) < 4)) add(x, z); return; }
      if (exits().some((d) => gap(d) < (e.main ? 15 : 30) && !BACKSTAGE.has(this.rooms[d.a].kind))) return;
      if (e.main && !outer.some((w) => isCirculation(this.rooms[Math.max(w.left, w.right)].kind) && segDist(x, z, w.a, w.b).d < 5)) {
        const score = (d: Door) => gap(d) + (this.rooms[d.a].kind === 'lobby' || d.w > 2.2 ? -8 : 0);
        const lead = exits().filter((d) => !this.bound.has(d) && isCirculation(this.rooms[d.a].kind) && gap(d) < 40).sort((p, q) => score(p) - score(q))[0];
        if (lead) { this.bind(lead, [e]); return; }
      }
      if (!exits().some((d) => gap(d) < (e.main ? 15 : 30))) add(x, z);
    });
    if (!exits().length && this.rooms[0]) add(...rCenter(this.rooms[0].box));
    if (!generated) { this.admitFronts(entrances, outer); this.mendExits(entrances, outer, kind); }
  }

  private shopDoors(entrances: Entrance[], outer: Wall[]) {
    const same = (a: PRoom, b: PRoom) => a === b || (!!a.src.tenant && a.src.tenant === b.src.tenant);
    const shop = (r: PRoom) => !BACKSTAGE.has(r.kind) && r.kind !== 'garage' && (!!r.src.tenant || SHOPS.has(r.kind));
    for (const e of entrances.filter((q) => q.kind === 'storefront')) {
      const [x, z] = this.frame.toLocal(e.at[0], e.at[1]), far = (p: XZ) => Math.hypot(p[0] - x, p[1] - z);
      const yaw = (Number(e.yaw) || 0) - this.frame.angle, ix = Math.sin(yaw), iz = Math.cos(yaw);
      const named = (r: PRoom) => !BACKSTAGE.has(r.kind) && (sameName(e.name, r.src.name) || sameName(e.name, r.src.tenant));
      type C = { w: Wall; r: PRoom; d: number; t: number };
      const by = new Map<PRoom, C>();
      for (const w of outer) {
        const r = this.sideOf(w);
        if (!shop(r) && !named(r)) continue;
        const s = segDist(x, z, w.a, w.b);
        if (s.d < (named(r) ? 8 : 3) && s.d < (by.get(r)?.d ?? Infinity)) by.set(r, { w, r, d: s.d, t: s.t * w.len });
      }
      let ahead: PRoom | undefined;
      for (let t = 0.5; t <= 5 && !ahead; t += 0.5) { const r = this.rooms[this.roomAt(x + ix * t, z + iz * t)]; if (r && !BACKSTAGE.has(r.kind) && r.kind !== 'garage' && Math.min(rw(r.box), rd(r.box)) > 1.6) ahead = r; }
      if (ahead && shop(ahead) && !by.has(ahead)) for (const w of outer) if (this.sideOf(w) === ahead) { const s = segDist(x, z, w.a, w.b); if (s.d < 5 && s.d < (by.get(ahead)?.d ?? Infinity)) by.set(ahead, { w, r: ahead, d: s.d, t: s.t * w.len }); }
      const all = [...by.values()].sort((m, n) => m.d - n.d), front = (ahead && by.get(ahead)) ?? all.find((c) => c.d < 3);
      const own = all.find((c) => named(c.r));
      const pick = own && (!front || same(own.r, front.r) || own.d < 2.5) ? (front && same(own.r, front.r) ? front : own) : ahead && !shop(ahead) && front && front.r !== ahead && !own ? undefined : front;
      if (!pick) continue;
      const had = this.doors.filter((d) => d.kind === 'exit' && same(this.rooms[d.a], pick.r) && far(d.at) < 25).sort((m, n) => far(m.at) - far(n.at))[0];
      let owner: Entrance | undefined;
      if (had && !this.bound.has(had)) {
        const w = this.frame.toWorld(had.at[0], had.at[1]), off = (o: Entrance) => Math.hypot(o.at[0] - w[0], o.at[1] - w[1]);
        owner = entrances.find((o) => o !== e && o.kind !== 'storefront' && !this.isBound(o) && off(o) < far(had.at) && off(o) < 8);
      }
      if (owner && far(had!.at) < 15) { this.bind(had!, [e, owner]); continue; }
      const door = (had && !owner ? had : null) ?? this.addCut(pick.w, pick.t, 1.6, 'exit') ?? this.addCut(pick.w, pick.w.len / 2, 1.4, 'exit');
      if (door) this.bind(door, [e]);
    }
  }

  private mendExits(entrances: Entrance[], outer: Wall[], kind: string) {
    const bad = (r: PRoom, e: Entrance | undefined) => {
      if (PRIVATE.has(r.kind)) return !/kiosk|restroom|bathhouse/.test(kind) && r.area <= 80 && wet < total / 2;
      if (!e || (e.kind && e.kind !== 'storefront')) return false;
      if (dorm && (r.kind === 'dorm' || r.kind === 'laundry' || r.kind === 'storage')) return e.kind !== 'storefront';
      if (!e.main && e.kind !== 'storefront') return false;
      if (r.kind === 'locker') return r.area < 150 && !r.src.name;
      return (r.kind === 'kitchen_pro' || r.kind === 'storage' || r.kind === 'mechanical') && r.area < 60 && !r.src.name;
    };
    const total = this.rooms.reduce((s, r) => s + r.area, 0), wet = this.rooms.reduce((s, r) => s + (PRIVATE.has(r.kind) ? r.area : 0), 0);
    const dorm = /dorm|residence/.test(kind), works = /warehouse|workshop|garage|auto|storage|util|agri|farm/.test(kind);
    const world = (d: Door) => this.frame.toWorld(d.at[0], d.at[1]), apart = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const nearestOut = (d: Door, max: number) => entrances.filter((e) => apart(e.at, world(d)) < max).sort((m, n) => apart(m.at, world(d)) - apart(n.at, world(d)))[0];
    for (const d of this.doors.filter((q) => q.kind === 'exit')) {
      if (this.through.has(d)) continue;
      const r = this.rooms[d.a], tied = this.bound.get(d), e: Entrance | undefined = tied?.[0] ?? nearestOut(d, 25);
      if (!bad(r, e)) continue;
      const service = !PRIVATE.has(r.kind), wing = this.joined(r.i), halls = [...wing].some((i) => isCirculation(this.rooms[i].kind));
      const score = (q: PRoom, dist: number) => {
        if (q === r || !wing.has(q.i) || q.area < 12 || q.kind === 'locker' || q.kind === 'garage' || q.kind === 'bedroom' || (q.kind === 'dorm' && halls)) return Infinity;
        if (BACKSTAGE.has(q.kind) && !(works && !service && (q.kind === 'workshop' || q.kind === 'storage'))) return Infinity;
        const mine = !!e?.name && (sameName(e.name, q.src.name) || sameName(e.name, q.src.tenant)), open = isCirculation(q.kind) || SHOPS.has(q.kind);
        if (dist > (mine ? 40 : service ? 12 : 25) || (service && !mine && !open && !(r.kind === 'locker' && q.area > 100))) return Infinity;
        return dist - (mine ? 30 : 0) - (isCirculation(q.kind) ? 4 : open ? 2 : 0) - Math.min(3, q.area / 50);
      };
      if (dorm && service) {
        const hall = this.rooms.filter((o) => isCirculation(o.kind) && wing.has(o.i)).map((o) => ({ o, g: edgeDist(o.poly, d.at[0], d.at[1]) })).filter((c) => c.g < 10).sort((m, n) => m.g - n.g)[0];
        if (hall) this.through.set(d, hall.o.i);
        continue;
      }
      let to: Door | null = null, wall: { w: Wall; t: number } | undefined, bs = Infinity;
      for (const o of this.doors) if (o.kind === 'exit') { const s = score(this.rooms[o.a], apart(o.at, d.at)) - 3; if (s < bs) { bs = s; to = o; } }
      const roomy = (w: Wall, t: number) => {
        const sg = w.left >= 0 ? 1 : -1, at = clamp(t, 0.8, w.len - 0.8);
        return [-0.5, 0, 0.5].every((o) => [0.5, 1.2, 1.8].every((s) => this.roomAt(w.a[0] + w.dx * (at + o) - w.dz * sg * s, w.a[1] + w.dz * (at + o) + w.dx * sg * s) === this.sideOf(w).i));
      };
      for (const w of outer) { const g = segDist(d.at[0], d.at[1], w.a, w.b), s = score(this.sideOf(w), g.d) + (roomy(w, g.t * w.len) ? 0 : w.len >= 3 ? 4 : 20); if (s < bs) { bs = s; wall = { w, t: roomy(w, g.t * w.len) ? g.t * w.len : w.len / 2 }; } }
      const cut = wall && (this.addCut(wall.w, wall.t, Math.max(1.4, d.w), 'exit') ?? this.addCut(wall.w, wall.w.len / 2, 1.4, 'exit'));
      const shared = !cut && !!to;
      to = cut || to;
      if (!to) {
        const q = this.rooms.map((o) => ({ o, s: score(o, edgeDist(o.poly, d.at[0], d.at[1])) })).filter((c) => c.s < Infinity).sort((m, n) => m.s - n.s)[0];
        if (q) this.through.set(d, q.o.i);
        continue;
      }
      const had: Entrance | undefined = shared ? nearestOut(to, 6) : undefined, prior = this.bound.get(to) ?? (had && had !== e && !this.isBound(had) ? [had] : []);
      const users = this.doors.filter((o) => o.kind === 'exit'), uses = (n: Entrance) => users.reduce((m, o) => (apart(n.at, world(o)) < apart(n.at, world(m)) ? o : m));
      const list = [...(tied ?? []), ...entrances.filter((n) => !this.isBound(n) && !prior.includes(n) && apart(n.at, world(d)) < 30 && uses(n) === d).sort((m, n) => apart(m.at, world(d)) - apart(n.at, world(d)))];
      this.doors = this.doors.filter((q) => q !== d);
      r.doors = r.doors.filter((q) => q !== d);
      d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || apart([d.wall.a[0] + d.wall.dx * (c.t0 + c.t1) / 2, d.wall.a[1] + d.wall.dz * (c.t0 + c.t1) / 2], d.at) > 0.01);
      this.bound.delete(d);
      if (list.length) this.bound.set(to, [...prior, ...list]);
    }
  }
  private through = new Map<Door, number>();
  private joined(i: number) { const seen = new Set([i]); for (const k of seen) for (const d of this.rooms[k].doors) if (d.b >= 0) seen.add(d.a === k ? d.b : d.a); return seen; }

  private admitFronts(entrances: Entrance[], outer: Wall[]) {
    const parent = this.rooms.map((r) => r.i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (const w of this.walls) if (w.left >= 0 && w.right >= 0 && !this.sealed(w.left) && !this.sealed(w.right)) parent[find(w.left)] = find(w.right);
    const served = new Set(this.doors.filter((d) => d.kind === 'exit').map((d) => find(d.a))), bare = new Map<number, number>();
    for (const r of this.rooms) if (!served.has(find(r.i)) && !this.sealed(r.i)) bare.set(find(r.i), (bare.get(find(r.i)) ?? 0) + r.area);
    if (!bare.size) return;
    for (const e of entrances) {
      const [x, z] = this.frame.toLocal(e.at[0], e.at[1]);
      let best: Wall | undefined, bd = 3, bt = 0;
      for (const w of outer) { const s = segDist(x, z, w.a, w.b); if (s.d < bd) { bd = s.d; best = w; bt = s.t * w.len; } }
      if (!best || this.isBound(e)) continue;
      const i = Math.max(best.left, best.right), c = find(i);
      if (BACKSTAGE.has(this.rooms[i].kind) || (bare.get(c) ?? 0) < 30) continue;
      const d = this.addCut(best, bt, 1.6, 'exit');
      if (d) bare.delete(c);
    }
  }

  private arrivals = new Map<Door, { at: XZ; n: XZ; room: number }>();
  private openVestibules() {
    for (const d of this.doors.slice()) {
      if (d.kind !== 'exit' || d.w < 2.2 || this.rooms[d.a].kind !== 'corridor') continue;
      for (let t = 0.5; t < 16; t += 0.25) {
        const x = d.at[0] + d.n[0] * t, z = d.at[1] + d.n[1] * t, i = this.roomAt(x, z);
        if (i === d.a) continue;
        const r = this.rooms[i];
        if (!r || r.kind !== 'lobby' || !/entrance|vestibule|foyer|lobby/i.test(`${r.src.name ?? ''} ${r.src.kind}`)) break;
        const w = this.walls.find((q) => !q.gap && ((q.left === d.a && q.right === i) || (q.right === d.a && q.left === i)) && segDist(x, z, q.a, q.b).d < 0.6);
        if (!w || w.len < 3) break;
        const along = segDist(x, z, w.a, w.b).t * w.len;
        const open = this.doors.find((q) => q.wall === w && Math.hypot(q.at[0] - x, q.at[1] - z) < q.w / 2 + 0.3) ?? this.addCut(w, along, 3.6, 'open', Math.min(this.height, 3.2));
        if (open) this.arrivals.set(d, { at: [open.at[0] + d.n[0] * 2, open.at[1] + d.n[1] * 2], n: [d.n[0], d.n[1]], room: i });
        break;
      }
    }
  }

  private buildWindows(b: Building) {
    const tall = inTallRoom(this.floor, this.frame);
    const add = (w: Wall, t: number, width: number, y0: number, y1: number) => {
      if (w.cuts.some((c) => c.t0 < t + width / 2 + 0.4 && c.t1 > t - width / 2 - 0.4)) return;
      const sg = w.left >= 0 ? 1 : -1, a = Math.max(w.left, w.right);
      if ([1.5, 4].some((d) => inBowl(this.floor, this.frame.toWorld(w.a[0] + w.dx * t + w.dz * sg * d, w.a[1] + w.dz * t - w.dx * sg * d)))) return;
      for (const d of [1.5, 4]) {
        const x = w.a[0] + w.dx * t + w.dz * sg * d, z = w.a[1] + w.dz * t - w.dx * sg * d;
        if (this.roomAt(x, z) >= 0 || tall(x, z) || !this.open(...this.frame.toWorld(x, z))) return;
      }
      w.cuts.push({ t0: t - width / 2, t1: t + width / 2, y0, y1, kind: 'window' });
      const d: Door = { at: [w.a[0] + w.dx * t, w.a[1] + w.dz * t], n: [-w.dz * sg, w.dx * sg], w: width, h: y1 - y0, kind: 'window', a, b: -1, wall: w, gap: 0 };
      this.windows.push(d); this.rooms[a].windows.push(d);
    };
    const top = Math.min(this.height - 0.35, 3.2);
    if (this.given.length) { for (const g of this.given) add(g.w, g.t, g.width, 0.85, top); return; }
    const style = b.facade?.windowStyle ?? 'punched';
    if (style === 'none') { openBehindGlass(this); return; }
    for (const w of this.walls) {
      if ((w.left >= 0 && w.right >= 0) || w.len < 1.8) continue;
      const r = this.rooms[Math.max(w.left, w.right)];
      if (!KINDS[r.kind].windows || enclosedGarage(this, r, b)) continue;
      const front = this.floor.level === 0 && ((r.src.tenant && r.kind !== 'library') || ['shop', 'cafe', 'restaurant', 'bar', 'bank', 'salon'].includes(r.kind));
      const glassy = front || style === 'curtain';
      const bay = glassy ? 3.2 : clamp(b.facade?.bayWidth ?? 3.6, 2.8, 5), ww = front ? 2.7 : style === 'curtain' ? 2.9 : style === 'ribbon' ? bay - 0.3 : clamp(b.facade?.windowWidth ?? 1.5, 1.1, bay - 0.8);
      const high = r.kind === 'gym';
      if (r.look?.bays) continue;
      if (r.h > this.height + 1 && r.look?.tall) {
        const m = Math.max(1, Math.round(w.len / 4.4)), step = w.len / m;
        for (let i = 0; i < m; i++) add(w, (i + 0.5) * step, Math.min(2.2, step - 1.2), 1.3, r.h - 1.3);
        continue;
      }
      const n = Math.max(1, Math.floor((w.len - 0.4) / (glassy ? bay : bay * 0.9)));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n) * w.len, width = Math.min(ww, w.len / n - 0.3, w.len - 0.8);
        add(w, t, width, high ? Math.max(2.5, this.height - 3) : front ? 0.45 : glassy ? 0.6 : 0.85, high ? this.height - 0.8 : top);
      }
    }
  }

  solids(w: Wall): [number, number][] {
    const out: [number, number][] = [];
    let t = 0;
    for (const c of w.cuts.filter((c) => c.y0 < 0.1).sort((p, q) => p.t0 - q.t0)) { if (c.t0 > t + 0.01) out.push([t, c.t0]); t = Math.max(t, c.t1); }
    if (w.len > t + 0.01) out.push([t, w.len]);
    return out;
  }

  private markWalls() {
    const g = this.grid, R = CLEAR + HALF * 0.6;
    for (const w of this.walls) {
      if (w.left >= 0) this.rooms[w.left].walls.push(w);
      if (w.right >= 0) this.rooms[w.right].walls.push(w);
      for (const [t0, t1] of this.solids(w)) {
        markNear(g, this.block, [w.a[0] + w.dx * t0, w.a[1] + w.dz * t0], [w.a[0] + w.dx * t1, w.a[1] + w.dz * t1], R, 1);
      }
    }
    for (const d of this.doors) {
      if (d.b < 0) continue;
      for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
        const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = this.cellRoom[g.idx(x, z)] ?? -1;
        if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
        for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
          const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
          if (k < 0) continue;
          if (this.cellRoom[k] < 0 && s <= d.gap + 0.3) this.cellRoom[k] = dir > 0 ? d.a : d.b;
          if (this.cellRoom[k] === d.a || this.cellRoom[k] === d.b) { this.block[k] = 0; this.lanes.add(k); }
        }
      }
    }
  }
  readonly lanes = new Set<number>();

  free(k: number) { return k >= 0 && this.cellRoom[k] >= 0 && !this.block[k]; }

  nearest(x: number, z: number, max = 6, ok: (k: number) => boolean = (k) => this.free(k) && !!this.reach[k]) {
    const g = this.grid, ci = g.ci(x), cj = g.cj(z), R = Math.ceil(max / g.cell);
    let best = -1, bd = max * max;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * g.cell > Math.sqrt(bd)) break;
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= g.h) continue;
        const edge = j === cj - r || j === cj + r;
        for (let i = ci - r; i <= ci + r; i += edge ? 1 : 2 * r || 1) {
          if (i < 0 || i >= g.w) continue;
          const k = j * g.w + i, d = (g.cx(k) - x) ** 2 + (g.cz(k) - z) ** 2;
          if (d < bd && ok(k)) { bd = d; best = k; }
        }
      }
    }
    return best;
  }
  pt(k: number): XZ { return [this.grid.cx(k), this.grid.cz(k)]; }

  roomy(k: number, r = 0.5) {
    const g = this.grid, n = Math.ceil(r / g.cell);
    for (let i = 1; i <= n; i++) for (const o of [i, -i, i * g.w, -i * g.w, i * (g.w + 1), -i * (g.w + 1), i * (g.w - 1), -i * (g.w - 1)]) if (k + o < 0 || k + o >= g.n || !this.free(k + o)) return false;
    return true;
  }

  spotNear(x: number, z: number, room = -1, max = 40): XZ | null {
    const ok = (k: number) => this.free(k) && !!this.reach[k] && (room < 0 || this.cellRoom[k] === room) && !this.sealed(this.cellRoom[k]);
    let k = this.nearest(x, z, Math.min(max, 3), (q) => ok(q) && this.roomy(q, 0.3));
    if (k < 0) k = this.nearest(x, z, max, ok);
    return k < 0 ? null : this.pt(k);
  }
  spotAt(x: number, z: number, max: number): XZ | null {
    const r = this.rooms[this.roomAt(x, z)], room = r?.reached && r.kind !== 'reserved' ? r.i : -1;
    const k = this.nearest(x, z, 1.5, (q) => this.free(q) && !!this.reach[q] && (room < 0 || this.cellRoom[q] === room) && !this.sealed(this.cellRoom[q]));
    const s = this.spotNear(x, z, room, room < 0 ? max : 6);
    if (k < 0) return s ?? this.spotNear(x, z, -1, max);
    const p = this.pt(k), far = (q: XZ) => Math.hypot(q[0] - x, q[1] - z);
    return s && far(s) < far(p) + 0.8 ? s : p;
  }

  landingNear(at: XZ, id?: string, byPlace = false): XZ | null {
    const chosen = landBeside(this, at, (r) => (isCirculation(r.kind) ? 0 : BACKSTAGE.has(r.kind) || this.sealed(r.i) ? Infinity : 5), id, byPlace);
    if (chosen) return chosen;
    let best: XZ | null = null, bs = Infinity;
    const cost = (r: PRoom) => (isCirculation(r.kind) ? 0 : BACKSTAGE.has(r.kind) ? 30 : 8);
    for (const [c, max] of [[0, 25], [8, 12], [30, 8]]) {
      const k = this.nearest(at[0], at[1], max, (q) => !!this.reach[q] && !this.sealed(this.cellRoom[q]) && cost(this.rooms[this.cellRoom[q]]) === c && this.roomy(q, 0.4));
      if (k < 0) continue;
      const p = this.pt(k), s = Math.hypot(p[0] - at[0], p[1] - at[1]) + c;
      if (s < bs) { bs = s; best = p; }
    }
    return best;
  }

  private placeAccess(prev: InteriorFloor | undefined, next: InteriorFloor | undefined, entrances: Entrance[]) {
    const take = (f: InteriorFloor | undefined, dir: 'up' | 'down') => {
      for (const l of f?.links ?? []) {
        if (!l?.at) continue;
        const at = this.frame.toLocal(...(l.kind === 'elevator' ? liftOn(this.floor, l.at) : l.at)), kind = l.kind === 'elevator' || l.kind === 'ramp' ? l.kind : 'stairs';
        const same = this.links.find((o) => o.kind === kind && Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < 2.5);
        if (same) { same[dir] = true; if (!isLateLift(this.floor, l)) lateLifts.delete(same); continue; }
        const ly = (Number(l.yaw) || 0) - this.frame.angle;
        this.links.push({ kind, at, spot: at, n: [-Math.sin(ly), -Math.cos(ly)], up: dir === 'up', down: dir === 'down', room: this.roomAt(at[0], at[1]) });
        if (isLateLift(this.floor, l)) lateLifts.add(this.links[this.links.length - 1]);
      }
    };
    if (next) take(this.floor, 'up');
    if (prev) take(prev, 'down');
    for (const r of this.rooms) this.innerRect(r);

    for (const d of this.doors) if (d.kind === 'exit') {
      const w = this.frame.toWorld(d.at[0], d.at[1]), dist = (e: Entrance) => Math.hypot(e.at[0] - w[0], e.at[1] - w[1]);
      const e = entrances.slice().sort((p, q) => dist(p) - dist(q))[0];
      const tie = this.bound.get(d);
      if (tie) { this.entries.add(d); this.exits.push({ door: d, spot: d.at, out: tie[0], ...(tie.length > 1 ? { also: tie.slice(1) } : {}) }); continue; }
      if (e && dist(e) < 25) this.entries.add(d);
      const walled = !this.open(...this.frame.toWorld(d.at[0] - d.n[0] * 1.8, d.at[1] - d.n[1] * 1.8));
      this.exits.push({ door: d, spot: d.at, out: e && (dist(e) < 25 || walled) ? e : { at: w, yaw: yawFromDir(-d.n[0], -d.n[1]) + this.frame.angle } });
    }
  }

  private innerRect(r: PRoom) {
    const c0 = rCenter(r.box);
    if (r.poly.length === 1 && r.poly[0].length === 4 && r.area > rw(r.box) * rd(r.box) * 0.98) { r.inner = r.box; r.spot = c0; return; }
    const cell = Math.max(0.2, Math.sqrt((rw(r.box) * rd(r.box)) / 20000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n);
    g.fillInto(r.poly, m);
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    r.inner = q ? { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: Math.min(r.box.x1, g.x0 + q[2] * cell), z1: Math.min(r.box.z1, g.z0 + q[3] * cell) } : r.box;
    r.spot = rCenter(r.inner);
  }

  private scratch: Int32Array | undefined;
  flood(from: number[]): Uint8Array {
    const seen = new Uint8Array(this.grid.n), W = this.grid.w, q = (this.scratch ??= new Int32Array(this.grid.n)), R = this.cellRoom, B = this.block;
    let n = 0;
    for (const k of from) if (this.free(k) && !seen[k]) { seen[k] = 1; q[n++] = k; }
    spread(seen, q, n, W, R, B);
    return seen;
  }

  starts() { return [this.root, ...this.wings]; }

  private computeReach(split: ((at: XZ) => boolean) | null, street: number) {
    const open = (k: number) => this.free(k) && !this.sealed(this.cellRoom[k]);
    const count = new Int32Array(this.rooms.length);
    for (let k = 0, n = this.grid.n, R = this.cellRoom, B = this.block; k < n; k++) if (R[k] >= 0 && !B[k]) count[R[k]]++;
    const e = this.exits.slice().sort((p, q) => +!!q.out.main - +!!p.out.main)[0];
    const l = this.links.find((q) => q.room >= 0);
    const big = this.rooms.filter((r) => !this.sealed(r.i)).sort((p, q) => count[q.i] - count[p.i])[0];
    const inRoom = (i: number) => (k: number) => open(k) && this.cellRoom[k] === i;
    if (e) this.root = this.nearest(e.door.at[0] + e.door.n[0] * 1.2, e.door.at[1] + e.door.n[1] * 1.2, 8, inRoom(e.door.a));
    else if (l) this.root = this.nearest(l.at[0], l.at[1], 8, inRoom(l.room));
    if (this.root < 0 && big) this.root = this.nearest(...big.spot, 200, inRoom(big.i));
    if (this.root < 0) for (let k = 0; k < this.grid.n && this.root < 0; k++) if (this.cellRoom[k] >= 0) { this.block[k] = 0; this.root = k; }
    if (this.root < 0) return;
    this.reach = this.flood([this.root]);
    const size = (a: Uint8Array) => { let n = 0; for (let k = 0; k < a.length; k++) n += a[k]; return n; };
    const all = count.reduce((s, c, i) => s + (this.sealed(i) ? 0 : c), 0);
    if (size(this.reach) < all * 0.5) {
      const seen = this.reach.slice(), starts = [...this.exits.map((q) => this.nearest(...q.door.at, 8, inRoom(q.door.a))), ...this.links.filter((q) => q.room >= 0).map((q) => this.nearest(...q.at, 8, inRoom(q.room)))];
      if (big) starts.push(this.nearest(...big.spot, 200, inRoom(big.i)));
      let most = size(this.reach);
      for (const k of starts) {
        if (k < 0 || seen[k]) continue;
        const alt = this.flood([k]), n = size(alt);
        for (let q = 0; q < alt.length; q++) seen[q] |= alt[q];
        if (n > most * 2) { most = n; this.root = k; this.reach = alt; }
      }
    }
    if (reachApart(this, () => this.joinParts(count))) return;
    if (!split || !this.findWings(count, (this.home = this.index < street ? 'up' : this.index > street ? 'down' : null), split)) this.joinParts(count);
    if (split && this.home) for (const k of this.links) {
      if (k.kind !== 'elevator' || !k[this.home === 'up' ? 'down' : 'up'] || k.room < 0 || !overKept(this.floor, this.frame.toWorld(...k.at))) continue;
      const c = this.nearest(k.at[0], k.at[1], 3, inRoom(k.room));
      if (c < 0 || this.reach[c]) continue;
      this.wings.push(c);
      const part = this.flood([c]);
      for (let q = 0; q < part.length; q++) if (part[q]) this.reach[q] = 1;
    }
  }

  private findWings(count: Int32Array, home: 'up' | 'down' | null, leads: (at: XZ) => boolean) {
    const into = (i: number) => (k: number) => this.free(k) && this.cellRoom[k] === i && !this.sealed(i);
    const links = home ? this.links.filter((q) => q[home]) : [];
    const ways = home
      ? links.map((q) => (q.room >= 0 ? this.nearest(q.at[0], q.at[1], 3, into(q.room)) : this.nearest(q.at[0], q.at[1], 4, (k) => this.free(k) && !this.sealed(this.cellRoom[k]))))
      : [];
    for (const q of this.exits) if (this.entries.has(q.door) && (!home || this.bound.has(q.door))) ways.push(this.nearest(q.door.at[0] + q.door.n[0] * 1.2, q.door.at[1] + q.door.n[1] * 1.2, 3, into(q.door.a)));
    const rooms = (m: Uint8Array) => { const got = new Uint8Array(this.rooms.length); for (let q = 0; q < m.length; q++) if (m[q]) got[this.cellRoom[q]] = 1; return got; };
    let had = rooms(this.reach);
    const apart = ways.filter((k) => k >= 0 && !had[this.cellRoom[k]]);
    if (!apart.length) return false;
    this.joinParts(count);
    had = rooms(this.reach);
    const served = home ? ways.some((k, i) => i < links.length && k >= 0 && had[this.cellRoom[k]]) : this.exits.some((q) => had[q.door.a]);
    if (!served) return true;
    for (const k of apart) {
      if (had[this.cellRoom[k]]) continue;
      const part = this.flood([k]);
      let n = 0;
      for (let q = 0; q < part.length; q++) n += part[q];
      if (n * this.grid.cell ** 2 < 20) continue;
      if (home && !ways.some((w, i) => w >= 0 && part[w] && (i >= links.length || leads(links[i].at)))) continue;
      this.wings.push(k);
      for (let q = 0; q < part.length; q++) if (part[q]) { this.reach[q] = 1; had[this.cellRoom[q]] = 1; }
    }
    if (this.wings.length) this.joinParts(count);
    return true;
  }

  private joinParts(count: Int32Array) {
    let shut: Int32Array | null = null;
    walkApart(this);
    for (let pass = 0; pass < 6; pass++) {
      const got = new Uint8Array(this.rooms.length);
      for (let k = 0; k < this.grid.n; k++) if (this.reach[k]) got[this.cellRoom[k]] = 1;
      const lost = this.rooms.filter((r) => !got[r.i] && count[r.i] > 0 && !this.sealed(r.i));
      if (!lost.length) break;
      for (const r of lost) if (!got[r.i]) shut = this.bridge(r, got, shut);
    }
  }

  private bridge(r: PRoom, got: Uint8Array, shut: Int32Array | null): Int32Array | null {
    const g = this.grid, W = g.w, nbs = [1, -1, W, -W];
    let cur: number[] = [], nextq: number[] = [], end = -1;
    g.forRect(r.box, (k) => { if (this.cellRoom[k] === r.i && this.free(k)) cur.push(k); });
    if (!cur.length || (shut && cur.every((k) => shut[k] >= 0))) return shut;
    const prevc = shut && !cur.some((k) => shut[k] >= 0) ? shut : new Int32Array(g.n).fill(-1);
    for (const k of cur) prevc[k] = k;
    const N = g.n, R = this.cellRoom, B = this.block, got0 = this.reach, shutIn = this.rooms.map((_, i) => this.sealed(i));
    search: while (cur.length || nextq.length) {
      while (cur.length) {
        const k = cur.pop()!;
        for (let o = 0; o < 4; o++) {
          const m = k + nbs[o];
          if (m < 0 || m >= N || prevc[m] >= 0 || R[m] < 0 || shutIn[R[m]] || (R[m] !== R[k] && (breaches(this, R[k], R[m]) || byWell(this, g.cx(m), g.cz(m))))) continue;
          prevc[m] = k;
          if (got0[m]) { end = m; break search; }
          (B[m] ? nextq : cur).push(m);
        }
      }
      cur = nextq; nextq = [];
    }
    if (end < 0) return prevc;
    for (let k = end; prevc[k] !== k; k = prevc[k]) {
      const p = prevc[k], A = this.pt(p), B = this.pt(k), ra = this.cellRoom[p], rb = this.cellRoom[k];
      if (ra !== rb) {
        const near = (w: Wall) => ((w.left === ra && w.right === rb) || (w.left === rb && w.right === ra)) && w.len >= 0.8 && segDist(B[0], B[1], w.a, w.b).d < 1.3;
        const hits = [...new Set([...this.rooms[ra].walls, ...this.rooms[rb].walls])].filter(near).sort((p, q) => segDist(A[0], A[1], p.a, p.b).d - segDist(A[0], A[1], q.a, q.b).d);
        hits.forEach((w, i) => {
          if (i && (!w.gap || !hits[0].gap)) return;
          const t = segDist(B[0], B[1], w.a, w.b).t * w.len;
          if (i === 0 && this.addCut(w, t, 1.3, 'door')) return;
          w.cuts.push({ t0: Math.max(0, t - 0.65), t1: Math.min(w.len, t + 0.65), y0: 0, y1: 2.2, kind: 'open' });
        });
      }
      for (const o of [0, ...nbs]) if (this.cellRoom[p + o] >= 0) { this.block[p + o] = 0; this.lanes.add(p + o); }
    }
    this.reach = this.flood(this.starts());
    for (let k = 0; k < g.n; k++) if (this.reach[k]) got[this.cellRoom[k]] = 1;
    return null;
  }

  private finishAccess(hasUp: boolean, hasDown: boolean, generated: boolean) {
    for (const r of this.rooms) {
      if (this.sealed(r.i)) continue;
      const ok = (k: number) => this.cellRoom[k] === r.i && !!this.reach[k];
      const k = this.nearest(r.spot[0], r.spot[1], Math.max(rw(r.box), rd(r.box)), ok);
      r.spot = k >= 0 ? this.pt(k) : r.spot;
      r.reached = k >= 0;
    }
    if (this.exits.some((e) => this.rooms[e.door.a].reached)) this.exits = this.exits.filter((e) => this.rooms[e.door.a].reached);
    for (const e of this.exits) {
      const { at, n, a } = e.door;
      let s: XZ | null = null;
      for (const d of [2.5, 2, 1.5, 1.1, 0.8]) {
        let open = true;
        for (let t = 0.8; t < d && open; t += 0.2) open = !!this.reach[this.grid.idx(at[0] + n[0] * t, at[1] + n[1] * t)];
        if (!open) continue;
        const k = this.nearest(at[0] + n[0] * d, at[1] + n[1] * d, 0.5, (q) => !!this.reach[q] && this.cellRoom[q] === a);
        if (k >= 0) { s = this.pt(k); break; }
      }
      if (!generated && (!s || (Math.hypot(s[0] - at[0], s[1] - at[1]) < 0.9 && !this.roomy(this.grid.idx(s[0], s[1]), 0.2)))) {
        if (this.rooms[a].kind === 'corridor' && !this.through.has(e.door)) {
          const halls = this.rooms[a].doors.filter((o) => o.b >= 0).map((o) => this.rooms[o.a === a ? o.b : o.a]).filter((o) => o.kind === 'lobby' && o.reached);
          const hall = halls.map((o) => ({ o, g: edgeDist(o.poly, at[0], at[1]) })).filter((c) => c.g < 4).sort((m, n) => m.g - n.g)[0];
          if (hall) this.through.set(e.door, hall.o.i);
        }
        const c = this.nearest(at[0], at[1], 8, (m) => !!this.reach[m] && this.cellRoom[m] === a && this.roomy(m, 0.4) && Math.hypot(this.grid.cx(m) - at[0], this.grid.cz(m) - at[1]) > 1.5);
        if (c >= 0) s = this.pt(c);
      }
      e.spot = s ?? this.spotNear(at[0], at[1], a) ?? this.rooms[a].spot;
      const on = this.arrivals.get(e.door), k = on ? this.nearest(on.at[0], on.at[1], 1.5, (q) => !!this.reach[q] && this.cellRoom[q] === on.room) : -1;
      if (k >= 0) e.land = this.pt(k);
      const past = this.through.get(e.door);
      if (past !== undefined) {
        const max = edgeDist(this.rooms[past].poly, at[0], at[1]) + 3, on = (m: number) => this.nearest(at[0], at[1], max, (q) => !!this.reach[q] && this.cellRoom[q] === past && this.roomy(q, m));
        let c = on(0.8); if (c < 0) c = on(0.4); if (c < 0) c = on(0.2);
        if (c >= 0) e.land = this.pt(c);
      }
    }
    const ensure = (dir: 'up' | 'down', on: boolean) => {
      const own = this.links.filter((l) => !lateLifts.has(l));
      if (!on || own.some((l) => l[dir]) || coresJoin(this.floor, dir)) return;
      const r = this.rooms.find((q) => q.kind === 'stairs' && q.reached) ?? this.rooms.find((q) => isCirculation(q.kind) && q.reached) ?? this.rooms[this.cellRoom[this.root]];
      if (own[0]) own[0][dir] = true;
      else if (r) this.links.push({ kind: 'stairs', at: r.spot, spot: r.spot, n: [0, 1], up: dir === 'up', down: dir === 'down', room: r.i });
    };
    ensure('up', hasUp); ensure('down', hasDown);
    this.links = this.links.filter((l) => {
      const inside = l.kind === 'elevator' && generated ? [l.at[0] + l.n[0], l.at[1] + l.n[1]] as XZ : l.at;
      const s = (l.room >= 0 && !this.sealed(l.room) ? this.spotNear(inside[0], inside[1], l.room, 8) : null) ?? this.spotNear(inside[0], inside[1], -1, 60);
      if (!s) return false;
      l.spot = s; l.room = this.cellRoom[this.grid.idx(s[0], s[1])];
      const room = this.rooms[l.room];
      if (room.kind === 'stairs' || room.kind === 'elevator') {
        const d = room.doors.find((q) => q.kind !== 'exit');
        if (d) l.n = d.a === room.i ? [-d.n[0], -d.n[1]] : [d.n[0], d.n[1]];
      }
      return true;
    });
    if ((hasUp || hasDown) && this.links.every((l) => lateLifts.has(l)) && this.root >= 0 && !coresJoin(this.floor, 'up') && !coresJoin(this.floor, 'down')) this.links.push({ kind: 'stairs', at: this.pt(this.root), spot: this.pt(this.root), n: [0, 1], up: hasUp, down: hasDown, room: this.cellRoom[this.root] });
    const home = (this.home === 'up' ? hasUp : hasDown) ? this.home : null;
    for (const k of this.wings) {
      const part = this.flood([k]), has = (q: { spot: XZ }) => !!part[this.grid.idx(q.spot[0], q.spot[1])];
      if (!home || this.links.some((l) => !lateLifts.has(l) && l[home] && has(l)) || (coresJoin(this.floor, home) && coreServes(this, part))) continue;
      if (this.links.some((l) => has(l) && (overBeside(this.floor, this.frame.toWorld(...l.at)) || overKept(this.floor, this.frame.toWorld(...l.at))))) continue;
      const l = this.links.find((q) => !lateLifts.has(q) && has(q));
      if (l) l[home] = true; else this.links.push({ kind: 'stairs', at: this.pt(k), spot: this.pt(k), n: [0, 1], up: home === 'up', down: home === 'down', room: this.cellRoom[k] });
    }
    if (!generated) rehouse(this);
    tuckLinks(this);
  }
}

const rectOfB = (w: Wall) => { const r = rectOf([w.a, w.b]); return { minX: r.x0, minZ: r.z0, maxX: r.x1, maxZ: r.z1 }; };
