import { groundsOf } from '../../core/building-grounds.ts';
import { CELL, RESETTLE, cellOf, resettle } from './resettle.ts';
import { Forecourts } from './storefronts/fuel-parking.ts';
import { Spacing, REACH } from './spacing.ts';
import type { Area, Prop, Road, WorldData, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, SpatialHash, wrapAngle, yawForward, yawFromDir, type Geo, type RoadHit } from '../../core/geo.ts';
import type { ParkingStall, RailClearance, StreetProp, Walkways } from '../world/api.ts';
import type { VehicleKind } from './api.ts';
import { specOf } from './assets.ts';
import { CurbsAhead } from './livesave/curbs.ts';
import { busSites, type BusSite, type SiteRole } from './sites.ts';
import { mixAt } from './nbike/mix.ts';
import { onCampusGrounds } from './npark/grounds.ts';
import { curbLine } from './npark/paint.ts';
import { BAY, capacityOf, curbUse, lotUse, occupancy, pickKind, type Pool } from './uses.ts';
import { clearOfRails } from './rails.ts';
import { besideRack } from '../world/terrainfix/cuts/beside.ts';
import { itemKey } from '../world/place-seed.ts';

type Minor = 'moped' | 'cart' | 'plow' | SiteRole;

export interface Pose { x: number; z: number; yaw: number }
export interface Spot extends Pose {
  id: string; kind: VehicleKind;
  stall?: string;
  minor?: Minor;
  sign?: string;
  pool?: Pool;
}
interface Frame { x: number; z: number; dx: number; dz: number }
interface OnRoad extends Frame { road: Road }
interface Run { ax: number; az: number; dx: number; dz: number; len: number }
interface Seg extends Run { road: Road }
interface Keep { x: number; z: number; r: number; crossing?: boolean; id?: string }
interface Part { road: Road; end: number; flip: boolean }
interface Chain { road: Road; pts: XZ[]; len: number; parts: Part[] }
interface Stand extends Pose { id: string; role: 'rack' | 'hub' | 'moto'; open?: boolean; radius?: number }
interface Meter { x: number; z: number; mark: boolean }
interface Strip { a: Area; box: Box }
interface Where { lot?: Area; street?: Road }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const at = (x: number, z: number) => ({ minX: x, minZ: z, maxX: x, maxZ: z });
const STREETS = new Set<string>(['primary', 'secondary', 'tertiary', 'residential']);
const HOUSING = new Set(['dorm', 'residential']);
const CAMPUS = new Set(['academic', 'dorm', 'library', 'dining', 'stadium', 'arena', 'greenhouse']);
const PAVED = new Set(['asphalt', 'concrete', 'pavers', 'gravel']);
const THING: Record<string, number> = {
  bench: 1, bike_rack: 1.9, bike_share: 1.9, bike_shelter: 4, picnic: 1.1, picnic_table: 1.1, fountain: 3, statue: 1, sculpture: 1.1, installation: 1.5, cabinet: 0.7, street_cabinet: 0.7, planter: 0.7,
  dumpster: 1.3, meter: 0.15, parking_meter: 0.15, bike_repair: 0.6, floodlight: 0.4, kiosk: 0.6, transit_kiosk: 0.6, notice_board: 0.9, cafe_table: 1.3, asset: 0.6,
  little_library: 0.4, info_board: 0.7, give_box: 0.5, book_drop: 0.4, vending_machine: 0.6, grill: 0.6, block: 0.8, power_pylon: 4, tower: 2.5,
};
const MARKER = /crossing|crosswalk|stop_sign|^signal$|traffic_signal|yield|bus_stop|^shelter$|manhole|mural|billboard|chimney|clock/;
const GATE = /^(gate|lift_gate|swing_gate|parking_entrance|chain)$/;
const RACK = /^(bike_rack|bicycle_parking|bike_parking|bicycle_rack|scooter_rack)$/;
const HUB = /^(bike_share|bicycle_rental|bike_rental|scooter_share)$/;
const isShareRack = (p: Prop | undefined) => !!p && RACK.test(p.kind) && /^(yes|true|1)$/i.test(p.tags?.bike_share ?? '');
const METER = /^(parking_)?meter$/;
const WIDE = 22;
const DRAWN = /lamp|hydrant|bench|bin$|trash|recycling|bollard|mailbox|rack|parking$|fountain|statue|picnic|phone|dumpster|flagpole|cabinet|utility_pole|charg|bike_share/;
const thingSize = (kind: string, radius: number | undefined, least: number) => (radius && radius > 0 ? Math.min(radius, WIDE) : THING[kind] ?? least);

const atGrade = (r: Road) => !r.bridge && !r.tunnel && !(r.layer ?? 0);
const isStreet = (r: Road) => STREETS.has(r.kind) && atGrade(r);
const isCarRoad = (r: Road) => isDrivable(r) && r.kind !== 'busway' && atGrade(r);
const access = (r: Road) => r.tags?.motor_vehicle ?? r.tags?.access ?? '';
const parkingTag = (r: Road, side: number) => {
  const t = r.tags, n = side > 0 ? 'right' : 'left';
  return t && (t[`parking:${n}`] ?? t['parking:both'] ?? t[`parking:lane:${n}`] ?? t['parking:lane:both']);
};
const banned = (v: string | undefined) => v !== undefined && /^(no|separate|fire_lane)/.test(v);

export function stallSpots(stalls: readonly ParkingStall[], rng: (name: string) => () => number, lot?: Area): Spot[] {
  const out: Spot[] = [], occ = new Map<string, number>(), use = lotUse(lot), cap = capacityOf(lot?.tags), ranks: number[] = [];
  const scale = cap ? Math.min(1, cap / stalls.length) : 1;
  for (const st of stalls) {
    let o = occ.get(st.areaId);
    if (o === undefined) occ.set(st.areaId, (o = occupancy(use, rng(`lot:${st.areaId}`)()) * scale));
    const id = `${st.areaId}:${Math.round(st.x * 10)},${Math.round(st.z * 10)}`, r = rng(id), rank = r();
    if (rank > o) continue;
    const back = r() < (use.pool === 'work' ? 0.5 : 0.12) ? Math.PI : 0;
    const spot: Spot = { id, x: st.x, z: st.z, yaw: st.yaw + back + (r() - 0.5) * 0.05, kind: pickKind(r(), use), stall: st.areaId };
    if (use.pool) spot.pool = use.pool;
    out.push(spot); ranks.push(rank);
  }
  if (!cap || out.length <= cap) return out;
  return out.map((s, i) => ({ s, k: ranks[i] })).sort((a, b) => a.k - b.k).slice(0, cap).map((q) => q.s);
}


function outerLane(r: Road, side: number): number {
  const width = r.width > 1 ? Math.min(r.width, 40) : 8, half = width / 2, room = r.oneway ? width : half;
  const total = Math.max(1, Math.round(Number(r.lanes) || 2)), most = clamp(Math.floor((room + 0.4) / 2.6), 1, 5), bike = r.bikeLane ? 1.5 : 0;
  const per = (k: string) => { const v = Number(r.tags?.[k]); return clamp(v > 0 ? v : Math.max(1, Math.floor(total / 2)), 1, most); };
  const fwd = r.oneway ? clamp(total, 1, most) : per('lanes:forward'), back = r.oneway ? 0 : per('lanes:backward');
  const n = r.oneway || side > 0 ? fwd : back, widest = Math.max(fwd, back);
  const turn = turnLanes(r) && room >= (widest + 0.5) * 2.6 - 0.2 ? 0.5 : 0, k = widest + turn;
  const w = Math.max(2.6, Math.min(clamp((room - bike) / k, 2.7, 3.5), room / k + 0.3));
  return r.oneway ? ((n - 1) / 2) * w : Math.max(0.6, Math.min((turn + n - 0.5) * w, half - 1));
}
const turnLanes = (r: Road) => !r.oneway && Number(r.tags?.['lanes:both_ways']) > 0;
const passGap = (r: Road, side: number, gap = 1.5) => outerLane(r, side) + (r.bikeLane && (!r.oneway || side > 0) ? Math.min(2.8, r.width / 2 - 0.6 - outerLane(r, side) + 0.55) : gap);
const CURB_GAP = 0.12;
const BUS_GAP = 1.2;
const curbOffset = (r: Road, hw: number) => Math.max(0, r.width / 2 - hw - CURB_GAP);
const curbGap = (r: Road, side: number) => (parkingTag(r, side) === undefined ? 1.5 : 1.25);
const SHOULDER = 2.2;
function curbFloor(r: Road, side: number, gap = curbGap(r, side)) {
  const l = curbLine(r, side);
  return Math.max(passGap(r, side, gap), l ? l.at + l.half : 0);
}

export function curbSides(r: Road): [boolean, boolean] {
  const t = r.tags ?? {};
  if (!isStreet(r) || t.junction || /dirt|gravel|unpaved|grass/.test(r.surface ?? '')) return [false, false];
  const open = r.kind !== 'primary' && (r.oneway || r.lanes % 2 === 0) && !turnLanes(r) && !r.bikeLane && !['', ':both', ':left', ':right'].some((s) => /lane|track/.test(t[`cycleway${s}`] ?? ''));
  const side = (s: number) => {
    const v = parkingTag(r, s);
    if (v === undefined ? !open : banned(v) || /diagonal|perpendicular/.test(v)) return false;
    const l = curbLine(r, s);
    if (v === undefined && l && r.width / 2 - l.at < SHOULDER - 1e-6) return false;
    return r.width / 2 - CURB_GAP - (v === undefined ? 1.9 : 1.82) >= curbFloor(r, s);
  };
  return [side(-1), side(1)];
}


function run(a: XZ, b: XZ): Run | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return len < 1e-3 ? null : { ax: a[0], az: a[1], dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len };
}
const runBounds = (s: Run) => boundsOf([[s.ax, s.az], [s.ax + s.dx * s.len, s.az + s.dz * s.len]]);
const alongRun = (s: Run, x: number, z: number) => (x - s.ax) * s.dx + (z - s.az) * s.dz;
function runDist(s: Run, x: number, z: number) {
  const t = clamp(alongRun(s, x, z), 0, s.len);
  return Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t);
}
const lateral = (h: Frame, x: number, z: number) => (x - h.x) * -h.dz + (z - h.z) * h.dx;

function along(pts: XZ[], s: number): Frame {
  let f: Frame = { x: pts[0][0], z: pts[0][1], dx: 0, dz: 1 };
  for (let i = 0; i + 1 < pts.length; i++) {
    const r = run(pts[i], pts[i + 1]);
    if (!r) continue;
    const t = Math.min(s, r.len);
    f = { x: r.ax + r.dx * t, z: r.az + r.dz * t, dx: r.dx, dz: r.dz };
    if ((s -= r.len) <= 0) break;
  }
  return f;
}
const lengthOf = (pts: XZ[]) => pts.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

function joinRoads(roads: Road[]): Chain[] {
  const key = (p: XZ) => `${Math.round(p[0] * 4)},${Math.round(p[1] * 4)}`;
  const ends = new Map<string, Road[]>();
  for (const r of roads) for (const p of [r.points[0], r.points[r.points.length - 1]]) { const k = key(p), l = ends.get(k); if (l) l.push(r); else ends.set(k, [r]); }
  const done = new Set<Road>(), out: Chain[] = [];
  const extend = (r: Road, pts: XZ[]) => {
    const got: { road: Road; len: number; flip: boolean }[] = [];
    for (;;) {
      const k = key(pts[pts.length - 1]), a = along([pts[pts.length - 2], pts[pts.length - 1]], 0), sides = curbSides(r);
      const next = (ends.get(k) ?? []).find((o) => {
        if (done.has(o) || o.width !== r.width || o.lanes !== r.lanes || o.oneway !== r.oneway || turnLanes(o) !== turnLanes(r)) return false;
        const flip = key(o.points[0]) !== k, s = curbSides(o);
        if ([-1, 1].some((d) => curbFloor(o, flip ? -d : d) !== curbFloor(r, d))) return false;
        if (flip && o.oneway) return false;
        const f = flip ? along([o.points[o.points.length - 1], o.points[o.points.length - 2]], 0) : along(o.points, 0);
        return f.dx * a.dx + f.dz * a.dz > 0.9 && s[flip ? 1 : 0] === sides[0] && s[flip ? 0 : 1] === sides[1];
      });
      if (!next) return got;
      done.add(next);
      got.push({ road: next, len: lengthOf(next.points), flip: key(next.points[0]) !== k });
      pts.push(...(key(next.points[0]) === k ? next.points : [...next.points].reverse()).slice(1));
    }
  };
  for (const r of roads) {
    if (done.has(r)) continue;
    done.add(r);
    let pts = [...r.points];
    const tail = extend(r, pts);
    pts.reverse(); const head = extend(r, pts); pts = pts.reverse();
    let len = 0;
    const parts = [...head.reverse().map((p) => ({ ...p, flip: !p.flip })), { road: r, len: lengthOf(r.points), flip: false }, ...tail].map((p) => ({ road: p.road, end: (len += p.len), flip: p.flip }));
    out.push({ road: r, pts, len, parts });
  }
  return out;
}

const partAt = (c: Chain, s: number) => c.parts.find((p) => s <= p.end) ?? c.parts[c.parts.length - 1];

function station(pts: XZ[], x: number, z: number) {
  let best = { s: 0, off: Infinity, d: Infinity }, s0 = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const r = run(pts[i], pts[i + 1]);
    if (!r) continue;
    const t = clamp(alongRun(r, x, z), 0, r.len), qx = r.ax + r.dx * t, qz = r.az + r.dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best.d && !(t <= 0 && s0 === 0) && !(t >= r.len && i + 2 === pts.length)) best = { s: s0 + t, off: (x - qx) * -r.dz + (z - qz) * r.dx, d };
    s0 += r.len;
  }
  return best;
}

function meteredSpaces(meters: { s: number; mark: boolean }[]) {
  const out: number[] = [], HALF = 3.2, posts = meters.filter((m) => !m.mark).map((m) => m.s).sort((a, b) => a - b);
  const list = meters.filter((m) => m.mark).map((m) => m.s);
  posts.forEach((p, i) => {
    const before = i ? p - posts[i - 1] : Infinity, after = i + 1 < posts.length ? posts[i + 1] - p : Infinity;
    if (before > 16 && after <= 16) list.push(p - HALF);
    if (after > 16) list.push(p + HALF);
    else for (let k = 0, n = Math.max(1, Math.floor(after / 6.2 + 0.2)); k < n; k++) list.push(p + ((k + 0.5) * after) / n);
  });
  for (const s of list.sort((a, b) => a - b)) if (!out.length || s - out[out.length - 1] >= 6.2) out.push(s);
  return out;
}

function exitsOf(roads: Road[]) {
  const ends = new Map<string, Road[]>(), pos = (p: XZ) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  const A = (r: Road) => r.from ?? pos(r.points[0]), B = (r: Road) => r.to ?? pos(r.points[r.points.length - 1]);
  for (const r of roads) for (const k of [A(r), B(r)]) { const l = ends.get(k); if (l) l.push(r); else ends.set(k, [r]); }
  return (from: Road, forward: boolean) => {
    const seen = new Set([from]), open = [forward ? B(from) : A(from)];
    let travel = 0;
    while (open.length) {
      const k = open.pop()!;
      for (const r of ends.get(k) ?? []) {
        const fwd = A(r) === k;
        if (seen.has(r) || (r.oneway && !fwd)) continue;
        seen.add(r);
        if (isStreet(r) || !isStreet(from)) travel += lengthOf(r.points);
        if (travel > 300 || seen.size > 80) return true;
        open.push(fwd ? B(r) : A(r));
      }
    }
    return false;
  };
}

class Box {
  x: number; z: number; fx: number; fz: number; hw: number; hl: number;
  constructor(x: number, z: number, yaw: number, hw: number, hl: number) { this.x = x; this.z = z; [this.fx, this.fz] = yawForward(yaw); this.hw = hw; this.hl = hl; }
  reach(dx: number, dz: number) { const c = dx * this.fx + dz * this.fz; return Math.abs(c) * this.hl + Math.sqrt(Math.max(0, 1 - c * c)) * this.hw; }
  dist(x: number, z: number) {
    const rx = x - this.x, rz = z - this.z;
    return Math.hypot(Math.max(0, Math.abs(rx * this.fx + rz * this.fz) - this.hl), Math.max(0, Math.abs(rz * this.fx - rx * this.fz) - this.hw));
  }
  touches(s: Run, r: number) {
    if (runDist(s, this.x, this.z) > r + Math.hypot(this.hw, this.hl)) return false;
    const c = alongRun(s, this.x, this.z), e = this.hl + this.hw + r, t0 = Math.max(0, c - e), t1 = Math.min(s.len, c + e);
    const n = Math.max(1, Math.ceil((t1 - t0) / 0.5));
    for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; if (this.dist(s.ax + s.dx * t, s.az + s.dz * t) <= r) return true; }
    return false;
  }
  every(ok: (x: number, z: number) => boolean) {
    if (!ok(this.x, this.z)) return false;
    const L = this.hl - 0.05, W = this.hw - 0.05;
    for (const l of [-1, -0.5, 0, 0.5, 1]) for (const w of [-1, 0, 1]) {
      if (!ok(this.x + this.fx * l * L - this.fz * w * W, this.z + this.fz * l * L + this.fx * w * W)) return false;
    }
    return true;
  }
}

function overlap(a: Box, b: Box, gap: number) {
  const o = new Box(b.x, b.z, yawFromDir(b.fx, b.fz), b.hw + gap, b.hl + gap);
  return !o.every((x, z) => a.dist(x, z) > 0) || !a.every((x, z) => o.dist(x, z) > 0);
}

function overStalls(b: Box, grid: SpatialHash<ParkingStall>, cover: number) {
  const found = grid.query(b.x, b.z, b.hl + 4);
  if (!found.length || found.length * found[0].width * found[0].length < b.hl * b.hw * 3 * cover) return false;
  const near = found.map((q) => new Box(q.x, q.z, q.yaw, q.width / 2 + 0.3, q.length / 2 + 0.1));
  let n = 0, hit = 0;
  for (let i = -5; i <= 5; i++) for (const w of [-0.8, 0.8]) {
    const u = (i / 5) * (b.hl - 0.3), x = b.x + b.fx * u - b.fz * w * b.hw, z = b.z + b.fz * u + b.fx * w * b.hw;
    n++;
    if (near.some((q) => q.dist(x, z) === 0)) hit++;
  }
  return hit >= n * cover;
}

function outline(ring: XZ[]): Box | null {
  let best: Box | null = null, area = Infinity;
  ring.forEach((p, i) => {
    const s = run(p, ring[(i + 1) % ring.length]);
    if (!s || s.len < 2) return;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * s.dx + z * s.dz, v = z * s.dx - x * s.dz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const L = u1 - u0, W = v1 - v0;
    if (L * W >= area) return;
    area = L * W;
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2, yaw = L >= W ? yawFromDir(s.dx, s.dz) : yawFromDir(-s.dz, s.dx);
    best = new Box(s.dx * u - s.dz * v, s.dz * u + s.dx * v, yaw, Math.min(L, W) / 2, Math.max(L, W) / 2);
  });
  return best;
}

export interface Surroundings {
  rails?: RailClearance;
  parkingStalls?(x: number, z: number, r: number): ParkingStall[];
  paintedStalls?(x: number, z: number, r: number): ParkingStall[];
  propsNear?(x: number, z: number, r: number): StreetProp[];
  groundY?(x: number, z: number, nearY?: number): number;
  surfaceAt?(x: number, z: number, nearY?: number): string;
  walkways?: Walkways;
  treesNear?(x: number, z: number, r: number): { x: number; z: number; trunk?: number }[];
  sizeOf?(kind: VehicleKind | Minor): { w: number; l: number } | undefined;
  has?(minor: Minor): boolean;
  share?: readonly ('bike' | 'scooter')[];
  corral?: readonly Pose[];
  kept?(x: number, z: number): boolean;
  budget?: number;
}
type Free = (x: number, z: number, yaw: number) => boolean;

export class ParkingIndex {
  private data: WorldData; private geo: Geo; private rng: (name: string) => () => number; private world: Surroundings;
  private segs = new SpatialHash<Seg>(32);
  private lots = new Map<string, Area>();
  private strips = new SpatialHash<Strip>(64);
  private keeps = new SpatialHash<Keep>(32);
  private things = new SpatialHash<Keep>(32);
  private fences = new SpatialHash<Run>(32);
  private buses: SpatialHash<Run> | null = null;
  private chains = new SpatialHash<Chain>(128);
  private layouts = new Map<Chain | Strip | Area, Spot[]>();
  private meters = new SpatialHash<Meter>(16);
  private mapped = new Map<string, Prop>();
  private stands: Prop[] = [];
  private racks = new Map<string, Spot[]>();
  private docked = new SpatialHash<Spot>(8);
  private checked = new Map<string, boolean>();
  private network: Set<Road> | null = null;
  private carts = new Map<string, Spot[]>();
  private plows = new Map<string, Spot | null>();
  private counters = new Map<string, Box>();
  private visitors: BusSite[] | null = null;
  private sites: { site: BusSite; spots?: Spot[] }[] | null = null;
  private forecourts: Forecourts;

  constructor(data: WorldData, geo: Geo, rng: (name: string) => () => number, world: Surroundings) {
    this.data = data; this.geo = geo; this.rng = rng; this.world = world;
    for (const road of data.roads) {
      if (road.bridge || road.tunnel) continue;
      for (let i = 0; i + 1 < road.points.length; i++) {
        const s = run(road.points[i], road.points[i + 1]);
        if (s) this.segs.insert({ ...s, road }, runBounds(s));
      }
    }
    for (const a of data.areas ?? []) {
      if (a.kind !== 'parking' || !(a.polygon?.[0]?.length > 2) || /multi-storey|underground|rooftop/.test(a.tags?.parking ?? '')) continue;
      this.lots.set(a.id, a);
      const box = Math.abs(ringArea(a.polygon[0])) < 3000 ? outline(a.polygon[0]) : null;
      if (box && box.hw < 6 && box.hl > 2.4) this.strips.insert({ a, box }, boundsOf(a.polygon[0]));
    }
    for (const s of data.transit?.stops ?? []) this.keeps.insert({ x: s.at[0], z: s.at[1], r: 16 }, at(...s.at));
    for (const { from, to, half } of groundsOf(data)?.aprons ?? []) {
      const l = Math.hypot(from[0] - to[0], from[1] - to[1]), road = this.segs.query(to[0], to[1], 2).find((q) => isDrivable(q.road) && q.road.kind !== 'service')?.road, k = Math.min(l, (road?.width ?? 8) / 2) / l;
      const x = to[0] + (from[0] - to[0]) * k, z = to[1] + (from[1] - to[1]) * k;
      this.keeps.insert({ x, z, r: half + 0.8 }, at(x, z));
    }
    for (const p of data.props ?? []) {
      if (!p.at || /power_line|cable/.test(p.kind)) continue;
      const [x, z] = p.at;
      if (p.points && p.points.length > 1) {
        for (let i = 0; i + 1 < p.points.length; i++) { const s = run(p.points[i], p.points[i + 1]); if (s) this.fences.insert(s, runBounds(s)); }
      } else if (/cross/.test(p.kind)) this.keeps.insert({ x, z, r: 5, crossing: true }, at(x, z));
      else if (/shelter|bus_stop/.test(p.kind)) this.keeps.insert({ x, z, r: 12 }, at(x, z));
      else if (p.kind === 'tree') { if (!world.treesNear) this.thing({ x, z, r: 0.4 }); }
      else if (!MARKER.test(p.kind)) {
        this.mapped.set(p.id, p);
        if (METER.test(p.kind)) { this.meters.insert({ x, z, mark: /\bat\b/.test(p.tags?.inferred ?? '') }, at(x, z)); if (!world.propsNear) this.thing({ x, z, r: 0.15, id: p.id }); }
        else if (GATE.test(p.kind)) this.thing({ x, z, r: Math.max(3, Math.min(p.radius ?? 0, 8)), id: p.id });
        else if (p.kind === 'motorcycle_parking') { this.thing({ x, z, r: Math.min(p.radius ?? 2, 8), id: p.id }); this.stands.push(p); }
        else {
          if (HUB.test(p.kind) || (world.share?.length && isShareRack(p))) this.stands.push(p);
          if (!world.propsNear || (!DRAWN.test(p.kind) && !world.propsNear(x, z, 16).some((q) => q.id === p.id))) this.thing({ x, z, r: thingSize(p.kind, p.radius, 0.4), id: p.id });
        }
      }
    }
    this.forecourts = new Forecourts(data, { geo, rng, sizeOf: (k) => this.size(k), open: (f) => { const b = new Box(f.x, f.z, yawFromDir(f.fx, f.fz), f.hw, f.hl); return b.every((x, z) => this.paved(x, z)) && !this.cluttered(b, 0.2); } });
    for (const c of joinRoads(data.roads.filter((r) => r.points.length > 1 && curbSides(r).some(Boolean)))) this.chains.insert(c, boundsOf(c.pts));
  }


  private size(k: VehicleKind | Minor) { return this.world.sizeOf?.(k) ?? specOf(k); }
  private spotBox(s: Spot) { const { w, l } = this.size(s.minor ?? s.kind); return new Box(s.x, s.z, s.yaw, w / 2, l / 2); }
  private boxOf(p: Pose, k: VehicleKind) { const { w, l } = this.size(k); return new Box(p.x, p.z, p.yaw, w / 2, l / 2); }

  private offRails(b: Box) { return !this.world.rails || clearOfRails(this.world.rails, b.x, b.z, yawFromDir(b.fx, b.fz), b.hw * 2, b.hl * 2); }

  private surface(x: number, z: number) { return this.world.surfaceAt?.(x, z, this.geo.height(x, z)); }
  private paved(x: number, z: number) { const k = this.surface(x, z); return k === undefined || PAVED.has(k); }
  private raised(x: number, z: number) {
    if (!this.world.groundY) return false;
    const g = this.geo.height(x, z);
    return this.world.groundY(x, z, g) - g > 0.08;
  }

  private fits(b: Box, { lot, street }: Where): boolean {
    if (!this.offRails(b)) return false;
    const segs = this.segs.query(b.x, b.z, b.hl + 12);
    for (const s of segs) {
      const r = s.road;
      if (isDrivable(r)) continue;
      if (r.kind === 'rail') { if (b.touches(s, 10)) return false; continue; }
      const crosses = street && (!lot || r.tags?.footway === 'crossing') && Math.abs(s.dx * b.fx + s.dz * b.fz) < 0.7;
      if (b.touches(s, Math.max(r.width / 2, 0.8) + (crosses ? 3 : 0.15))) return false;
    }
    const drives = street ? segs.filter((s) => isDrivable(s.road)) : [];
    const inside = (x: number, z: number) => (!lot && !street) || (!!lot && inPolygon(lot.polygon, x, z)) || drives.some((s) => runDist(s, x, z) <= s.road.width / 2);
    const curbOnly = (x: number, z: number) => !!lot && !!street && this.surface(x, z) === 'concrete';
    return b.every((x, z) => inside(x, z) && this.paved(x, z) && (!this.raised(x, z) || curbOnly(x, z)) && !this.geo.buildingAt(x, z)) && !this.cluttered(b, 0.15);
  }

  private thing(t: Keep) { this.things.insert(t, { minX: t.x - t.r, minZ: t.z - t.r, maxX: t.x + t.r, maxZ: t.z + t.r }); }

  private gapTo(b: Box, p: StreetProp) {
    if (p.kind === 'manhole' || (p.height !== undefined && p.height < 0.1)) return Infinity;
    const d = b.dist(p.x, p.z);
    if (!p.radius && RACK.test(p.kind)) {
      if (d > 7) return d - 4.5;
      const [fx, fz] = yawForward(p.yaw), half = this.rackHalf(p);
      let gap = Infinity;
      for (let i = 0, n = Math.ceil(half); i <= n; i++) { const u = half * ((2 * i) / n - 1); gap = Math.min(gap, b.dist(p.x - fz * u, p.z + fx * u)); }
      return gap - 0.5;
    }
    return d - thingSize(p.kind, p.radius ?? this.mapped.get(p.id)?.radius, 0.25);
  }
  private rackHalf(p: Pose & { id: string }) { return clamp(Math.round((capacityOf(this.mapped.get(p.id)?.tags) || 10) / 2), 1, 10) * 0.45; }

  private cluttered(b: Box, pad: number, ignore?: string) {
    const R = b.hl + b.hw + 3;
    return this.things.query(b.x, b.z, R).some((t) => (ignore === undefined || t.id !== ignore) && b.dist(t.x, t.z) < t.r + pad)
      || this.fences.query(b.x, b.z, R).some((f) => b.touches(f, 0.45 + pad))
      || !!this.world.propsNear?.(b.x, b.z, R + WIDE).some((p) => p.id !== ignore && (p.radius || (Math.abs(p.x - b.x) < R + 3 && Math.abs(p.z - b.z) < R + 3)) && this.gapTo(b, p) < pad)
      || !!this.world.treesNear?.(b.x, b.z, R).some((t) => b.dist(t.x, t.z) < (t.trunk ?? 0.3) + 0.2 + pad);
  }

  private spare(b: Box, h: OnRoad, gap?: number) {
    const lat = lateral(h, b.x, b.z);
    return Math.abs(lat) - b.reach(-h.dz, h.dx) - passGap(h.road, lat >= 0 ? 1 : -1, gap);
  }

  private busOn(h: OnRoad, f: number) {
    return this.routeLines().query(h.x, h.z, 12).some((s) => (s.dx * h.dx + s.dz * h.dz) * f > 0.8 && runDist(s, h.x, h.z) < Math.max(4, h.road.width / 2));
  }

  private routeLines() {
    if (!this.buses) {
      this.buses = new SpatialHash<Run>(32);
      const seen = new Set<string>();
      for (const rt of this.data.transit?.routes ?? []) for (const pt of rt.patterns ?? []) for (let i = 0; i + 1 < pt.points.length; i++) {
        const a = pt.points[i], b = pt.points[i + 1], k = `${Math.round(a[0])},${Math.round(a[1])},${Math.round(b[0])},${Math.round(b[1])}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const s = run(a, b);
        if (s) this.buses.insert(s, runBounds(s));
      }
    }
    return this.buses;
  }

  private legal(b: Box, h: OnRoad, margin: number, strict = true): boolean {
    const side = lateral(h, b.x, b.z) >= 0 ? 1 : -1, reach = b.reach(h.dx, h.dz);
    for (const k of this.keeps.query(b.x, b.z, 24)) {
      if (!k.crossing) { if (b.dist(k.x, k.z) < k.r) return false; }
      else if (Math.abs(lateral(h, k.x, k.z)) < h.road.width / 2 + 1 && Math.abs((k.x - b.x) * h.dx + (k.z - b.z) * h.dz) < k.r + reach) return false;
    }
    if (this.world.propsNear?.(b.x, b.z, 8).some((p) => p.kind === 'hydrant' && b.dist(p.x, p.z) < 4.5)) return false;
    const service = h.road.kind === 'service';
    for (const s of this.segs.query(b.x, b.z, 30)) {
      const o = s.road;
      if (o === h.road || !isDrivable(o) || runDist(s, b.x, b.z) > o.width / 2 + margin + b.hl + 1) continue;
      if (Math.abs(s.dx * h.dx + s.dz * h.dz) > 0.85) {
        const l0 = Math.abs(lateral(h, s.ax, s.az)), l1 = Math.abs(lateral(h, s.ax + s.dx * s.len, s.az + s.dz * s.len));
        const carriesOn = Math.max(l0, l1) < 1.5 || (Math.min(l0, l1) < 3 && ((o.name !== undefined && o.name === h.road.name) || (service && o.kind === 'service')));
        if (!carriesOn) { if (b.touches(s, o.width / 2 + 0.5)) return false; continue; }
        const c = alongRun(s, b.x, b.z);
        if (c < -3 || c > s.len + 3) continue;
        if (!service && !isStreet(o)) return false;
        const q = clamp(c, 0, s.len);
        if (strict && this.spare(b, { road: o, x: s.ax + s.dx * q, z: s.az + s.dz * q, dx: s.dx, dz: s.dz }) < -0.4) return false;
        continue;
      }
      const minor = o.kind === 'service';
      if (minor && !service && o.points.every(([x, z]) => lateral(h, x, z) * side < 1)) continue;
      if (b.touches(s, o.width / 2 + (minor || service ? Math.min(margin, 2.5) : margin))) return false;
    }
    return true;
  }


  private layout(k: Chain | Strip | Area, make: () => Spot[]) {
    let out = this.layouts.get(k);
    if (!out) this.layouts.set(k, (out = make()));
    return out;
  }

  private early = new CurbsAhead<Chain, Spot>(this.layouts, (c) => this.curb(c), REACH, (x, z, r) => this.settle(x, z, r));
  expect(x: number, z: number, fromX: number, fromZ: number, r: number) { this.early.expect(x, z, fromX, fromZ, r, (cx, cz, cr) => this.chains.query(cx, cz, cr)); }
  prepare(dt: number) { this.early.step(dt); }

  private posts({ road: r, pts, len }: Chain) {
    const out: { s: number; mark: boolean }[][] = [[], []], R = r.width / 2 + 5;
    if (!this.mapped.size) return out;
    const found = new Set<Meter>();
    for (let i = 0; i + 1 < pts.length; i++) {
      const q = run(pts[i], pts[i + 1]);
      if (q) for (let t = 0; t < q.len + 16; t += 16) {
        const u = Math.min(t, q.len);
        for (const m of this.meters.query(q.ax + q.dx * u, q.az + q.dz * u, R + 8)) found.add(m);
      }
    }
    for (const m of found) {
      const p = station(pts, m.x, m.z);
      if (p.d > R || Math.abs(p.off) < r.width / 2 - 0.5 || p.s <= 0 || p.s >= len) continue;
      const h = this.geo.roadsNear(m.x, m.z, p.d, isStreet)[0];
      if (h && h.dist - h.road.width / 2 < p.d - r.width / 2 - 0.3) continue;
      out[p.off < 0 ? 0 : 1].push({ s: p.s, mark: m.mark });
    }
    return out;
  }

  private *curb(c: Chain): Generator<void, Spot[]> {
    const { road: r, pts, len } = c;
    const out: Spot[] = [], sides = curbSides(r), rng = this.rng(`curb:${r.id}`), crowd = rng(), posts = this.posts(c);
    const strips = this.strips.query(pts[0][0], pts[0][1], len + 10);
    const offer = (s: number, sd: number, n: number, r1: number, r2: number, meter: boolean) => {
      const { road, flip } = partAt(c, s), use = curbUse(road, flip ? -sd : sd, meter);
      if (r1 > occupancy(use, crowd)) return;
      const h = { ...along(pts, s), road: r }, f = r.oneway ? 1 : sd;
      let room = r.width / 2 - CURB_GAP - curbFloor(r, sd);
      const bus = r.width / 2 - CURB_GAP - outerLane(r, sd) - BUS_GAP;
      if (bus < room && this.busOn(h, r.oneway ? 1 : sd)) room = bus;
      const kind = ([pickKind(r2, use), 'sedan', 'hatchback'] as VehicleKind[]).find((k) => this.size(k).w <= room);
      if (!kind) return;
      const off = curbOffset(r, this.size(kind).w / 2) * sd;
      const spot: Spot = { id: `${r.id}:c${n}`, x: h.x - h.dz * off, z: h.z + h.dx * off, yaw: yawFromDir(h.dx * f, h.dz * f), kind }, b = this.boxOf(spot, kind);
      if (use.pool) spot.pool = use.pool;
      if (strips.some((q) => q.box.dist(spot.x, spot.z) < 4)) return;
      if (this.fits(b, { street: r }) && this.legal(b, h, 8)) out.push(spot);
    };
    let n = 0;
    for (let s = 3.6; s <= len - 2.8; s += 7.4) {
      for (const sd of [-1, 1]) {
        const r1 = rng(), r2 = rng(), i = sd < 0 ? 0 : 1;
        n++;
        if (i) yield;
        if (!sides[i]) continue;
        if (posts[i].length) {
          const { road, flip } = partAt(c, s);
          if (posts[i].some((p) => Math.abs(p.s - s) < 10) || curbUse(road, flip ? -sd : sd).paid) continue;
        }
        offer(s, sd, n, r1, r2, false);
      }
    }
    for (const [i, sd] of [-1, 1].entries()) {
      if (sides[i]) for (const s of meteredSpaces(posts[i])) { const r1 = rng(), r2 = rng(); n++; if (s > 2.8 && s < len - 2.8) { offer(s, sd, n, r1, r2, true); yield; } }
    }
    return out;
  }

  private section(a: Area, x: number, z: number, box: Box) {
    const h = this.geo.roadsNear(x, z, 22, isStreet).find((q) => Math.abs(q.dx * box.fx + q.dz * box.fz) > 0.93 && Math.abs((x - q.x) * q.dx + (z - q.z) * q.dz) < 0.01);
    if (!h) return null;
    const side = lateral(h, x, z) >= 0 ? 1 : -1, nx = -h.dz * side, nz = h.dx * side, edge = h.road.width / 2;
    const inside = (d: number) => inPolygon(a.polygon, h.x + nx * d, h.z + nz * d);
    const paved = (d: number) => this.paved(h.x + nx * d, h.z + nz * d);
    let inner = Math.max(0, edge - 1);
    while (inner < edge + 1 && !inside(inner)) inner += 0.1;
    if (inner >= edge + 1 || (inner > edge + 0.05 && !paved(edge + 0.05)) || (inner > edge + 0.6 && !this.world.surfaceAt)) return null;
    let outer = Math.max(inner, edge) + 0.4;
    if (!inside(outer) || !paved(outer)) return null;
    while (outer < edge + 10 && inside(outer + 0.1) && paved(outer + 0.1)) outer += 0.1;
    return { h, side, nx, nz, edge, outer };
  }

  private bay({ a, box }: Strip): Spot[] {
    const out: Spot[] = [];
    if (a.tags?.access === 'no') return out;
    const sectionAt = (u: number) => this.section(a, box.x + box.fx * u, box.z + box.fz * u, box);
    type Section = NonNullable<ReturnType<typeof sectionAt>>;
    const floor = (s: Section) => Math.max(s.edge - 0.6, passGap(s.h.road, s.side));
    const probes = [-0.6, -0.2, 0.2, 0.6].map((k) => sectionAt(k * box.hl)).filter((s): s is Section => !!s);
    if (probes.length < 2) return out;
    if (this.world.parkingStalls?.(box.x, box.z, box.hl + 1).some((s) => s.areaId === a.id)) return out;
    const median = (f: (s: Section) => number) => probes.map(f).sort((p, q) => p - q)[probes.length >> 1];
    const room = median((s) => s.outer - floor(s));
    let ang = room >= 6.2 ? Math.PI / 2 : room >= 5.2 ? Math.PI / 3 : room >= 4.5 ? Math.PI / 4 : 0;
    if (a.tags?.orientation === 'parallel') ang = 0;
    const ca = Math.cos(ang), sa = Math.sin(ang), depth = (k: VehicleKind) => (this.size(k).l * sa + this.size(k).w * ca) / 2;
    const step = ang ? 2.9 / sa : 7, count = Math.floor((box.hl * 2 - (ang ? 4.5 : 5)) / step) + 1;
    const cap = capacityOf(a.tags), use = lotUse(a, BAY), scale = cap && count > cap ? cap / count : 1;
    const rng = this.rng(`bay:${a.id}`), occ = occupancy(use, rng()) * scale;
    for (let i = 0; i < count; i++) {
      const r1 = rng(), r2 = rng();
      if (r1 > occ || (cap && out.length >= cap)) continue;
      const s = sectionAt((i - (count - 1) / 2) * step);
      if (!s) continue;
      const lo = floor(s), kind = [pickKind(r2, use), ...use.mix.map(([k]) => k).filter((k) => k === 'sedan' || k === 'hatchback')].find((k) => depth(k) * 2 <= s.outer - lo - 0.05);
      if (!kind) continue;
      const f = s.h.road.oneway ? 1 : s.side, ext = depth(kind);
      const d = Math.max(lo + ext, s.outer - ext - 0.25);
      const spot: Spot = { id: `${a.id}:b${i}`, x: s.h.x + s.nx * d, z: s.h.z + s.nz * d, yaw: yawFromDir(s.h.dx * f * ca + s.nx * sa, s.h.dz * f * ca + s.nz * sa), kind };
      if (use.pool) spot.pool = use.pool;
      const b = this.boxOf(spot, kind);
      if (this.fits(b, { lot: a, street: s.h.road }) && this.legal(b, s.h, 3, false)) out.push(spot);
    }
    return out;
  }

  near(x: number, z: number, r: number): Spot[] {
    const d = (s: Spot) => Math.hypot(s.x - x, s.z - z);
    let out = this.world.paintedStalls ? this.resettled(x, z, r) : this.spaced(this.lotAndCurb(x, z, r));
    const buses: Spot[] = [], taken: Box[] = [];
    for (const q of this.siteList()) {
      if (!this.world.has?.(q.site.role) || Math.hypot(q.site.x - x, q.site.z - z) > r + q.site.reach + 150) continue;
      for (const s of (q.spots ??= this.busSpots(q.site))) {
        if (d(s) > r + 20) continue;
        taken.push(this.counters.get(s.id) ?? this.spotBox(s));
        if (d(s) <= r) buses.push(s);
      }
    }
    if (taken.length) out = out.filter((s) => !taken.some((b) => b.dist(s.x, s.z) < 3.2));
    out.push(...this.twoWheelers(x, z, Math.min(r, 90)));
    if (this.world.has?.('moped')) for (let i = 0; i < out.length; i++) {
      const s = out[i];
      if (s.stall === undefined || (s.kind !== 'sedan' && s.kind !== 'hatchback')) continue;
      if (!s.pool && this.rng(`moped:${s.id}`)() < 0.03 && this.geo.buildingsNear(s.x, s.z, 80).some((b) => HOUSING.has(b.kind))) out[i] = { ...s, minor: 'moped' };
    }
    const cart = !!this.world.has?.('cart'), plow = !!this.world.has?.('plow');
    if (cart || plow) {
      const G = 140, I = Math.floor((x - r) / G), J = Math.floor((z - r) / G);
      for (let i = I; i <= Math.floor((x + r) / G); i++) for (let j = J; j <= Math.floor((z + r) / G); j++) {
        const key = `${i},${j}`;
        let list = this.carts.get(key);
        if (!list) this.carts.set(key, (list = this.cartSpots(i * G, j * G, G)));
        for (const s of list) {
          if (d(s) > r) continue;
          const swap = plow && (!cart || (i + j * 2) % 3 !== 0) ? this.plowAt(s) : null;
          if (swap || cart) out.push(swap ?? s);
        }
      }
    }
    const sorted = (l: Spot[]) => l.map((s) => ({ s, d: d(s) })).sort((a, b) => a.d - b.d).map((o) => o.s);
    return buses.length ? [...sorted(buses), ...sorted(out)] : sorted(out);
  }


  private twoWheelers(x: number, z: number, R: number): Spot[] {
    const d = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    const share = this.world.share ?? [], moped = !!this.world.has?.('moped'), stands: Stand[] = [];
    for (const m of this.stands) {
      const [mx, mz] = m.at;
      if (Math.abs(mx - x) > R || Math.abs(mz - z) > R) continue;
      const moto = m.kind === 'motorcycle_parking';
      if (moto ? !moped : !share.length) continue;
      const placed = moto || this.racks.has(m.id) ? undefined : this.world.propsNear?.(mx, mz, 15).find((p) => p.id === m.id);
      stands.push(placed ? { x: placed.x, z: placed.z, yaw: placed.yaw, id: m.id, role: 'hub', radius: placed.radius }
        : { x: mx, z: mz, yaw: m.yaw ?? this.facing(mx, mz), id: m.id, role: moto ? 'moto' : 'hub', open: true });
    }
    const racks: (Pose & { id: string; kind: string; radius?: number })[] = this.world.propsNear?.(x, z, R)
        ?? this.things.query(x, z, R).flatMap((t) => { const p = t.id ? this.mapped.get(t.id) : undefined; return p && RACK.test(p.kind) ? [{ x: t.x, z: t.z, id: p.id, kind: p.kind, yaw: p.yaw ?? this.facing(t.x, t.z) }] : []; });
    for (const p of racks) if (RACK.test(p.kind) && !HUB.test(this.mapped.get(p.id)?.kind ?? '') && !(share.length && isShareRack(this.mapped.get(p.id)))) stands.push({ x: p.x, z: p.z, yaw: p.yaw, id: p.id, role: 'rack', radius: p.radius });
    const cost = (st: Stand) => d(st) - (st.role === 'rack' ? 0 : 30);
    const out: Spot[] = [], budget = this.world.budget ?? 20;
    for (const st of stands.sort((a, b) => cost(a) - cost(b) || (a.id < b.id ? -1 : 1))) {
      if (out.length >= budget) break;
      if (d(st) > R) continue;
      let list = this.racks.get(st.id);
      if (!list) {
        this.racks.set(st.id, (list = this.dock(st)));
        if (st.role === 'rack' && list[0]?.pool === 'own') mixAt(this.geo, st.x, st.z, list, this.rng(`mix:${itemKey(st)}`));
        for (const q of list) this.docked.insert(q, at(q.x, q.z));
      }
      out.push(...list.slice(0, budget - out.length));
    }
    return out;
  }

  private inWay(b: Box) { return !!this.world.walkways?.blocks(b.x, b.z, b.fx, b.fz, b.hl, b.hw); }

  private facing(x: number, z: number) { const h = this.geo.roadsNear(x, z, 30)[0]; return h && h.dist > 0.1 ? yawFromDir(h.x - x, h.z - z) : 0; }

  private dock(st: Stand) {
    const m = this.mapped.get(st.id), cap = capacityOf(m?.tags), rng = this.rng(`rack:${itemKey(st)}`), share = this.world.share ?? [];
    const r1 = rng(), r2 = rng(), r3 = rng();
    const out: Spot[] = [];
    let n: number, kind: VehicleKind, pool: Pool | undefined, moped = false;
    if (st.role === 'hub') { n = Math.min(cap || 5, 3 + Math.floor(r3 * 2.5)); kind = share[0]; pool = 'shared'; }
    else if (st.role === 'moto') { n = Math.min(cap || 3, 2 + Math.floor(r3 * 2)); kind = 'scooter'; moped = true; }
    else {
      const places = cap || 10, want = Math.min(5, (0.12 * places + 0.35) * (0.2 + 1.6 * r3 * r3));
      n = Math.min(places, Math.floor(want + r1));
      if (!n) return out;
      kind = r2 < 0.7 ? 'bike' : 'scooter'; pool = 'own';
      moped = !!this.world.has?.('moped') && this.rng(`moped:${itemKey(st)}`)() < 0.2 && this.geo.buildingsNear(st.x, st.z, 45).some((b) => HOUSING.has(b.kind));
      if (moped) { kind = 'scooter'; pool = undefined; n = Math.min(n, 3); }
    }

    const radius = st.radius ?? 0, near = st.role === 'rack' ? 10 : 16 + radius;
    const segs = this.segs.query(st.x, st.z, near + 12);
    const props = (this.world.propsNear?.(st.x, st.z, near + WIDE) ?? []).filter((p) => p.id !== st.id);
    const things = this.things.query(st.x, st.z, near).filter((t) => t.id !== st.id), fences = this.fences.query(st.x, st.z, near);
    const trees = this.world.treesNear?.(st.x, st.z, near) ?? [];
    const others = this.docked.query(st.x, st.z, near + 4).map((q) => new Box(q.x, q.z, q.yaw, 0.3, 0.9));
    const ground = (x: number, z: number) => this.world.groundY?.(x, z, this.geo.height(x, z)) ?? 0, y0 = ground(st.x, st.z);
    const taken = (b: Box) => others.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 2 && (Math.hypot(q.x - b.x, q.z - b.z) < 0.72 || overlap(b, q, 0.05)));
    const judge = (b: Box, loose: boolean) => {
      let cost = 0;
      if (this.inWay(b)) return -1;
      if (this.kept(b)) return -1;
      for (const s of segs) {
        const r = s.road, half = r.width / 2;
        if (isDrivable(r) || r.kind === 'rail' || r.kind === 'steps') { if (b.touches(s, half + (r.kind === 'rail' ? 6 : 0.4))) return -1; continue; }
        if (r.kind === 'cycleway' || r.tags?.footway === 'crossing' || /yes|designated/.test(r.tags?.bicycle ?? '')) { if (b.touches(s, half + 0.1)) return -1; continue; }
        if (!b.touches(s, half + 0.1)) continue;
        if (!loose && b.touches(s, Math.max(0.6, half - 0.9))) return -1;
        if (loose && b.touches(s, 0.7)) return -1;
        cost += 1;
      }
      if (things.some((t) => b.dist(t.x, t.z) < t.r + 0.2) || fences.some((f) => b.touches(f, 0.4)) || props.some((p) => this.gapTo(b, p) < 0.3)) return -1;
      if (trees.some((t) => b.dist(t.x, t.z) < (t.trunk ?? 0.3) + 0.3)) return -1;
      if (!b.every((x, z) => !this.geo.buildingAt(x, z))) return -1;
      const k = this.surface(b.x, b.z) ?? '';
      if (/water|sand/.test(k) || Math.abs(ground(b.x, b.z) - y0) > 1.2) return -1;
      return cost + (k === 'grass' || k === 'mulch' ? 0.5 : 0);
    };
    const add = (b: Box) => {
      const i = out.length, spot: Spot = { id: `${st.id}:${i}`, x: b.x, z: b.z, yaw: wrapAngle(yawFromDir(b.fx, b.fz)), kind };
      if (moped) spot.minor = 'moped';
      else if (st.role === 'hub') { spot.kind = share[Math.floor(rng() * share.length)]; spot.pool = 'shared'; }
      else if (pool) spot.pool = pool;
      out.push(spot);
    };

    const [fx, fz] = yawForward(st.yaw);
    const put = (u: number, v: number, turn = 0) => new Box(st.x - fz * u + fx * v, st.z + fx * u + fz * v, st.yaw + turn, 0.3, 0.9);
    const slots = st.role === 'hub' && !st.open && !radius ? this.world.corral : undefined;
    if (slots?.length) {
      const order = slots.map((q) => ({ q, k: rng() })).sort((a, b) => a.k - b.k).map((o) => o.q);
      for (const q of order) {
        if (out.length >= n) break;
        const b = put(q.x, -q.z, q.yaw);
        if (!others.some((o) => o.dist(b.x, b.z) < 0.2) && !this.geo.buildingAt(b.x, b.z) && !this.kept(b)) add(b);
      }
      if (out.length) return out;
    }

    const gap = moped ? 1.15 : 0.85, jitter = st.role === 'hub' ? 0.06 : 0.16;
    const bank = cap > 40, half = bank ? 6 : Math.max(this.rackHalf(st) * 1.1, 1.2), across = st.open ? 0 : Math.max(1.4, radius + 1.2);
    const best = (loose: boolean) => {
      let pick: Box[] = [], score = -Infinity;
      const offsets = st.open ? [0, 1.5, -1.5, 3, -3, 5, -5] : bank ? [across, -across - 2.4, across + 2.4] : [-across, across, -across - 2.4, across + 2.4];
      offsets.forEach((v, rank) => {
        for (const turn of st.open ? [0, Math.PI / 2] : [0]) {
          const cols = Math.max(n, Math.min(9, Math.floor((half * 2) / gap) + 1)), row: Box[] = [];
          let cost = 0;
          for (let k = 0; k < cols && row.length < n; k++) {
            const c = Math.floor(cols / 2) + (k % 2 ? (k + 1) / 2 : -k / 2), u = (c - (cols - 1) / 2) * gap;
            const b = turn ? put(v, u, turn) : put(u, v);
            const j = judge(b, loose);
            if (j < 0 || taken(b)) continue;
            row.push(b); cost += j;
          }
          const sc = row.length * 3 - cost - rank * 0.4;
          if (row.length && sc > score) { pick = row; score = sc; }
        }
      });
      return pick;
    };
    const snug = st.role === 'rack' && !radius ? besideRack(this.world.walkways, st, n, moped, (p) => { const b = new Box(p.x, p.z, p.yaw, 0.3, 0.9); return !taken(b) && !this.kept(b) && !trees.some((t) => b.dist(t.x, t.z) < (t.trunk ?? 0.3) + 0.1); }) : undefined;
    if (snug) { for (const p of snug) add(new Box(p.x, p.z, p.yaw, 0.3, 0.9)); return out; }
    let row = best(false);
    if (row.length < Math.min(2, n) && st.role !== 'rack') {
      search: for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4), R = radius + 3 + ring * 2.5, cx = st.x + Math.cos(a) * R, cz = st.z + Math.sin(a) * R, yaw = this.facing(cx, cz), [gx, gz] = yawForward(yaw);
        const l: Box[] = [];
        for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * gap, b = new Box(cx - gz * u, cz + gx * u, yaw, 0.3, 0.9); if (judge(b, false) >= 0 && !taken(b)) l.push(b); }
        if (l.length > Math.max(row.length, 1)) { row = l; break search; }
      }
      if (row.length < 2) { const l = best(true); if (l.length > row.length) row = l; }
    }
    for (const b of row) { const [gx, gz] = yawForward(yawFromDir(b.fx, b.fz) + (rng() - 0.5) * jitter * 2); b.fx = gx; b.fz = gz; add(b); }
    return out;
  }

  private busSpots(site: BusSite): Spot[] {
    const { w, l } = this.size(site.role), hw = w / 2, hl = l / 2, ring = site.footprint?.[0] ?? [[site.x, site.z] as XZ];
    const edges = ring.map((p, i) => run(p, ring[(i + 1) % ring.length])).filter((e): e is Run => !!e);
    const span = Math.min(200, Math.max(0, ...ring.map(([px, pz]) => Math.hypot(px - site.x, pz - site.z))));
    const R = site.reach + span;
    const dist = (x: number, z: number) => {
      if (site.footprint && inPolygon(site.footprint, x, z)) return 0;
      let m = edges.length ? Infinity : Math.hypot(x - site.x, z - site.z);
      for (const e of edges) m = Math.min(m, runDist(e, x, z));
      return m;
    };
    const cands: { b: Box; cost: number; lot?: boolean; ok: () => boolean }[] = [];
    const segs = this.segs.query(site.x, site.z, R).filter((s) => isDrivable(s.road)).sort((a, b) => a.ax - b.ax || a.az - b.az || a.len - b.len);

    for (const s of segs) {
      const r = s.road;
      if (!isStreet(r) || r.kind === 'primary' || r.tags?.junction || r.tags?.covered || (!r.oneway && r.lanes % 2) || turnLanes(r)) continue;
      for (const sd of [-1, 1]) {
        if (banned(parkingTag(r, sd)) || /diagonal|perpendicular/.test(parkingTag(r, sd) ?? '') || !this.openCurb(s, sd)) continue;
        const off = curbOffset(r, hw) * sd, f = r.oneway ? 1 : sd;
        if (Math.abs(off) - hw < curbFloor(r, sd, 1.45)) continue;
        for (let t = 2; t < s.len; t += 4) {
          const h = { road: r, x: s.ax + s.dx * t, z: s.az + s.dz * t, dx: s.dx, dz: s.dz };
          const b = new Box(h.x - h.dz * off, h.z + h.dx * off, yawFromDir(h.dx * f, h.dz * f), hw, hl), d = dist(b.x, b.z);
          if (d > site.reach) continue;
          cands.push({ b, cost: d, ok: () => this.legal(b, h, 8) && this.fits(b, { street: r }) && !this.routeHits(b, 2) && this.straight(b, r) });
        }
      }
    }

    const stalls = this.world.parkingStalls?.(site.x, site.z, R) ?? [];
    const grid = new SpatialHash<ParkingStall>(12), lotSize = new Map<string, number>();
    for (const st of stalls) { grid.insert(st, at(st.x, st.z)); lotSize.set(st.areaId, (lotSize.get(st.areaId) ?? 0) + 1); }
    for (let i = 0; i < stalls.length; i += stalls.length > 400 ? 3 : 1) {
      const st = stalls[i], lot = this.lots.get(st.areaId);
      if (!lot || lotSize.get(st.areaId)! < 8 || (capacityOf(lot.tags) || 8) < 8) continue;
      const d = dist(st.x, st.z);
      if (d > site.reach) continue;
      const [fx, fz] = yawForward(st.yaw), turn = Math.round(st.x + st.z) & 1 ? 1 : -1;
      const row = new Box(st.x, st.z, yawFromDir(-fz * turn, fx * turn), hw, hl);
      cands.push({ b: row, cost: d + 25, lot: true, ok: () => overStalls(row, grid, 0.7) && this.openLot(row, lot) });
      const k = st.length / 2, pair = new Box(st.x + fx * k - fz * st.width / 2, st.z + fz * k + fx * st.width / 2, yawFromDir(fx * turn, fz * turn), hw, hl);
      cands.push({ b: pair, cost: d + 35, lot: true, ok: () => overStalls(pair, grid, 0.7) && this.openLot(pair, lot) });
    }

    for (const lot of this.lots.values()) {
      const p = lot.polygon[0][0];
      if ((lotSize.get(lot.id) ?? 0) >= 8 || Math.abs(p[0] - site.x) > R + 250 || Math.abs(p[1] - site.z) > R + 250) continue;
      const bb = boundsOf(lot.polygon[0]);
      if (bb.minX > site.x + R || bb.maxX < site.x - R || bb.minZ > site.z + R || bb.maxZ < site.z - R) continue;
      const box = Math.abs(ringArea(lot.polygon[0])) > 250 ? outline(lot.polygon[0]) : null;
      if (!box) continue;
      for (let u = -box.hl + hl + 0.5; u <= box.hl - hl - 0.5; u += 4) for (let v = -box.hw + hw + 0.5; v <= box.hw - hw - 0.5; v += Math.max(2.5, box.hw / 8)) {
        const b = new Box(box.x + box.fx * u - box.fz * v, box.z + box.fz * u + box.fx * v, yawFromDir(box.fx, box.fz), hw, hl), d = dist(b.x, b.z);
        if (d <= site.reach) cands.push({ b, cost: d + 40, lot: true, ok: () => !grid.query(b.x, b.z, 15).length && this.openLot(b, lot) });
      }
    }

    cands.sort((a, b) => a.cost - b.cost || a.b.x - b.b.x || a.b.z - b.b.z);
    const out: Spot[] = [], first: Box[] = [];
    const put = (c: (typeof cands)[number]) => {
      first.push(c.b);
      out.push({ id: `bus:${site.id}:${out.length}`, x: c.b.x, z: c.b.z, yaw: yawFromDir(c.b.fx, c.b.fz), kind: site.role === 'foodtruck' ? 'truck' : 'bus', minor: site.role, sign: site.signs?.[out.length] });
    };
    const serve = (c: (typeof cands)[number]) => {
      if (!c.lot) return true;
      const b = c.b;
      if (site.role !== 'foodtruck') {
        const free = (k: number) => { const d = (hl + 2.5) * k, q = new Box(b.x + b.fx * d, b.z + b.fz * d, yawFromDir(b.fx, b.fz), hw, 2.5); return !this.cluttered(q, 0.2) && q.every((x, z) => !this.geo.buildingAt(x, z) && this.paved(x, z) && !this.raised(x, z)); };
        if (!free(1) && free(-1)) { b.fx = -b.fx; b.fz = -b.fz; }
        return true;
      }
      const counter = (k: number) => new Box(b.x - b.fz * (hw + 1.4) * k, b.z + b.fx * (hw + 1.4) * k, yawFromDir(b.fx, b.fz), 1.2, 2);
      const open = (q: Box) => !this.cluttered(q, 0) && q.every((x, z) => !this.geo.buildingAt(x, z) && this.paved(x, z));
      if (open(counter(1))) return true;
      if (!open(counter(-1))) return false;
      b.fx = -b.fx; b.fz = -b.fz;
      return true;
    };
    const lead = cands.find((c) => c.ok() && serve(c));
    if (lead) {
      put(lead);
      if (site.role === 'foodtruck') this.counters.set(out[0].id, new Box(lead.b.x - lead.b.fz * 1.5, lead.b.z + lead.b.fx * 1.5, out[0].yaw, hw + 1.5, hl));
    }
    if (lead && site.count > 1) {
      const gap = (c: (typeof cands)[number]) => Math.hypot(c.b.x - lead.b.x, c.b.z - lead.b.z);
      const mates = cands.filter((c) => gap(c) < 45 && Math.abs(c.b.fx * lead.b.fx + c.b.fz * lead.b.fz) > 0.95).sort((a, b) => gap(a) - gap(b));
      for (const c of mates) {
        if (out.length >= site.count) break;
        if (first.some((o) => overlap(o, c.b, 1.2))) continue;
        if (!c.ok()) continue;
        if (c.b.fx * lead.b.fx + c.b.fz * lead.b.fz < 0) {
          if (!c.lot) continue;
          c.b.fx = -c.b.fx; c.b.fz = -c.b.fz;
        }
        put(c);
      }
    }
    return out;
  }

  private straight(b: Box, r: Road) {
    const edge = r.width / 2 - b.hw - CURB_GAP;
    return [-1, 1].every((k) => this.geo.roadsNear(b.x + b.fx * b.hl * k, b.z + b.fz * b.hl * k, edge + 1, isStreet).some((h) => Math.abs(h.dist - edge) < 0.25));
  }

  private openLot(b: Box, lot: Area) {
    for (const s of this.segs.query(b.x, b.z, b.hl + 12)) {
      if (!isDrivable(s.road)) continue;
      if (b.touches(s, s.road.kind === 'service' ? Math.min(s.road.width / 2, 3.2) - 0.3 : s.road.width / 2 + 3)) return false;
    }
    return lot.tags?.access !== 'no' && this.keeps.query(b.x, b.z, 24).every((k) => b.dist(k.x, k.z) > (k.crossing ? k.r : 6)) && this.fits(b, { lot }) && !this.cluttered(b, 0.5);
  }

  private routeHits(b: Box, gap: number) {
    return this.routeLines().query(b.x, b.z, b.hl + gap + 2).some((s) => b.touches(s, gap));
  }

  private siteList() { return (this.sites ??= busSites(this.data).map((site): { site: BusSite; spots?: Spot[] } => ({ site }))); }
  busSites() { return (this.visitors ??= busSites(this.data)); }

  private spacing = new Spacing((k) => this.size(k), (s) => this.usable(s), ['sedan', 'hatchback'], (x, z, r) => this.lotAndCurb(x, z, r));
  private *settle(x: number, z: number, r: number) { yield; yield* this.spacing.settle(this.lotAndCurb(x, z, r)); }
  private spaced(list: Spot[]) {
    const out: Spot[] = [];
    for (const s of list) { const q = this.spacing.fit(s); if (q) out.push(q); }
    return out;
  }

  private moves = new Map<number, Map<string, Spot>>();
  private relaid = new Map<string, boolean>();
  private resettled(x: number, z: number, r: number): Spot[] {
    const out: Spot[] = [];
    for (const s of this.spaced(this.lotAndCurb(x, z, r + RESETTLE))) {
      const q = s.stall !== undefined && this.moved(s.stall) ? this.movesAt(s.x, s.z).get(s.id) : s;
      if (q && Math.hypot(q.x - x, q.z - z) <= r) out.push(q);
    }
    return out;
  }
  private moved(id: string) {
    let m = this.relaid.get(id);
    if (m === undefined) {
      const a = this.lots.get(id);
      m = false;
      if (a) {
        const b = boundsOf(a.polygon[0]), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, R = Math.hypot(b.maxX - cx, b.maxZ - cz) + 1;
        const grid = this.world.parkingStalls!(cx, cz, R).filter((s) => s.areaId === id), painted = this.world.paintedStalls!(cx, cz, R).filter((s) => s.areaId === id);
        m = grid.length !== painted.length || grid.some((s, i) => s.x !== painted[i].x || s.z !== painted[i].z);
      }
      this.relaid.set(id, m);
    }
    return m;
  }
  private movesAt(x: number, z: number) {
    const k = cellOf(x, z);
    let m = this.moves.get(k);
    if (!m) {
      const cx = (Math.floor(x / CELL) + 0.5) * CELL, cz = (Math.floor(z / CELL) + 0.5) * CELL, R = CELL * 0.71;
      const here = (s: { x: number; z: number }) => cellOf(s.x, s.z) === k, key = (s: { x: number; z: number }) => `${s.x},${s.z}`;
      const yaws = new Map(this.world.parkingStalls!(cx, cz, R).map((s) => [key(s), s.yaw]));
      const cars = this.spaced(this.lotAndCurb(cx, cz, R).filter((s) => s.stall !== undefined && here(s) && this.moved(s.stall))).filter((s) => this.usable(s));
      const painted = this.world.paintedStalls!(cx, cz, R).filter(here);
      this.moves.set(k, (m = resettle(cars.map((car) => ({ car, yaw: yaws.get(key(car)) ?? car.yaw })), painted, (s) => this.free(s))));
    }
    return m;
  }

  private lotAndCurb(x: number, z: number, r: number): Spot[] {
    const d = (s: Spot) => Math.hypot(s.x - x, s.z - z);
    const out: Spot[] = [], loose: ParkingStall[] = [], seen = new Set<Area>();
    for (const st of this.world.parkingStalls?.(x, z, r) ?? []) {
      const lot = this.lots.get(st.areaId);
      if (lot?.tags?.access === 'no') continue;
      if (!lot || !(lot.tags?.parking_use || capacityOf(lot.tags))) { loose.push(st); continue; }
      if (seen.has(lot)) continue;
      seen.add(lot);
      for (const s of this.layout(lot, () => this.lot(lot))) if (d(s) <= r) out.push(s);
    }
    out.push(...stallSpots(loose, this.rng));
    for (const c of this.chains.query(x, z, r)) for (const s of this.layout(c, () => this.early.now(c))) if (d(s) <= r) out.push(s);
    for (const q of this.strips.query(x, z, r)) if (q.box.dist(x, z) <= r) for (const s of this.layout(q, () => this.bay(q))) if (d(s) <= r) out.push(s);
    return this.forecourts.join(out, x, z, r);
  }

  private lot(a: Area) {
    const b = boundsOf(a.polygon[0]), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    return stallSpots(this.world.parkingStalls!(cx, cz, Math.hypot(b.maxX - cx, b.maxZ - cz) + 1).filter((s) => s.areaId === a.id), this.rng, a);
  }

  curbAt(x: number, z: number, yaw: number, kind: VehicleKind): Pose | null {
    const [fx, fz] = yawForward(yaw);
    const h = this.geo.roadsNear(x, z, 14, isStreet).find((q) => Math.abs(q.dx * fx + q.dz * fz) > 0.98 && Math.abs((x - q.x) * q.dx + (z - q.z) * q.dz) < 0.5);
    if (!h) return null;
    const r = h.road, f = h.dx * fx + h.dz * fz > 0 ? 1 : -1, sd = lateral(h, x, z) >= 0 ? 1 : -1, { w } = this.size(kind);
    if ((r.oneway ? 1 : sd) !== f || !curbSides(r)[sd < 0 ? 0 : 1] || curbUse(r, sd).reserved) return null;
    let room = r.width / 2 - CURB_GAP - curbFloor(r, sd);
    const bus = r.width / 2 - CURB_GAP - outerLane(r, sd) - BUS_GAP;
    if (bus < room && this.busOn(h, f)) room = bus;
    if (w > room) return null;
    const off = curbOffset(r, w / 2) * sd, pose = { x: h.x - h.dz * off, z: h.z + h.dx * off, yaw: yawFromDir(h.dx * f, h.dz * f) }, b = this.boxOf(pose, kind);
    if (this.strips.query(pose.x, pose.z, 6).some((q) => q.box.dist(pose.x, pose.z) < 4)) return null;
    return this.straight(b, r) && this.fits(b, { street: r }) && this.legal(b, h, 8) ? pose : null;
  }

  private openCurb(s: Seg, side: number) {
    return !curbUse(s.road, side).reserved && !this.meters.query(s.ax + (s.dx * s.len) / 2, s.az + (s.dz * s.len) / 2, s.len / 2 + 8)
      .some((m) => { const off = ((m.x - s.ax) * -s.dz + (m.z - s.az) * s.dx) * side; return off > 0 && runDist(s, m.x, m.z) < s.road.width / 2 + 6; });
  }

  private plowAt(s: Spot) {
    if (this.plows.has(s.id)) return this.plows.get(s.id)!;
    const spot: Spot = { ...s, id: `${s.id}:plow`, minor: 'plow' }, b = this.spotBox(spot);
    const fits = !this.cluttered(b, 0.2) && this.offLanes(b) && b.every((x, z) => !this.geo.buildingAt(x, z));
    this.plows.set(s.id, fits ? spot : null);
    return fits ? spot : null;
  }

  private offLanes(b: Box) {
    return !this.segs.query(b.x, b.z, 24).some((s) => isDrivable(s.road) && b.touches(s, Math.max(outerLane(s.road, 1), outerLane(s.road, -1)) + 1.3));
  }

  private cartSpots(x0: number, z0: number, G: number): Spot[] {
    const rng = this.rng(`cart:${x0},${z0}`);
    if (rng() < 0.3) return [];
    const verge = rng() < 0.5;
    const cx = x0 + G / 2, cz = z0 + G / 2;
    const homes = this.geo.buildingsNear(cx, cz, G * 0.7).filter((b) => CAMPUS.has(b.kind) && b.name);
    if (!homes.length) return [];
    const segs = this.segs.query(cx, cz, G * 0.7).filter((s) => s.len > 12 && (s.road.kind === 'service' ? s.road.width >= 5 && !/drive|aisle/.test(s.road.tags?.service ?? '') : verge && s.road.kind === 'footway' && s.road.width >= 2.2 && !s.road.tags?.footway));
    segs.sort((a, b) => a.ax - b.ax || a.az - b.az || a.len - b.len);
    for (let n = 0; n < 28 && segs.length; n++) {
      const s = segs[Math.floor(rng() * segs.length)], t = 4 + rng() * (s.len - 8), side = rng() < 0.5 ? 1 : -1;
      const hw = s.road.width / 2, inside = s.road.kind === 'service' && hw - 1.5 >= outerLane(s.road, side) + 1.3;
      const off = inside ? hw - 0.8 : hw + 0.9;
      const x = s.ax + s.dx * t - s.dz * off * side, z = s.az + s.dz * t + s.dx * off * side;
      if (x < x0 || x >= x0 + G || z < z0 || z >= z0 + G) continue;
      if (!onCampusGrounds(this.geo, CAMPUS, x, z)) continue;
      const yaw = yawFromDir(s.dx * side, s.dz * side), b = new Box(x, z, yaw, 0.65, 1.5);
      if (this.segs.query(x, z, 20).some((q) => q.road !== s.road && b.touches(q, q.road.width / 2 + (q.road.kind === 'rail' ? 10 : 0.3)))) continue;
      if (!b.every((px, pz) => !this.geo.buildingAt(px, pz) && (inside ? this.paved(px, pz) : !/water|sand|mud|soil/.test(this.surface(px, pz) ?? '')))) continue;
      if (this.inWay(b) || !this.offLanes(b) || this.cluttered(b, 0.4) || [...Array(8)].some((_, k) => this.geo.buildingAt(x + Math.cos(k * 0.785) * 2.5, z + Math.sin(k * 0.785) * 2.5))) continue;
      return [{ id: `cart:${x0},${z0}`, x, z, yaw, kind: 'hatchback', minor: 'cart' }];
    }
    return [];
  }

  usable(s: Spot) {
    if (s.stall === undefined && !this.world.rails) return true;
    let ok = this.checked.get(s.id);
    if (s.stall === undefined) {
      if (ok === undefined) this.checked.set(s.id, (ok = this.offRails(this.spotBox(s))));
      return ok;
    }
    if (ok === undefined) this.checked.set(s.id, (ok = this.free(s)));
    return ok;
  }
  private free(s: Spot) {
    const b = this.boxOf(s, s.kind);
    const blocked = this.segs.query(b.x, b.z, 20).some((q) => isDrivable(q.road) && q.road.kind !== 'service' && b.touches(q, Math.max(outerLane(q.road, 1), outerLane(q.road, -1)) + 1.25));
    return !blocked && this.fits(b, { lot: this.lots.get(s.stall!) }) && !this.inWay(b);
  }


  private connected() {
    if (this.network) return this.network;
    const parent = new Map<string, string>(), size = new Map<string, number>();
    const find = (k: string): string => { let r = k; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; if (r !== k) parent.set(k, r); return r; };
    const roads = this.data.roads.filter(isCarRoad);
    if (roads.some((r) => !r.from || !r.to)) return (this.network = new Set(roads));
    for (const r of roads) { const a = find(r.from!), b = find(r.to!); if (a !== b) parent.set(a, b); }
    for (const r of roads) { const k = find(r.from!); size.set(k, (size.get(k) ?? 0) + lengthOf(r.points)); }
    const top = Math.max(0, ...size.values());
    return (this.network = new Set(roads.filter((r) => size.get(find(r.from!))! >= top * 0.2)));
  }

  starter(kind: VehicleKind, x: number, z: number, free: Free): (Pose & { street?: string }) | null {
    const net = this.connected(), hw = this.size(kind).w / 2;
    const penalty = (r: Road) => (r.kind === 'service' ? 200 : 0) + (r.name ? 0 : 50) + (/private|no|customers/.test(access(r)) ? 250 : 0) + (r.kind === 'primary' ? 40 : 0) + (net.has(r) ? 0 : 600);
    let hits: RoadHit[] = [];
    for (const R of [100, 400, 1500, 6000]) {
      hits = this.geo.roadsNear(x, z, R, (r) => isCarRoad(r) && access(r) !== 'no');
      if (hits.some((h) => h.dist + penalty(h.road) < R * 0.75)) break;
    }
    const exits = exitsOf(this.data.roads.filter((r) => isCarRoad(r) && r.points.length > 1));
    const ranked = hits.sort((a, b) => a.dist + penalty(a.road) - (b.dist + penalty(b.road)));
    for (const strict of [true, false]) {
      const cands: { h: OnRoad; pose: Pose; b: Box; cost: number }[] = [];
      let limit = Infinity;
      for (const hit of ranked) {
        const { road } = hit, base = penalty(road), off = curbOffset(road, hw);
        if (hit.dist + base - off > limit) break;
        const ahead = exits(road, true) ? 0 : 60, back = road.oneway || exits(road, false) ? 0 : 60;
        for (let i = 0, next = 0.5; i + 1 < road.points.length; i++) {
          const r = run(road.points[i], road.points[i + 1]);
          if (!r) continue;
          for (; next < r.len; next += 2.5) {
            const h = { road, x: r.ax + r.dx * next, z: r.az + r.dz * next, dx: r.dx, dz: r.dz };
            const near = lateral(h, x, z) >= 0 ? 1 : -1;
            for (const side of [near, -near]) {
              if (strict && (banned(parkingTag(road, side)) || road.tags?.junction)) continue;
              const f = road.oneway ? 1 : side, pose = { x: h.x - h.dz * off * side, z: h.z + h.dx * off * side, yaw: yawFromDir(h.dx * f, h.dz * f) };
              const d = Math.hypot(pose.x - x, pose.z - z);
              if (d < 4 || d + base > limit) continue;
              const b = this.boxOf(pose, kind), crowd = Math.max(0, -this.spare(b, h, 1.3));
              const cost = d + base + (side === near ? 0 : 6) + (f > 0 ? ahead : back) + crowd * 40;
              if (cost > limit) continue;
              cands.push({ h, pose, b, cost });
              if (limit === Infinity && this.legal(b, h, strict ? 6 : 0.5, false) && this.fits(b, { street: road })) limit = cost + 60;
            }
          }
          next -= r.len;
        }
      }
      cands.sort((a, b) => a.cost - b.cost);
      for (const c of cands) {
        if (this.legal(c.b, c.h, strict ? 6 : 0.5, false) && this.fits(c.b, { street: c.h.road }) && free(c.pose.x, c.pose.z, c.pose.yaw)) return { ...c.pose, street: c.h.road.name };
      }
    }
    return null;
  }

  private kept(b: Box) { const k = this.world.kept; return !!k && !b.every((x, z) => !k(x, z)); }

  ride(x: number, z: number, yaw: number, to: Pose, free: Free): Pose | null {
    const gx = to.x - x, gz = to.z - z, lean = wrapAngle(yawFromDir(gx, gz) - yaw) >= 0 ? 0.35 : -0.35;
    const segs = this.segs.query(x, z, 30);
    let best: Pose | null = null, score = -Infinity;
    for (let pass = 0; pass < 2 && !best; pass++) for (let r = 4; r <= 15; r += r < 8 ? 0.75 : 2) {
      const loose = pass === 1;
      for (let i = 0; i < 36; i++) {
        const a = yaw + (i * Math.PI) / 18, [vx, vz] = yawForward(a), px = x + vx * r, pz = z + vz * r;
        const view = Math.cos(a - yaw - lean) * 4 - r * 0.6;
        if (view + 4 <= score) continue;
        let edge = Infinity, path: Seg | null = null, onRoad = false;
        for (const s of segs) {
          const e = runDist(s, px, pz) - s.road.width / 2;
          if (isDrivable(s.road) || s.road.kind === 'rail' || s.road.kind === 'steps') { if (e < (loose ? -0.5 : 1.5)) { onRoad = true; break; } }
          else if (e < edge) { edge = e; path = s; }
        }
        if (onRoad || (!loose && edge < -0.3)) continue;
        if (!loose && path && segs.some((s) => s.road !== path!.road && runDist(s, px, pz) < s.road.width / 2 + 0.8)) continue;
        let [fx, fz] = path && edge < 5 ? [path.dx, path.dz] : [vx, vz];
        if (fx * gx + fz * gz < 0) { fx = -fx; fz = -fz; }
        const k = this.surface(px, pz) ?? '';
        if (k === 'water' || k === 'mulch' || k === 'sand') continue;
        const sc = view + (PAVED.has(k) || k === 'sidewalk' ? 1 : 0) + (edge < 0.6 ? 3 : edge < 1.2 ? 1.5 : 0);
        if (sc <= score || (!loose && this.world.walkways?.blocks(px, pz, fx, fz, 0.9, 0.35))) continue;
        const pose = { x: px, z: pz, yaw: yawFromDir(fx, fz) }, room = new Box(px, pz, pose.yaw, 0.9, 1.6);
        if (!this.offRails(room) || !room.every((u, v) => !this.geo.buildingAt(u, v)) || this.kept(room) || this.cluttered(room, 0.2)) continue;
        if ([0.25, 0.5, 0.75].some((t) => this.geo.buildingAt(x + vx * r * t, z + vz * r * t)) || !free(px, pz, pose.yaw)) continue;
        best = pose; score = sc;
      }
    }
    return best;
  }
}
