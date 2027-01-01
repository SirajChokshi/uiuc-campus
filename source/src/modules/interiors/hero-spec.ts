import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Entrance, Polygon, XZ } from '../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import type { HeroLightmap, InteriorFloor, InteriorLayout, InteriorsEntrance, InteriorRoom, Spot } from './api.ts';
import { clamp, edgeDist, inPoly, inRect, polyArea, rd, rectOf, rPoly, rw, type Rect } from './geom.ts';
import { partsBaked, readParts, type HeroPart } from './hero-parts-plan.ts';
import { joinStairs, landed, noteOnward, passed, type HeroStair } from './hero-stairs.ts';
import { authoredOf } from './climb/walkstair-authored.ts';
import { accept, refuse } from './climb/walkstair-why.ts';
import { walkOf, walkRefusal } from './climb/walkstair-spec.ts';
import { fit, hasCourts, siteExit, siteName, type Surroundings } from './hero-site.ts';
import { byHeight, over, stacked, stepsOf, type Step } from './hero-stacked.ts';
import { noteSills } from './int-interiors/raised-doors.ts';
import { groundSamples } from './prepare.ts';
import { readAudience } from './int-interiors/hall-audience.ts';
import { doorY } from './threshold.ts';
import { inside } from './walkin.ts';
import { nightLayer, readAfterDark, whenOf } from './int-interiors/after-dark.ts';
import { readWalks } from './int-interiors/walk-bounds.ts';
import { seatFor, settle } from './hillclimb/walkin-dh-seat.ts';
import { bindLevels, planLevels, settleLevels } from './hillclimb/walkin-dh-seat2.ts';
import { adoptFill, floorOf, withFill } from './sc-fill/spec.ts';
import { seeDrum } from './climb/tall-core.ts';
import { asksWalk, readWalk } from './climb/walkstair-spec.ts';
import { noteTwins } from './fix/leave-ids.ts';
import { closeAuthored } from './climb/staircore-all.ts';
import { readCaps } from './climb/staircore-cap.ts';
import { backInto, coreAt, coreDoor, coresOf, coreSees, coreStairs, noteDoor, readCores } from './climb/staircore-spec.ts';
import { ownerOf } from './climb/wing-spec.ts';

type Obj = Record<string, unknown>;
type P3 = [number, number, number];
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, d: number) => (fin(v) ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const is3 = (v: unknown): v is P3 => Array.isArray(v) && v.length === 3 && v.every(fin);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every(fin);
const poly = (v: unknown): Polygon | null => {
  if (!Array.isArray(v)) return null;
  const rings = (is2(v[0]) ? [v] : v) as unknown[];
  return rings.length && rings.every((r) => Array.isArray(r) && r.length >= 3 && r.every(is2)) ? (rings as Polygon) : null;
};
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const SUNK = 2;
const CLEAR = 0.15;
const REACH = 15;

export interface Place extends Spot { level: number }
export interface HeroRoom { room: InteriorRoom; source: string; level: number; box: Rect; area: number; y: number; h: number; spot: Place }
export interface HeroLevel {
  level: number; y: number; h: number; name: string; node: string; floor: InteriorFloor;
  rooms: HeroRoom[];
  sees: number[] | null; sunken: boolean; sealed: boolean;
  low: number;
  box: Rect;
}
export interface HeroExit { id: string; at: Place; inside: Place; door: InteriorsEntrance; matched: boolean; width: number; main: boolean;   serves?: Entrance }
export type LinkKind = 'stairs' | 'elevator' | 'ramp';
export interface HeroHop { id: string; kind: LinkKind | 'door'; label: string; at: Place; to: Place; leave: boolean; exact: boolean }
export interface InnerWay { hop: HeroHop; at: Place; label: string;   loose?: boolean }
export interface Behind { ask: unknown; host?: HeroSpec; ways: InnerWay[];   came?: InnerWay }
export interface HeroLamp { at: { x: number; y: number; z: number }; level: number; color: string; power: number; range: number; part?: string; room?: string }
export interface HeroWindow { level: number; room: string; at: XZ; y: number; yaw: number; n: XZ | null; w: number; h: number }
export interface HeroSpec {
  id: string; b: Building; origin: P3; lift: number; partial: boolean;
  levels: HeroLevel[];
  layout: InteriorLayout;
  spawn: Place;
  exits: HeroExit[];
  hops: HeroHop[];
  behind?: Behind;
  stairs: HeroStair[];
  lamps: HeroLamp[];
  seats: (Place & { label: string; floor: number; part?: string; room?: string })[];
  marks?: (Place & { id?: string; kind: string; label: string; roomId: string; target: string; radius?: number; look?: XZ; faced: boolean; part?: string; room?: string })[];
  source?: InteriorLayout;
  people: (Place & { anim: string; outfit: string; occupation?: string; shirt?: string; part?: string; room?: string })[];
  steps?: Step<Place>[];
  lightmaps: HeroLightmap[];
  lightmapsLod: Record<string, HeroLightmap[]>;
  parts?: HeroPart[];
  environment: number | undefined; exposure: number;
  layers: { normalize: boolean; day: number; lamps: number };
  windows: HeroWindow[];
  materials: Map<string, { asset: string; tile?: XZ; color?: string }>;
  furniture: (Place & { asset: string; scale: number; solid: boolean; shadow?: boolean; part?: string; room?: string })[];
  views: { name: string; cam: P3; look: P3; fov: number }[];
}

const maps = (v: unknown): HeroLightmap[] => list(v).flatMap<HeroLightmap>((m) => {
  const nodes = (Array.isArray(m.nodes) ? m.nodes : [m.node]).filter((n): n is string => typeof n === 'string');
  const vertex = m.vertex === true, scale = Math.max(0, num(m.scale, 1)), d = typeof m.daylight === 'string' ? { map: m.daylight } : obj(m.daylight), k = Math.max(0, num(d.scale, scale));
  const daylight = vertex ? (m.daylight ? { attribute: str(d.attribute) || '_DAYLIGHT', scale: k } : undefined) : str(d.map) ? { map: str(d.map), scale: k } : undefined;
  const night = nightLayer(m, vertex, scale);
  const live: Partial<HeroLightmap> = m.content === 'lamps' || daylight || night ? { content: 'lamps', ...(daylight && { daylight }), ...(night && { night }) } : {};
  if (vertex) return nodes.length ? [{ vertex: true, nodes, scale, ...live }] : [];
  return str(m.map) && nodes.length ? [{ map: str(m.map), nodes, texcoord: num(m.texcoord ?? m.texCoord, 1), colorSpace: m.colorSpace === 'linear' ? 'linear' as const : 'srgb' as const, scale, ...live }] : [];
});

export function heroTarget(e: AssetEntry) {
  const s = obj(e.extra?.interior);
  return { buildingId: str(s.buildingId), interiorId: str(s.interiorId) };
}

export function readHero(e: AssetEntry, b: Building, doors: Entrance[], ground: (x: number, z: number) => number, around?: Surroundings): HeroSpec | null {
  let s = obj(e.extra?.interior);
  if (!is3(s.origin) || !/\.(glb|gltf)$/i.test(e.path ?? '')) return null;
  const [ox, oy, oz] = s.origin, base = num(b.baseY, 0);
  const inner = s.doors === 'inner';
  if (inner) {
    s = { ...s, scope: 'full', exits: undefined, closedDoors: undefined, alsoBuildings: undefined };
    e = { ...e, extra: { ...e.extra, interior: s } }; doors = []; around = undefined;
  }
  const xz = ([x, z]: XZ): XZ => [x + ox, z + oz];
  const world = (p: Polygon) => p.map((r) => r.map(xz)) as Polygon;

  const seen = new Set<number>();
  const raw = list(s.levels).filter((l) => fin(l.level) && fin(l.y) && !seen.has(l.level) && seen.add(l.level)).sort((m, n) => (m.y as number) - (n.y as number));
  if (!raw.length) return null;
  const rawRooms = list(s.rooms).filter((r) => fin(r.level) && seen.has(r.level) && poly(r.polygon) && (str(r.id) || fin(r.id)));

  const shape = raw.map((l) => {
    const rooms = rawRooms.filter((r) => r.level === l.level), outline = poly(l.outline);
    const area = rooms.length ? rooms.map((r) => world(poly(r.polygon)!)) : [outline ? world(outline) : b.polygon];
    const tops = groundSamples(area).map(([x, z]) => ground(x, z)).sort((m, n) => m - n);
    const top = tops.at(-1) ?? oy, mid = tops[tops.length >> 1] ?? oy;
    const y = (l.y as number) + oy, low = Math.min(y, ...rooms.map((r) => Math.min(num(r.y, 1e9), num(obj(r.spot).y, 1e9)) + oy));
    return { area, top, low, sunken: typeof l.sunken === 'boolean' ? l.sunken : y < mid - SUNK };
  });
  const was = fin(s.lift) ? s.lift : hasCourts(s) ? 0 : Math.max(0, ...shape.filter((q) => !q.sunken).map((q) => q.top + CLEAR - q.low));
  const seat = seatFor(e.id, was, { extra: e.extra, host: inner ? str(obj(s.behind).interior) || '-' : undefined });
  const lift = was + (seat?.shift ?? 0);
  const Y = oy + lift;
  const apart = inner ? null : planLevels(e.id, s, raw, shape, lift), off = (n: number) => apart?.of(n) ?? 0;

  const levels: HeroLevel[] = raw.map((l, i) => {
    const level = l.level as number, y = (l.y as number) + Y + off(level), next = raw[i + 1];
    const h = clamp(num(l.height, next ? (next.y as number) - (l.y as number) : 3.2), 2, 60), outline = poly(l.outline);
    const floor: InteriorFloor = { level, y: y - base, height: h, rooms: [], openings: [], links: [], ...(str(l.name) && { name: str(l.name) }), ...(outline && { outline: world(outline) }) };
    return {
      level, y, h, name: str(l.name), node: str(l.node) || `level_${level < 0 ? `m${-level}` : level}`, floor, rooms: [],
      sees: Array.isArray(l.sees) ? l.sees.filter(fin) : null, sunken: shape[i].sunken, sealed: typeof l.sealed === 'boolean' ? l.sealed : shape[i].sunken,
      low: shape[i].low + lift + off(level), box: rectOf(shape[i].area.flatMap((p) => p[0])),
    };
  });
  const byLevel = new Map(levels.map((l) => [l.level, l]));
  const under = (y: number) => levels.findLast((l) => l.y - off(l.level) <= y + 0.6) ?? levels[0];

  const place = (v: unknown, dflt: { level?: number; dy?: number; yaw?: number } = {}): Place | null => {
    const o = obj(v);
    let at: XZ, y: number | undefined;
    if (is2(o.at)) { at = xz(o.at); y = fin(o.y) ? o.y + Y : undefined; } else if (is3(o.at)) { at = xz([o.at[0], o.at[2]]); y = o.at[1] + Y; } else return null;
    const named = fin(o.level) ? byLevel.get(o.level) : dflt.level !== undefined ? byLevel.get(dflt.level) : undefined;
    const l = named ?? (y !== undefined ? under(y) : byLevel.get(0) ?? levels[0]);
    return { at, y: y !== undefined ? y + off(l.level) : l.y + (dflt.dy ?? 0), yaw: num(o.yaw, dflt.yaw ?? 0), level: l.level };
  };

  const ids = new Set<string>();
  for (const r of rawRooms) {
    const l = byLevel.get(r.level as number)!, id = String(r.id);
    if (ids.has(id)) continue;
    ids.add(id);
    const p = world(poly(r.polygon)!), kind = str(r.kind) || 'lobby';
    const room: InteriorRoom = { id, kind, polygon: p, ...(str(r.name) && { name: str(r.name) }), ...(str(r.tenant).trim() && { tenant: str(r.tenant).trim() }), ...(str(r.floorMaterial) && { floorMaterial: str(r.floorMaterial) }) };
    const given = place({ ...obj(r.spot), level: l.level });
    const y = fin(r.y) ? r.y + Y + off(l.level) : l.y;
    const spot: Place = given ?? { at: inside(p), y, yaw: 0, level: l.level };
    if (given && !fin(obj(r.spot).y) && is2(obj(r.spot).at)) spot.y = y;
    const tall = fin(r.height) && r.height > 0 ? r.height : l.y + l.h - y;
    l.rooms.push({ room, source: str(r.sourceId) || (fin(r.sourceId) ? String(r.sourceId) : ''), level: l.level, box: rectOf(p[0]), area: polyArea(p), y, h: tall, spot });
  }
  for (const l of levels) l.rooms.sort((m, n) => m.area - n.area);

  const exits: HeroExit[] = [], free: InteriorsEntrance[] = doors;
  const doorFor = (at: Place) => free.reduce<InteriorsEntrance | undefined>((m, d) => {
    const cost = (q: InteriorsEntrance) => gap(q.at, at.at) + Math.abs((doorY(q) ?? ground(...q.at)) - (at.y - lift - off(at.level))) * 0.5;
    return !m || cost(d) < cost(m) ? d : m;
  }, undefined);
  list(s.exits).forEach((x, i) => {
    const at = place(x);
    if (!at) return;
    const given = obj(x.inside), into = place({ ...given, level: given.level ?? at.level }, { dy: at.y - byLevel.get(at.level)!.y });
    if (!fin(x.yaw)) at.yaw = into && gap(into.at, at.at) > 0.1 ? yawFromDir(at.at[0] - into.at[0], at.at[1] - into.at[1]) : doorFor(at)?.yaw ?? 0;
    const [fx, fz] = yawForward(at.yaw), back = wrapAngle(at.yaw + Math.PI);
    const land: Place = into ?? { ...at, at: [at.at[0] - fx * 1.5, at.at[1] - fz * 1.5], yaw: back };
    if (into && !fin(given.yaw)) land.yaw = back;
    const near = doorFor(at), matched = !!near && gap(near.at, at.at) < REACH;
    const out = place(x.outside, { level: at.level, yaw: at.yaw });
    const door: InteriorsEntrance = near && (matched || !out) ? near : { at: out ? [out.at[0] - fx * 1.8, out.at[1] - fz * 1.8] : at.at, yaw: out && fin(obj(x.outside).yaw) ? out.yaw : at.yaw };
    exits.push({ id: str(x.id) || `exit${i}`, at, inside: land, door, matched, width: num(x.width, 1.6), main: x.main === true });
    byLevel.get(at.level)!.floor.openings.push({ at: at.at, yaw: at.yaw, width: num(x.width, 1.6), height: num(x.height, 2.4), kind: 'exit' });
  });
  if (free.length && !exits.some((x) => x.matched)) for (const x of exits) x.door = doorFor(x.at)!;
  exits.sort((m, n) => +n.main - +m.main);
  const chief = doors.find((d) => d.main) ?? doors[0];
  if (chief && exits.length && !exits.some((x) => x.matched && gap(x.at.at, chief.at) < REACH)) { exits[0].door = chief; exits[0].serves = chief; }

  const front = byLevel.get(0) ?? levels[0];
  const spawn = place(s.spawn) ?? exits[0]?.inside ?? front.rooms.at(-1)?.spot ?? { at: inside(front.floor.outline ?? b.polygon), y: front.y, yaw: 0, level: front.level };

  const layout: InteriorLayout = { id: str(s.interiorId) || b.interiorId || e.id, buildingId: b.id, name: str(s.name) || b.name || e.name || 'Building', kind: str(s.kind) || b.kind, floors: levels.map((l) => l.floor), provenance: { status: 'inferred', sources: [] } };
  for (const l of levels) {
    if (!l.rooms.length) {
      const p = l.floor.outline ?? rPoly(l.box), at = [spawn, ...exits.map((x) => x.inside)].find((q) => q.level === l.level);
      l.rooms.push({ room: { id: `${e.id}:${l.level}`, kind: 'lobby', polygon: p }, source: '', level: l.level, box: rectOf(p[0]), area: polyArea(p), y: l.y, h: l.h, spot: at ?? { at: inside(p), y: l.y, yaw: 0, level: l.level } });
    }
    l.floor.rooms = l.rooms.map((r) => r.room);
    l.floor.height = Math.max(l.h, ...l.rooms.map((r) => r.y + r.h - l.y));
  }

  const winged = list(s.parts).some((p) => p.wing || p.rooms || p.core === true), owner = (q: Obj) => (winged ? ownerOf(q) : {});
  const spec: HeroSpec = {
    id: e.id, b, origin: [ox, Y, oz], lift, partial: false, levels, layout, spawn, exits, hops: [], stairs: [], lamps: [], seats: [], people: [],
    lightmaps: maps(s.lightmaps), lightmapsLod: Object.fromEntries(Object.entries(obj(s.lightmapsLod)).map(([k, v]) => [k, maps(v)])),
    environment: fin(obj(s.look).environment) ? clamp(obj(s.look).environment as number, 0, 4) : undefined,
    exposure: clamp(num(obj(s.look).exposure, 1), 0.1, 8),
    layers: { normalize: obj(s.look).normalize === true, day: clamp(num(obj(s.look).daylightGain, 1), 0, 8), lamps: clamp(num(obj(s.look).lampsGain, 1), 0, 8) },
    windows: list(s.windows).flatMap((q) => {
      const p = place(q, { dy: fin(q.yaw) ? 1.6 : 3 });
      return p ? [{ level: p.level, room: str(q.roomId) || (fin(q.roomId) ? String(q.roomId) : ''), at: p.at, y: p.y, yaw: p.yaw, n: fin(q.yaw) ? yawForward(q.yaw) : null, w: clamp(num(q.width, 1.5), 0.2, 80), h: clamp(num(q.height, 1.8), 0.2, 80) }] : [];
    }),
    materials: new Map(Object.entries(obj(s.materials)).flatMap(([k, v]) => {
      const o = typeof v === 'string' ? { asset: v } : obj(v), t = o.tile;
      const tile: XZ | undefined = fin(t) && t > 0 ? [t, t] : is2(t) && t[0] > 0 && t[1] > 0 ? t : undefined;
      return str(o.asset) ? [[k, { asset: str(o.asset), tile, color: str(o.color) || undefined }] as [string, { asset: string; tile?: XZ; color?: string }]] : [];
    })),
    furniture: list(s.furniture).flatMap((q) => { const p = place(q); return p && str(q.asset) ? [{ ...p, asset: str(q.asset), scale: clamp(num(q.scale, 1), 0.05, 20), solid: q.solid === true, ...(typeof q.shadow === 'boolean' && { shadow: q.shadow }), ...owner(q) }] : []; }),
    views: list(s.views).flatMap((v, i) => { if (!is3(v.cam) || !is3(v.look)) return []; const up = Y + (apart ? off(under(v.cam[1] + Y).level) : 0); return [{ name: str(v.name) || `view${i}`, cam: [v.cam[0] + ox, v.cam[1] + up, v.cam[2] + oz] as P3, look: [v.look[0] + ox, v.look[1] + up, v.look[2] + oz] as P3, fov: num(v.fov, 60) }]; }),
  };

  if (inner) spec.behind = { ask: s.behind, ways: [] };
  bindLevels(spec, apart);

  const filled = withFill(s), links = list(filled.links), back: HeroHop[] = [], left = new Set<string>();
  spec.partial = s.scope === 'partial' || (s.scope !== 'full' && links.some((k) => k.mode === 'leave'));
  if (filled !== s) adoptFill(spec, s);
  readCores(spec, s.stairCores, spec.origin);
  links.forEach((k, i) => {
    const from = fin(k.from) ? k.from : fin(k.level) ? k.level : undefined;
    if ((from !== undefined && !byLevel.has(from)) || k.mode === 'connect') return;
    const at = place({ ...k, level: from });
    if (!at) return;
    const id = str(k.id) || `link${i}`, label = str(k.label), to = fin(k.to) ? k.to : undefined;
    const mode = str(k.mode) || (k.kind === 'elevator' ? 'teleport' : 'walk');
    const leaves = mode === 'leave';
    if (leaves && filled.scope === 'full') return;
    const kind: HeroHop['kind'] = k.kind === 'elevator' || k.kind === 'ramp' || k.kind === 'stairs' ? k.kind : leaves ? 'door' : 'stairs';
    if (leaves) {
      let own = id;
      for (let n = 2; left.has(own); n++) own = `${id}-${n}`;
      left.add(own);
      const a = obj(k.arrive), there: XZ | null = is2(a.at) ? xz(a.at) : is3(a.at) ? xz([a.at[0], a.at[2]]) : null;
      const [fx, fz] = yawForward(at.yaw);
      const hop: HeroHop = { id: own, kind, label, at, leave: true, exact: !!there, to: { at: there ?? [at.at[0] + fx * 1.5, at.at[1] + fz * 1.5], y: at.y, yaw: num(a.yaw, at.yaw), level: to ?? at.level } };
      spec.hops.push(hop);
      const core = coreAt(spec, k, hop, floorOf(spec, at.level)), door = core && noteDoor(core, k, hop);
      if (door && asksWalk(k)) hop.to.at = door.at;
      if (asksWalk(k)) { const w = readWalk(fin(k.y) || is3(k.at) ? k : { ...k, y: at.y - Y - off(at.level) }, hop, spec.origin, floorOf(spec, at.level), !!door); if (w) w.rooms = authoredRooms(spec); }
      if (door && !walkOf(hop)) hop.to.at = door.stand;
      return;
    }
    const dest = to !== undefined ? byLevel.get(to) : undefined;
    if (dest?.level === at.level && mode !== 'teleport') { const to = place({ ...obj(k.arrive), level: dest.level }); if (to) (spec.steps ??= []).push({ at, to }); }
    if (!dest || dest.level === at.level) return;
    const arrive = place({ ...obj(k.arrive), level: dest.level }) ?? home(spec, dest, at.at);
    if (at.y < arrive.y) byLevel.get(at.level)!.floor.links!.push({ kind: kind === 'door' ? 'stairs' : kind, at: at.at, yaw: at.yaw });
    if (mode !== 'teleport') { const well = poly(k.well); spec.stairs.push({ at, to: arrive, ...(well && { well: world(well) }) }); return; }
    spec.hops.push({ id, kind, label, at, to: arrive, leave: false, exact: true });
    back.push({ id, kind, label: '', at: arrive, to: { ...at, yaw: wrapAngle(at.yaw + Math.PI) }, leave: false, exact: true });
  });
  for (const h of back) if (!spec.hops.some((o) => !o.leave && o.at.level === h.at.level && o.to.level === h.to.level && (o.id === h.id || gap(o.at.at, h.at.at) < 6))) spec.hops.push(h);
  if (spec.partial && !spec.hops.some((h) => h.leave)) spec.hops.push({ id: 'onward', kind: 'door', label: '', at: spawn, to: { ...spawn }, leave: true, exact: false });

  if (spec.partial && coresOf(spec).length) readCaps(spec, e.extra, authoredRooms(spec));
  noteTwins(spec.hops);
  coreStairs(spec); coreSees(spec); seeDrum(spec);
  noteOnward(spec, [...links, ...list(obj(s.fill).ways)].filter((k) => !spec.hops.some((h) => h.id === k.id && coreDoor(h))), xz, Y, off);
  links.forEach((k, i) => {
    if (k.mode !== 'leave' || k.walk === undefined || k.walk === null || k.walk === false) return;
    const id = str(k.id) || `link${i}`, hop = spec.hops.find((q) => q.leave && q.id === id);
    if (hop && walkOf(hop)) { accept(e.id, id); return; }
    if (!hop) { refuse(e.id, id, filled.scope === 'full' ? 'closed: scope full leaves out every leave link' : 'invalid walk: the engine dropped this link'); return; }
    refuse(e.id, id, `invalid walk: ${walkRefusal(hop) ?? 'unreadable'}`);
  });
  if (s.parts !== undefined) { const parts = readParts(e, s.parts, (n) => byLevel.has(n), maps); if (parts.length) spec.parts = parts; }

  const baked = spec.lightmaps.length > 0 || Object.values(spec.lightmapsLod).some((m) => m.length) || partsBaked(spec.parts);
  const lights = list(s.lights);
  for (const q of lights) {
    if ((baked && q.realtime !== true) || whenOf(q.when)) continue;
    const p = place(q, { dy: 2.6 });
    if (!p || q.intensity === 0) continue;
    spec.lamps.push({ at: { x: p.at[0], y: p.y, z: p.at[1] }, level: p.level, color: str(q.color) || '#ffe6c4', power: num(q.intensity, 3), range: num(q.range, 10), ...owner(q) });
  }
  if (!baked && !lights.length) for (const l of levels) for (const r of l.rooms) {
    const h = clamp(r.h, 2.4, 8), step = clamp(h * 2, 6, 14), nx = Math.max(1, Math.round(rw(r.box) / step)), nz = Math.max(1, Math.round(rd(r.box) / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      let q: XZ = [r.box.x0 + ((i + 0.5) * rw(r.box)) / nx, r.box.z0 + ((j + 0.5) * rd(r.box)) / nz];
      if (!inPoly(r.room.polygon, ...q)) { if (nx * nz > 1) continue; q = r.spot.at; }
      const lid = Math.min(...l.rooms.filter((o) => over(o, r) && holds(o, ...q)).map((o) => o.y - 0.2));
      spec.lamps.push({ at: { x: q[0], y: Math.min(lid, r.y + Math.max(2.2, Math.min(r.h - 0.7, 6))), z: q[1] }, level: l.level, color: '#ffe9d0', power: 4, range: clamp(h * 2.6, 7, 20), ...(winged && { room: r.room.id }) });
    }
  }
  for (const q of spec.lamps) { const l = byLevel.get(q.level)!; q.at.y = clamp(q.at.y, l.y - 0.4, l.y + l.floor.height + 0.4); }
  readAfterDark(spec, s, place);

  for (const q of list(s.interactions)) {
    if (q.kind !== 'seat' && q.kind !== 'sit') {
      const known = fin(q.roomId) ? String(q.roomId) : str(q.roomId);
      const room = known ? levels.filter((l) => !fin(q.level) || l.level === q.level).flatMap((l) => l.rooms).find((r) => r.room.id === known) : undefined;
      const m = place(q, room ? { level: room.level, dy: room.spot.y - byLevel.get(room.level)!.y } : {});
      const target = [q.target, q.businessId, q.business, q.riteId, q.rite, q.loreId, q.lore, q.ref, q.name].map(str).find(Boolean) ?? '';
      if (m && str(q.kind)) (spec.marks ??= []).push({ ...m, ...owner(q), ...((str(q.id) || fin(q.id)) && { id: String(q.id) }), kind: str(q.kind).toLowerCase(), label: str(q.label), roomId: known, target, faced: fin(q.yaw), ...(fin(q.radius) && { radius: clamp(q.radius, 0.8, 8) }), ...((is2(q.look) || is3(q.look)) && { look: xz([q.look[0], q.look.at(-1)!]) }) });
      continue;
    }
    const p = place(q, { dy: 0.45 + seatRise(levels, q) });
    if (p) spec.seats.push({ ...p, label: str(q.label) || 'Sit', floor: p.y - 0.47, ...owner(q) });
  }
  for (const q of list(s.people)) {
    const p = place(q), occupation = str(q.occupation).trim(), shirt = str(q.shirt).trim();
    if (p) spec.people.push({ ...p, anim: str(q.anim) || 'idle', outfit: str(q.outfit), ...(occupation && { occupation }), ...(/^#([0-9a-f]{3}){1,2}$/i.test(shirt) && { shirt }), ...owner(q) });
  }
  readAudience(spec, s, place);
  noteSills(spec, e);
  readWalks(spec, s, place);
  settle(spec, seat);
  settleLevels(fit(spec, e, doors, ground, around));
  joinStairs(spec);
  return spec;
}

export const authoredRooms = (spec: HeroSpec) => () => authoredOf(spec);

export function backThrough(h: HeroHop): Place {
  const door = coreDoor(h);
  if (door) return backInto(door);
  const [fx, fz] = yawForward(h.at.yaw);
  return { ...h.at, at: h.id === 'onward' ? h.at.at : [h.at.at[0] - fx * 0.4, h.at.at[1] - fz * 0.4], yaw: h.id === 'onward' ? h.at.yaw : wrapAngle(h.at.yaw + Math.PI) };
}

export function exitFor(spec: HeroSpec, door: Entrance): HeroExit | undefined {
  const told = siteExit(spec, door); if (told) return told;
  const own = spec.exits.find((x) => x.serves && gap(x.serves.at, door.at) < 0.5);
  if (own) return own;
  return spec.exits.slice().sort((m, n) => gap(m.at.at, door.at) - (m.door === door ? 2 : 0) - gap(n.at.at, door.at) + (n.door === door ? 2 : 0))[0];
}

export const levelOf = (spec: HeroSpec, level: number) => spec.levels.find((l) => l.level === level);
export const nearestLevel = (spec: HeroSpec, level: number) => spec.levels.reduce((m, l) => (Math.abs(l.level - level) < Math.abs(m.level - level) ? l : m));
const holds = (r: HeroRoom, x: number, z: number) => inRect(r.box, x, z) && inPoly(r.room.polygon, x, z);
export function roomIn(l: HeroLevel, x: number, z: number, y?: number, slack?: number): HeroRoom | null {
  const i = l.rooms.findIndex((r) => holds(r, x, z));
  if (i < 0) return null;
  const r = l.rooms[i];
  if (y === undefined || !Number.isFinite(y)) return r;
  let all: HeroRoom[] | null = null;
  for (let j = i + 1; j < l.rooms.length; j++) if (holds(l.rooms[j], x, z)) (all ??= [r]).push(l.rooms[j]);
  return all ? byHeight(all, y, slack) : r;
}
function seatRise(levels: HeroLevel[], q: Obj) {
  if (!fin(q.roomId) && !str(q.roomId)) return 0;
  const l = levels.find((k) => (!fin(q.level) || k.level === q.level) && k.rooms.some((r) => r.room.id === String(q.roomId)));
  const r = l?.rooms.find((k) => k.room.id === String(q.roomId));
  return l && r && is2(q.at) && l.rooms.some((k) => stacked(k, r)) ? r.spot.y - l.y : 0;
}

export function inherit(spec: HeroSpec, src: InteriorLayout) {
  if (src.kind) spec.layout.kind = src.kind;
  spec.source = src;
  if (src.name) spec.layout.name = siteName(spec) ?? src.name;
  if (src.finishes) spec.layout.finishes = src.finishes;
  if (src.provenance) spec.layout.provenance = src.provenance;
  const known = new Map<string, InteriorRoom>();
  for (const f of src.floors ?? []) for (const r of f?.rooms ?? []) if (r?.id) known.set(r.id, r);
  for (const l of spec.levels) {
    const f = src.floors?.find((q) => q?.level === l.level);
    if (!l.floor.name && f?.name) l.floor.name = l.name = f.name;
    for (const r of l.rooms) {
      const k = r.source && known.get(r.source);
      if (!k) continue;
      const { furniture: _f, home: _h, ...rest } = k;
      Object.assign(r.room, { ...rest, ...r.room });
    }
  }
  closeAuthored(spec, src);
}

export function locate(spec: HeroSpec, x: number, y: number, z: number, was?: HeroLevel): { l: HeroLevel; r: HeroRoom | null } {
  const now = locateIn(spec, x, y, z, was);
  if (!was || !spec.stairs.length) return now;
  const up = landed(spec, was, now.l, x, y, z);
  if (up && !roomIn(up, x, z)) return { l: up, r: null };
  if (now.l === was) return now;
  const end = passed(spec, was, now.l, x, y, z);
  return end ? { l: end, r: roomIn(end, x, z) } : now;
}

function locateIn(spec: HeroSpec, x: number, y: number, z: number, was?: HeroLevel): { l: HeroLevel; r: HeroRoom | null } {
  let best: { l: HeroLevel; r: HeroRoom } | null = null, score = Infinity;
  for (const l of spec.levels) {
    const r = roomIn(l, x, z, y);
    if (!r) continue;
    const up = y - r.y, dip = Math.max(0, r.y - r.spot.y);
    if (y < Math.min(r.y, l.low) - 0.8 || up > Math.max(r.h, 2.2)) continue;

    const below = dip > 0.3 ? Math.max(0, -(up + dip + 1)) : -up;
    const s = (up < 0 ? below * 3 + (dip > 0.3 ? 0.2 : 0) : up) - (l === was ? 0.3 : 0);
    if (s < score) { score = s; best = { l, r }; }
  }
  if (best && was && best.l.y > was.y && y < best.r.y - 0.45 && best.r.y - best.l.low < 0.3 && !roomIn(was, x, z)) return { l: was, r: null };
  if (best) return best;
  if (was) for (const [a, c] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
    const r = roomIn(was, x + a, z + c, y);
    if (r && y > was.low - 0.8 && y < r.y + r.h) return { l: was, r };
  }
  if (was && y > was.low - 0.6) {
    const next = spec.levels[spec.levels.indexOf(was) + 1];
    if (!next || y < next.y - 0.45) return { l: was, r: null };
  }
  return { l: spec.levels.findLast((l) => y > l.low - 0.6) ?? spec.levels[0], r: null };
}

export function home(spec: HeroSpec, l: HeroLevel, near?: XZ): Place {
  const entry = [spec.spawn, ...spec.exits.map((x) => x.inside), ...(spec.behind?.ways.map((w) => w.at) ?? [])].filter((p) => p.level === l.level);
  const ends = [...spec.hops.filter((h) => h.at.level === l.level).map((h) => h.at), ...[...spec.stairs, ...stepsOf(spec)].flatMap((s) => [s.at, s.to]).filter((p) => p.level === l.level)];
  if (!near) return entry[0] ?? ends[0] ?? l.rooms.at(-1)!.spot;
  const all = [...entry, ...ends, ...l.rooms.map((r) => r.spot)];
  return all.reduce((m, p) => (gap(p.at, near) < gap(m.at, near) ? p : m));
}

export function covers(spec: HeroSpec, o: { level?: number; at?: XZ }) {
  if (!spec.partial) return true;
  const l = fin(o.level) ? levelOf(spec, o.level) : undefined, at = is2(o.at) ? o.at : undefined;
  if (fin(o.level) && !l) return false;
  if (!at) return true;
  const on = (q: HeroLevel) => !!roomIn(q, ...at) || (!!q.floor.outline && inPoly(q.floor.outline, ...at)) || q.rooms.some((r) => edgeDist(r.room.polygon, ...at) < 1);
  const near = [...spec.hops.map((h) => h.at), ...[...spec.stairs, ...stepsOf(spec)].flatMap((s) => [s.at, s.to]), ...spec.exits.map((x) => x.inside), spec.spawn];
  return (l ? [l] : spec.levels).some(on) || near.some((p) => (!l || p.level === l.level) && gap(p.at, at) < 2);
}
