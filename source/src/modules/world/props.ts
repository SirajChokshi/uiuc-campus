import type { LaidObject } from '../../core/building-yard.ts';
import type { Bounds, Building, Entrance, Prop, TransitStop, XZ } from '../../core/data.ts';
import { pinOf } from './band-tower-approach.ts';
import { stallsOf, waterY, zoneBox, type Stall, type Zone } from './areas.ts';
import { layStalls } from './lot-stalls.ts';
import { footFlow } from './flow.ts';
import { Rules, type Role } from './gis.ts';
import { strayGate } from './nroad/gates.ts';
import { other, outDir, type GNode, type Hit, type Seg } from './graph.ts';
import { armPt, armS, follow, reach, sideW, type Arm, type Crossing, type Junction, type Layout, type Street } from './layout.ts';
import { Racks, footOf } from './racks.ts';
import { isPlanter } from './planters.ts';
import { wayOf } from './tags.ts';
import { lampForm, mastOf, ownerOf, type Mast } from './survey.ts';
import { capacityOf, finishOf, isShare, paintOf, poleType, surveyed } from './traits.ts';
import type { Controller } from './signals.ts';
import { freePainted, freeStalls } from './terrainfix/roads/door-stalls.ts';
import { Grid, area, bbox, chunkId, clamp, cleanRing, dist, hashStr, inPoly, inRing, lerp, obbPt, push, rng, segDist } from './util.ts';

export type Kind = 'lamp' | 'post_lamp' | 'lot_lamp' | 'bench' | 'hydrant' | 'bike_rack' | 'emergency_phone' | 'stop_sign' | 'yield_sign' | 'street_sign' | 'speed_sign' | 'oneway_sign' | 'ped_sign'
  | 'bin' | 'bollard' | 'mailbox' | 'meter' | 'picnic' | 'fountain' | 'statue' | 'flagpole' | 'drinking' | 'cabinet' | 'crossbuck' | 'sculpture' | 'jet' | 'utility_pole' | 'dumpster' | 'charger' | 'asset'
  | 'floodlight' | 'planter' | 'kiosk' | 'notice_board' | 'transit_kiosk' | 'building_sign' | 'guide_sign' | 'cafe_table' | 'lawn_chair' | 'bike_shelter' | 'manhole'
  | 'bike_repair' | 'bike_sign' | 'no_entry_sign' | 'no_parking_sign' | 'access_sign';

export interface Site {   gone?: boolean; asset: string; prop_id?: string; at?: XZ; yaw?: number; y?: number; r: number;   keep?: number;   provides?: Kind }
export interface Beacon { x: number; z: number; dx: number; dz: number; w: number; hw: number; until: number }
export const crossing = (b: Beacon, x: number, z: number) => Math.abs((x - b.x) * b.dx + (z - b.z) * b.dz) < b.w / 2 + 0.5 && Math.abs((z - b.z) * b.dx - (x - b.x) * b.dz) < b.hw + 2.5;
export interface Context {   planted?: XZ[]; spots?: string[]; quads?: XZ[]; hubs?: string[]; sites?: Site[]; rules?: Rules;   approaches?: XZ[][];   lawns?: { r: XZ[]; b: Bounds }[] }

export interface Item {
  id: string; kind: Kind; x: number; y: number; z: number; yaw: number;
  inferred: boolean;
  size?: number;
  text?: string[];
  yaw2?: number;
  fixed?: boolean;
  asset?: string;
  src?: Prop;
  beacon?: Beacon;
  wires?: number[][];
  low?: boolean;
  room?: [number, number];
  off?: boolean;
  yard?: LaidObject;
}
export interface Barrier { id: string; kind: 'fence' | 'wall' | 'curbwall' | 'guard' | 'chain' | 'wood'; pts: XZ[]; h: number; off?: boolean; tags?: Record<string, string>; asset?: string }
export interface SignalPole {
  x: number; y: number; z: number;   yaw: number;
  arm: number; heads: number[]; c: Controller; phase: number; name?: string;
  more?: Hardware & {
      post?: boolean;
      lamp?: Prop;
  };
}
export interface Hardware { src: Prop; paint?: number;   mount?: number;   model?: string }
export interface PedHead { x: number; y: number; z: number; yaw: number; c: Controller; phase: number; more?: Hardware & {   button?: boolean;   lamp?: Prop } }
export interface Span { a: Item; b: Item }

const signalSrc = (m: Mast): Prop => (m.src.kind === 'signal_pole' ? m.src : { ...m.src, kind: 'signal_pole', tags: { ...m.src.tags, pole_type: m.type } });
const MAIN_SPAN = 260;
const ROLE_OF: Record<string, Role> = { mast_arm: 'arm', post: 'post', pedestrian: 'walk', push_button: 'walk' };
function hardware(m: Mast, mount?: number): Hardware {
  const t = m.src.tags, paint = finishOf(t) === 'bare' ? 0x9a9ea2 : finishOf(t) === 'black' ? undefined : paintOf(t);
  return { src: signalSrc(m), paint: mount ? undefined : paint, mount };
}

type HasAsset = (k: string, anyKind: boolean) => boolean;

const ALIAS: Record<string, Kind> = {
  lamp: 'lamp', street_lamp: 'lamp', streetlight: 'lamp', street_light: 'lamp', light: 'lamp', light_pole: 'lamp',
  bench: 'bench', seat: 'bench', hydrant: 'hydrant', fire_hydrant: 'hydrant',
  bike_repair: 'bike_repair', bicycle_repair_station: 'bike_repair', bike_rack: 'bike_rack', bicycle_parking: 'bike_rack', bike_parking: 'bike_rack', bicycle_rack: 'bike_rack', bicycle_rental: 'bike_rack',
  emergency_phone: 'emergency_phone', blue_light: 'emergency_phone', call_box: 'emergency_phone', phone: 'emergency_phone',
  street_sign: 'street_sign', speed_sign: 'speed_sign',
  bin: 'bin', waste_basket: 'bin', trash: 'bin', trash_can: 'bin', recycling: 'bin', waste_disposal: 'dumpster', dumpster: 'dumpster',
  bollard: 'bollard', mailbox: 'mailbox', post_box: 'mailbox', parking_meter: 'meter', meter: 'meter',
  picnic_table: 'picnic', picnic: 'picnic', fountain: 'fountain', statue: 'statue', memorial: 'statue', artwork: 'statue', monument: 'statue',
  flagpole: 'flagpole', drinking_fountain: 'drinking', drinking_water: 'drinking', cabinet: 'cabinet', street_cabinet: 'cabinet', utility_box: 'cabinet',
  sculpture: 'statue', obelisk: 'statue', monument_statue: 'statue', scooter_rack: 'bike_rack', bike_share: 'bike_rack', transformer: 'cabinet', charging_station: 'charger', ev_charger: 'charger',
  floodlight: 'floodlight', light_mast: 'floodlight', planter: 'planter', kiosk: 'kiosk', manhole: 'manhole',
  utility_pole: 'utility_pole', power_pole: 'utility_pole', telephone_pole: 'utility_pole', pole: 'utility_pole',
};
export const kindOf = (k: string): Kind | undefined => ALIAS[k.toLowerCase()];
 
const OPTIONAL = new Set<Kind>(['planter', 'kiosk', 'manhole']);
const SKIP = /(^|_)tree|storm_drain|shrub|bush|hedge|flower|shelter|bus_stop|signal|traffic_light|stop_?sign|^stop$|all_way_stop|yield|give_way|crossing|crosswalk|entrance|gate|atm|vending/;
const CONTROL = /signal|traffic_light|stop|yield|give_way|crossing|crosswalk|storm_drain|hedge|flower/;
const HALF: Partial<Record<Kind, number>> = { bench: 0.9, bike_rack: 2.2, cabinet: 0.8, transit_kiosk: 0.8, notice_board: 1.5, building_sign: 0.8, cafe_table: 1.3, bike_shelter: 4 };
const DEEP: Partial<Record<Kind, number>> = { cafe_table: 1.3, bike_shelter: 2.3 };
const GAP: Partial<Record<Kind, number>> = { hydrant: 75, bike_rack: 40, bench: 25, bin: 25, emergency_phone: 100 };
const LAMPISH = new Set<Kind>(['lamp', 'post_lamp', 'lot_lamp']);
const CROWN = 0.9;
const family = (k: Kind): Kind => (LAMPISH.has(k) ? 'lamp' : k === 'bike_shelter' ? 'bike_rack' : k);
const ACADEMIC = /academic|dorm|library|dining/;
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const BEACONS: { road: RegExp; landmark?: string; cross?: RegExp }[] = [{ road: /Springfield/, landmark: 'grainger' }, { road: /Windsor/, cross: /\bVine\b/ }];
const isBeacon = ({ kind, tags = {} }: Prop) => /rrfb|flashing_beacon/.test(kind) || (tags.crossing !== 'traffic_signals' && /^(yes|button|sensor|rrfb)$/.test(tags.flashing_lights ?? ''));
const isFlex = (k: string, t: Record<string, string>) => /delineator|flex_?post/.test(k) || (k === 'bollard' && (/flex/.test(t.bollard ?? '') || /plastic/.test(t.material ?? '')));
const isAlley = (st: Street) => st.e.rank < 3 && st.e.tags.service === 'alley';
const sameRun = (a: Street, b: Street) => (a.e.rank >= 3 ? b.e.rank >= 3 : isAlley(b));
const beforeDoor = (e: Entrance, x: number, z: number, reach = 3.5) => {
  const dx = x - e.at[0], dz = z - e.at[1], fx = -Math.sin(e.yaw ?? 0), fz = -Math.cos(e.yaw ?? 0), f = dx * fx + dz * fz;
  return f > -1 && f < reach && Math.abs(dz * fx - dx * fz) < (e.main ? 1.6 : 1.1);
};
const toward = (R: () => number) => (R() < 0.5 ? 1 : -1);

class Run {
  legs: { st: Street; rev: boolean; s0: number }[] = [];
  len = 0;
  push(st: Street, rev: boolean) { this.legs.push({ st, rev, s0: this.len }); this.len += st.e.line.len; }
  get st() { return this.legs[0].st; }
  range(pad: number): [number, number] {
    const a = this.legs[0], b = this.legs[this.legs.length - 1];
    return [a.st.end[a.rev ? 1 : 0].trim + pad, this.len - b.st.end[b.rev ? 0 : 1].trim - pad];
  }
  at(t: number) {
    let i = this.legs.length - 1;
    while (i > 0 && this.legs[i].s0 > t) i--;
    const { st, rev, s0 } = this.legs[i], f = rev ? -1 : 1, d = clamp(t - s0, 0, st.e.line.len), s = rev ? st.e.line.len - d : d;
    const [x, z, ex, ez] = st.e.line.at(s), dx = ex * f, dz = ez * f;
    return { st, s, x, z, dx, dz, si: (side: number) => (side * f > 0 ? 1 : 0), pt: (side: number, o: number): XZ => [x - dz * side * (st.e.hw + o), z + dx * side * (st.e.hw + o)] };
  }
}
type Frame = ReturnType<Run['at']>;

export class Furniture {
  items: Item[] = [];
  barriers: Barrier[] = [];
  poles: SignalPole[] = [];
  peds: PedHead[] = [];
  spans = new Map<number, Span[]>();
  byChunk = new Map<number, Item[]>();
  racks: Racks;
  barByChunk = new Map<number, Barrier[]>();
  poleByChunk = new Map<number, SignalPole[]>();
  pedByChunk = new Map<number, PedHead[]>();
  bld = new Grid<{ p: XZ[][]; b: Bounds; kind: string }>(32);
  private occ = new Grid<{ x: number; z: number; r: number }>(8);
  private spaced = new Map<Kind, Grid<Item>>();
  private fences = new Grid<[XZ, XZ]>(16);
  private rails = new Grid<Seg>(16);
  private curbs = new Grid<Seg>(16);
  private fountains: Prop[];
  private L: Layout;
  private hasAsset: HasAsset;
  private ctx: Context;
  private ground: (x: number, z: number) => number;
  private seed: number;
  private n = 0;
  private beacons = new Map<Crossing, Beacon>();
  private flashed = new Set<Beacon>();
  private rules: Rules;
  private full = new Grid<XZ>(96);
  private crowns = new Grid<{ x: number; z: number; r: number; h: number }>(16);
  private partial = new Grid<XZ>(96);
  private masts = new Map<Controller, Mast[]>();
  private loose: Mast[] = [];
  private fitted = new Map<Arm, { m: Mast; side: number; arm: boolean }[]>();
  private held = new Map<Mast, () => void>();
  private entries = new Grid<Entrance>(16);
  private walled = new Grid<[XZ, XZ]>(16);
  private pylons: Item[] = [];
  private authored: [number, number, number][] = [];
  private art: XZ[] = [];
  private stood = new Grid<XZ>(8);

  constructor(L: Layout, props: Prop[], buildings: Building[], stops: TransitStop[], seed: number, ground: (x: number, z: number) => number, hasAsset: HasAsset, ctx: Context = {}) {
    this.ctx = ctx; this.rules = ctx.rules ?? new Rules([]);
    this.hasAsset = hasAsset; this.L = L; this.ground = ground; this.seed = seed;
    this.fountains = props.filter((p) => p?.kind === 'fountain' && p.at && !p.landmark);
    for (const b of buildings) {
      const r = cleanRing(b.polygon?.[0]);
      if (r.length < 3) continue;
      const bb = bbox(r);
      this.bld.addB({ p: [r], b: bb, kind: b.kind }, bb, 2);
      for (const e of b.entrances ?? []) if (e?.at) {
        this.block(e.at[0], e.at[1], 2.5);
        if (b.kind !== 'house') { this.entries.add(e, e.at[0], e.at[1]); this.block(e.at[0] - Math.sin(e.yaw ?? 0) * 3.5, e.at[1] - Math.cos(e.yaw ?? 0) * 3.5, 2); }
      }
    }
    for (const e of L.g.edges) {
      if (e.hidden || e.cls === 'walk' || e.bridge) continue;
      const p = e.line.p, w = e.hw + 3, grid = e.cls === 'rail' ? this.rails : this.curbs;
      for (let k = 0; k < p.length - 1; k++) grid.add({ e, k }, Math.min(p[k][0], p[k + 1][0]) - w, Math.min(p[k][1], p[k + 1][1]) - w, Math.max(p[k][0], p[k + 1][0]) + w, Math.max(p[k][1], p[k + 1][1]) + w);
    }
    for (const s of stops) if (s.at) this.block(s.at[0], s.at[1], 5);
    const swapped = this.sites(ctx.sites ?? [], props);
    const lines: Prop[] = [], mains: Prop[] = [];
    for (const p of props) if (p?.at && p.tags?.lamp_use) this.full.add(p.at, p.at[0], p.at[1]);
    else if (p?.at && p.tags && ALIAS[p.kind] === 'lamp' && surveyed(p.tags)) this.partial.add(p.at, p.at[0], p.at[1]);
    for (const p of props) if (p?.at && this.full.cells.size + this.partial.cells.size && ALIAS[p.kind] === 'statue' && !swapped.has(p.id)) this.art.push(p.at);
    for (const p of props) {
      if (!p?.at) continue;
      if (p.kind === 'tree') {
        const [x, z] = p.at, h = p.height || 8, r = Math.min(p.radius || h * 0.4, 14, h * 0.75) * CROWN;
        this.block(x, z, 1.5); this.crowns.add({ x, z, r, h }, x - r, z - r, x + r, z + r);
      }
      else if (p.points && !p.landmark && /power|minor_line/.test(p.kind)) { if (!(parseFloat(p.tags?.voltage ?? '') >= 60000)) lines.push(p); else mains.push(p); }
      else if (!swapped.has(p.id)) this.fromData(p, hasAsset);
    }
    this.wireMapped(lines);
    if (this.pylons.length) this.wireMains(mains);
    this.flashers();
    if (this.offers('rrfb')) this.findBeacons(props, buildings);
    this.assignMasts();
    for (const j of L.junctions) this.junction(j);
    this.spareMasts();
    for (const [m, stand] of this.held) if (!m.used) stand();
    for (const c of L.railX) {
      const [s] = c.road.e.line.project(c.x, c.z), [, , dx, dz] = c.road.e.line.at(s), [, , rx, rz] = c.st.e.line.at(c.s);
      for (const d of [1, -1]) {
        if (c.road.e.oneway && d < 0) continue;
        const o = d * (c.road.e.hw + 1), yaw = yawTo(-dx * d, -dz * d);
        if (this.spaced.get('crossbuck')?.some(c.x, c.z, 40, (q) => Math.hypot(q.x - c.x, q.z - c.z) < 30 && (!q.inferred || Math.cos(q.yaw - yaw) > 0.5))) continue;
        for (let back = 5; back <= 25; back += 2) {
          const x = c.x - dx * d * back - dz * o, z = c.z - dz * d * back + dx * o;
          if (Math.abs((z - c.z) * rx - (x - c.x) * rz) < 4 || L.onRoad(x, z) || L.inLane(x, z, 0.5)) continue;
          this.add('crossbuck', x, z, yaw, true); break;
        }
      }
    }
    for (const j of L.junctions) this.cornerHydrant(j);

    const runs: Run[] = [], alleys: Run[] = [], seen = new Set<Street>();
    for (const st of L.streets) {
      if (seen.has(st) || st.e.hidden || (st.e.rank < 3 && !isAlley(st))) continue;
      (st.e.rank >= 3 ? runs : alleys).push(this.streetRun(st, seen));
    }
    for (const r of alleys) this.utility(r, true);
    for (const r of runs) if (r.st.e.kind === 'residential') this.utility(r, false);
    runs.sort((p, q) => q.st.e.rank - p.st.e.rank);
    for (const r of runs) this.alongStreet(r);
    this.placed();
    this.stops(stops);
    const doors = this.doors(buildings);
    this.alongPaths(doors.map((d) => d.e.at));
    for (const d of doors) this.doorstep(d.b, d.e, d.size);
    const homes = doors.filter((d) => d.b.kind === 'dorm' || d.b.kind === 'dining' || d.b.landmark).map((d) => d.e.at);
    for (const z of L.zones.list) {
      if (z.patch) continue;
      if (z.a.kind === 'plaza' && z.size > 200 && z.size < 20000) this.lounge(z, homes);
      else if ((z.a.kind === 'grass' || z.a.kind === 'park') && z.size > 500 && z.size < 60000) this.lounge(z, homes);
      if (z.a.kind === 'plaza' && z.size > 250 && z.size < 20000) this.inPlaza(z);
      if (z.a.kind !== 'parking' || z.size <= 900) continue;
      const st = this.stalls(z);
      for (let i = 4, next = 4; i < st.length; i++) {
        if (i < next) continue;
        next = i + 9;
        if (this.covered(st[i].x, st[i].z, false)) continue;
        const s = st[i], fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), x = s.x + fx * s.l / 2 - fz * s.w / 2, zz = s.z + fz * s.l / 2 + fx * s.w / 2;
        if (this.near('lamp', x, zz, 36)) continue;
        if (this.crowned('lot_lamp', x, zz)) next = i + 1; else this.add('lot_lamp', x, zz, s.yaw, true);
      }
      if (st.length > 20 && this.offers('access_sign')) {
        let best = 50, at = -1;
        for (const d of doors) {
          const [x, y] = d.e.at;
          if (x < z.b.minX - 60 || x > z.b.maxX + 60 || y < z.b.minZ - 60 || y > z.b.maxZ + 60) continue;
          st.forEach((s, i) => { const q = Math.hypot(s.x - x, s.z - y); if (i < st.length - 1 && q < best) { best = q; at = i; } });
        }
        if (at >= 0 && st[at].yaw === st[at + 1].yaw) for (const s of [st[at], st[at + 1]]) {
          const q = s.l / 2 + 0.4, x = s.x - Math.sin(s.yaw) * q, y = s.z - Math.cos(s.yaw) * q;
          if (!this.inBuilding(x, y, 0.3) && !this.L.onRoad(x, y, 0.5) && !this.taken(x, y, 0.5)) this.add('access_sign', x, y, s.yaw + Math.PI, true);
        }
      }
    }
    if (ctx.planted?.length) for (const r of runs) this.planters(r, ctx.planted);
    this.racks = new Racks(this, L, ground, (x, z) => this.entries.some(x, z, 5, (e) => beforeDoor(e, x, z)), (x, z) => this.entries.some(x, z, 3, (e) => beforeDoor(e, x, z, 2)));
    for (const it of this.items) if (it.kind === 'bike_rack' && !isShare(it.src)) this.racks.fit(it, footOf((it.size ?? 4) * 0.9, 0.7));
  }

  private rand(key: string) { return rng(hashStr(key) ^ this.seed); }

  private streetRun(st: Street, seen: Set<Street>) {
    const fits = (a: Arm | undefined): a is Arm => !!a && !seen.has(a.st) && sameRun(st, a.st);
    seen.add(st);
    const back: Arm[] = [];
    for (let q = st.end[0].next; fits(q); q = q.st.end[1 - q.end].next) { seen.add(q.st); back.push(q); }
    const r = new Run();
    for (const q of back.reverse()) r.push(q.st, !q.end);
    r.push(st, false);
    for (let q = st.end[1].next; fits(q); q = q.st.end[1 - q.end].next) { seen.add(q.st); r.push(q.st, !!q.end); }
    return r;
  }

  clear(hit: (it: Item) => boolean) {
    const out: number[] = [];
    this.items.forEach((it, i) => { if (!it.off && !it.fixed && hit(it)) { it.off = true; out.push(i); } });
    return out;
  }
  clearBarriers(hit: (b: Barrier) => boolean) { return this.barriers.flatMap((b, i) => (!b.off && hit(b) ? ((b.off = true), [i]) : [])); }
  disable(off: number[]) { for (const i of off) (this.items[i] ?? this.barriers[i - this.items.length]).off = true; }

  private lawnsIn(z: Zone) { return this.ctx.lawns?.filter((q) => q.b.minX < z.b.maxX && q.b.maxX > z.b.minX && q.b.minZ < z.b.maxZ && q.b.maxZ > z.b.minZ) ?? []; }

  painted(z: Zone): Stall[] {
    if (z.painted) return z.painted;
    const grid = this.stalls(z), lawns = this.lawnsIn(z);
    return (z.painted = freePainted(this, layStalls(this.L, z, grid, (x, zz) => this.inBuilding(x, zz) || lawns.some((q) => inRing(q.r, x, zz)), this.ctx.approaches)));
  }

  stalls(z: Zone): Stall[] {
    const lawns = this.lawnsIn(z);
    return z.stalls ?? freeStalls(this, z, stallsOf(z, (x, zz) => this.inBuilding(x, zz) || lawns.some((q) => inRing(q.r, x, zz)) || this.L.g.segs.near(x, zz, 12).some((q) => q.e.cls === 'drive' && this.L.g.hit(q, x, zz).d < q.e.road.width / 2 + 0.8)));
  }

  inBuilding(x: number, z: number, pad = 0) {
    for (const b of this.bld.at(x, z)) {
      if (x < b.b.minX - pad || x > b.b.maxX + pad || z < b.b.minZ - pad || z > b.b.maxZ + pad) continue;
      if (inPoly(b.p, x, z)) return true;
      if (pad && (inPoly(b.p, x + pad, z) || inPoly(b.p, x - pad, z) || inPoly(b.p, x, z + pad) || inPoly(b.p, x, z - pad))) return true;
    }
    return false;
  }
  private buried(x: number, z: number) { return this.inBuilding(x, z) && this.inBuilding(x + 0.6, z) && this.inBuilding(x - 0.6, z) && this.inBuilding(x, z + 0.6) && this.inBuilding(x, z - 0.6); }
  private rise(p: XZ[]) {
    let sum = 0, n = 0;
    for (let i = 1; i < p.length; i++) {
      const l = dist(p[i - 1], p[i]);
      if (l < 0.5) continue;
      const ox = (-(p[i][1] - p[i - 1][1]) / l) * 2.5, oz = ((p[i][0] - p[i - 1][0]) / l) * 2.5;
      for (let t = 0.5; t < l; t += 3) { const x = lerp(p[i - 1][0], p[i][0], t / l), z = lerp(p[i - 1][1], p[i][1], t / l); sum += Math.abs(this.L.t.at(x + ox, z + oz) - this.L.t.at(x - ox, z - oz)); n++; }
    }
    return n ? sum / n : 0;
  }
  private doubled(p: Prop, kind: Barrier['kind']) {
    if (kind !== 'wall' && kind !== 'curbwall') return false;
    const q = p.points!;
    let n = 0, on = 0;
    for (let i = 1; i < q.length; i++) {
      const l = dist(q[i - 1], q[i]), m = Math.max(1, Math.ceil(l / 2));
      for (let k = 0; k < m && this.walled.cells.size; k++) {
        const x = lerp(q[i - 1][0], q[i][0], (k + 0.5) / m), z = lerp(q[i - 1][1], q[i][1], (k + 0.5) / m);
        n++; if (this.walled.some(x, z, 0.7, ([a, b]) => segDist(x, z, a, b) < 0.7)) on++;
      }
    }
    if (n && on > n * 0.7) return true;
    for (let i = 1; i < q.length; i++) this.walled.add([q[i - 1], q[i]], q[i - 1][0], q[i - 1][1], q[i][0], q[i][1]);
    return false;
  }
  onCampus(x: number, z: number) { return this.around(x, z, 60).campus > 0; }
  private around(x: number, z: number, r: number) {
    const c = { homes: 0, campus: 0, urban: 0 };
    for (const b of this.bld.near(x, z, r)) {
      if (b.kind === 'house') c.homes++;
      else if (ACADEMIC.test(b.kind)) { c.campus++; c.urban++; } else if (/residential|commercial/.test(b.kind)) c.urban++;
    }
    return c;
  }
  private block(x: number, z: number, r: number) { this.occ.add({ x, z, r }, x - r, z - r, x + r, z + r); }
  private crowned(k: Kind, x: number, z: number, yaw = 0) {
    const arm = k === 'lamp' ? 2.3 : 0, top = k === 'post_lamp' ? 5 : 7, hx = x - Math.sin(yaw) * arm, hz = z - Math.cos(yaw) * arm;
    return this.crowns.some(hx, hz, 0, (t) => t.h > top && Math.hypot(t.x - hx, t.z - hz) < t.r);
  }
  private taken(x: number, z: number, r: number) { return this.occ.some(x, z, r, (o) => Math.abs(o.x - x) < r + o.r && Math.hypot(o.x - x, o.z - z) < Math.max(r, o.r)); }
  private near(k: Kind, x: number, z: number, r: number, mapped = false) {
    return this.spaced.get(family(k))?.some(x, z, r, (o) => (!mapped || !o.inferred) && Math.hypot(o.x - x, o.z - z) < r) ?? false;
  }

  holds(it: Item) { return !!it.yard || !!pinOf(it) || it.id.startsWith('known:') || it.id.startsWith('alley:') || !!it.src?.tags?.signal_pole && [...(this.poleByChunk.get(chunkId(it.x, it.z)) ?? []), ...(this.pedByChunk.get(chunkId(it.x, it.z)) ?? [])].some((q) => q.x === it.x && q.z === it.z); }

  private covered(x: number, z: number, street: boolean) {
    const within = (g: Grid<XZ>, r: number) => g.cells.size > 0 && g.some(x, z, r, (p) => Math.abs(p[0] - x) < r && Math.hypot(p[0] - x, p[1] - z) < r);
    return within(this.full, 130) || (street && within(this.partial, 100));
  }

  private clearSpot(x: number, z: number) {
    const L = this.L;
    if (L.onRoad(x, z, 0.4, false) || L.inLane(x, z, 0.4) || this.inBuilding(x, z, 0.6)) return false;
    for (const { st, k } of L.cover.at(x, z)) if (st.e.cls === 'walk' && L.g.hit({ e: st.e, k }, x, z).d < st.e.hw + 0.15) return false;
    if (this.rails.some(x, z, 0, (q) => L.g.hit(q, x, z).d < q.e.hw + 2.5)) return false;
    for (const q of L.zones.grid.at(x, z)) {
      const k = q.a.kind;
      if ((k === 'water' || k === 'pitch' || k === 'track' || k === 'parking' || k === 'construction' || q.sport === 'playground' || q.patch) && x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && inPoly(q.poly, x, z)) return false;
    }
    for (const q of this.curbs.at(x, z)) {
      const h = L.g.hit(q, x, z), gap = h.d - q.e.hw;
      if (gap > 3) continue;
      if (q.e.rank < 3 ? gap < 0.7 && !isAlley(L.streets[q.e.i]) : L.cutAt(L.streets[q.e.i], h.s, h.off > 0 ? 1 : 0) > 0) return false;
    }
    return !this.fences.some(x, z, 0.6, ([a, b]) => segDist(x, z, a, b) < 0.6);
  }
  private free(k: Kind, x: number, z: number, yaw: number) {
    if (this.taken(x, z, 1.2) || !this.clearSpot(x, z) || (LAMPISH.has(k) && this.crowned(k, x, z, yaw))) return false;
    const h = HALF[k];
    if (!h) return true;
    const rx = Math.cos(yaw) * h, rz = -Math.sin(yaw) * h, dp = DEEP[k];
    if (dp) {
      const y = this.ground(x, z);
      for (const u of [-1, 1]) for (const v of [-1, 1]) if (Math.abs(this.ground(x + rx * u - (rz / h) * dp * v, z + rz * u + (rx / h) * dp * v) - y) > h * 0.12) return false;
    }
    if (dp) for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 0, 1]) {
      const px = x + rx * u - (rz / h) * dp * v, pz = z + rz * u + (rx / h) * dp * v;
      if (this.taken(px, pz, 0.3) || !this.clearSpot(px, pz)) return false;
    }
    return !this.taken(x + rx, z + rz, 0.4) && !this.taken(x - rx, z - rz, 0.4) && this.clearSpot(x + rx, z + rz) && this.clearSpot(x - rx, z - rz);
  }
  private put(k: Kind, [x, z]: XZ, yaw: number, extra?: Partial<Item>, gap = GAP[k] ?? 3, y?: number) {
    if (this.near(k, x, z, gap) || !this.free(k, x, z, yaw)) return null;
    return this.add(k, x, z, yaw, true, extra, y);
  }
  private add(kind: Kind, x: number, z: number, yaw: number, inferred: boolean, extra?: Partial<Item>, y?: number) {
    const it: Item = { id: `w${this.n++}`, kind, x, y: y ?? this.ground(x, z), z, yaw, inferred, ...extra };
    this.items.push(it); push(this.byChunk, chunkId(x, z), it);
    if (kind !== 'manhole') this.block(x, z, kind === 'fountain' || it.fixed ? (it.size ?? 3) + 0.5 : kind === 'statue' || kind === 'sculpture' || kind === 'dumpster' ? 1.8 : (HALF[kind] ?? 0.6) + 0.4);
    this.space(kind, it);
    return it;
  }
  private space(kind: Kind, it: Item) {
    const f = family(kind);
    let g = this.spaced.get(f);
    if (!g) this.spaced.set(f, (g = new Grid<Item>(48)));
    g.add(it, it.x, it.z);
  }

  private fromData(p: Prop, hasAsset: HasAsset) {
    if (p.landmark) return;
    const k = (p.kind ?? '').toLowerCase(), tags = p.tags ?? {};
    if (p.points && p.points.length > 1) {
      const what = `${k} ${tags.barrier ?? ''}`, ft = tags.fence_type ?? tags.material ?? '';
      for (let i = 1; i < p.points.length; i++) this.fences.add([p.points[i - 1], p.points[i]], p.points[i - 1][0], p.points[i - 1][1], p.points[i][0], p.points[i][1]);
      if (/hedge|(^|[_ ])tree/.test(what)) return;
      const both = `${ft} ${tags.material ?? ''}`;
      const kind: Barrier['kind'] | null = /retaining/.test(what) || (/metal/.test(both) && /concrete/.test(both)) || (ft === 'bars' && (p.height ?? 9) <= 0.6) ? 'curbwall' : /wall/.test(what) ? 'wall' : /guard|jersey/.test(what) ? 'guard' : /fence|railing|barrier|handrail|^chain /.test(what) ? (/chain|wire|mesh/.test(ft) ? 'chain' : /wood|split_rail|picket/.test(ft) ? 'wood' : 'fence') : null;
      if (!kind || this.doubled(p, kind)) return;
      const guess = !p.height || /height/.test(tags.inferred ?? ''), wall = kind === 'wall' || kind === 'curbwall';
      let h = clamp((guess && /rail/.test(both + what) ? 1 : p.height) || parseFloat(tags.height) || (kind === 'wall' ? 1.2 : kind === 'curbwall' ? 0.6 : kind === 'guard' ? 0.8 : /rail/.test(`${what} ${ft}`) ? 1 : k === 'chain' ? 0.8 : 1.5), 0.3, 8);
      const info = { ...tags, barrier: tags.barrier ?? k }, asset = this.rules.pick(p);
      let look = kind;
      if (kind === 'wall' && guess && !asset && !ft && !tags.material && this.covered(p.at[0], p.at[1], false)) {
        const rise = this.rise(p.points);
        if (rise > 0.45) { look = 'curbwall'; h = clamp(rise + 0.5, 0.9, 2.2); } else h = 0.8;
      }

      const bed = wall && isPlanter(p);
      const step = wall && !bed && this.around(p.at[0], p.at[1], 25).urban ? 6 : 20;
      let cur: XZ[] = [p.points[0]], span = 0;
      const flush = () => { if (cur.length > 1) { const b: Barrier = { id: p.id, kind: look, pts: cur, h, tags: info, asset }; this.barriers.push(b); push(this.barByChunk, chunkId(cur[0][0], cur[0][1]), b); } span = 0; };
      for (let i = 1; i < p.points.length; i++) {
        const a = p.points[i - 1], b = p.points[i], l = dist(a, b);
        if (l < 0.05) continue;
        const P = (t: number): XZ => [lerp(a[0], b[0], t / l), lerp(a[1], b[1], t / l)];
        const hits = this.L.g.segs.box(Math.min(a[0], b[0]) - 20, Math.min(a[1], b[1]) - 20, Math.max(a[0], b[0]) + 20, Math.max(a[1], b[1]) + 20).filter((q) => (!q.e.hidden || (wall && q.e.cls === 'walk' && q.e.layer >= 0)) && !q.e.bridge && !this.L.streets[q.e.i].prof);
        const doors = wall && !bed ? this.entries.box(Math.min(a[0], b[0]) - 5, Math.min(a[1], b[1]) - 5, Math.max(a[0], b[0]) + 5, Math.max(a[1], b[1]) + 5) : [];
        const steps = Math.max(1, Math.ceil(l / 1));
        const open = (t: number) => {
          const [x, z] = P(t);
          if (hits.length && this.L.onRoad(x, z, 0.3)) return true;
          if (wall && (this.buried(x, z) || doors.some((e) => beforeDoor(e, x, z)) || (hits.length && this.L.band(x, z)?.key === 'sidewalk'))) return true;
          for (const q of hits) {
            if (q.e.cls === 'drive') continue;
            const h = this.L.g.hit(q, x, z), pass = wall && (q.e.hidden || !!q.e.tags.tunnel || !!q.e.tags.covered || q.e.kind === 'steps');
            const slant = Math.abs(h.dx * (b[0] - a[0]) + h.dz * (b[1] - a[1])) / l < 0.9;
            if (pass ? h.d < Math.max(q.e.hw, 0.9) + 0.2 : wall && !slant ? h.d < Math.min(q.e.hw * 0.6, 0.8) : slant && h.d < q.e.hw + (q.e.cls === 'rail' ? 1 : bed ? 0 : wall ? 0.2 : -0.1)) return true;
          }
          return false;
        };
        let from = 0;
        const run = (to: number) => {
          const m = Math.max(1, Math.ceil((to - from) / step));
          for (let s = 1; s <= m; s++) {
            const q = P(lerp(from, to, s / m));
            cur.push(q); span += (to - from) / m;
            if ((step < 20 && span >= step - 0.5) || chunkId(q[0], q[1]) !== chunkId(cur[0][0], cur[0][1])) { flush(); cur = [q]; }
          }
        };
        if (hits.length || wall) for (let s = 0; s <= steps; s++) {
          const t = (l * s) / steps;
          if (!open(t)) continue;
          if (t - from > 0.5 && (s > 0)) run(Math.max(from, t - 0.5));
          flush(); from = Math.min(l, t + 0.5); cur = [P(from)];
        }
        if (l - from > 0.3) run(l); else { flush(); cur = [b]; }
      }
      flush();
      return;
    }
    if (k === 'signal_pole') return this.mast(this.offRoad(p.at[0], p.at[1]), p);
    const fit = this.rules.pick(p);
    if (/(^|_)(shelter|bus_stop)/.test(k)) { this.block(p.at[0], p.at[1], 4); return; }
    if (/(^|_)(tree|shrub|bush)/.test(k)) { this.block(p.at[0], p.at[1], 1.2); return; }
    if ((SKIP.test(k) && (!fit || CONTROL.test(k))) || /^(stop|give_way)$/.test(tags.highway ?? '')) return;
    if (isFlex(k, tags)) { if (this.offers('delineator')) return void this.add('asset', p.at[0], p.at[1], p.yaw ?? 0, false, { id: p.id, src: p, asset: 'delineator' }); }
    let kind: Kind | undefined = ALIAS[k] ?? (tags.power === 'pole' ? 'utility_pole' : undefined) ?? ALIAS[tags.amenity ?? ''] ?? ALIAS[tags.emergency ?? ''];
    if (kind === 'manhole') {
      if (this.offers(kind) && tags.manhole !== 'steam') this.add(kind, p.at[0], p.at[1], p.yaw ?? 0, false, { id: p.id, src: p });
      return;
    }
    if (kind && OPTIONAL.has(kind) && !this.offers(kind) && !fit) { this.block(p.at[0], p.at[1], 1.2); return; }
    const asset = tags.asset ?? fit ?? (hasAsset(k, !kind) ? k : undefined);
    if (!kind) { if (!asset) return; kind = 'asset'; }
    const boom = fit && asset === fit && (k === 'lift_gate' || tags.barrier === 'lift_gate') ? this.rules.form(fit).boom : undefined;
    if (boom) return this.boom(p, fit!, boom);
    if (kind === 'asset' && /gate|entrance|block|barrier/.test(k)) {
      if (strayGate(this.L.g, this.rules, p, k)) return;
      const n = this.L.g.near(p.at[0], p.at[1], 6, (e) => e.cls !== 'rail')[0];
      this.add(kind, p.at[0], p.at[1], p.yaw ?? (n ? yawTo(n.dx, n.dz) : 0), false, { id: p.id, src: p, asset });
      return;
    }
    let [x, z] = p.at;
    const road = this.L.g.near(x, z, 20, (e) => e.cls === 'drive' && !e.hidden)[0];
    if (kind === 'bollard' && road && road.e.rank > 1 && road.d < road.e.hw) return;
    if (kind !== 'bollard') [x, z] = this.offRoad(x, z, road);
    if (kind !== 'bollard' && this.L.onRoad(x, z)) return;
    if (kind === 'lamp' && tags['tower:type'] === 'lighting') return void this.floodlight(p, x, z, tags.asset && pinOf({ id: p.id, src: p }) ? tags.asset : fit);
    if (kind === 'lamp' && surveyed(tags)) return this.lamp(p, x, z, road, tags.asset ?? fit);
    const near = this.L.g.near(x, z, 30, (e) => e.cls !== 'rail')[0];
    if (!(fit && this.rules.pick(p, true)) && kind === 'bike_rack' && (tags.covered === 'yes' || /shed|building/.test(tags.bicycle_parking ?? ''))) {
      if (this.shelter(p, x, z, p.yaw ?? (near ? yawTo(near.x - x, near.z - z) : 0))) return;
    }
    if (kind === 'lamp' && (!road || road.d > road.e.hw + 6 || (p.height && p.height < 6))) kind = 'post_lamp';
    if ((kind === 'lamp' || kind === 'post_lamp') && !tags.asset) [x, z] = this.besidePath(x, z, kind);
    if (kind === 'statue') {
      const art = tags.artwork_type ?? tags.memorial ?? '';
      if (/mural|painting|mosaic|tree|plaque/.test(art) || /tree$|garden$/i.test(p.name ?? '')) return;
      if (art !== 'statue' && (art || /memorial|sculpture/.test(k))) kind = 'sculpture';
    }
    const wires = fit ? this.rules.form(fit).wires : undefined;
    if (wires) {
      this.pylons.push(this.add(kind, p.at[0], p.at[1], p.yaw ?? 0, false, { id: p.id, src: p, asset, wires }));
      return;
    }
    if (kind === 'fountain') {
      const w = this.L.zones.has(x, z, 'water');
      if (w) { this.add('jet', x, z, 0, false, { id: p.id, src: p, asset: tags.asset ?? this.rules.pick(p, true), size: w.basin ? 1 : 1.6 }, waterY(w, this.L.t, x, z)); return; }
      if (!p.radius && this.fountains.some((f) => f !== p && Math.hypot(f.at[0] - x, f.at[1] - z) < 20)) { this.add('jet', x, z, 0, false, { id: p.id, src: p, asset: tags.asset ?? this.rules.pick(p, true), size: 0.45 }); return; }
    }
    let yaw = p.yaw;
    if (yaw === undefined) {
      const to = kind === 'meter' && road ? road : near;
      yaw = to ? yawTo(to.x - x, to.z - z) : 0;
    }
    const extra: Partial<Item> = { id: p.id, src: p, asset, size: kind === 'bike_rack' ? clamp(Math.round((capacityOf(tags) || 10) / 2), 1, 10) : p.radius ?? p.height, text: p.name ? [p.name] : undefined };
    if (kind === 'bike_rack' && capacityOf(tags) > 40) yaw = this.bank(x, z, yaw, extra);
    else if (kind === 'bike_rack' && isShare(p)) [x, z] = this.besidePath(x, z);
    this.add(kind, x, z, yaw, false, extra);
  }

  private offRoad(x: number, z: number, road: Hit | undefined = this.L.g.near(x, z, 20, (e) => e.cls === 'drive' && !e.hidden)[0]): XZ {
    if (!road || !(road.d < road.e.hw + 0.2 && !road.e.bridge || this.L.onRoad(x, z))) return [x, z];
    const o = (road.off < 0 ? -1 : 1) * (road.e.hw + 0.8);
    return [road.x - road.dz * o, road.z + road.dx * o];
  }
  private besidePath(x: number, z: number, lamp?: 'lamp' | 'post_lamp'): XZ {
    const L = this.L, w = L.g.near(x, z, 4, (e) => e.cls === 'walk' && !e.hidden)[0];
    if (!w || w.d > w.e.hw - (lamp ? 0.4 : 0.2) || Math.abs(Math.abs(w.off) - w.d) > 0.1) return [x, z];
    if (lamp && (w.e.hw > 1.5 || w.e.bridge || w.e.tags.covered === 'yes')) return [x, z];
    const road = lamp === 'lamp' ? L.g.near(x, z, 20, (e) => e.cls === 'drive' && !e.hidden && e.rank >= 3)[0] : undefined;
    const lean = road ? (road.z - w.z) * w.dx - (road.x - w.x) * w.dz : lamp && w.d < 0.15 ? 1 : w.off;
    for (const sg of lean < 0 ? [-1, 1] : [1, -1]) {
      const o = sg * (w.e.hw + (lamp ? 0.35 : 1.2)), q: XZ = [w.x - w.dz * o, w.z + w.dx * o], zn = lamp ? L.zones.at(q[0], q[1]) : undefined;
      if (lamp ? this.clearSpot(q[0], q[1]) && (!zn?.hard || zn.patch) : !this.inBuilding(q[0], q[1], 0.8) && !L.onRoad(q[0], q[1], 1)) return q;
    }
    return [x, z];
  }

  private bank(x: number, z: number, yaw: number, extra: Partial<Item>) {
    const clear = (px: number, pz: number) => !this.inBuilding(px, pz, 0.3) && !this.L.onRoad(px, pz, 0.5) && !this.entries.some(px, pz, 5, (e) => beforeDoor(e, px, pz, 4))
      && !this.L.cover.at(px, pz).some(({ st, k }) => st.e.cls === 'walk' && this.L.g.hit({ e: st.e, k }, px, pz).d < Math.max(0.7, st.e.hw - 0.3));
    if (!clear(x, z)) return yaw;
    let best = 0, pick = yaw, span: [number, number] = [0, 0];
    for (const turn of [0, Math.PI / 2]) {
      const y = yaw + turn, reachOf = (sg: number) => { let u = 0; while (u < 14 && clear(x + Math.cos(y) * (u + 1) * sg, z - Math.sin(y) * (u + 1) * sg)) u++; return u; };
      const a = reachOf(-1), b = reachOf(1);
      if (a + b > best + 3) { best = a + b; pick = y; span = [Math.min(a, 12), Math.min(b, 12)]; }
    }
    extra.room = span;
    return pick;
  }

  private lamp(p: Prop, x: number, z: number, road: Hit | undefined, fit?: string) {
    const t = p.tags!, L = this.L, street = road && road.e.rank < 3 ? L.g.near(x, z, 20, (e) => e.cls === 'drive' && !e.hidden && e.rank >= 3)[0] : road;
    const by = street && street.d - street.e.hw < 12 ? street : road;
    const form = lampForm(p, by ? by.d - by.e.hw : 99, t.lamp_use === 'recreation' && !t.fixtures ? this.field(x, z).d : 99);
    if (form === 'floodlight') return this.floodlight(p, x, z, fit);
    if (this.stood.some(x, z, 1, (o) => Math.hypot(o[0] - x, o[1] - z) < 1)) return;
    if (this.authored.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2]) || this.art.some((o) => Math.abs(o[0] - x) < 2 && Math.hypot(o[0] - x, o[1] - z) < 2)) return;
    this.stood.add([x, z], x, z);
    if (!poleType(p) && form !== 'lot_lamp') [x, z] = this.besidePath(x, z, form === 'lamp' ? 'lamp' : 'post_lamp');
    const to = form === 'lamp' ? by : L.g.near(x, z, 30, (e) => e.cls !== 'rail')[0];
    const gap = to ? Math.hypot(to.x - x, to.z - z) : 0;
    const yaw = gap > 0.1 ? yawTo(to!.x - x, to!.z - z) : p.yaw ?? 0;
    const extra: Partial<Item> = { id: p.id, src: p, asset: fit, size: p.height, low: (form === 'low' && !fit) || undefined };
    const kind: Kind = form === 'low' ? 'post_lamp' : form;
    const stand = () => void this.add(kind, x, z, yaw, false, extra);
    if (poleType(p)) {
      const m = this.mast([x, z], p);
      const whole = m && this.rules.pick(signalSrc(m)), f = this.rules.form(whole);
      if (m && whole && f.lit && f.role === ROLE_OF[m.type]) { m.whole = whole; this.held.set(m, stand); return; }
      if (m && m.type === 'mast_arm') { this.held.set(m, stand); return; }
      if (m && form !== 'lamp') { m.lamp = false; m.x += 0.7; }
    }
    stand();
  }

  private offers(k: string) { return this.hasAsset(k, true); }

  private field(x: number, z: number) {
    let best: Zone | undefined, d = 90;
    for (const q of this.L.zones.grid.near(x, z, 90)) {
      if ((q.a.kind !== 'pitch' && q.a.kind !== 'track') || q.size < 200) continue;
      const g = Math.hypot(Math.max(q.b.minX - x, 0, x - q.b.maxX), Math.max(q.b.minZ - z, 0, z - q.b.maxZ));
      if (g < d || (g === d && q.size > (best?.size ?? 0))) { d = g; best = q; }
    }
    return { z: best, d };
  }
  private floodlight(p: Prop, x: number, z: number, asset?: string) {
    const f = this.field(x, z).z, o = f && zoneBox(f);
    this.add('floodlight', x, z, o ? yawTo(o.cx - x, o.cz - z) : p.yaw ?? 0, false, { id: p.id, src: p, asset });
  }
  private sites(list: Site[], props: Prop[]) {
    const swapped = new Set<string>();
    if (!list.length) return swapped;
    const byId = new Map(props.map((p) => [p.id, p]));
    list.forEach((s, i) => {
      const p = s.prop_id ? byId.get(s.prop_id) : undefined;
      if (p?.landmark) return;
      if (s.gone) { if (p) swapped.add(p.id); return; }
      const at = s.at ?? p?.at;
      if (!at) return;
      if (p) swapped.add(p.id);
      let yaw = s.yaw ?? p?.yaw;
      if (yaw === undefined) { const n = this.L.g.near(at[0], at[1], 30, (e) => e.cls !== 'rail')[0]; yaw = n ? yawTo(n.x - at[0], n.z - at[1]) : 0; }
      const it = this.add('asset', at[0], at[1], yaw, false, { id: p?.id ?? `${s.asset}#${i}`, asset: s.asset, src: p, fixed: true, size: s.r }, this.ground(at[0], at[1]) + (s.y ?? 0));
      if (s.provides) this.space(s.provides, it);
      if (s.keep) this.authored.push([at[0], at[1], s.keep]);
    });
    return swapped;
  }

  private shelter(p: Prop, x: number, z: number, yaw: number) {
    if (!this.offers('bike_shelter') || this.near('bike_shelter', x, z, 10)) return false;
    for (const turn of [0, Math.PI / 2]) for (const [a, b] of [[0, 0], [0, 2.5], [0, -2.5], [3, 0], [-3, 0], [0, 5], [0, -5]]) {
      const y = yaw + turn, px = x + Math.cos(y) * a + Math.sin(y) * b, pz = z - Math.sin(y) * a + Math.cos(y) * b;
      if (this.free('bike_shelter', px, pz, y)) { this.add('bike_shelter', px, pz, y, false, { id: p.id, src: p }); return true; }
    }
    return false;
  }

  private placed() {
    for (const k of this.ctx.spots ?? []) {
      const m = /^spot:(.+):(-?[\d.]+):(-?[\d.]+):(-?[\d.e]+)$/.exec(k);
      if (!m) continue;
      const [x, z, yaw] = m.slice(2).map(Number);
      if (!this.L.g.near(x, z, 30, (e) => e.cls === 'walk').length) continue;
      find: for (let r = 0; r < 14; r++) for (let i = 0; i < (r ? 16 : 1); i++) {
        const at: XZ = [x + Math.cos(i * 0.3927) * r, z + Math.sin(i * 0.3927) * r];
        if (this.put('guide_sign', at, yaw, { asset: m[1] })) break find;
      }
    }
  }

  private stops(stops: TransitStop[]) {
    if (!this.offers('transit_kiosk')) return;
    const byId = new Map(stops.map((s) => [s.id, s]));
    let n = 0;
    for (const id of this.ctx.hubs ?? []) {
      const s = byId.get(id);
      if (!s?.at || !s.shelter || n >= 8 || this.near('transit_kiosk', s.at[0], s.at[1], 150) || !this.onCampus(s.at[0], s.at[1])) continue;
      const h = this.L.g.near(s.at[0], s.at[1], 25, (e) => e.cls === 'drive' && !e.hidden)[0];
      if (!h) continue;
      const side = h.off < 0 ? -1 : 1, o = Math.max(h.d, h.e.hw + 3);
      for (const t of [12, -12, 15, -15]) {
        const at: XZ = [h.x + h.dx * t - h.dz * o * side, h.z + h.dz * t + h.dx * o * side];
        if (this.put('transit_kiosk', at, yawTo(-h.dx * t, -h.dz * t), undefined, 150)) { n++; break; }
      }
    }
  }

  private lounge(z: Zone, homes: XZ[]) {
    const lawn = z.a.kind !== 'plaza', k: Kind = lawn ? 'lawn_chair' : 'cafe_table';
    if (!this.offers(k)) return;
    const o = zoneBox(z), around = (p: XZ, r: number) => p[0] > z.b.minX - r && p[0] < z.b.maxX + r && p[1] > z.b.minZ - r && p[1] < z.b.maxZ + r;
    if (o.hw < (lawn ? 8 : 5) || !this.around(o.cx, o.cz, 60).campus) return;
    if (lawn && !homes.some((p) => around(p, 35)) && !(this.ctx.quads ?? []).some((p) => around(p, 20))) return;
    const R = this.rand(`l${z.a.id}`);
    if (R() > (lawn ? 0.4 : 0.5)) return;
    for (let tries = 0; tries < 10; tries++) {
      const [x, zz] = obbPt(o, (R() - 0.5) * o.hl * 1.3, (R() - 0.5) * o.hw * 1.3);
      if (!inPoly(z.poly, x, zz) || this.near(k, x, zz, 70)) continue;
      const n = (lawn ? 3 : 2) + Math.floor(R() * 2), a0 = R() * 6.28;
      const spots: [XZ, number][] = [];
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * 3.6, a = a0 + i * 1.1, dx = Math.cos(a) * 2.1, dz = Math.sin(a) * 2.1;
        if (lawn) spots.push([[x + dx, zz + dz], yawTo(-dx, -dz)]); else spots.push([[x + o.ux * u, zz + o.uz * u], Math.atan2(-o.uz, o.ux)]);
      }
      if (!spots.every(([p, y]) => inPoly(z.poly, p[0], p[1]) && this.free(k, p[0], p[1], y))) continue;
      for (const [p, y] of spots) this.add(k, p[0], p[1], y, true);
      return;
    }
  }

  private beside(a: Arm, d: number, right: boolean, extra = 0.7): XZ {
    const [q, l] = follow(a, d);
    return armPt(q, Math.min(l, q.st.e.line.len - 0.5), (right ? 1 : -1) * (q.st.e.hw + extra));
  }
  private yOn(st: Street, s: number, x: number, z: number) { return st.prof ? this.L.deck(st, s) + 0.06 : this.ground(x, z); }

  private junction(j: Junction) {
    const major = j.arms.filter((a) => a.st.e.rank >= 3);
    for (const a of j.arms) {
      const en = a.st.end[a.end], e = a.st.e;
      if (en.ctl === 'stop' || en.ctl === 'yield') {
        const [x, z] = this.beside(a, Math.max(en.stop, en.trim + 0.5), false, 0.6);
        if (!this.L.onRoad(x, z) && !this.L.inLane(x, z) && !this.inBuilding(x, z)) this.add(en.ctl === 'stop' ? 'stop_sign' : 'yield_sign', x, z, yawTo(a.dx, a.dz), !en.mapped, {}, this.yOn(a.st, armS(a, en.stop), x, z));
      }
      if (en.ctl === 'signal' && j.sig) this.signalPole(j, a);
      else if (j.sig && this.masts.has(j.sig) && j.sig.phase.has(e)) this.crossings(j, a);
      if (e.oneway && a.end === 0 && e.rank >= 3 && major.length >= 3 && reach(a) > 40) {
        const [x, z] = this.beside(a, en.trim + 1, true, 0.7);
        this.put('oneway_sign', [x, z], yawTo(-a.dz, a.dx));
      }
      if (e.oneway && a.end === 1 && e.rank >= 3 && this.offers('no_entry_sign') && reach(a) > 60 && j.arms.some((o) => o !== a && o.st.e.rank >= 3 && !o.st.e.oneway) && !j.arms.some((o) => o !== a && o.st.e.oneway && o.st.e.road.name && o.st.e.road.name === e.road.name)) {
        this.put('no_entry_sign', this.beside(a, en.trim + 1.5, false, 0.7), yawTo(-a.dx, -a.dz), undefined, 30);
      }
    }
    if (j.sig && this.offers('signal_cabinet') && major.length) {
      const k0 = hashStr(j.n.id) % major.length;
      cab: for (let i = 0; i < major.length; i++) for (const side of [true, false]) for (const d of [9, 13]) {
        const a = major[(i + k0) % major.length], w = Math.max(3.5, sideW(a.st.side[(a.end === 0) === side ? 1 : 0]) + 1.5);
        const [x, z] = this.beside(a, a.st.end[a.end].trim + d, side, w), sg = side ? 1 : -1;
        if (this.put('cabinet', [x, z], yawTo(a.dz * sg, -a.dx * sg), undefined, 60)) break cab;
      }
    }
    const named = major.filter((a) => a.st.e.road.name);
    if (named.length >= 2 && !j.sig) {
      const a = named[0], b = named.find((q) => q.st.e.road.name !== a.st.e.road.name && Math.abs(q.dx * a.dx + q.dz * a.dz) < 0.7);
      if (b) {
        const c = j.corners.find((q) => (q.a === a || q.a === b) && (q.b.st.e.road.name !== q.a.st.e.road.name)) ?? j.corners[0];
        const [x, z] = this.beside(c.a, c.a.st.end[c.a.end].trim + 0.5, true, 0.9);
        if (!this.L.onRoad(x, z) && !this.L.inLane(x, z) && !this.inBuilding(x, z) && !this.near('street_sign', x, z, 30))
          this.add('street_sign', x, z, yawTo(-a.dz, a.dx), true, { text: [a.st.e.road.name!, b.st.e.road.name!], yaw2: yawTo(-b.dz, b.dx) });
      }
    }
  }

  private mast([x, z]: XZ, p: Prop) {
    if (this.L.onRoad(x, z) || this.inBuilding(x, z)) return undefined;
    const m = mastOf(p, x, z), c = m.type === 'flasher' ? undefined : ownerOf(this.L.sig.list, x, z);
    if (m.type === 'flasher') { this.loose.push(m); return m; }
    if (!c) return undefined;
    push(this.masts, c, m);
    return m;
  }
  private assignMasts() {
    if (!this.masts.size) return;
    const offers: { a: Arm; m: Mast; side: number; arm: boolean; cost: number }[] = [];
    for (const j of this.L.junctions) {
      const list = j.sig && this.masts.get(j.sig);
      if (!list) continue;
      for (const a of j.arms) {
        if (a.st.end[a.end].ctl !== 'signal') continue;
        const tx = -a.dx, tz = -a.dz, opp = j.arms.find((o) => o.dx * tx + o.dz * tz > 0.8), hw = Math.max(opp?.st.e.hw ?? 0, a.st.e.hw);
        let far = 0;
        for (const c of j.sig!.nodes) far = Math.max(far, (c.x - j.n.x) * tx + (c.z - j.n.z) * tz);
        far += opp ? Math.min(opp.st.end[opp.end].trim, 25) : 10;
        for (const m of list) {
          const arm = m.type === 'mast_arm';
          if (!arm && m.type !== 'post') continue;
          const dx = m.x - j.n.x, dz = m.z - j.n.z, along = dx * tx + dz * tz, side = dz * tx - dx * tz, out = Math.abs(side) - hw, past = along - far;
          if (past > 14 || out > 9 || along < (opp ? 0 : -4)) continue;
          if (arm ? side < 1.5 : out < -3) continue;
          offers.push({ a, m, side, arm, cost: (arm ? 0 : 20) + Math.abs(out - 1.5) * 1.5 + (side < 0 ? 4 : 0) + (past < 0 ? -past * 0.6 : past * 0.8) + (arm || m.lamp ? 0 : 1.5) });
        }
      }
    }
    offers.sort((p, q) => p.cost - q.cost);
    for (const o of offers) if (!o.m.used && !this.fitted.has(o.a)) { o.m.used++; this.fitted.set(o.a, [o]); }
    for (const o of offers) {
      const have = this.fitted.get(o.a);
      if (!have || o.arm || o.m.used || have.length > 1 || have[0].arm || have[0].side * o.side > 0) continue;
      o.m.used++; have.push(o);
    }
  }
  private wholeOf(m: Mast, role: Role, reach = 0) {
    if (m.lamp && !m.whole) return undefined;
    const id = m.whole ?? this.rules.pick(signalSrc(m)), f = this.rules.form(id);
    return f.role === role && (role !== 'arm' || f.arm! >= reach - 3) ? id : undefined;
  }
  private spareMasts() {
    const ways = new Map<Controller, { a: Arm; j: Junction }[]>();
    for (const j of this.L.junctions) if (j.sig && this.masts.has(j.sig)) for (const a of j.arms) if (j.sig.phase.has(a.st.e) && a.st.e.rank >= 3) push(ways, j.sig, { a, j });
    for (const [c, list] of this.masts) for (const m of list) {
      if (m.used || m.type === 'mast_arm') continue;
      let best: { a: Arm; d: number; sg: number } | undefined;
      for (const { a, j } of ways.get(c) ?? []) {
        const dx = m.x - j.n.x, dz = m.z - j.n.z, along = dx * a.dx + dz * a.dz, off = dz * a.dx - dx * a.dz, out = Math.abs(off) - a.st.e.hw;
        if (along < 0 || out < -0.5 || out > 7 || along > a.st.end[a.end].trim + 15) continue;
        if (!best || out < best.d) best = { a, d: out, sg: off > 0 ? 1 : -1 };
      }
      if (!best) continue;
      this.ped(m.x, m.z, yawTo(best.a.dz * best.sg, -best.a.dx * best.sg), m, c, c.phase.get(best.a.st.e)!);
    }
  }
  private ped(x: number, z: number, yaw: number, m: Mast | undefined, c: Controller, phase: number) {
    let button = m?.type === 'push_button', model = m && !m.used ? this.wholeOf(m, button ? 'button' : 'walk') : undefined;
    if (m?.whole && !model && button && !m.used) { model = this.wholeOf(m, 'walk'); if (model) button = false; }
    if (m && model && m.whole) {
      const h = this.L.g.near(m.x, m.z, 25, (e) => e.cls === 'drive' && !e.hidden)[0];
      if (h) yaw = yawTo(h.z - m.z, m.x - h.x);
    }
    const mount = m && (m.used || (m.lamp && !model)) ? Math.max(0.1, ...this.poles.filter((q) => q.x === m.x && q.z === m.z).map(() => 0.2)) : undefined;
    const more = m && { ...hardware(m, mount), button: button || undefined, model, lamp: model && m.whole ? m.src : undefined };
    if (m) { m.used++; x = m.x; z = m.z; }
    const ph: PedHead = { x, y: this.ground(x, z), z, yaw, c, phase, more };
    this.peds.push(ph); push(this.pedByChunk, chunkId(x, z), ph); this.block(x, z, 0.8);
  }
  private flashers() {
    for (const m of this.loose) {
      const h = this.L.g.near(m.x, m.z, 20, (e) => e.cls === 'drive' && e.rank >= 3 && !e.hidden).sort((p, q) => p.d - p.e.hw - (q.d - q.e.hw))[0];
      if (!h || m.lamp) continue;
      const st = this.L.streets[h.e.i], c = st.cross.filter((q) => Math.abs(q.s - h.s) < 12).sort((p, q) => Math.abs(p.s - h.s) - Math.abs(q.s - h.s))[0];
      const [x, z, dx, dz] = st.e.line.at(c?.s ?? h.s);
      const b: Beacon = (c && this.beacons.get(c)) || [...this.flashed].find((q) => Math.hypot(q.x - x, q.z - z) < 6) || { x, z, dx, dz, w: c?.w ?? 3, hw: st.e.hw, until: -1 };
      this.flashed.add(b);
      if (c) this.beacons.set(c, b);
      const d = st.e.oneway || h.off > 0 ? 1 : -1;
      this.add('ped_sign', m.x, m.z, yawTo(-h.dx * d, -h.dz * d), false, { id: m.src.id, src: m.src, beacon: b, asset: this.rules.pick(m.src) });
    }
  }

  private signalPole(j: Junction, a: Arm) {
    const c = j.sig!, phase = c.phase.get(a.st.e)!, e = a.st.e, en = a.st.end[a.end];
    const tx = -a.dx, tz = -a.dz, rx = -tz, rz = tx;
    let far = 0;
    for (const [x, z] of j.ring) far = Math.max(far, (x - j.n.x) * tx + (z - j.n.z) * tz);
    const opp = j.arms.find((o) => o.dx * tx + o.dz * tz > 0.8);
    const lanes = a.end === 1 ? a.st.nF : a.st.nB, lw = a.st.laneW;
    const m = (a.end === 1 ? a.st.mid : -a.st.mid) + a.st.center;
    const start = e.oneway ? m - (lanes * lw) / 2 : m;
    const laneC = Array.from({ length: Math.min(lanes, 4) }, (_, i) => start + (i + 0.5) * lw);
    let px: number, pz: number, base: number;
    const side = (opp ? Math.max(opp.st.e.hw, e.hw) : e.hw) + 1.3;
    const along = opp ? Math.min(opp.st.end[opp.end].trim, 25) : far + 1.3;
    px = j.n.x + tx * along + rx * side; pz = j.n.z + tz * along + rz * side;
    base = side;
    if (this.L.onRoad(px, pz, 0.3) || this.inBuilding(px, pz)) for (const [d, w] of [[0.3, 1.2], [3, 1.2], [6, 1.2], [0.3, 3]]) {
      [px, pz] = this.beside(a, en.trim + d, false, w); base = e.hw + w;
      if (!this.L.onRoad(px, pz, 0.3) && !this.inBuilding(px, pz)) break;
    }
    const stand = (x: number, z: number, at: number, more?: SignalPole['more'], m?: Mast) => {
      const heads = more?.post ? [0] : laneC.map((l) => clamp(at - l, 1.5, 16));
      const pole: SignalPole = { x, y: j.y !== undefined ? j.y : this.ground(x, z), z, yaw: yawTo(a.dx, a.dz), arm: more?.post ? 0 : Math.max(...heads) + 0.6, heads, c, phase, more };
      if (more && m) more.model = this.wholeOf(m, more.post ? 'post' : 'arm', pole.arm);
      pole.name = j.arms.find((o) => o.st.e.road.name && o.st.e.road.name !== e.road.name)?.st.e.road.name;
      this.poles.push(pole); push(this.poleByChunk, chunkId(x, z), pole); this.block(x, z, 1.2);
    };
    const own = this.fitted.get(a);
    if (own) for (const { m, side: at, arm } of own) stand(m.x, m.z, at, arm ? { ...hardware(m), lamp: m.lamp ? m.src : undefined } : { ...hardware(m, m.lamp && !m.whole ? 0.12 : undefined), post: true, lamp: m.whole ? m.src : undefined }, m);
    else stand(px, pz, base);
    this.crossings(j, a);
  }
  private crossings(j: Junction, a: Arm) {
    const c = j.sig!, phase = c.phase.get(a.st.e)!, e = a.st.e, en = a.st.end[a.end], list = this.masts.get(c);
    for (const cr of a.st.cross) {
      const d = a.end ? e.line.len - cr.s : cr.s;
      if (d > en.trim + 14) continue;
      for (const r of [true, false]) {
        const [x, z] = this.beside(a, d + cr.w / 2 + 0.4, r, 0.9), sg = r ? -1 : 1;
        const yaw = yawTo(-a.dz * sg, a.dx * sg);
        if (list) {
          const off = (m: Mast) => (-(m.x - j.n.x) * a.dz + (m.z - j.n.z) * a.dx) * -sg;
          const cost = (m: Mast) => Math.hypot(m.x - x, m.z - z) + (m.type === 'pedestrian' || (m.whole && !m.used) ? -3 : m.type === 'push_button' || m.used ? 3 : 0);
          const m = list.filter((q) => Math.hypot(q.x - x, q.z - z) < 10 && off(q) > 0 && (q.used || !q.whole || this.rules.form(q.whole).role === 'walk') && !(q.used && this.peds.some((h) => h.x === q.x && h.z === q.z && Math.cos(h.yaw - yaw) > 0.8))).sort((p, q) => cost(p) - cost(q))[0];
          if (m) { this.ped(x, z, yaw, m, c, phase); continue; }
          if (en.ctl !== 'signal') continue;
        }
        if (!this.L.onRoad(x, z)) this.ped(x, z, yaw, undefined, c, phase);
      }
    }
  }

  private span(a: Item, b: Item, wired?: Set<Item>) {
    if (wired) for (const p of [a, b]) { if (!wired.has(p)) p.yaw = yawTo(b.x - a.x, b.z - a.z); wired.add(p); }
    push(this.spans, chunkId(a.x, a.z), { a, b });
  }
   
  private wireMains(lines: Prop[]) {
    const faced = new Set<Item>(), done = new Set<string>();
    for (const l of lines) {
      const pts = l.points!;
      let prev: Item | undefined, run = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i];
        if (i) run += dist(pts[i - 1], pts[i]);
        const p = this.pylons.find((q) => Math.hypot(q.x - x, q.z - z) < 6);
        if (!p) continue;
        if (!faced.has(p) && pts.length > 1) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
          p.yaw = yawTo(b[0] - a[0], b[1] - a[1]); faced.add(p);
        }
        const key = prev && [prev.id, p.id].sort().join();
        if (prev && key && prev !== p && run <= MAIN_SPAN && !done.has(key)) { done.add(key); push(this.spans, chunkId(prev.x, prev.z), { a: prev, b: p }); }
        prev = p; run = 0;
      }
    }
  }

  private boom(p: Prop, asset: string, side: number) {
    const [x, z] = p.at, h = this.L.g.near(x, z, 8, (e) => e.cls !== 'rail' && !e.hidden)[0];
    const extra = { id: p.id, src: p, asset };
    if (!h || h.d > h.e.hw + 0.5) { this.add('asset', x, z, p.yaw ?? (h ? yawTo(h.z - z, x - h.x) + (side < 0 ? Math.PI : 0) : 0), false, extra); return; }
    for (const o of h.off > 0.5 ? [1, -1] : [-1, 1]) {
      const r = h.e.hw + 0.45, nx = -h.dz * o, nz = h.dx * o, cx = h.x + nx * r, cz = h.z + nz * r;
      if (this.inBuilding(cx, cz, 0.3) || this.L.onRoad(cx, cz, 0.2)) continue;
      this.add('asset', cx, cz, yawTo(-nz * side, nx * side), false, extra);
      return;
    }
  }

  private wireMapped(lines: Prop[]) {
    const poles = this.items.filter((i) => i.kind === 'utility_pole'), wired = new Set<Item>(), lined = new Set<Item>(), all = this.spaced.get('utility_pole');
    for (const l of lines) {
      let prev: Item | undefined;
      for (const [x, z] of l.points!) {
        const p = poles.find((q) => Math.hypot(q.x - x, q.z - z) < 3) ?? (this.inBuilding(x, z) || this.L.onRoad(x, z) ? undefined : this.add('utility_pole', x, z, 0, false));
        if (p && prev && prev !== p && Math.hypot(prev.x - x, prev.z - z) < 120) this.span(prev, p, wired);
        if (p) lined.add(p);
        prev = p;
      }
    }
    const done = new Set<string>(), closest = (p: Item) => all!.near(p.x, p.z, 70).filter((q) => q !== p && !lined.has(q)).map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).filter((o) => o.d > 8 && o.d < 70).sort((u, v) => u.d - v.d).slice(0, 2);
    for (const p of poles) if (!lined.has(p)) for (const { q } of closest(p)) {
      const key = [p.id, q.id].sort().join();
      if (!done.has(key) && closest(q).some((o) => o.q === p)) { done.add(key); this.span(p, q, wired); }
    }
  }

  private walkAt(f: Frame, side: number): [number, number] | null {
    const sd = f.st.side[f.si(side)];
    if (sd.walk) return [sideW(sd) - sd.walk, sideW(sd)];
    const [x, z] = f.pt(side, 5);
    for (const h of this.L.g.near(x, z, 6, (e) => e.cls === 'walk' && !e.hidden && wayOf(e.tags) !== 'crossing')) {
      if (Math.abs(h.dx * f.dx + h.dz * f.dz) < 0.85) continue;
      const o = ((h.z - f.z) * f.dx - (h.x - f.x) * f.dz) * side - f.st.e.hw;
      if (o > -0.5) return [Math.max(0.3, o - h.e.hw), Math.max(0.3, o + h.e.hw)];
    }
    return null;
  }
  private spots(f: Frame, side: number, near = 0.9): number[] {
    const w = this.walkAt(f, side);
    if (!w) return [near, 1.6];
    return w[0] >= 1.5 ? [Math.min(near + 0.1, w[0] / 2 + 0.2), w[1] + 0.7] : [w[1] + 0.7, w[1] + 1.5];
  }
  private post(k: Kind, r: Run, t: number, side: number, gap = GAP[k] ?? 3, face: 'in' | 'fwd' | 'back' = 'in', extra?: Partial<Item>, offs?: number[]) {
    const [t0, t1] = r.range(3), c = r.at(t);
    if (this.near(k, c.x, c.z, gap - c.st.e.hw - 2)) return null;
    for (const shift of LAMPISH.has(k) ? [0, 3, -3, 7, -7, 11, -11] : [0, 3, -3, 7, -7]) {
      const u = t + shift;
      if (u < t0 || u > t1) continue;
      const f = r.at(u);
      if (f.st.prof) return null;
      const yaw = face === 'in' ? yawTo(f.dz * side, -f.dx * side) : face === 'back' ? yawTo(-f.dx, -f.dz) : yawTo(f.dx, f.dz);
      for (const o of offs ?? this.spots(f, side)) {
        const it = this.put(k, f.pt(side, o), yaw, extra, gap);
        if (it) return it;
      }
    }
    return null;
  }

  private cornerHydrant(j: Junction) {
    const arms = j.arms.filter((a) => a.st.e.rank >= 3 && !a.st.prof);
    if (arms.length < 3 || this.near('hydrant', j.n.x, j.n.z, 90)) return;
    const k0 = hashStr(j.n.id) % arms.length;
    for (let i = 0; i < arms.length; i++) {
      const a = arms[(i + k0) % arms.length], r = new Run();
      for (let q: Arm | undefined = a; q && r.len < 40; q = q.st.end[1 - q.end].next) r.push(q.st, !!q.end);
      if (r.len < 30) continue;
      const base = Math.max(a.st.end[a.end].trim, a.st.end[a.end].stop) + 6;
      for (const side of [1, -1]) for (const d of [0, 4, 9]) {
        const f = r.at(base + d), [near] = this.spots(f, side);
        if (this.put('hydrant', f.pt(side, near), yawTo(f.dz * side, -f.dx * side))) return;
      }
    }
  }

  private utility(r: Run, inAlley: boolean) {
    if (r.legs.some((l) => l.st.prof)) return;
    const [t0, t1] = r.range(inAlley ? 14 : 12), len = t1 - t0;
    if (len < 35) return;
    const m = r.at(r.len / 2), R = this.rand(`p${r.st.e.road.id}`);
    const c = this.around(m.x, m.z, 50);
    if (c.campus > 1 || (c.campus && c.homes < 4) || (!inAlley && c.homes < 3)) return;
    if (this.near('utility_pole', m.x, m.z, inAlley ? 120 : 140, true)) return;
    let side = hashStr(r.st.e.road.name ?? r.st.e.road.id) % 2 ? 1 : -1;
    if ((Math.abs(m.dx) > 0.7 ? m.dx : m.dz) < 0) side = -side;
    let off = 1.2;
    if (!inAlley) {
      for (const q of [0.25, 0.5, 0.75]) {
        const f = r.at(r.len * q);
        if (this.near('utility_pole', f.x, f.z, 65) && this.L.g.near(f.x, f.z, 75, (e) => e.tags.service === 'alley').some((h) => Math.abs(h.dx * f.dx + h.dz * f.dz) > 0.9)) return;
      }
      const ws = [0.2, 0.5, 0.8].map((q) => this.walkAt(r.at(lerp(t0, t1, q)), side) ?? [3, 1]);
      const front = Math.min(...ws.map((w) => w[0]));
      off = front >= 2 ? 1.1 : Math.min(9, Math.max(...ws.map((w) => w[1])) + 1);
    }
    const n = Math.max(1, Math.round(len / 42)), row: { at: XZ; yaw: number }[] = [];
    for (let i = 0; i <= n; i++) outer: for (const shift of [0, 3, -3, 7, -7, 12, -12]) {
      const t = lerp(t0, t1, i / n) + shift;
      if (t < t0 - 4 || t > t1 + 4) continue;
      const f = r.at(t), yaw = yawTo(f.dx, f.dz);
      for (const o of inAlley ? [0.8, 1.3] : [off, off + 0.8, off + 1.6]) {
        const at = f.pt(side, o), p = row[row.length - 1];
        if ((p && dist(p.at, at) < 20) || this.near('utility_pole', at[0], at[1], 18) || !this.free('utility_pole', at[0], at[1], yaw)) continue;
        row.push({ at, yaw }); break outer;
      }
    }
    let prev: Item | null = null;
    const stand = (q: (typeof row)[number]) => this.add('utility_pole', q.at[0], q.at[1], q.yaw, true, { size: R() < 0.2 ? 1 : 0 });
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1].at, b = row[i].at;
      if (dist(a, b) > 110 || [0.25, 0.5, 0.75].some((u) => this.inBuilding(lerp(a[0], b[0], u), lerp(a[1], b[1], u)))) { prev = null; continue; }
      prev ??= stand(row[i - 1]);
      const next = stand(row[i]);
      this.span(prev, next); prev = next;
    }
  }

  private alongStreet(r: Run) {
    const e0 = r.st.e, [t0, t1] = r.range(5), len = t1 - t0, R = this.rand(e0.road.id);
    if (len < 4) return;
    const gap = e0.rank >= 5 ? 38 : e0.rank >= 4 ? 42 : 55, both = e0.rank >= 4 && !e0.oneway, n = Math.max(1, Math.round(len / gap));
    let side = toward(R);
    for (let i = 0; i < n; i++) {
      const t = t0 + ((i + 0.5) * len) / n, f = r.at(t);
      if (both) side = -side;
      if (f.st.e.oneway) side = f.si(1) ? 1 : -1;
      if (f.st.e.tags.lit === 'no' || this.covered(f.x, f.z, true) || this.near('lamp', f.x, f.z, gap * 0.6) || this.near('lamp', f.x, f.z, gap, true)) continue;
      const sp = gap * 0.5;
      if (!this.post('lamp', r, t, side, sp) && !f.st.e.oneway) this.post('lamp', r, t, -side, sp);
    }
    for (let t = t0 + 110; t < t1 - 60; t += 140) this.post('hydrant', r, t, toward(R), 90);
    const mph = Math.round((e0.speed * 2.237) / 5) * 5;
    if (r.len > 140 && e0.rank >= 4 && R() < 0.6) this.post('speed_sign', r, t0 + 20, 1, 150, 'back', { text: [String(clamp(mph, 15, 65))] });
    if (r.len > 120) for (const s of [1, -1]) {
      if (s < 0 && e0.oneway) continue;
      const face = s > 0 ? 'back' : 'fwd', t = s > 0 ? t0 + 8 : t1 - 8, f = r.at(t);
      if (f.st.bikes[f.si(s)] && this.offers('bike_sign')) this.post('bike_sign', r, t, s, 150, face);
      const g = r.at(r.len * 0.4), i = g.si(s);
      const tag = g.st.e.tags[i ? 'parking:right' : 'parking:left'];
      if (e0.rank >= 4 && /^no/.test(tag ?? '') && this.offers('no_parking_sign') && !g.st.e.oneway && this.around(g.x, g.z, 30).urban) this.post('no_parking_sign', r, r.len * 0.4, s, 100);
    }
    for (const l of r.legs) for (const c of l.st.cross) {
      const t = l.s0 + (l.rev ? l.st.e.line.len - c.s : c.s), beacon = this.beacons.get(c);
      if (beacon) {
        if (this.flashed.has(beacon)) continue;
        for (const s of l.st.e.oneway ? [l.rev ? -1 : 1] : [1, -1]) spot: for (const back of [false, true]) for (const gap of [1, 2, 3, 4]) {
          const f = r.at(clamp(t - s * (c.w / 2 + gap), 0, r.len));
          for (const o of back ? this.spots(f, s) : [1, 1.3]) {
            const [x, z] = f.pt(s, o);
            if (this.taken(x, z, 1) || !this.clearSpot(x, z)) continue;
            this.add('ped_sign', x, z, yawTo(-f.dx * s, -f.dz * s), false, { beacon });
            break spot;
          }
        }
        continue;
      }
      if (c.style === 'none' || t < 30 || t > r.len - 30) continue;
      this.post('ped_sign', r, t - 3, 1, 4, 'back');
      if (!l.st.e.oneway) this.post('ped_sign', r, t + 3, -1, 4, 'fwd');
    }
    for (const s of [-1, 1]) for (let t = t0 + 10 + R() * 40; t < t1; t += (e0.rank >= 4 ? 45 : 90) + R() * 50) {
      const f = r.at(t), [bx, bz] = f.pt(s, 14), c = this.around(bx, bz, 10);
      if (!c.urban) continue;
      const w = this.walkAt(f, s);
      if (!w) continue;
      const v = R(), k: Kind = v < 0.5 ? 'bench' : v < 0.85 ? 'bin' : 'bike_rack';
      this.post(k, r, t, s, k === 'bike_rack' ? 120 : 40, 'in', k === 'bike_rack' ? { size: 5 } : undefined, [w[1] + 0.8, w[1] + 1.4]);
    }
  }

  private findBeacons(props: Prop[], buildings: Building[]) {
    const L = this.L;
    const mark = (st: Street, c: Crossing) => { if (this.beacons.has(c) && this.flashed.has(this.beacons.get(c)!)) return; const [x, z, dx, dz] = st.e.line.at(c.s); this.beacons.set(c, { x, z, dx, dz, w: c.w, hw: st.e.hw, until: -1 }); };
    const markNear = (fits: (st: Street) => boolean, gap: (x: number, z: number, st: Street, c: Crossing) => number, max: number) => {
      let best: [Street, Crossing] | undefined;
      for (const st of L.streets) if (st.cross.length && st.e.rank >= 3 && !st.prof && fits(st)) for (const c of st.cross) {
        const [x, z] = st.e.line.at(c.s), d = c.style === 'none' ? Infinity : gap(x, z, st, c);
        if (d < max) { max = d; best = [st, c]; }
      }
      if (best) mark(...best);
    };
    for (const p of props) if (p?.at && /cross|rrfb|beacon/.test(p.kind) && isBeacon(p)) markNear(() => true, (x, z) => Math.hypot(x - p.at[0], z - p.at[1]), 10);
    const held = (st: Street, c: Crossing) => st.end.some((en, k) => en.ctl !== 'none' && (k ? st.e.line.len - c.s : c.s) < en.trim + 20);
    for (const b of BEACONS) {
      const on = (st: Street) => b.road.test(st.e.road.name ?? '');
      const site = b.landmark ? buildings.find((q) => q.landmark === b.landmark)?.polygon?.[0] : undefined;
      if (site?.length) {
        const q = bbox(site), cx = (q.minX + q.maxX) / 2, cz = (q.minZ + q.maxZ) / 2;
        markNear(on, (x, z, st, c) => (held(st, c) ? Infinity : Math.hypot(x - cx, z - cz)), 120);
      }
      if (b.cross) for (const j of L.junctions) if (!j.sig && j.arms.some((a) => on(a.st)) && j.arms.some((a) => b.cross!.test(a.st.e.road.name ?? ''))) markNear(on, (x, z) => Math.hypot(x - j.n.x, z - j.n.z), 30);
    }
  }

  private planters(r: Run, centres: XZ[]) {
    if (!r.st.e.road.name) return;
    const [t0, t1] = r.range(10), R = this.rand(`f${r.st.e.road.id}`);
    for (const s of [1, -1]) for (let t = t0 + 4 + R() * 20; t < t1; t += 30) for (const shift of [0, 4, -4]) {
      const f = r.at(t + shift);
      if (t + shift < t0 || t + shift > t1 || f.st.prof || !centres.some(([x, z]) => Math.hypot(f.x - x, f.z - z) < 250)) break;
      const w = this.walkAt(f, s);
      if (!w || ![3, 5, 7].some((o) => this.inBuilding(...f.pt(s, w[1] + o)))) continue;
      const c = this.around(...f.pt(s, w[1] + 8), 12);
      if (c.homes || !c.urban) continue;
      const o = w[0] >= 2 ? (w[0] + 0.3) / 2 : f.st.side[f.si(s)].walk && w[1] - w[0] >= 3.2 ? 1.1 : 0;
      if (!o) continue;
      const at = f.pt(s, o), y = this.ground(...at);
      if ([-0.7, 0.7].some((q) => !this.clearSpot(...f.pt(s, o + q)) || Math.abs(this.ground(...f.pt(s, o + q)) - y) > 0.2)) continue;
      if (this.put('planter', at, yawTo(f.dz * s, -f.dx * s), undefined, 30)) break;
    }
  }

  private pathRuns(keep: Set<Street>) {
    const out: Run[] = [], seen = new Set<Street>();
    const onward = (e0: Street, n: GNode, lim = -0.8) => {
      const [ux, uz] = outDir(e0.e, n, 5);
      let best: { st: Street; n: GNode } | null = null;
      for (const e of n.edges) {
        const st = this.L.streets[e.i];
        if (st === e0 || seen.has(st) || !keep.has(st)) continue;
        const [vx, vz] = outDir(e, n, 5), d = ux * vx + uz * vz;
        if (d < lim) { lim = d; best = { st, n: other(e, n) }; }
      }
      return best;
    };
    for (const st of keep) {
      if (seen.has(st)) continue;
      seen.add(st);
      const back: [Street, boolean][] = [], legs: [Street, boolean][] = [[st, false]];
      for (let q = onward(st, st.e.a); q; q = onward(q.st, q.n)) { seen.add(q.st); back.unshift([q.st, q.st.e.a !== q.n]); }
      for (let q = onward(st, st.e.b); q; q = onward(q.st, q.n)) { seen.add(q.st); legs.push([q.st, q.st.e.b !== q.n]); }
      const r = new Run();
      for (const [s, rev] of [...back, ...legs]) r.push(s, rev);
      out.push(r);
    }
    return out.sort((p, q) => q.len - p.len);
  }

  private alongPaths(doors: XZ[]) {
    const L = this.L, flow = footFlow(L.g, doors);
    const keep = new Set<Street>();
    for (const st of L.streets) {
      const e = st.e, t = e.tags;
      if (e.cls !== 'walk' || e.hidden || e.kind === 'steps' || st.prof || wayOf(t) || t.covered || t.access === 'no' || t.access === 'private' || t.highway === 'track') continue;
      if (st.s.key === 'dirt' || st.s.key === 'grass') continue;
      const [x, z, dx, dz] = e.line.at(e.line.len / 2);
      if (L.g.near(x, z, 18, (q) => q.cls === 'drive' && q.rank > 1).some((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.8 || h.d < 10)) continue;
      keep.add(st);
    }
    for (const r of this.pathRuns(keep)) {
      if (r.len < 14) continue;
      const busy = Math.max(...r.legs.map((l) => flow[l.st.e.i])), wide = r.st.e.hw >= 1.4 || r.st.e.kind === 'cycleway' || r.st.e.tags.highway === 'pedestrian';
      const m = r.at(r.len / 2), zone = L.zones.at(m.x, m.z)?.a.kind ?? '', campus = this.around(m.x, m.z, 80).campus > 0;
      const green = zone === 'park' || zone === 'grass' || zone === 'plaza' || !!L.zones.has(m.x, m.z, 'park');
      if (!(busy >= 8 || (wide && (campus || green)) || (green && r.len > 50 && (!campus || busy >= 4)) || (campus && doors.length < 20 && r.len > 30))) continue;
      const R = this.rand(r.st.e.road.id), side = toward(R);
      const n = Math.max(1, Math.round(r.len / 30));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) * r.len) / n, f = r.at(t);
        if (f.st.e.tags.lit === 'no' || this.covered(f.x, f.z, false) || this.near('lamp', f.x, f.z, 30, true)) continue;
        this.post('post_lamp', r, t, side, 20, 'in', undefined, [0.8, 1.3]) ?? this.post('post_lamp', r, t, -side, 20, 'in', undefined, [0.8]);
      }
      for (let t = 10 + R() * 25; t < r.len - 6; t += 40 + R() * 35) {
        const s = -side, f = r.at(t), it = this.post('bench', r, t, s, 30, 'in', undefined, [0.8, 1.2]);
        if (it && R() < 0.5) this.put('bin', r.at(t + 3.2).pt(s, 0.8), yawTo(f.dz * s, -f.dx * s), undefined, 15);
      }
      if (campus && (busy >= 10 || r.len > 80)) {
        this.post('emergency_phone', r, Math.min(12, r.len / 2), side, 130, 'in', undefined, [1.2, 1.8]);
        if (busy >= 10) {
          if (this.offers('kiosk')) this.post('kiosk', r, r.len * 0.3, -side, 180, 'in', undefined, [1.5, 2.2]);
          if (this.offers('notice_board') && busy >= 14) this.post('notice_board', r, r.len - 10, side, 280, 'in', undefined, [1.5, 2.2]);
        }
      }
    }
  }

  private doors(buildings: Building[]) {
    const out: { b: Building; e: Entrance; size: number }[] = [];
    for (const b of buildings) {
      if (!ACADEMIC.test(b.kind) || !b.entrances?.length || !b.polygon?.[0]) continue;
      const size = Math.abs(area(b.polygon[0]));
      if (size < 250) continue;
      const es = b.entrances.filter((e) => e?.at && !/garage|exit|service|gate/.test(e.kind ?? '')).sort((p, q) => +(!!q.main) - +(!!p.main) || +(!!p.inferred) - +(!!q.inferred));
      const mine: Entrance[] = [];
      for (const e of es) if (mine.length < (size > 4000 ? 3 : size > 1800 ? 2 : 1) && mine.every((o) => dist(o.at, e.at) > 45)) mine.push(e);
      for (const e of mine) out.push({ b, e, size });
    }
    return out.sort((p, q) => +(!!q.e.main) - +(!!p.e.main));
  }

  private doorstep(b: Building, e: Entrance, size: number) {
    const fx = -Math.sin(e.yaw ?? 0), fz = -Math.cos(e.yaw ?? 0), R = this.rand(`${b.id}${e.at}`), s0 = toward(R), yaw = e.yaw ?? 0;
    const at = (f: number, s: number): XZ => [e.at[0] + fx * f - fz * s, e.at[1] + fz * f + fx * s];
    if (b.kind === 'dorm' && e.main && size > 1200 && this.offers('bike_shelter')) {
      if (!(this.covered(e.at[0], e.at[1], false) && this.near('bike_rack', e.at[0], e.at[1], 80, true))) shed: for (const s of [s0, -s0]) for (const [f, o] of [[8, 12], [10, 16], [14, 12], [8, 20], [16, 20], [20, 24]]) if (this.put('bike_shelter', at(f, s * o), yaw, undefined, 25)) break shed;
    }
    if (!this.near('bike_rack', e.at[0], e.at[1], GAP.bike_rack!)) rack: for (const s of [s0, -s0]) for (const [f, o] of [[4, 7], [3, 6], [6, 9], [8, 6], [3, 11], [10, 12], [5, 14]]) {
      if (this.put('bike_rack', at(f, s * o), yaw, { size: b.kind === 'dorm' || size > 3000 ? 6 : 5 })) break rack;
    }
    if (e.main && b.landmark && b.name && this.offers('building_sign')) {
      sign: for (const [f, o] of [[8, 8], [10, 10], [12, 8], [6, 12], [16, 6]]) for (const s of [-s0, s0]) if (this.put('building_sign', at(f, s * o), yaw, { text: [b.name] }, 60)) break sign;
    }
    if (e.main && R() < 0.6) for (const [f, o] of [[3, -5], [3, 5], [5, -6], [6, 8]]) if (this.put('bench', at(f, s0 * o), yaw, undefined, 15)) break;
  }

  private inPlaza(z: Zone) {
    const o = zoneBox(z);
    if (o.hw < 5 || !this.around(o.cx, o.cz, 40).urban) return;
    const n = clamp(Math.round(o.hl / 15), 1, 4);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const p = obbPt(o, ((i + 0.5) / n - 0.5) * o.hl * 1.6, s * (o.hw - 2));
      if (inPoly(z.poly, p[0], p[1])) this.put('bench', p, yawTo(o.uz * s, -o.ux * s), undefined, 14);
    }
  }
}
