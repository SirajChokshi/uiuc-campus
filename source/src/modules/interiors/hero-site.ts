
import type { AssetEntry } from '../../core/assets.ts';
import type { Entrance, Polygon, XZ } from '../../core/data.ts';
import { wrapAngle, yawForward } from '../../core/geo.ts';
import type { InteriorsEntrance } from './api.ts';
import { doorNames, routeOf, turnsAway, type DoorName, type NamedDoor } from './door-routes.ts';
import { edgeDist, inPoly, overlaps, rCenter, rectOf, type Rect } from './geom.ts';
import type { HeroBehind } from './hero-inner.ts';
import { openRoom, someOpen } from './hero-open.ts';
import type { HeroExit, HeroLevel, HeroRoom, HeroSpec, Place } from './hero-spec.ts';
import { doorstepAt, leftBehind, notePairs, planted, riseCost } from './hillclimb/walkin-dh-pair.ts';
import { dips, stairwells, type HeroHollow, type Hollow } from './hollows.ts';
import { doorY } from './threshold.ts';
import { settleDoors, stranded, type Sunk } from './hillclimb/walkin-dh-cuts.ts';
import { seated } from './hillclimb/walkin-dh-seat-state.ts';
import { levelOff, offAt, splitLevels } from './hillclimb/walkin-dh-seat2-hook.ts';

type Obj = Record<string, unknown>;
type Ground = (x: number, z: number) => number;

export interface HeroSiteFields {
  alsoBuildings?: string[];
  prompt?: string;
  doors?: 'own' | 'inner';
  behind?: HeroBehind;
  reach?: number;
  skywells?: ({ outline: XZ[] | Polygon; y?: number; levels?: number[] } | XZ[])[];
  closedDoors?: DoorName[];
  hollows?: HeroHollow[];
}
export interface HeroExitSite {
  buildingId?: string;
  replaces?: XZ;
  alsoDoors?: DoorName[];
}

export interface SiteDoor extends InteriorsEntrance {   level?: number }
export interface Surroundings {
  named?: NamedDoor[];
  joined?: { id: string; doors: InteriorsEntrance[] }[];
  open?: (at: XZ, yaw: number) => { at: XZ; yaw: number };
  drawn?: { at: XZ; yaw: number };
  sunk?: Sunk;
}

export interface Passage { id: string; to: string; label: string; at: Place; level: number; arrive: XZ | null; yaw: number }
export interface Skywell { poly: Polygon; y?: number; levels?: number[] }
export interface Fitting {
  added: SiteDoor[];
  taken: Entrance[];
  doors: SiteDoor[];
  joined: string[];
  name: string;
  only: boolean;
  links: Passage[];
  wells: { poly: Polygon; y: number }[];
  clear: HeroLevel[];
  hollows: Hollow[];
  dips: HeroRoom[];
}

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : v && typeof v === 'object' ? [v as Obj] : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const ahead = (at: XZ, yaw: number, d: number, side = 0): XZ => {
  const [fx, fz] = yawForward(Number.isFinite(yaw) ? yaw : 0);
  return [at[0] + fx * d - fz * side, at[1] + fz * d + fx * side];
};
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function shapeOf(v: unknown, ox = 0, oz = 0): Polygon | null {
  if (!Array.isArray(v)) return null;
  const rings = (pts(v[0], 2) ? [v] : v) as unknown[];
  if (!rings.length || !rings.every((r) => Array.isArray(r) && r.length >= 3 && r.every((q) => Array.isArray(q) && fin(q[0]) && fin(q[1])))) return null;
  return (rings as number[][][]).map((r) => r.map((q): XZ => [q[0] + ox, q[1] + oz])) as Polygon;
}
export function apart(a: Polygon, b: Polygon) {
  const one = (p: Polygon, q: Polygon) => {
    let d = Infinity;
    for (const r of p) for (let i = 0; i < r.length && d > 0; i += Math.max(1, r.length >> 6)) {
      const u = r[i], v = r[(i + 1) % r.length];
      for (const [x, z] of [u, [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]]) { if (inPoly(q, x, z)) return 0; d = Math.min(d, edgeDist(q, x, z)); }
    }
    return d;
  };
  return Math.min(one(a, b), one(b, a));
}

const ALWAYS: Record<string, string[]> = { 'osm:way/137475336': ['osm:way/137475334'] };
export const AT_DRAWN_DOOR: Record<string, string> = { int_taco_bell: 'taco-bell', int_dunkin: 'dunkin' };

const STOREY = 2.2;
const LOW = 1.2;
const REACH = 15, OUT = 1.8, BESIDE = 3, RIM = 1.2, OWN = 4;

interface Way { x: HeroExit;   also?: SiteDoor }
interface Held extends Fitting { ways: Way[]; from: Map<Entrance, string>; owner: Map<HeroExit, string>; height: (d: SiteDoor) => number; ruled: boolean; claimed: Set<Entrance> }
const held = new WeakMap<HeroSpec, Held>();
const mine = new WeakSet<Entrance>();

export const fittingOf = (spec: HeroSpec): Fitting | undefined => held.get(spec);
export const siteName = (spec: HeroSpec) => held.get(spec)?.name || undefined;
export const isOwnDoor = (d: Entrance) => mine.has(d);
export const ownerOf = (spec: HeroSpec, d: Entrance) => { const H = held.get(spec); return H && idOf(H, d); };
export function boundDoors(spec: HeroSpec) {
  const H = held.get(spec);
  return H && { height: H.height, of: (x: HeroExit) => H.owner.get(x), told: (d: Entrance) => H.claimed.has(d), also: (x: HeroExit) => H.ways.find((w) => w.x === x)?.also };
}

const fields = (e: AssetEntry) => obj(e.extra?.interior);
const xzOf = (p: number[], ox: number, oz: number): XZ => [p[0] + ox, p[p.length === 3 ? 2 : 1] + oz];
const spot = (v: unknown): v is number[] => pts(v, 2) || pts(v, 3);
const levelTag = (d: SiteDoor) => (fin(d.level) ? d.level : undefined);

export function joinedIds(e: AssetEntry, id: string): string[] {
  if (fields(e).doors === 'inner') return [];
  const given = fields(e).alsoBuildings;
  return [...new Set([...(Array.isArray(given) ? given.map(str) : []), ...(ALWAYS[id] ?? [])])].filter((q) => q && q !== id);
}
export const sameDoor = (a: Entrance, b: Entrance) => a === b || (gap(a.at, b.at) < 0.5 && mine.has(a) === mine.has(b) && Math.abs((doorY(a) ?? 1e5) - (doorY(b) ?? 1e5)) < 0.5);
const grow = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, z0: r.z0 - d, x1: r.x1 + d, z1: r.z1 + d });
export const hasCourts = (s: Obj) => list(s.skywells).length > 0;

export function fit(spec: HeroSpec, e: AssetEntry, given: Entrance[], surface: Ground, around: Surroundings = {}) {
  const s = fields(e), [ox, oy, oz] = spec.origin;
  const valid = list(s.exits).filter((x) => spot(x.at)), raw = [...valid.filter((x) => x.main === true), ...valid.filter((x) => x.main !== true)];
  const joined = around.joined ?? [], only = s.doors === 'own' && spec.exits.length > 0;
  const asks = (Array.isArray(s.alsoBuildings) && s.alsoBuildings.length > 0) || (s.doors !== undefined && s.doors !== null);
  const name = str(s.prompt) || (asks ? str(s.name) : '');
  const storeys = new Map<number, Obj>();
  for (const l of list(s.levels)) if (fin(l.level) && fin(l.y) && !storeys.has(l.level)) storeys.set(l.level, l);
  const opener = (l: HeroLevel) => l.sunken && storeys.get(l.level)?.sealed === false;
  const links = passages(spec, s, joined.map((j) => j.id)), sky = skywells(s, ox, oy, oz), sited = hasCourts(s);
  const under = (at: XZ, y: number) => y < surface(at[0], at[1]) - LOW;
  const floorOf = (d: SiteDoor) => doorY(d) ?? surface(...d.at);
  const from = new Map<Entrance, string>(given.map((d) => [d, spec.b.id]));
  for (const j of joined) for (const d of j.doors) from.set(d, j.id);
  let doors: SiteDoor[] = [...from.keys()];
  const added: SiteDoor[] = [], taken: Entrance[] = [];
  const take = (d: Entrance) => { doors = doors.filter((q) => q !== d); if (!added.includes(d)) taken.push(d); else added.splice(added.indexOf(d), 1); };
  const add = (d: SiteDoor, b: string | undefined) => {
    mine.add(d);
    doors.push(d); added.push(d); from.set(d, b || spec.b.id);
    return d;
  };
  const nearestTo = (at: XZ, r: number, ok: (d: SiteDoor) => boolean = () => true) => doors.filter((d) => gap(d.at, at) <= r && ok(d)).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0] as SiteDoor | undefined;

  const ids = doorNames<SiteDoor>(s, raw, spec, around.named ?? [], floorOf), kept = ids.claimed(doors);
  const fixed = notePairs(spec, e, doors, surface), told = (i: number, among: readonly SiteDoor[]) => (fixed.has(spec.exits[i]) ? fixed.get(spec.exits[i]) ?? undefined : ids.paired(i, among));
  for (const d of fixed.values()) if (d) kept.add(d);
  spec.exits.forEach((x, i) => { const r = raw[i]?.replaces; if (fixed.has(x)) leftBehind(spec, x, ids.paired(i, doors) ?? (spot(r) ? nearestTo(xzOf(r, ox, oz), 2.2) : undefined) ?? (x.matched ? x.door : undefined)); });
  const swappedFor = raw.flatMap((r, i) => (spot(r.replaces) && !fixed.has(spec.exits[i]) && !ids.paired(i, doors) ? nearestTo(xzOf(r.replaces, ox, oz), 2.2) ?? [] : []));
  const shut = new Set(ids.shut(doors).filter((d) => !kept.has(d) && !swappedFor.includes(d)));
  if (shut.size && doors.every((d) => shut.has(d))) shut.delete(doors.find((d) => d.main) ?? doors[0]);
  for (const d of shut) take(d);

  const ruled = only || fixed.size > 0 || shut.size > 0 || raw.some((_, i) => ids.paired(i, doors)) || joined.length > 0 || raw.some((r) => str(r.buildingId) || spot(r.replaces)) || sky.some((w) => doors.some((d) => inCourt(w, d)));
  const airy = new Set(list(s.rooms).flatMap((r) => (r.sealed === false ? [String(r.id)] : [])));
  if (airy.size) for (const l of spec.levels) if (l.sealed) for (const r of l.rooms) if (airy.has(r.room.id)) openRoom(l, r);
  const hollows = list(s.hollows).flatMap((v): Hollow[] => { const poly = shapeOf(v.outline, ox, oz); return poly ? [{ poly, y: fin(v.y) ? v.y + oy + offAt(spec.origin, v.y) : spec.levels[0].low }] : []; });
  const below = stairwells(spec), dipped = fin(s.lift) || sited || seated(spec).shift || splitLevels(spec.origin) ? dips(spec, surface) : [];
  if (!around.sunk && !ruled && !name && !links.length && !sky.length && !hollows.length && !below.length && !dipped.length && !spec.levels.some((l) => opener(l) || (l.sealed && someOpen(l)))) return spec;

  const H: Held = { added, taken, doors, joined: joined.map((j) => j.id), name, only, links, wells: [], clear: [], hollows, dips: dipped, ways: [], from, owner: new Map(), height: floorOf, ruled, claimed: new Set() };
  if (name) spec.layout.name = name;

  const plans = spec.exits.map((x, i) => {
    const r = raw[i] ?? {}, out = obj(Array.isArray(r.outside) ? { at: r.outside } : r.outside), o = spot(out.at) ? xzOf(out.at, ox, oz) : null, hint = o && gap(o, x.at.at) < REACH ? o : null;
    const gy = pts(out.at, 3) ? out.at[1] : fin(out.y) ? out.y : undefined, yaw = hint && fin(out.yaw) ? out.yaw : x.at.yaw;
    const b = str(r.buildingId);
    if (b) H.owner.set(x, b);
    return { x, was: { door: x.door, matched: x.matched }, b, swap: spot(r.replaces) ? xzOf(r.replaces, ox, oz) : null, hint, step: hint ?? ahead(x.at.at, x.at.yaw, OUT), yaw, y: gy !== undefined && hint ? gy + oy + levelOff(spec.origin, x.at.level) : x.at.y, door: undefined as SiteDoor | undefined };
  });
  type P = (typeof plans)[number];
  const known = new Set(spec.levels.map((l) => l.level));
  const rise = (p: P, d: SiteDoor) => Math.min(Math.abs(floorOf(d) - p.y), Math.abs(floorOf(d) - p.x.at.y), Math.abs(floorOf(d) - (p.x.at.y - spec.lift - levelOff(spec.origin, p.x.at.level))));
  const storey = (p: P, d: SiteDoor) => { const t = levelTag(d); return (t !== undefined && known.has(t) && t === p.x.at.level) || rise(p, d) <= STOREY; };
  const belongs = (p: P, d: SiteDoor) => !p.b || (from.get(d) ?? spec.b.id) === p.b;
  const make = (p: P, at: XZ, was?: SiteDoor): SiteDoor => {
    const d: SiteDoor = { ...(was?.name && { name: was.name }), ...(was?.kind && { kind: was.kind }), at, yaw: p.yaw, width: p.x.width, level: p.x.at.level };
    if (was && doorY(was) !== undefined && gap(was.at, at) < 3) d.doorY = was.doorY;
    from.set(d, p.b || (was && from.get(was)) || spec.b.id);
    H.owner.set(p.x, from.get(d)!);
    return add(d, from.get(d));
  };
  const bind = (x: HeroExit, d: SiteDoor) => { x.door = d; x.matched = true; delete x.serves; };
  const plant = (p: P, was: SiteDoor | undefined) => {
    const low = around.sunk?.before(p.x.at.at, p.x.at.yaw);
    if (low !== undefined && Math.abs(low - p.x.at.y) <= 1) {
      const d = make({ ...p, yaw: p.x.at.yaw }, p.x.at.at, was);
      if (d.doorY === undefined || Math.abs(d.doorY - p.x.at.y) > 1) d.doorY = Math.round(low * 100) / 100;
      steps.set(d, ahead(p.x.at.at, p.x.at.yaw, OUT));
      return d;
    }
    const q = around.open?.(p.step, p.yaw) ?? { at: p.step, yaw: p.yaw }, moved = q.at !== p.step;
    const at = p.hint ?? (moved ? ahead(q.at, q.yaw, -OUT) : p.x.at.at);
    const d = make({ ...p, yaw: q.yaw }, p.hint && moved ? q.at : at, was);
    steps.set(d, q.at);
    return d;
  };

  if (only) {
    const reach = fin(s.reach) && s.reach > 0 ? s.reach : 3, names = [str(s.name), str(s.prompt)].map(fold).filter(Boolean), free = new Set<SiteDoor>(doors);
    const claim = (p: P, d: SiteDoor | undefined) => { if (p.door || !d) return; p.door = d; free.delete(d); };
    const off = (p: P, d: SiteDoor) => Math.min(gap(d.at, p.x.at.at), p.hint ? gap(d.at, p.hint) : Infinity);
    const pick = (ok: (p: P, d: SiteDoor) => boolean) => {
      const pairs = plans.flatMap((p) => (p.door || fixed.has(p.x) ? [] : [...free].filter((d) => belongs(p, d) && ok(p, d)).map((d) => ({ p, d, c: off(p, d) + riseCost(spec, p.x, d, floorOf(d), 0) })))).sort((m, n) => m.c - n.c);
      for (const { p, d } of pairs) if (free.has(d)) claim(p, d);
    };
    for (const p of plans) claim(p, fixed.get(p.x) ?? undefined);
    plans.forEach((p, i) => { const d = fixed.has(p.x) ? undefined : ids.paired(i, [...free]); claim(p, d); });
    for (const p of plans) if (p.swap && !fixed.has(p.x)) claim(p, nearestTo(p.swap, 2.2, (d) => free.has(d)));
    pick((p, d) => off(p, d) <= reach && storey(p, d));
    pick((_, d) => !!d.name && names.includes(fold(d.name)));
    for (const p of plans) {
      const was = p.door;
      if (was) take(was);
      const F = around.drawn && was && p.swap && gap(was.at, p.swap) < 1 ? around.drawn : undefined;
      const to = doorstepAt(spec, p.x, p.step, OUT);
      const d = F ? make({ ...p, yaw: F.yaw }, ahead(F.at, F.yaw, -0.5), was) : plant(to ? { ...p, hint: to, step: to, yaw: p.x.at.yaw } : p, was);
      if (F) steps.set(d, ahead(F.at, F.yaw, OUT - 1));
      planted(d, was);
      bind(p.x, d); H.ways.push({ x: p.x });
    }
  } else if (ruled) {
    const cost = (p: P, d: SiteDoor) => gap(d.at, p.x.at.at) + rise(p, d);
    const pairs: { p: P; d: SiteDoor; c: number }[] = [], swapped = new Set<SiteDoor>();
    const courted = (d: SiteDoor) => sky.some((w) => inCourt(w, d));
    const reaches = (p: P, d: SiteDoor) => belongs(p, d) && gap(d.at, p.x.at.at) < (courted(d) ? OWN : REACH) && storey(p, d);
    for (const p of plans) { const d = fixed.get(p.x); if (d) { swapped.add(d); H.claimed.add(d); p.door = d; } }
    plans.forEach((p, i) => { const d = told(i, doors.filter((q) => !swapped.has(q))); if (d) { swapped.add(d); H.claimed.add(d); p.door = d; } });
    for (const p of plans) {
      const was = p.swap && !p.door && !fixed.has(p.x) ? nearestTo(p.swap, 2.2) : undefined;
      if (!was || swapped.has(was)) continue;
      swapped.add(was); H.claimed.add(was);
      if (gap(was.at, p.hint ?? p.x.at.at) < 0.5) { p.door = was; continue; }
      take(was);
      const d = plant({ ...p, b: p.b || from.get(was) || '' }, was);
      if (was.main) d.main = true;
      p.door = d;
    }
    for (const p of plans) if (!p.door && !fixed.has(p.x)) for (const d of doors) if (reaches(p, d)) pairs.push({ p, d, c: cost(p, d) });
    pairs.sort((m, n) => m.c - n.c);
    const used = new Set(plans.flatMap((p) => (p.door ? [p.door] : [])));
    for (const { p, d } of pairs) if (!p.door && !used.has(d)) { p.door = d; used.add(d); }
    if (spec.exits.length) for (const d of doors) if (!used.has(d) && !d.main && courted(d) && doors.length > 1) take(d);
    const street = doors.slice();
    for (const p of plans) if (!p.door && !fixed.has(p.x) && !p.b && p.was.matched && street.includes(p.was.door) && !used.has(p.was.door)) { p.door = p.was.door; used.add(p.door); }
    for (const { p, d } of pairs) if (!p.door) p.door = d;
    const other = (p: P) => {
      const c = (d: SiteDoor) => cost(p, d) + (storey(p, d) ? 0 : 10);
      return street.filter((d) => belongs(p, d)).sort((m, n) => c(m) - c(n))[0] as SiteDoor | undefined;
    };
    for (const p of plans) {
      const { x, was } = p, w: Way = { x };
      H.ways.push(w);
      if (p.door) { bind(x, p.door); continue; }
      delete x.serves;
      x.matched = false;
      const alt = other(p);
      if (alt && (was.matched || street.includes(was.door) || p.b || !plans.some((q) => q.door))) x.door = alt;
    }
    const chief = given.find((d) => d.main) ?? given[0], main = chief && doors.find((d) => d === chief || (!!d.main && from.get(d) === spec.b.id));
    const served = (p: P, m: SiteDoor) => p.x.matched && (sameDoor(p.x.door, m) || (gap(p.x.at.at, m.at) < REACH && rise(p, m) <= STOREY * 2));
    if (main && H.ways.length && !plans.some((p) => served(p, main))) {
      const stays = (q: Way) => mine.has(q.x.door) || (sited && q.x.matched && under(q.x.at.at, q.x.at.y));
      const w = H.ways.find((q) => !stays(q)) ?? H.ways[0];
      if (stays(w)) w.also = main; else { w.x.door = main; w.x.serves = main; }
    }
  }
  if (around.sunk && !only) for (const p of plans) if (stranded(p.x, around.sunk)) {
    const was = p.x.matched && !p.x.serves && !spec.exits.some((q) => q !== p.x && q.matched && q.door === p.x.door) && around.sunk.before(p.x.door.at, p.x.door.yaw) !== undefined ? p.x.door as SiteDoor : undefined;
    if (was) take(was);
    const d = plant(p, was), w = H.ways.find((q) => q.x === p.x);
    if (was?.main) d.main = true;
    if (w && p.x.serves) w.also ??= p.x.serves;
    bind(p.x, d);
  }
  H.doors = doors;
  const dug = around.sunk ? settleDoors(spec, around.sunk, doors) : [];

  for (const w of sky) H.wells.push({ poly: w.poly, y: w.y ?? spec.levels[0].low });
  const boxes = H.wells.map((w) => rectOf(w.poly[0]));
  const sunk = spec.levels.filter((l) => l.sunken), opened = new Set<HeroLevel>();
  H.wells.forEach((w, i) => {
    const own = sky[i];
    if (own?.levels) { for (const l of sunk) if (own.levels.includes(l.level)) opened.add(l); return; }
    const level = sunk.filter((l) => (own && own.y === undefined) || w.y <= l.y + Math.min(l.h, 3));
    const beside = level.filter((l) => {
      if (!overlaps(grow(l.box, BESIDE), boxes[i])) return false;
      const parts = l.floor.outline ? [l.floor.outline, ...l.rooms.map((q) => q.room.polygon)] : l.rooms.map((q) => q.room.polygon);
      return parts.some((p) => overlaps(grow(rectOf(p[0]), BESIDE), boxes[i]) && apart(p, w.poly) < BESIDE);
    });
    for (const l of beside.length || !own ? beside : level) opened.add(l);
  });
  for (const l of spec.levels) {
    if (opened.has(l) && storeys.get(l.level)?.sealed !== true) l.sealed = false;
    const buried = l.sunken || (sited && l.rooms.some((r) => under(rCenter(r.box), r.y)));
    if ((!l.sealed && buried && (sited || opened.has(l) || opener(l))) || (l.sealed && (someOpen(l) || below.includes(l))) || (dug.includes(l) && (l.sunken || buried))) H.clear.push(l);
  }
  held.set(spec, H);
  return spec;
}
const steps = new WeakMap<Entrance, XZ>();
export const stepOf = (d: Entrance) => steps.get(d);

const inCourt = (w: Skywell, d: Entrance) => inPoly(w.poly, ...d.at) || edgeDist(w.poly, ...d.at) < RIM;

function skywells(s: Obj, ox: number, oy: number, oz: number): Skywell[] {
  return (Array.isArray(s.skywells) ? s.skywells : []).flatMap((v: unknown) => {
    const w: Obj = Array.isArray(v) ? { outline: v } : obj(v);
    const poly = shapeOf(w.outline ?? w.polygon, ox, oz), levels = Array.isArray(w.levels) ? w.levels.filter(fin) : fin(w.level) ? [w.level] : undefined;
    return poly ? [{ poly, y: fin(w.y) ? w.y + oy : undefined, levels }] : [];
  });
}

function passages(spec: HeroSpec, s: Obj, joined: string[]): Passage[] {
  const [ox, oy, oz] = spec.origin;
  return list(s.links).flatMap((k, i) => {
    const to = str(k.buildingId);
    if (k.mode !== 'connect' || !to || to === spec.b.id || joined.includes(to) || !spot(k.at)) return [];
    const lv = fin(k.from) ? k.from : k.level, here = fin(lv) ? spec.levels.find((l) => l.level === lv) : undefined;
    if (fin(lv) && !here) return [];
    const y0 = k.at.length === 3 ? k.at[1] + oy : fin(k.y) ? k.y + oy : undefined;
    const l = here ?? (y0 !== undefined ? spec.levels.findLast((q) => q.y <= y0 + 0.6) : undefined) ?? spec.levels.find((q) => q.level === 0) ?? spec.levels[0];
    const at: Place = { at: xzOf(k.at, ox, oz), y: y0 !== undefined ? y0 + levelOff(spec.origin, l.level) : l.y, yaw: fin(k.yaw) ? k.yaw : 0, level: l.level }, a = obj(k.arrive);
    return [{ id: str(k.id) || `link${i}`, to, label: str(k.label), at, level: fin(k.to) ? k.to : fin(a.level) ? a.level : l.level, arrive: spot(a.at) ? xzOf(a.at, ox, oz) : null, yaw: fin(a.yaw) ? a.yaw : at.yaw }];
  });
}
export const backFrom = (k: Passage): Place => ({ ...k.at, at: ahead(k.at.at, k.at.yaw, -0.4), yaw: wrapAngle(k.at.yaw + Math.PI) });
export const enterLabel = (t: string) => (/^(enter|go|take|walk|return|head|follow|cross|continue|leave|back|through|climb)\b/i.test(t) ? t : `Enter ${t}`);

function direct(H: Held, d: Entrance) {
  return H.ways.find((w) => w.x.serves && sameDoor(w.x.serves, d))?.x
    ?? H.ways.find((w) => w.x.matched && sameDoor(w.x.door, d))?.x
    ?? H.ways.find((w) => w.also && sameDoor(w.also, d))?.x;
}
const idOf = (H: Held, d: Entrance) => H.from.get(d) ?? [...H.from].find(([q]) => sameDoor(q, d))?.[1];

export function admits(spec: HeroSpec, o: { level?: number; at?: XZ }, d: Entrance | undefined) {
  const H = held.get(spec);
  if (d && o.level === undefined && !o.at && turnsAway(spec, d)) return false;
  return !H?.only || !d || o.level !== undefined || !!o.at || !!direct(H, d);
}
export function siteExit(spec: HeroSpec, d: Entrance): HeroExit | undefined {
  const told = routeOf(spec, d)?.exit; if (told) return told;
  const H = held.get(spec);
  if (!H?.ruled) return undefined;
  const hit = direct(H, d);
  if (hit) return hit;
  const id = idOf(H, d), y = H.height(d), t = levelTag(d);
  const c = (x: HeroExit) => {
    const o = H.owner.get(x) ?? idOf(H, x.door), off = t !== undefined ? t !== x.at.level : Math.abs(x.at.y - y) > STOREY;
    return gap(x.at.at, d.at) + (off ? 15 : 0) + (o !== undefined && o !== id ? (H.owner.has(x) ? 30 : 5) : 0);
  };
  return spec.exits.reduce<HeroExit | undefined>((m, x) => (!m || c(x) < c(m) ? x : m), undefined);
}
