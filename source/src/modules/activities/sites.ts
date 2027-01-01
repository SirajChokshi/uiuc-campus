import { besideOwnDoor, type Street } from './nprompt/owndoor.ts';
import type { Area, Bounds, Building, Business, Entrance, Place, Polygon, Road, WorldData, XZ } from '../../core/data.ts';
import { clearerView } from './nplay/sight.ts';
import { boundsOf, centroid, inPolygon, isDrivable, ringArea, SpatialHash, yawForward, type Geo } from '../../core/geo.ts';
import { offDoorstep } from './doorsteps.ts';
import { beyond, boxOf, nearEdge, roadway, within } from './fire-scout/quick.ts';
import { Drops, type CutShape, type Surround } from './ntrap/drops.ts';
import { SNACKS, shopKind, type ShopKind } from './goods.ts';
import { keepToFronts } from './nprompt/ownfront.ts';
import { dist, RoadGraph, Topology } from './graph.ts';
import { clearance } from './play-firesweep/clear.ts';
import { besideMonument } from './nplay/monuments.ts';
import type { ShopMenu } from './menu.ts';
import { ALSO_LECTURE, LANDMARK_IDS, LANDMARKS, LECTURE, NO_LECTURE, SOLEMN, UNSUITABLE, recordId } from './landmarks.ts';

export function rngFrom(name: string) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(a: readonly T[], rng: () => number): T => a[Math.floor(rng() * a.length)];

export interface Site {
  id: string;
  name: string;
  at: XZ;
  center: XZ;
  size: number;
  buildingId?: string;
  fact?: string;
  grounds?: boolean;
  known?: boolean;
  rank?: number;
}

export interface Shop { business: Business; kind: ShopKind; at: XZ; building?: Building; host?: string; menu?: ShopMenu }

export const isCarRoad = (r: Road) => isDrivable(r) && r.kind !== 'busway' && !r.tunnel;
export const isWalkable = (r: Road) => r.kind !== 'rail' && !r.tunnel;
type Rec = { id?: string; landmark?: string; name?: string; otherNames?: unknown };
const idRank = (r: Rec) => (r.id ? LANDMARK_IDS.get(recordId(r.id)) : undefined) ?? (r.landmark ? LANDMARK_IDS.get(r.landmark) : undefined) ?? -1;
const ranked = new Map<string, number>();
const byName = (name?: string) => {
  if (!name) return -1;
  let k = ranked.get(name);
  if (k === undefined) ranked.set(name, (k = LANDMARKS.findIndex((l) => l.match.test(name))));
  return k;
};
export const namesOf = (r: Rec) => [r.name, ...(Array.isArray(r.otherNames) ? r.otherNames : [])].filter((n): n is string => typeof n === 'string' && !!n).map((n) => n.toLowerCase());
const NO_SIGHT = /parking|spawn|bus|stop|bench|atm|bike|intersection|street|neighbo|district|region|zone|home|water|lake|station|bleacher|information|sports|fitness|pool|hospital/i;
export const isClassroom = (b: Building) => /^(academic|university|college|classroom|education|educational|lecture)/.test(b.kind ?? '') && !!b.name && ((LECTURE.test(b.name) && !NO_LECTURE.test(b.name) && !UNSUITABLE.test(b.name)) || ALSO_LECTURE.test(b.name));

const isPath = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && !r.tunnel;

function nearestEdge(ring: XZ[], p: XZ) {
  let best = { at: ring[0], d: Infinity, nx: 0, nz: 0 };
  const sign = ringArea(ring) > 0 ? 1 : -1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = dist(a, b);
    if (len < 1e-6) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const t = Math.min(Math.max((p[0] - a[0]) * dx + (p[1] - a[1]) * dz, 0), len);
    const at: XZ = [a[0] + dx * t, a[1] + dz * t], d = dist(at, p);
    if (d < best.d) best = { at, d, nx: dz * sign, nz: -dx * sign };
  }
  return best;
}
const off = (p: XZ, nx: number, nz: number, d: number): XZ => [p[0] + nx * d, p[1] + nz * d];

function face(c: XZ, dir: readonly [number, number]): XZ {
  return [c[0] + dir[0] * 2000, c[1] + dir[1] * 2000];
}

const validPoly = (p: Polygon | undefined): p is Polygon => !!p?.[0] && p[0].length >= 3;
const solid = (b: Building) => validPoly(b.polygon) && !/^(canopy|skybridge|roof|underground)$/.test(b.kind) && !(b as { underground?: unknown }).underground;

type Front = { door: XZ; yaw: number; kind: string; mode?: string; center?: XZ; width?: number; listed?: boolean; cover?: readonly { text: string; width?: number }[] };

export interface WorldHints {
  entrances?(b: Building): Entrance[];
  obstacle?(p: XZ, margin: number): boolean;
  cuts?: readonly CutShape[];
  cluttered?(p: XZ, r: number): boolean;
  scenery?(p: XZ, r: number): readonly { x: number; z: number; radius: number }[];
  front?(id: string): Front | undefined;
  street?: Street;
  heroes?: readonly { key: string; name: string; buildingId: string | null; at: XZ; radius: number; ownsStorefronts?: string[] | true }[];
}

const FENCE_EDGE = 25;

export class Sites {
  readonly data: WorldData;
  readonly geo: Geo;
  readonly spawn: XZ;
  readonly buildings: Building[];
  readonly shops: Shop[] = [];
  private hints: WorldHints;
  readonly drops: Drops;
  readonly surround: Surround = {
    free: (p, m) => !this.blocked(p, m),
    open: (a, b) => this.clearLine(a, b) && !this.railed(a, b),
    path: (p) => this.geo.nearestRoad(p[0], p[1], 30, isPath)?.dist ?? 30,
  };
  past(line: XZ[]) { return this.drops.any ? this.drops.around(line, this.surround) : line; }
  private noGo = new SpatialHash<Polygon>(128);
  private beds = new SpatialHash<Polygon>(128);
  private fences = new SpatialHash<[XZ, XZ]>(32);
  private cache = new Map<string, Site | null>();
  private taken: XZ[] = [];
  private gates = new Map<string, XZ>();
  private green?: XZ[];
  private boxes = new Map<Building, ReturnType<typeof boundsOf>>();
  private graphs = new Map<string, RoadGraph>();
  private topology = new Topology();
  private areas: Area[];
  private statues: Set<string>;
  private pinned = new Set<number>();

  constructor(data: WorldData, geo: Geo, hints: WorldHints = {}) {
    this.data = data; this.geo = geo; this.hints = hints; this.drops = new Drops(hints.cuts);
    this.spawn = data.manifest.spawn.at;
    this.buildings = data.buildings.filter(solid);
    this.statues = new Set((data.props ?? []).filter((q) => /statue|monument|fountain|art|sculpt/.test(q.kind)).flatMap((q) => (q.name ? [q.id, q.name] : [q.id])));
    this.areas = (data.areas ?? []).filter((a) => validPoly(a.polygon));
    const pin = (r: Rec) => { const k = idRank(r); if (k >= 0) this.pinned.add(k); };
    for (const b of this.buildings) pin(b);
    for (const r of [...(data.places ?? []), ...this.areas, ...(data.props ?? [])]) if (r) pin(r);
    for (const h of hints.heroes ?? []) pin({ id: h.buildingId ?? h.key, landmark: h.key });
    const wb = data.manifest.bounds;
    if ((wb.maxX - wb.minX) * (wb.maxZ - wb.minZ) > 4e6) this.green = this.areas.find((a) => /^(park|grass|plaza)$/.test(a.kind) && (this.rank(a) >= 0 || /quad/i.test(a.name ?? '')) && (inPolygon(a.polygon, ...this.spawn) || nearestEdge(a.polygon[0], this.spawn).d < 15))?.polygon[0];
    for (const a of this.areas) if (a.kind === 'garden' || a.kind === 'pitch') this.beds.insert(a.polygon, boundsOf(a.polygon[0]));
    for (const a of this.areas) if (a.kind === 'water' || a.kind === 'construction' || this.keepOut(a) || /cemeter|infant|yingying/i.test(`${a.name ?? ''} ${a.tags?.landuse ?? ''}`)) this.forbid(a.polygon);
    for (const p of data.props ?? []) if (p.points && p.points.length > 3 && /fence|wall|hedge/.test(p.kind) && dist(p.points[0], p.points[p.points.length - 1]) < 1) this.forbid([p.points]);
    for (const p of data.props ?? []) if (p.points && /fence|wall|hedge/.test(p.kind)) for (let i = 1; i < p.points.length; i++) {
      const seg: [XZ, XZ] = [p.points[i - 1], p.points[i]], bb = boundsOf(seg);
      this.fences.insert(seg, { minX: bb.minX - 2, minZ: bb.minZ - 2, maxX: bb.maxX + 2, maxZ: bb.maxZ + 2 });
    }
    for (const b of data.businesses ?? []) {
      if (!b?.name || !b.at || !this.inBounds(b.at)) continue;
      const front = hints.front?.(b.id), kind = shopKind(b, front?.kind);
      if (!kind) continue;
      const building = this.buildingOf(b);
      const inside = building && solid(building) ? this.entranceFor(b, building, front) : undefined;
      if (building && inside) {
        const host = building.name && building.name.toLowerCase() !== b.name.toLowerCase() && !/^\d/.test(building.name) ? building.name : undefined;
        this.shops.push({ business: b, kind, at: inside, building, host });
        continue;
      }
      let door = front && off(front.door, ...yawForward(front.yaw), 0.8);
      if (front && door && building && this.entrances(building).some((e) => dist(e.at, door!) < 3.5)) {
        const [fx, fz] = yawForward(front.yaw), here = door;
        door = [3.5, -3.5].map((s) => off(here, -fz, fx, s)).find((q) => !this.blocked(q, 0.4) && !this.onRoadway(q)) ?? here;
      }
      this.shops.push({ business: b, kind, at: door && !this.blocked(door) ? door : this.storefront(b), building });
    }
    keepToFronts(this, hints.front);
    this.shops.push(...this.fallbackShops());
  }

  private rank(r: Rec): number {
    const k = idRank(r);
    if (k >= 0) return k;
    const n = byName(r.name);
    return this.pinned.has(n) ? -1 : n;
  }
  named(name: string) { const k = byName(name); return k >= 0 ? this.landmarks.find((l) => l.rank === k) : undefined; }
  private keepOut(a: Area) { return !!LANDMARKS[this.rank(a)]?.keepOut; }
  private shunned(r: Rec) { return (UNSUITABLE.test(r.name ?? '') || SOLEMN.test(r.name ?? '')) && this.rank(r) < 0; }

  private forbid(poly: Polygon) { this.noGo.insert(poly, boundsOf(poly[0])); }

  entrances(b: Building): Entrance[] {
    const e = this.hints.entrances?.(b);
    const all = (e?.length ? e : b.entrances ?? []).filter((x) => x?.at);
    const doors = all.filter((x) => !/garage|service|loading|emergency|exit/.test(x.kind ?? ''));
    if (this.drops.any && doors.length > 1) { const up = doors.filter((x) => !this.drops.in(x.at, 0.5)); if (up.length) return up; }
    return doors.length ? doors : all;
  }

  inBounds([x, z]: XZ, m = 15) {
    const b = this.data.manifest.bounds;
    if (this.fence) { const f = this.fence, k = Math.min(m, FENCE_EDGE); if (x < f.minX + k || x > f.maxX - k || z < f.minZ + k || z > f.maxZ - k) return false; }
    return x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m;
  }

  fence: Bounds | null = null;
  within(p: XZ) { return !this.fence || this.inBounds(p, FENCE_EDGE); }
  enclose(b: Bounds) {
    const sights = this.landmarks;
    for (const m of ['car', 'legal', 'bike', 'walk'] as const) this.graph(m);
    this.fence = b;
    this._landmarks = sights.filter((s) => this.within(s.at));
    for (const [m, g] of this.graphs) g.clip((p) => this.inBounds(p, m === 'walk' || m === 'bike' ? 0 : 10));
  }

  solidAt(x: number, z: number) {
    const b = this.geo.buildingAt(x, z);
    return !b || solid(b) ? b : this.geo.buildingsNear(x, z, 0).find((q) => solid(q) && inPolygon(q.polygon, x, z));
  }

  blocked(p: XZ, margin = 0) {
    if (!this.inBounds(p) || this.solidAt(p[0], p[1])) return true;
    if (this.drops.any && this.drops.in(p, Math.min(margin, 1))) return true;
    if (this.noGo.at(p[0], p[1])?.some((a) => within(a, p[0], p[1]))) return true;
    if (!margin) return false;
    if (this.fences.at(p[0], p[1])?.some((f) => nearEdge(f, p, Math.min(margin, 1.2)))) return true;
    if (this.hints.obstacle?.(p, margin)) return true;
    return this.geo.buildingsNear(p[0], p[1], margin).some((b) => solid(b) && !beyond(boxOf(b.polygon[0]), p[0], p[1], margin + 1e-6) && b.polygon.some((r) => nearEdge(r, p, margin)));
  }

  private paved?: (x: number, z: number) => boolean;
  onRoadway([x, z]: XZ) { return (this.paved ??= roadway(this.geo))(x, z); }

  open(p: XZ, max = 80, margin = 1.5): XZ {
    const ok = (q: XZ) => !this.blocked(q, margin) && !this.onRoadway(q);
    if (this.drops.any) { const up = this.drops.lift(p, { ...this.surround, free: (q, m) => !this.blocked(q, m) && !this.onRoadway(q) }, margin); if (up) return up; }
    if (ok(p)) return p;
    for (let r = 2; r <= max; r += r < 20 ? 2 : 8) {
      const n = Math.min(24, 6 + Math.floor(r / 2));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, q = off(p, Math.cos(a), Math.sin(a), r);
        if (ok(q)) return q;
      }
    }
    const h = this.geo.nearestRoad(p[0], p[1], 400, isPath) ?? this.geo.nearestRoad(p[0], p[1], 400, isWalkable);
    return h ? (isDrivable(h.road) ? this.curbAt(h, p) : [h.x, h.z]) : p;
  }

  nearby(p: XZ, min: number, max: number, yaw = 0): XZ {
    let fallback: XZ | undefined;
    for (let i = 0; i < 36; i++) {
      const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35, [fx, fz] = yawForward(a);
      const q = off(p, fx, fz, min + (max - min) * ((i * 0.618) % 1));
      if (this.blocked(q, 2) || this.onRoadway(q)) continue;
      if (this.clearLine(p, q) && !this.fenced(p, q)) return q;
      fallback ??= q;
    }
    return fallback ?? this.open(off(p, ...yawForward(yaw), min));
  }

  fenced(a: XZ, b: XZ) {
    return (this.drops.any && this.drops.crosses(a, b)) || this.railed(a, b);
  }
  private railed(a: XZ, b: XZ) {
    const side = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return this.fences.query((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist(a, b) / 2 + 1).some(([c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0);
  }

  fenceNear(p: XZ, r: number) {
    let d = this.drops.any ? this.drops.gap(p, r) : Infinity;
    for (const f of this.fences.query(p[0], p[1], r)) d = Math.min(d, nearestEdge(f, p).d);
    return d;
  }

  inVista(p: XZ) {
    return !!this.green && !beyond(boxOf(this.green), p[0], p[1], 30.001) && (inPolygon([this.green], p[0], p[1]) || nearEdge(this.green, p, 30));
  }

  outsideVista(p: XZ): XZ {
    if (!this.inVista(p)) return p;
    let best: XZ | undefined, d = Infinity;
    for (const r of this.geo.roadsNear(p[0], p[1], 300, isPath)) for (const q of r.road.points) {
      const e = dist(q, p);
      if (e < d && !this.inVista(q) && nearestEdge(this.green!, q).d > 35 && !this.blocked(q, 2) && !this.onRoadway(q)) { d = e; best = q; }
    }
    return best ?? p;
  }

  clearLine(a: XZ, b: XZ) {
    const n = Math.ceil(dist(a, b) / 4);
    for (let i = 1; i < n; i++) if (this.solidAt(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
    return true;
  }

  private curbAt(h: { x: number; z: number; dx: number; dz: number; road: Road }, toward: XZ): XZ {
    const s = (toward[0] - h.x) * -h.dz + (toward[1] - h.z) * h.dx >= 0 ? 1 : -1;
    return [h.x - h.dz * s * (h.road.width / 2 + 2), h.z + h.dx * s * (h.road.width / 2 + 2)];
  }

  curb(p: XZ, r = 150) {
    const hits = this.geo.roadsNear(p[0], p[1], r, isCarRoad).filter((q) => q.road.kind !== 'service' && !q.road.bridge);
    const h = hits.find((q) => q.road.width >= 7 && q.dist < hits[0].dist + 80) ?? hits[0] ?? this.geo.nearestRoad(p[0], p[1], r, isCarRoad);
    if (!h) return null;
    const a = h.road.points[h.seg], b = h.road.points[h.seg + 1], len = dist(a, b);
    let [x, z] = [h.x, h.z];
    if (len > 50) {
      const t = Math.min(Math.max((x - a[0]) * h.dx + (z - a[1]) * h.dz, 22), len - 22);
      x = a[0] + h.dx * t; z = a[1] + h.dz * t;
    }
    const rightSide = (p[0] - x) * -h.dz + (p[1] - z) * h.dx >= 0 || h.road.oneway;
    const dx = rightSide ? h.dx : -h.dx, dz = rightSide ? h.dz : -h.dz;
    const lane = off([x, z], -dz, dx, h.road.width / (h.road.oneway ? 8 : 4));
    const curb = off([x, z], -dz, dx, h.road.width / 2 + 1.8);
    if (this.fence && !this.within(lane)) return null;
    return { lane, curb: this.blocked(curb) ? lane : curb, center: [x, z] as XZ, yaw: Math.atan2(-dx, -dz), street: h.road.name, oneway: !!h.road.oneway };
  }

  private outside(b: Building, p: XZ, d: number, dir?: XZ): XZ {
    const ring = [b.polygon[0], ...b.polygon.slice(1)];
    let e = nearestEdge(ring[0], p);
    for (const hole of ring.slice(1)) { const h = nearestEdge(hole, p); if (h.d < e.d) e = { ...h, nx: -h.nx, nz: -h.nz }; }
    if (dir && !inPolygon(b.polygon, ...off(e.at, dir[0], dir[1], d)) && inPolygon(b.polygon, ...off(e.at, -dir[0], -dir[1], 1.5))) e = { ...e, nx: dir[0], nz: dir[1] };
    const q = off(e.at, e.nx, e.nz, d);
    return this.blocked(q) ? this.open(q) : q;
  }

  buildingOf(b: Business) { return (b.buildingId && this.geo.buildings.get(b.buildingId)) || this.solidAt(b.at[0], b.at[1]); }

  private entranceFor(s: Business, b: Building, front?: Front): XZ | undefined {
    const inner = /^(interior|upper_floor|basement)$/.test(s.storefront ?? '');
    const hero = this.hints.heroes?.find((h) => h.buildingId === b.id), owns = hero?.ownsStorefronts;
    if (owns === true || (Array.isArray(owns) && owns.includes(s.id))) return undefined;
    if (front && front.mode !== 'wall') return undefined;
    if (!inner && (!front || b.name?.toLowerCase() === s.name.toLowerCase())) return undefined;
    const doors = this.entrances(b).filter((e) => e.door !== 'overhead');
    if (!doors.length) return undefined;

    if (front?.cover?.some((c) => c.text && (!inner || (c.width ?? Infinity) >= 1))) return undefined;
    const given = (s as Business & { detail?: { entrance?: unknown } }).detail?.entrance;
    const told = Array.isArray(given) && given.length >= 2 && given.every(Number.isFinite) ? (given as XZ) : undefined;
    const from = told ?? front?.door ?? s.at, main = doors.find((e) => e.main);
    const near = [...doors].sort((m, n) => dist(m.at, from) - dist(n.at, from))[0];
    const own = !told && !inner ? besideOwnDoor(this, s, b.id, doors, from, (e) => this.outside(b, e.at, 1.6, yawForward(e.yaw)), this.hints.street) : undefined;
    if (own) return own;
    const door = !told && main && dist(main.at, from) < dist(near.at, from) + 30 ? main : near, key = `${b.id}@${door.at}`;
    if (!this.gates.has(key)) {
      const [fx, fz] = yawForward(door.yaw), base = this.outside(b, door.at, 2.5, [fx, fz]), w = Math.max(4.5, (door.width ?? 2) / 2 + 2.5);
      const free = (q: XZ) => !this.blocked(q, 0.5) && !this.onRoadway(q) && this.clearLine(base, q) && doors.every((e) => dist(e.at, q) > 3.5);
      const mark = front?.door, lean = mark && (mark[0] - base[0]) * -fz + (mark[1] - base[1]) * fx < 0 && front!.cover?.find((c) => c.text) ? -1 : 1;
      const spots = [1, -1, 1.4, -1.4].map((k) => off(base, -fz, fx, w * k * lean));
      this.gates.set(key, spots.find(free) ?? base);
    }
    return this.gates.get(key)!;
  }

  private storefront(s: Business): XZ {
    const b = this.buildingOf(s);
    if (!b || !validPoly(b.polygon)) return this.blocked(s.at) ? this.open(s.at) : s.at;
    const e = nearestEdge(b.polygon[0], s.at), doors = this.entrances(b);
    let p: XZ = s.at, dir = s.yaw !== undefined ? yawForward(s.yaw) : undefined;
    const main = doors.find((d) => d.main) ?? doors[0];
    if (e.d > 25 && inPolygon(b.polygon, ...s.at) && main) { p = main.at; dir = yawForward(main.yaw); }
    let q = this.outside(b, p, 1.8, dir);
    const door = doors.find((d) => dist(d.at, q) < 4);
    if (door) {
      const w = nearestEdge(b.polygon[0], q);
      for (const side of [5, -5]) {
        const alt = this.outside(b, off(w.at, -w.nz, w.nx, side), 1.8);
        if (!doors.some((d) => dist(d.at, alt) < 3.5) && dist(alt, q) < 12) { q = alt; break; }
      }
    }
    return q;
  }

  private fallbackShops(): Shop[] {
    const out: Shop[] = [], served = new Set(this.shops.map((s) => s.building?.id)), halls = this.shops.filter((s) => s.kind === 'dining');
    for (const b of this.buildings) {
      if (served.has(b.id) || !b.name) continue;
      if (b.kind === 'dining' && !/programs|office/i.test(b.name) || /dining (hall|center)/i.test(b.name)) {
        if (halls.some((s) => inPolygon(b.polygon, ...s.business.at) || nearestEdge(b.polygon[0], s.business.at).d < 60)) continue;
        const site = this.building(b, 3);
        if (site) out.push({ kind: 'dining', building: b, at: site.at, business: { id: `dining:${b.id}`, name: b.name, category: 'dining', buildingId: b.id, at: site.at, provenance: b.provenance } });
      }
    }
    return out;
  }

  building(b: Building, d = 6, toward?: XZ): Site | null {
    const cached = d === 6 && !toward;
    if (cached && this.cache.has(b.id)) return this.cache.get(b.id)!;
    let site: Site | null = null;
    if (validPoly(b.polygon)) {
      const ring = b.polygon[0], center = centroid(ring), size = Math.sqrt(Math.abs(ringArea(ring)) / Math.PI);
      const doors = this.entrances(b);
      const door = toward ? [...doors].sort((m, n) => dist(m.at, toward) - dist(n.at, toward))[0] : doors.find((e) => e.main) ?? doors[0];
      let at: XZ;
      if (door) at = this.outside(b, door.at, d, yawForward(door.yaw));
      else {
        const road = toward ? null : this.geo.nearestRoad(center[0], center[1], 120, isWalkable);
        at = this.outside(b, toward ?? (road ? [road.x, road.z] : center), d);
      }
      if (this.onRoadway(at)) at = this.open(at, 20, 1);
      site = { id: b.id, name: b.name || b.address || 'Unnamed building', at, center, size, buildingId: b.id, fact: this.factFor(b.name, b) };
    }
    if (cached) this.cache.set(b.id, site);
    return site;
  }

  private factFor(name?: string, b?: Building) {
    if (name && b?.yearBuilt && b.yearBuilt > 1800 && b.provenance?.status === 'verified') return `${name} was built in ${b.yearBuilt}.`;
    return undefined;
  }

  shopSite(s: Shop): Site {
    return { id: s.business.id, name: s.business.name, at: s.at, center: s.business.at, size: 8, buildingId: s.building?.id };
  }

  private sight(b: Building): Site {
    const s = this.building(b, 12)!, view = LANDMARKS[this.rank(b)]?.view;
    const doors = this.entrances(b), main = doors.find((e) => e.main) ?? doors[0];
    if (!view && main && !main.inferred) return s;
    const toward = view ? face(s.center, view) : this.spawn;
    let best: Site | null = null, top = -Infinity;
    const spots = doors.length ? doors.map((e) => this.outside(b, e.at, 12, yawForward(e.yaw))) : [];
    spots.push(this.outside(b, toward, 12));
    for (const q of spots) {
      const at = this.onRoadway(q) || !this.inBounds(q) ? this.open(q, 20, 1) : q;
      const len = dist(at, s.center) || 1, ux = (at[0] - s.center[0]) / len, uz = (at[1] - s.center[1]) / len;
      const far = dist(s.center, toward) || 1, facing = (ux * (toward[0] - s.center[0]) + uz * (toward[1] - s.center[1])) / far;
      let room = 0;
      while (room < 36 && !this.solidAt(...off(at, ux, uz, room + 6))) room += 6;
      const score = facing * (view ? 4 : 1.5) + room / 24 + (dist(at, s.at) < 1 ? 0.4 : 0);
      if (score > top) { top = score; best = { ...s, at }; }
    }
    return best!;
  }

  private scenic(q: XZ) {
    return !this.blocked(q, 2) && !this.onRoadway(q) && !this.hints.cluttered?.(q, 5) && !this.beds.query(q[0], q[1]).some((a) => inPolygon(a, q[0], q[1]));
  }

  viewpoint(s: Site): XZ {
    const b = s.buildingId ? this.geo.buildings.get(s.buildingId) : undefined, ring = b?.polygon[0];
    const d0 = dist(s.at, s.center), base = d0 > 2 ? Math.atan2(s.at[1] - s.center[1], s.at[0] - s.center[0]) : Math.PI / 2;
    const want = ring ? Math.min(50, 24 + s.size * 0.5) : 13;
    const trees = this.hints.scenery?.(s.center, s.size + want * 1.6 + 10) ?? [];
    const walls = this.geo.buildingsNear(s.center[0], s.center[1], s.size * 1.5 + want * 1.6 + 20).filter((w) => w !== b && solid(w) && (w.height || 5) > 2);
    let best: XZ | undefined, top = -Infinity;
    for (let i = 0; i < 16; i++) {
      const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      if (!ring && Math.abs(turn) > 1.2) break;
      const ux = Math.cos(base + turn), uz = Math.sin(base + turn);
      let edge = ring ? 0 : 3;
      if (ring) { const l = nearestEdge(ring, face(s.center, [ux, uz])); edge = Math.max(0, (l.at[0] - s.center[0]) * ux + (l.at[1] - s.center[1]) * uz); }
      const facade = off(s.center, ux, uz, edge);
      for (const k of [1, 0.7, 1.3]) {
        const back = want * k, q = off(facade, ux, uz, back), cost = Math.abs(turn) * 1.3 + Math.abs(k - 1) * 2;
        if (-cost < top - 1e-9 || !this.scenic(q) || this.blocked(off(q, ux, uz, 4), 1)) continue;
        let cover = 0;
        for (const side of [-0.4, -0.2, 0, 0.2, 0.4]) {
          const t = off(facade, -uz, ux, Math.min(s.size, 25) * side), len = dist(q, t) || 1, dx = (t[0] - q[0]) / len, dz = (t[1] - q[1]) / len;
          let hid = 0;
          const across = walls.filter((w) => { const bb = boxOf(w.polygon[0]); return bb.maxX >= Math.min(q[0], t[0]) && bb.minX <= Math.max(q[0], t[0]) && bb.maxZ >= Math.min(q[1], t[1]) && bb.minZ <= Math.max(q[1], t[1]); });
          if (across.length) for (let m = 2; m < len && !hid; m += 3) { const p = off(q, dx, dz, m); if (across.some((w) => this.covers(w, p))) hid = 1.5; }
          if (!hid) for (const tr of trees) {
            const m = (tr.x - q[0]) * dx + (tr.z - q[1]) * dz;
            if (m > 0 && m < len && Math.abs((tr.x - q[0]) * dz - (tr.z - q[1]) * dx) < Math.max(1, tr.radius * 0.7)) { hid = Math.max(hid, m < len * 0.6 ? 0.7 : 0.3); }
          }
          cover += hid;
          if (-cover * 2 - cost < top - 1e-9) break;
        }
        if (-cover * 2 - cost < top - 1e-9) continue;
        let road = 0;
        for (let m = 6; m < back && !road; m += 8) if (this.onRoadway(off(q, -ux, -uz, m))) road = 0.6;
        const score = -cover * 2 - road - Math.abs(turn) * 1.3 - Math.abs(k - 1) * 2;
        if (score > top) { top = score; best = q; }
      }
      if (i > 6 && top > -3) break;
    }
    return best ?? this.nearby(s.at, 8, 14, Math.atan2(-Math.cos(base), -Math.sin(base)));
  }
  photoSpot(s: Site): XZ {
    const was = this.viewpoint(s), b = s.buildingId ? this.geo.buildings.get(s.buildingId) : undefined;
    if (!b || !this.hints.scenery) return was;
    return clearerView(this, s, was, LANDMARKS[this.rank(b)]?.view, this.hints.scenery(s.center, s.size * 1.8 + 90), (q) => this.scenic(q), (q) => !!this.hints.cluttered?.(q, 5));
  }

  private monument(id: string, name: string, c: XZ, r = 6, fact = this.factFor(name), rank = -1): Site {
    const d = dist(c, this.spawn) || 1;
    const [vx, vz] = LANDMARKS[rank]?.view ?? (d > 2 ? [(this.spawn[0] - c[0]) / d, (this.spawn[1] - c[1]) / d] : [0, 1]);
    let at: XZ | undefined;
    for (let i = 0; i < 12 && !at; i++) {
      const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.52, q = off(c, vx * Math.cos(a) - vz * Math.sin(a), vx * Math.sin(a) + vz * Math.cos(a), r + 1);
      if (!this.blocked(q, 1.2) && !this.onRoadway(q) && this.clearLine(c, q)) at = q;
    }
    return { id, name, at: at ?? this.open(off(c, vx, vz, r + 1)), center: c, size: 5, fact };
  }

  place(p: Place): Site {
    const own = (p.buildingId && this.geo.buildings.get(p.buildingId)) || undefined, rank = this.rank(p), k = p.name.toLowerCase(), id = recordId(p.id);
    const twin = this.areas.find((q) => recordId(q.id) === id && q.kind !== 'parking' && q.kind !== 'construction' && q.kind !== 'water');
    const b = (own && solid(own) ? own : undefined) ?? (twin ? undefined : this.solidAt(p.at[0], p.at[1]) ?? this.geo.buildingsNear(p.at[0], p.at[1], 60).find((q) => solid(q) && namesOf(q).includes(k)));
    const extra = p as Place & { description?: unknown; fact?: unknown };
    const given = [extra.description, extra.fact].find((v): v is string => typeof v === 'string' && v.length > 0);
    const known = this.factFor(p.name);
    if (b) { const s = this.sight(b); return { ...s, id: p.id, name: p.name, fact: known ?? given ?? s.fact }; }
    if (/art|stat|monument|sculpture|fountain|memorial/i.test(p.kind ?? '') || this.statues.has(id) || this.statues.has(p.name)) return this.monument(p.id, p.name, p.at, 6, known ?? given, rank);
    const a = twin ?? (rank >= 0 ? this.areas.find((q) => this.rank(q) === rank) : undefined) ?? this.areas.find((q) => (p.landmark && q.landmark === p.landmark) || (q.name && q.kind !== 'parking' && q.kind !== 'construction' && (q.name.toLowerCase() === k || k.startsWith(`${q.name.toLowerCase()} on `))));
    if (a) {
      const s = this.areaSite(a);
      const here = inPolygon(a.polygon, ...p.at) && !this.blocked(p.at, 1.5) && Math.abs(ringArea(a.polygon[0])) < 45000;
      return { ...s, id: p.id, name: p.name, ...(here ? { at: this.open(p.at), center: p.at } : {}), fact: known ?? given };
    }
    return { id: p.id, name: p.name, at: this.open(p.at), center: p.at, size: 10, grounds: true, fact: known ?? given };
  }

  private areaSite(a: Area): Site {
    const ring = a.polygon[0], size = Math.sqrt(Math.abs(ringArea(ring)) / Math.PI);
    let c = centroid(ring), at: XZ | undefined;
    if (!inPolygon(a.polygon, ...c)) { const e = nearestEdge(ring, c); c = off(e.at, e.nx, e.nz, -Math.min(8, size / 2)); }
    if (this.keepOut(a)) {
      const n = Math.min(8, size / 2);
      const view = LANDMARKS[this.rank(a)].view;
      let e = nearestEdge(ring, view ? face(c, view) : this.spawn);
      if (this.blocked(off(e.at, e.nx, e.nz, 6), 1.5)) { const far = off(c, e.nx, e.nz, 2000); e = nearestEdge(ring, far); }
      at = this.open(off(e.at, e.nx, e.nz, 7));
      c = off(e.at, e.nx, e.nz, -n);
    } else if (size > 120) { const e = nearestEdge(ring, this.spawn); c = off(e.at, e.nx, e.nz, -15); }
    return { id: a.id, name: a.name!, at: at ?? this.open(c), center: c, size: Math.min(size, 30), grounds: true, fact: this.factFor(a.name) };
  }

  private _landmarks?: Site[];
  get landmarks(): Site[] {
    if (this._landmarks) return this._landmarks;
    const cands: { score: number; key: string; rank: number; make: () => Site | null }[] = [];
    const add = (r: Rec, score: number, make: (rank: number) => Site | null) => {
      const name = r.name;
      if (!name || this.shunned(r)) return;
      const k = this.rank(r), slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/fountain$/,'');
      cands.push({ key: k >= 0 ? `#${k}` : slug, rank: k, score: k >= 0 ? 300 - k * 4 + score / 10 : score, make: () => make(k) });
    };
    for (const h of this.hints.heroes ?? []) {
      const b = h.buildingId ? this.geo.buildings.get(h.buildingId) : undefined;
      const rec = { id: h.buildingId ?? h.key, landmark: h.key, name: h.name };
      if (b && validPoly(b.polygon)) add(rec, 70, () => this.sight(b));
      else if (!b) add(rec, 70, (rank) => {
        const r = Math.min(Math.max(h.radius || 6, 5), 40), s = this.monument(`landmark:${h.key}`, h.name, h.at, r + 2, undefined, rank);
        return r > 15 ? { ...s, size: r, grounds: true } : s;
      });
    }
    for (const p of this.data.places ?? []) {
      if (!p?.at || !p.name || NO_SIGHT.test(p.kind ?? '') || /district$/i.test(p.name)) continue;
      add(p, /landmark|monument|statue|attraction|sight|historic|memorial|viewpoint|quad/i.test(p.kind ?? '') ? 50 : /park|garden/i.test(p.kind ?? '') ? 22 : 32, () => this.place(p));
    }
    for (const b of this.buildings) {
      if (!b.name || /parking|utility|garage|canopy/.test(b.kind) || /parking|warehouse/i.test(b.name)) continue;
      const area = Math.abs(ringArea(b.polygon[0]));
      let s = Math.min(15, Math.sqrt(area) / 6) + Math.min(5, (b.height || 10) / 8);
      if (b.landmark) s += 45;
      if (b.yearBuilt) s += Math.max(0, (1960 - b.yearBuilt) / 6);
      if (/stadium|arena|library/.test(b.kind)) s += 10;
      if (/house|residen|apartment|dorm|hotel|medical|restaurant|retail|office|commercial/.test(b.kind)) s -= b.landmark ? 20 : 30;
      add(b, s, () => this.sight(b));
    }
    for (const p of this.data.props ?? []) {
      if (p.name && /statue|monument|memorial|fountain|artwork|sculpture/.test(p.kind)) add(p, 30, (rank) => this.monument(p.id, p.name!, p.at, 6, undefined, rank));
    }
    for (const a of this.areas) {
      if (a.name && /^(grass|park|plaza|garden|wood)$/.test(a.kind) && Math.abs(ringArea(a.polygon[0])) > 800) add(a, /quad/i.test(a.name) ? 45 : 15, () => this.areaSite(a));
    }
    cands.sort((a, b) => b.score - a.score);
    const out: Site[] = [], seen = new Set<string>();
    for (const c of cands) {
      if (out.length >= 40) break;
      if (seen.has(c.key)) continue;
      const s = c.make();
      if (!s || this.blocked(s.at) || out.some((o) => dist(o.at, s.at) < (c.score > 100 ? 8 : 35) || (o.buildingId && o.buildingId === s.buildingId))) continue;
      seen.add(c.key); out.push(c.rank >= 0 ? { ...s, known: true, rank: c.rank } : s);
    }
    return (this._landmarks = out);
  }

  buildingsAround(p: XZ, min: number, max: number, kinds: RegExp, limit = 12, only?: (b: Building) => boolean): Site[] {
    const all = this.geo.buildingsNear(p[0], p[1], max + 60)
      .filter((b) => kinds.test(b.kind ?? '') && (b.name || b.address) && solid(b) && !/greenhouse|garage|canopy|utility|shed|parking|religious/.test(b.kind)
        && (!only || only(b)) && this.within(b.polygon[0][0]) && !this.shunned(b) && !(b.name && /^building \d+$/i.test(b.name)));
    const named = all.filter((b) => b.name);
    const found = (named.length >= 4 ? named : all)
      .map((b) => ({ b, d: dist(b.polygon[0][0], p) }))
      .filter((c) => c.d > min * 0.7 && c.d < max + 40)
      .sort((m, n) => m.d - n.d);
    const step = Math.max(1, found.length / (limit * 2)), out: Site[] = [];
    for (let i = 0; i < found.length && out.length < limit; i += step) {
      const s = this.building(found[Math.floor(i)].b);
      if (s && this.within(s.at) && dist(s.at, p) >= min * 0.8 && dist(s.at, p) <= max * 1.2) out.push(s);
    }
    return out;
  }

  destination(p: XZ, min: number, max: number, kinds: RegExp, rng: () => number, avoid: XZ[] = []): Site | null {
    const ok = (s: Site) => dist(s.at, p) > 40 && this.within(s.at) && avoid.every((a) => dist(a, s.at) > 50);
    const tries: [number, number, RegExp][] = [[min, max, kinds], [min * 0.5, max * 2, kinds], [min * 0.5, max * 2, /./], [30, 20000, /./]];
    for (const [lo, hi, k] of tries) {
      const c = this.buildingsAround(p, lo, hi, k).filter(ok);
      if (c.length) return pick(c, rng);
      if (k.source === '.') {
        const alt = [...this.landmarks, ...this.shops.map((s) => this.shopSite(s))].filter((s) => dist(s.at, p) > lo && dist(s.at, p) < hi && ok(s));
        if (alt.length) return pick(alt, rng);
      }
    }
    const any = this.landmarks.filter(ok);
    return any.length ? pick(any, rng) : null;
  }

  shopsAround(p: XZ, min: number, max: number, kinds: ReadonlySet<ShopKind>) {
    return this.shops.filter((s) => kinds.has(s.kind) && this.within(s.at) && dist(s.at, p) >= min && dist(s.at, p) <= max).sort((a, b) => dist(a.at, p) - dist(b.at, p));
  }

  signed(s: Shop) {
    const b = s.business;
    if (s.host || /^(interior|upper_floor|basement|mobile|kiosk)$/.test(b.storefront ?? '')) return false;
    const front = this.hints.front?.(b.id);
    if (!front) return !this.hints.front && /^(street|whole_building)$/.test(b.storefront ?? '');
    return front.mode === 'full' && !front.listed && (!front.cover || front.cover.some((c) => c.text && (c.width ?? Infinity) >= 2));
  }
  beforeFront(s: Shop): XZ {
    const f = this.signed(s) ? this.hints.front?.(s.business.id) : undefined;
    if (!f?.center) return s.at;
    const [fx, fz] = yawForward(f.yaw), side = (s.at[0] - f.center[0]) * -fz + (s.at[1] - f.center[1]) * fx, half = Math.max(0, (f.width ?? 4) / 2 - 1.2);
    if (Math.abs(side) <= half + 0.6) return s.at;
    for (const k of [1, 0.5, 0]) for (const out of [1.3, 2.2]) {
      const q = off(off(f.center, -fz, fx, Math.sign(side) * half * k), fx, fz, out);
      if (!this.blocked(q, 0.6) && !this.onRoadway(q) && dist(q, s.at) < 8) return q;
    }
    return s.at;
  }
  private fronts = new Map<string, Shop | null>();
  treatStop(from: XZ = this.spawn, min = 60): Shop | undefined {
    const key = `${Math.round(from[0])},${Math.round(from[1])},${min}`;
    let got = this.fronts.get(key);
    if (got === undefined) {
      const [fx, fz] = yawForward(this.data.manifest.spawn.yaw), home = dist(from, this.spawn) < 150;
      const lean = ({ at, kind }: Shop, d: number) => d + (/^(coffee|bakery|convenience|dessert|tea)$/.test(kind) ? 0 : 50) + (/^(grocery|dining)$/.test(kind) ? 80 : 0)
        + (home ? (1 - ((at[0] - from[0]) * fx + (at[1] - from[1]) * fz) / (dist(at, from) || 1)) * 40 : 0);
      const near = this.shopsAround(from, min, 340, SNACKS).filter((s) => this.signed(s));
      const walk = near.length ? this.graph('walk').reachFrom(from, 600) : () => 0;
      const cost = (s: Shop) => lean(s, Math.max(dist(s.at, from), walk(s.at)));
      got = near.map((s) => [cost(s), s] as const).sort((a, b) => a[0] - b[0])[0]?.[1] ?? this.welcomeSnack(from, min) ?? null;
      this.fronts.set(key, got);
    }
    return got ?? undefined;
  }

  welcomeSnack(from: XZ = this.spawn, min = 60): Shop | undefined {
    const [fx, fz] = yawForward(this.data.manifest.spawn.yaw), home = dist(from, this.spawn) < 150;
    const cost = ({ at, kind }: Shop) => {
      const d = dist(at, from) || 1, ahead = ((at[0] - from[0]) * fx + (at[1] - from[1]) * fz) / d;
      return d + (/^(coffee|bakery|convenience|dessert|tea)$/.test(kind) ? 0 : 60) + (home ? (1 - ahead) * 60 : 0);
    };
    return this.shopsAround(from, min, 320, SNACKS).sort((a, b) => cost(a) - cost(b))[0];
  }

  streetAt(p: XZ) { return this.geo.nearestRoad(p[0], p[1], 120, (r) => (r.name?.length ?? 0) > 4 && r.kind !== 'service' && isDrivable(r))?.road.name; }

  private beside(p: XZ) {
    let best: string | undefined, d = 35;
    for (const b of this.geo.buildingsNear(p[0], p[1], 35)) {
      if (!b.name || !solid(b) || /utility|parking|commercial|house/.test(b.kind) || this.shunned(b)) continue;
      const e = nearestEdge(b.polygon[0], p).d;
      if (e < d) { d = e; best = b.name; }
    }
    return best ?? this.streetAt(p);
  }

  aside(p: XZ): XZ {
    const counters = this.shops.filter((s) => dist(s.at, p) < 30).map((s) => s.at);
    const busy = [...counters, ...this.geo.buildingsNear(p[0], p[1], 30).flatMap((b) => this.entrances(b).map((e) => e.at))];
    let spare: XZ | undefined;
    for (const r of [9, 12, 16, 22]) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, q = off(p, Math.cos(a), Math.sin(a), r);
      if (this.blocked(q, 2) || this.onRoadway(q) || this.inVista(q) || busy.some((o) => dist(o, q) < 8.5)) continue;
      if (this.clearLine(p, q) && !this.fenced(p, q)) return q;
      spare ??= q;
    }
    return spare ?? p;
  }

  claim(p: XZ, gap = 14): XZ {
    p = besideMonument(this, p, (o) => !this.taken.some((t) => dist(t, o) < gap), (o) => this.scenic(o));
    p = this.outsideVista(p);
    let q = this.open(p, 80, 2);
    for (let i = 0; i < 30 && (this.taken.some((t) => dist(t, q) < gap) || this.inVista(q)); i++) {
      const a = i * 2.4;
      q = this.open(off(p, Math.cos(a), Math.sin(a), gap + i * gap * 0.15), 60, 2);
    }
    q = offDoorstep(this, q, (o) => !this.taken.some((t) => dist(t, o) < gap));
    this.taken.push(q);
    return q;
  }

  graph(mode: 'car' | 'legal' | 'bike' | 'walk'): RoadGraph {
    let g = this.graphs.get(mode);
    if (g) return g;
    const major: Partial<Record<Road['kind'], number>> = { primary: 1, secondary: 1, tertiary: 1.05, residential: 1.25 };
    const roads = this.data.roads ?? [];
    if (mode === 'car') {
      const b = this.data.manifest.bounds, edge = Math.min(150, (b.maxX - b.minX) / 10);
      g = new RoadGraph(roads, (r) => (r.tunnel || !r.points?.length || !this.inBounds(r.points[0], edge) || !this.inBounds(r.points[r.points.length - 1], edge) || /private|no/.test(r.tags?.access ?? '') ? 0 : major[r.kind] ?? 0), false, this.topology);
      if (g.empty) g = new RoadGraph(roads, (r) => (isCarRoad(r) ? 1 : 0), false, this.topology);
    } else if (mode === 'legal') {
      g = new RoadGraph(roads, (r) => (r.tunnel ? 0 : major[r.kind] ?? (r.kind === 'service' && r.width > 5 ? 2 : 0)), true, this.topology);
      if (g.empty) g = this.graph('car');
    } else if (mode === 'bike') {
      const ride = (r: Road) => {
        const way = r.tags?.footway;
        if (r.tunnel || r.tags?.indoor === 'yes' || /private|no/.test(r.tags?.access ?? '') || way === 'access_aisle') return 0;
        if (r.kind === 'cycleway') return 1;
        if (r.kind === 'footway' || r.kind === 'path') return way === 'crossing' || way === 'traffic_island' ? 2.5 : way === 'sidewalk' ? 2.2 : r.width >= 3 ? 1 : r.width >= 2 ? 1.3 : 2;
        if (r.bikeLane) return 1.15;
        return r.kind === 'residential' ? 1.4 : r.kind === 'tertiary' ? 1.7 : 0;
      };
      const fences: [XZ, XZ][] = [];
      for (const p of this.data.props ?? []) if (p.points && /fence|wall|hedge/.test(p.kind)) for (let i = 1; i < p.points.length; i++) fences.push([p.points[i - 1], p.points[i]]);
      const clear = clearance(this.buildings, fences, this.drops);
      g = new RoadGraph(roads.filter((r) => ride(r) > 0 && clear(r)), ride, false, this.topology);
      if (g.empty || g.extent < 2500) g = new RoadGraph(roads, (r) => (r.tunnel ? 0 : isPath(r) ? 1 : major[r.kind] ? 1.8 * major[r.kind]! : 0), false, this.topology);
    } else g = new RoadGraph(roads, (r) => (!isWalkable(r) ? 0 : r.kind === 'steps' ? 2 : isPath(r) ? 1 : 1.3), false, this.topology);
    this.graphs.set(mode, g);
    return g;
  }

  private covers(b: Building, [x, z]: XZ) {
    let bb = this.boxes.get(b);
    if (!bb) this.boxes.set(b, (bb = boundsOf(b.polygon[0])));
    return x >= bb.minX && x <= bb.maxX && z >= bb.minZ && z <= bb.maxZ && inPolygon(b.polygon, x, z);
  }

  collectibles(): Site[] {
    const rng = rngFrom('activities.collectibles');
    type Cand = { score: number; make: () => Site | null };
    const b = this.data.manifest.bounds, area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
    const count = Math.round(Math.min(50, Math.max(12, area / 250000)));
    const cellSize = Math.min(220, Math.sqrt(area / (count * 3)));
    const cells = new Map<string, Cand[]>();
    const nudge = (key: string) => { let h = 7; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0; return ((h >>> 0) % 1000) / 1000; };
    const add = (id: string, at: XZ, score: number, make: () => Site | null) => {
      const cell = `${Math.floor(at[0] / cellSize)},${Math.floor(at[1] / cellSize)}`;
      let l = cells.get(cell); if (!l) cells.set(cell, (l = []));
      l.push({ score: score + nudge(id), make });
    };
    const reach = (q: XZ) => {
      if (this.blocked(q, 1.2) || this.onRoadway(q)) return false;
      if (!this.data.roads.length) return true;
      const h = this.geo.nearestRoad(q[0], q[1], 70, isWalkable);
      return !!h && !this.fenced(q, [h.x, h.z]) && this.clearLine(q, [h.x, h.z]);
    };

    const byBuilding = (bld: Building): Site | null => {
      const ring = bld.polygon[0], sign = ringArea(ring) > 0 ? 1 : -1, door = this.entrances(bld)[0]?.at;
      let best: XZ | null = null, score = -Infinity;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], len = dist(a, c);
        if (len < 6) continue;
        const q = off([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], ((c[1] - a[1]) / len) * sign, (-(c[0] - a[0]) / len) * sign, Math.max(2.5, Math.min(4, (bld.height || 8) * 0.2)));
        const s = (door ? dist(door, q) : 0) + len * 0.1;
        if (s > score && reach(q)) { score = s; best = q; }
      }
      return best && { id: bld.id, name: bld.name || bld.address || this.streetAt(best) || 'a back lot', at: best, center: best, size: 5, buildingId: bld.id };
    };
    const inArea = (a: Area, salt: string): Site | null => {
      const r = rngFrom(a.id + salt), bb = boundsOf(a.polygon[0]);
      for (let i = 0; i < 12; i++) {
        const q: XZ = [bb.minX + (bb.maxX - bb.minX) * r(), bb.minZ + (bb.maxZ - bb.minZ) * r()];
        if (inPolygon(a.polygon, ...q) && reach(q)) return { id: a.id + salt, name: a.name || `Near ${this.beside(q) ?? 'the green'}`, at: q, center: q, size: 5 };
      }
      return null;
    };

    for (const p of this.data.props ?? []) {
      if (!p.at || this.shunned(p) || !/statue|monument|memorial|fountain|artwork|sculpture|bench|gazebo/.test(p.kind)) continue;
      add(p.id, p.at, p.kind === 'bench' ? 1 : 3, () => {
        const r = rngFrom(p.id)() * 6.28, q = off(p.at, Math.cos(r), Math.sin(r), p.kind === 'bench' ? 2 : 4);
        return reach(q) ? { id: p.id, name: p.name || `Near ${this.beside(q) ?? 'a bench'}`, at: q, center: q, size: 5 } : null;
      });
    }
    const lush = this.areas.filter((a) => /^(park|garden|wood|plaza|grass)$/.test(a.kind) && !this.shunned(a) && Math.abs(ringArea(a.polygon[0])) > 400);
    for (const a of lush) for (let i = 0; i < (a.name ? 3 : 1); i++) add(a.id + i, centroid(a.polygon[0]), a.kind === 'grass' ? 1.5 : 3, () => inArea(a, `#${i}`));
    const named = this.buildings.filter((q) => q.name && !this.shunned(q) && /academic|university|library|dining|dorm|residence|stadium|arena|athlet|cultur|museum|research/.test(q.kind));
    const near = named.filter((q) => dist(q.polygon[0][0], this.spawn) < 1600), campus = near.length >= 60 ? near : named;
    const core = named.length >= 30, hubs = new Set(campus.flatMap((q) => { const [i, j] = q.polygon[0][0].map((v) => Math.floor(v / cellSize)); return [-1, 0, 1].flatMap((m) => [-1, 0, 1].map((n) => `${i + m},${j + n}`)); }));
    if (core) for (const k of [...cells.keys()]) if (!hubs.has(k)) cells.delete(k);
    for (const bld of core ? campus : this.buildings.filter((q) => !this.shunned(q))) add(bld.id, bld.polygon[0][0], bld.name ? 2.5 : 1, () => byBuilding(bld));

    const lists = [...cells.entries()].sort(([m], [n]) => (m < n ? -1 : 1)).map(([, l]) => l.sort((m, n) => n.score - m.score));
    for (let i = lists.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [lists[i], lists[j]] = [lists[j], lists[i]]; }
    const out: Site[] = [];
    const snack = this.welcomeSnack();
    const first = snack ? this.nearby(this.spawn, 45, 60, Math.atan2(this.spawn[0] - snack.at[0], this.spawn[1] - snack.at[1])) : this.nearby(this.spawn, 45, 75, this.data.manifest.spawn.yaw + 0.9);
    if (!this.blocked(first)) out.push({ id: 'first', name: 'Near the start', at: first, center: first, size: 5 });
    const gap = Math.max(35, cellSize * 0.45);
    for (let round = 0; round < 6 && out.length < count; round++) {
      for (const l of lists) {
        if (out.length >= count) break;
        const s = l.shift()?.make();
        if (s && out.every((o) => o.id !== s.id && dist(o.at, s.at) > gap)) out.push(s);
      }
    }
    if (out.length < 8) {
      for (const a of lush) for (let i = 3; i < 12 && out.length < count; i++) {
        const s = inArea(a, `#${i}`);
        if (s && out.every((o) => dist(o.at, s.at) > 40)) out.push(s);
      }
    }
    return out;
  }
}
