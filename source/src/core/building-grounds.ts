
import { layAccess, onAccess, waived, type DoorAccess, type LaidAccess } from './building-door-access.ts';
import { layTerraces, offTerrace, type LaidTerrace, type Terrace } from './building-terraces.ts';
import { FINISHES, finishBase, finishOf } from './building-garden.ts';
import { layPlants, type LaidPlant, type PlantEntry } from './building-plants.ts';
import { layObjects, type LaidObject, type YardEntry } from './building-yard.ts';
import type { Area, Bounds, Building, Prop, Road, WorldData, XZ } from './data.ts';
import { SpatialHash, boundsOf, inPolygon, isDrivable, ringArea, yawForward } from './geo.ts';
import { aheadGrounds } from './grounds-ahead/_found.ts';
import { claimedGround } from './moved-home.ts';
import { layCuts, type GroundCutEntry, type LaidCuts } from './hillclimb/walkin-dh-cuts.ts';
import { WALK_FIELDS, checkOver, isSplit, metFinish, reshapeWalk, reshapes, withSplits, type WalkEdit } from './building-walks.ts';

export type TreeCut = string | { id?: string; at?: XZ } | { ring: XZ[]; trim?: boolean };
export interface TreeMove { id?: string; at?: XZ; to: XZ }
export type WallPick = string | XZ;
export interface Clearing {
  walls?: WallPick | WallPick[];
  depth?: number;
  ring?: XZ[];
  trim?: boolean;
  what?: string[];
}
export interface Cover { surface: string; ring: XZ[];   keepTrees?: boolean;   border?: number;   over?: boolean }
export interface Hedge { path: XZ[]; height?: number; width?: number }
export type Removal = string | { kind: string; at: XZ };
export interface FenceEdit { id: string; height: number; style?: 'railing' }
export interface DriveEdit { id: string; width?: number;   end?: XZ }
export interface Apron {   from: XZ; width?: number;   to?: XZ; surface?: 'concrete' | 'asphalt' | 'broom' }
export interface WayEdit extends WalkEdit { id: string; surface?: string; smooth?: boolean; end?: XZ; straight?: number }
export interface Ramp { from: XZ; to: XZ; width?: number; depth: number;   landing?: number; surface?: 'concrete' | 'asphalt';   open?: boolean }
export interface BuildingGrounds { building: string; trees?: TreeCut[]; move?: TreeMove[]; clear?: Clearing[]; cover?: Cover[]; hedges?: Hedge[]; plants?: PlantEntry[]; objects?: YardEntry[]; remove?: Removal[]; fences?: FenceEdit[]; drives?: DriveEdit[]; aprons?: Apron[]; ways?: WayEdit[]; ramps?: Ramp[];   cuts?: GroundCutEntry[]; terraces?: Terrace[]; doorAccess?: DoorAccess[]; frontage?: string;   serviceDrops?: false }
export const FRONTAGES = ['lawn', 'concrete', 'brick', 'grey', 'verge'];
interface Edit { by: string; layer: 'roads' | 'areas' | 'props'; to?: Road | Prop }

export const COVERS: Record<string, string> = { concrete: 'concrete', asphalt: 'asphalt', lawn: 'grass', brick: 'brick', gravel: 'gravel', mulch: 'mulch', sidewalk: 'sidewalk', bare: '' };
export const COVER_ID = 'grounds:';
export interface LaidCover { id: string; ring: XZ[];   holes: XZ[][]; surface: string; border: number; order: number;   of?: string;   finish?: string;   over?: boolean }
export interface LaidApron { id: string; from: XZ; to: XZ; half: number }
export const APRON_WING = 0.8, APRON_FLARE = 1.2;
export interface LaidRamp { id: string; from: XZ; to: XZ; half: number; depth: number; landing: number; surface: string; open: boolean }
export const WAY_SURFACES: Record<string, string> = { concrete: 'concrete', asphalt: 'asphalt', brick: 'brick', grey: 'paving_stones', gravel: 'gravel' };
export interface LaidHedge { id: string; path: XZ[]; height: number; width: number; b: Bounds }

export const REACH = 30;
const LAP = 1;
const DEPTH = 4, MAX_DEPTH = 10, INSET = 1.5, MAX_ENTRIES = 64, MAX_POINTS = 200;
const MAX_RAMPS = 2, MAX_APRONS = 4, MAX_RUN = 30, MAX_COVERS = 16, MAX_AREA = 4000, MAX_HEDGES = 8, MAX_HEDGE = 80, LAYERS = 3;
const RAMP_IN = 4, RAMP_UNDER = 12, MAX_RAMP = 25;
const SLACK = 10;
 
const MAX_SHIFT = 4, WALK_AT = 6;
const MAX_STEPS = 10, STEPS_AT = 4.5, STEPS_BESIDE = 6, STEPS_LINK = 3, DETOUR = 150;

type Box = [number, number, number, number];
export const HOMES: { id: string; name: string; boxes: Box[] }[] = [
  { id: 'osm:way/245487839', name: '411 E Healey St', boxes: [[-465.3, -433.4, -424.3, -396.1], [-441.5, -434, -436.5, -425.5], [-454.4, -438.5, -447.4, -433], [-459.7, -437.2, -456.7, -433]] },
  { id: 'osm:relation/12324536', name: '211 E John St', boxes: [[-744.3, -161.8, -706.8, -112.8], [-758.6, -118.8, -712.6, -98.8], [-711.6, -112.3, -702.6, -106.3], [-724, -166.3, -720.8, -161]] },
  { id: 'osm:relation/1860883', name: 'Weston Hall', boxes: [[-726.6, 475.6, -650.4, 528]] },
];

export const CLUTTER = new Set(['dumpster', 'grease', 'cart', 'pallets', 'trashbags', 'boxes', 'crates', 'kegs', 'cone', 'condenser', 'split_ac', 'gas_meter', 'gas_bank',
  'electric_meter', 'meter_bank', 'power_box', 'fdc', 'newsbox', 'litter_bin', 'transformer', 'sign', 'pedestal', 'cabinet', 'bollard',
  'bin', 'mailbox', 'bench', 'bike_rack', 'planter', 'picnic', 'lawn_chair', 'cafe_table']);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const inside = (r: XZ[], x: number, z: number) => inPolygon([r], x, z);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const rect = ([a, b, c, d]: Box): XZ[] => [[a, b], [c, b], [c, d], [a, d]];
const meet = (a: Bounds, b: Bounds, m = 0) => a.minX - m <= b.maxX && a.maxX + m >= b.minX && a.minZ - m <= b.maxZ && a.maxZ + m >= b.minZ;
const holds = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;

function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
function edgeDist(r: XZ[], x: number, z: number) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, z, r[j], r[i]));
  return d;
}
const gapTo = (r: XZ[], x: number, z: number) => (inside(r, x, z) ? 0 : edgeDist(r, x, z));
const side = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const crosses = (r: XZ[], a: XZ, b: XZ) => r.some((p, i) => cross(p, r[(i + 1) % r.length], a, b));
function lineGap(r: XZ[], a: XZ, b: XZ) {
  if (inside(r, a[0], a[1]) || inside(r, b[0], b[1]) || crosses(r, a, b)) return 0;
  let d = Math.min(edgeDist(r, a[0], a[1]), edgeDist(r, b[0], b[1]));
  for (const p of r) d = Math.min(d, segDist(p[0], p[1], a, b));
  return d;
}
function overlaps(r: XZ[], q: XZ[]) {
  const deep = (p: XZ[], o: XZ[]) => p.some((a, i) => {
    const b = p[(i + 1) % p.length], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    return (inside(o, a[0], a[1]) && edgeDist(o, a[0], a[1]) > 0.05) || (inside(o, x, z) && edgeDist(o, x, z) > 0.05);
  });
  return deep(r, q) || deep(q, r) || r.some((p, i) => crosses(q, p, r[(i + 1) % r.length]));
}

function rounded(p: XZ[], most = 5): XZ[] {
  const out: XZ[] = [p[0]], len = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const put = (q: XZ) => { if (len(out[out.length - 1], q) > 0.2) out.push([Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]); };
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], c = p[i], b = p[i + 1], la = len(a, c), lb = len(c, b);
    if (la < 0.3 || lb < 0.3) continue;
    const ux = (c[0] - a[0]) / la, uz = (c[1] - a[1]) / la, vx = (b[0] - c[0]) / lb, vz = (b[1] - c[1]) / lb, turn = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
    if (turn < 0.05 || turn > 2.6) { put(c); continue; }
    const r = Math.min(most, la / 2, lb / 2), n = Math.max(2, Math.ceil(turn / 0.15));
    const x0 = c[0] - ux * r, z0 = c[1] - uz * r, x1 = c[0] + vx * r, z1 = c[1] + vz * r;
    for (let k = 0; k <= n; k++) {
      const t = k / n, m = 1 - t;
      put([m * m * x0 + 2 * m * t * c[0] + t * t * x1, m * m * z0 + 2 * m * t * c[1] + t * t * z1]);
    }
  }
  const end = p[p.length - 1];
  if (out.length > 1 && len(out[out.length - 1], end) <= 0.2) out.pop();
  out.push(end);
  return out;
}

function shifted(p: XZ[], to: XZ, hold: number): XZ[] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const len = s[s.length - 1], fade = len - hold, end = p[p.length - 1], dx = to[0] - end[0], dz = to[1] - end[1], r2 = (v: number) => Math.round(v * 100) / 100;
  const at = (q: XZ, d: number): XZ => { const k = Math.min(1, d / fade); return [r2(q[0] + dx * k), r2(q[1] + dz * k)]; };
  const out: XZ[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    if (hold > 0 && s[i - 1] < fade - 0.2 && s[i] > fade + 0.2) { const t = (fade - s[i - 1]) / (s[i] - s[i - 1]); out.push(at([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t], fade)); }
    out.push(i === p.length - 1 ? [to[0], to[1]] : at(p[i], s[i]));
  }
  return out;
}

interface Kept { name: string; box: Box; ring: XZ[] }
interface Seg { id: string; kind: string; a: XZ; b: XZ; half: number; name: string; b0: Bounds }
interface Zone { ring: XZ[]; b: Bounds;   own?: string; what?: Set<string>; cut?: string }

interface Stump { x: number; z: number; trunk: number; radius: number }
export interface GroundsReport { key: string; building: string; applied: string[]; refused: string[] }

export class ResolvedGrounds {
  readonly reports: GroundsReport[] = [];
  readonly felled = new Map<string, XZ>();
  readonly moved = new Map<string, XZ>();
  readonly treeRings: Zone[] = [];
  readonly clearings: Zone[] = [];
  readonly covers: LaidCover[] = [];
  readonly hedges: LaidHedge[] = [];
  readonly plants: LaidPlant[] = [];
  readonly objects: LaidObject[] = [];
  readonly aprons: LaidApron[] = [];
  readonly ramps: LaidRamp[] = [];
  readonly cuts: LaidCuts[] = [];
  readonly terraces: LaidTerrace[] = [];
  readonly access: LaidAccess[] = [];
  readonly edits = new Map<string, Edit>();
  readonly dropped: { kind: string; at: XZ }[] = [];
  readonly undressed: { kind: string; at: XZ }[] = [];
  readonly gaps: XZ[] = [];
  readonly frontage: Record<string, string> = {};
  readonly unfed: string[] = [];
  private laid = new SpatialHash<LaidCover>(32);
  private done = false;

  private rims = new SpatialHash<XZ[]>(32);

  apply(data: WorldData) {
    if (this.done || !this.edits.size) return;
    this.done = true;
    const fix = <T extends { id: string }>(layer: Edit['layer'], l: T[]) => l.flatMap((o) => { const e = o && this.edits.get(o.id); return !e || e.layer !== layer ? [o] : e.to ? withSplits(this, o.id, e.to as unknown as T) : []; });
    const has = (k: Edit['layer']) => [...this.edits.values()].some((e) => e.layer === k);
    if (has('areas')) data.areas = fix('areas', data.areas);
    if (has('props')) data.props = fix('props', data.props);
    if (has('roads')) data.roads = fix('roads', data.roads);
  }
  kept: Kept[] = [];
  roads = new SpatialHash<Seg>(32);
  private zones = new SpatialHash<Zone>(32);
  private stumps = new SpatialHash<Stump>(16);

  homeAt(x: number, z: number) { return this.kept.find(({ box: [a, b, c, d] }) => x > a && x < c && z > b && z < d); }
  roadAt(x: number, z: number) { return this.roads.at(x, z)?.find((s) => segDist(x, z, s.a, s.b) < s.half); }
  open(x: number, z: number) { return !this.homeAt(x, z) && !this.roadAt(x, z); }

  addCover(c: LaidCover) {
    const q = boundsOf(c.ring);
    this.covers.push(c); this.laid.insert(c, q);
    if (c.surface !== 'grass') this.rims.insert(c.ring, { minX: q.minX - 4, minZ: q.minZ - 4, maxX: q.maxX + 4, maxZ: q.maxZ + 4 });
  }
  paved(x: number, z: number, r: number) {
    const l = this.rims.at(x, z);
    return !!l && l.some((q) => gapTo(q, x, z) <= r);
  }
  coverAt(x: number, z: number): LaidCover | undefined {
    const l = this.laid.at(x, z);
    if (l) for (let i = l.length - 1; i >= 0; i--) if (inside(l[i].ring, x, z)) return l[i];
    return undefined;
  }
  addClearing(q: Zone) { this.clearings.push(q); this.zones.insert(q, q.b); }
  addStump({ x, z, trunk, radius }: Stump) { this.stumps.insert({ x, z, trunk, radius }, { minX: x - 16, minZ: z - 16, maxX: x + 16, maxZ: z + 16 }); }
  stumpsNear(x: number, z: number, r: number): Stump[] { return this.stumps.at(x, z)?.filter((p) => Math.hypot(p.x - x, p.z - z) <= r) ?? []; }

  treeless(x: number, z: number) { return this.treeRings.some((q) => holds(q.b, x, z) && inside(q.ring, x, z)) && this.open(x, z); }
  stump(x: number, z: number, r: number) { return this.stumpsNear(x, z, r).length > 0; }
  drops(kind: string, x: number, z: number) { return this.dropped.some((d) => d.kind === kind && Math.hypot(d.at[0] - x, d.at[1] - z) < 2); }
  bridges(ax: number, az: number, bx: number, bz: number) { return this.gaps.some(([x, z]) => Math.hypot(x - ax, z - az) < 1.5 || Math.hypot(x - bx, z - bz) < 1.5); }
  readonly mouths: Zone[] = [];
  onApron(x: number, z: number) { return this.mouths.some((q) => holds(q.b, x, z) && inside(q.ring, x, z)); }
  clears(kind: string, x: number, z: number, host?: string) {
    const l = this.zones.at(x, z);
    if (!l || (kind !== 'plants' && !CLUTTER.has(kind))) return false;
    for (const q of l) {
      if (q.own && host && q.own !== host) continue;
      if (q.what && !q.what.has(kind) && !(kind !== 'plants' && q.what.has('clutter'))) continue;
      if (holds(q.b, x, z) && inside(q.ring, x, z)) return this.open(x, z);
    }
    return false;
  }
}

class Refused extends Error {}
const no = (why: string): never => { throw new Refused(why); };

const COMPASS: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

interface Edge { a: XZ; b: XZ; d: XZ; n: XZ; len: number }
function edgesOf(b: Building): Edge[] {
  const out: Edge[] = [];
  b.polygon.forEach((r, k) => {
    if (r.length < 3) return;
    const g = (ringArea(r) > 0 ? 1 : -1) * (k ? -1 : 1);
    r.forEach((a, i) => {
      const c = r[(i + 1) % r.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 0.3) return;
      const d: XZ = [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
      out.push({ a, b: c, d, n: [d[1] * g, -d[0] * g], len });
    });
  });
  return out;
}

function pickWalls(b: Building, edges: Edge[], pick: unknown): Edge[] {
  if (isPt(pick)) {
    let best: Edge | undefined, bd = 3;
    for (const e of edges) { const d = segDist(pick[0], pick[1], e.a, e.b); if (d < bd) { bd = d; best = e; } }
    return best ? [best] : no(`no wall of the building within 3 m of ${fmt(pick[0], pick[1])}`);
  }
  if (typeof pick !== 'string') return no('a wall is a side name or an [x, z] point');
  const s = pick.trim();
  if (s === 'all') return edges;
  let dir: XZ;
  if (Object.hasOwn(COMPASS, s.toUpperCase())) { const t = (COMPASS[s.toUpperCase()] * Math.PI) / 180; dir = [Math.sin(t), -Math.cos(t)]; }
  else if (s === 'front' || s === 'back') {
    const yaw = b.front ?? (b.entrances?.find((e) => e?.main) ?? b.entrances?.[0])?.yaw;
    if (!Number.isFinite(yaw)) return no('the building records no front; name a compass side');
    dir = yawForward(yaw! + (s === 'back' ? Math.PI : 0));
  } else return no(`unknown wall "${s}"`);
  const l = edges.filter((e) => e.n[0] * dir[0] + e.n[1] * dir[1] > 0.7);
  return l.length ? l : no(`no wall faces ${s}`);
}

function strip(e: Edge, depth: number, inset = INSET): XZ[] {
  const at = (s: number, o: number): XZ => [e.a[0] + e.d[0] * s + e.n[0] * o, e.a[1] + e.d[1] * s + e.n[1] * o];
  return [at(0, -inset), at(e.len, -inset), at(e.len, depth), at(0, depth)];
}

const isTree = (p: Prop) => !!p && p.kind === 'tree' && !p.landmark && isPt(p.at);
const AREAS = new Set(['parking', 'construction']);
export const FURNITURE = new Set(['lamp', 'post_lamp', 'lot_lamp', 'floodlight', 'bench', 'bike_rack', 'bike_shelter', 'street_sign', 'speed_sign', 'ped_sign', 'guide_sign', 'bike_sign', 'no_parking_sign', 'access_sign', 'building_sign',
  'bin', 'bollard', 'mailbox', 'meter', 'picnic', 'cabinet', 'dumpster', 'planter', 'kiosk', 'notice_board', 'cafe_table', 'lawn_chair']);
export const DRESSING = new Set(['curb-rest', 'curb-parterre', 'curb-guard', 'curb-trio', 'bench', 'seat', 'planter', 'bed', 'trough', 'bowl', 'evergreens', 'hedge', 'table', 'picnic', 'bikes', 'bike', 'railing', 'bollard', 'boards']);
const DRESSED = 'dressing:';
const isBarrier = (p: Prop) => !!p && (p.kind === 'fence' || p.kind === 'wall' || p.kind === 'hedge' || p.kind === 'chain') && (p.points?.length ?? 0) > 1;
const unguessed = (tags: Record<string, string> | undefined, what: string) => {
  const t: Record<string, string> = { ...tags }, left = (t.inferred ?? '').split(',').filter((k) => k && k !== what).join(',');
  if (left) t.inferred = left; else delete t.inferred;
  return t;
};
const isGuessed = (p: Prop) => !!p && !p.landmark && isPt(p.at) && ((p.kind === 'stop_sign' && /control/.test(p.tags?.inferred ?? '') && p.tags?.stop !== 'all') || (p.kind === 'parking_meter' && /(^|,)at(,|$)/.test(p.tags?.inferred ?? '')));
export const MAPPED_FURNITURE = new Set(['bike_rack', 'bike_repair', 'bench', 'picnic_table', 'trash_can', 'recycling', 'mailbox', 'planter', 'dumpster', 'bollard', 'little_library', 'book_drop', 'give_box', 'info_board', 'vending_machine', 'grill', 'street_cabinet']);
const PATH_LAMPS = /^(walkway|landscape|yard|parking_lot)$/;
const isSmall = (p: Prop) => {
  if (!p || p.landmark || !isPt(p.at) || (p.points?.length ?? 0) > 1) return false;
  const t = p.tags ?? {};
  if (p.kind === 'lamp') return PATH_LAMPS.test(t.lamp_use ?? '') && !t.signal_pole && !t['tower:type'];
  return MAPPED_FURNITURE.has(p.kind) && !/^(yes|true|1)$/i.test(t.bike_share ?? '') && t.recycling_type !== 'centre';
};
const isWalk = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && (r.tags?.footway ?? r.tags?.cycleway ?? r.tags?.path) !== 'crossing';
const span = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lengthOf = (p: XZ[]) => p.reduce((s, q, i) => (i ? s + span(p[i - 1], q) : 0), 0);
const tips = (r: Road): [XZ, XZ] => [r.points[0], r.points[r.points.length - 1]];
const joins = (a: XZ, b: XZ) => span(a, b) < 0.3;
const onFoot = (r: Road) => !!r && r.points?.length > 1 && (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway' || r.kind === 'steps');
const wayOf = (id: string) => id.split(/[#~]/)[0];
export const isPublicRoad = (r: Road) => !!r && isDrivable(r) && r.kind !== 'service' && !r.tunnel && !r.bridge && r.points?.length > 1;

function only(o: Record<string, unknown>, keys: string[]) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) no(`unknown field "${k}"`);
}
function listOf(v: unknown, name: string): unknown[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return no(`"${name}" must be a list`);
  return v.length > MAX_ENTRIES ? no(`"${name}" has more than ${MAX_ENTRIES} entries`) : v;
}

export function resolveGrounds(data: WorldData, files: Record<string, unknown>): ResolvedGrounds {
  files = aheadGrounds(files);
  const G = new ResolvedGrounds(), keys = Object.keys(files).sort();
  if (!keys.length) return G;
  const wanted = new Set<string>(HOMES.map((h) => h.id));
  for (const k of keys) { const f = files[k]; if (isObj(f) && typeof f.building === 'string') wanted.add(f.building); }
  const byId = new Map<string, Building>();
  for (const b of data.buildings ?? []) if (b && wanted.has(b.id) && b.polygon?.[0]?.length >= 3) byId.set(b.id, b);

  const homes = new Set<string>();
  const keep = (name: string, box: Box) => G.kept.push({ name, box, ring: rect(box) });
  for (const h of HOMES) {
    const b = byId.get(h.id);
    homes.add(h.id);
    if (b && meet(boundsOf(b.polygon[0]), boundsOf(rect(h.boxes[0])))) {
      for (const q of h.boxes) keep(h.name, q);
      for (const q of claimedGround(data, h.id)) if (!h.boxes.some((k) => q[0] >= k[0] && q[1] >= k[1] && q[2] <= k[2] && q[3] <= k[3])) keep(h.name, q);
    }
  }
  for (const h of data.homes ?? []) {
    if (!h?.buildingId || homes.has(h.buildingId)) continue;
    homes.add(h.buildingId);
    const b = data.buildings.find((q) => q?.id === h.buildingId);
    if (b && b.polygon?.[0]?.length >= 3) { const q = boundsOf(b.polygon[0]); keep(h.name ?? h.id, [q.minX - 4, q.minZ - 4, q.maxX + 4, q.maxZ + 4]); }
  }

  const near: Bounds[] = [];
  for (const [id, b] of byId) if (!homes.has(id)) { const q = boundsOf(b.polygon[0]), m = REACH + 20; near.push({ minX: q.minX - m, minZ: q.minZ - m, maxX: q.maxX + m, maxZ: q.maxZ + m }); }
  const segs: Seg[] = [];
  if (near.length) for (const r of data.roads ?? []) {
    if (!isPublicRoad(r)) continue;
    const rb = boundsOf(r.points), half = Math.max(1.25, (r.width || 7) / 2);
    if (!near.some((q) => meet(q, rb, half))) continue;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i], q = boundsOf([a, b]), s: Seg = { id: r.id, kind: r.kind, a, b, half, name: r.name || r.id, b0: { minX: q.minX - half, minZ: q.minZ - half, maxX: q.maxX + half, maxZ: q.maxZ + half } };
      segs.push(s); G.roads.insert(s, s.b0);
    }
  }
  const trees = new Map<string, Prop>(), local: Prop[] = [];
  if (near.length) for (const p of data.props ?? []) if (isTree(p)) { trees.set(p.id, p); if (near.some((q) => holds(q, p.at[0], p.at[1]))) local.push(p); }

  let areas: { a: Area; b: Bounds }[] | undefined, ways: { r: Road; b: Bounds }[] | undefined, shells: { b: Building; q: Bounds }[] | undefined;
  const nearby = <T extends { b: Bounds }>(l: T[], q: Bounds, m = 0) => l.filter((o) => meet(o.b, q, m));

  const keptAreas = (q: Bounds) => nearby(areas ??= (data.areas ?? []).filter((a) => a?.polygon?.[0]?.length >= 3 && (a.kind === 'water' || a.kind === 'pitch' || a.kind === 'track' || a.landmark)).map((a) => ({ a, b: boundsOf(a.polygon[0]) })), q);
  const waysNear = (q: Bounds) => {
    ways ??= (data.roads ?? []).filter((r) => r?.points?.length > 1 && !r.tunnel && !r.bridge).map((r) => ({ r, b: boundsOf(r.points) }));
    return nearby(ways, q, 15).flatMap((o) => { const e = G.edits.get(o.r.id); return !e ? [o] : e.to ? withSplits(G, o.r.id, e.to as Road).map((r) => ({ r, b: o.b })) : []; });
  };
  const shellsNear = (q: Bounds) => (shells ??= (data.buildings ?? []).filter((o) => o?.polygon?.[0]?.length >= 3).map((o) => ({ b: o, q: boundsOf(o.polygon[0]) }))).filter((o) => meet(o.q, q, 10));

  let mapped: { roads: Map<string, Road>; ways: Map<string, Road[]>; areas: Map<string, Area>; props: Map<string, Prop> } | undefined;
  const index = () => {
    if (mapped) return mapped;
    mapped = { roads: new Map(), ways: new Map(), areas: new Map(), props: new Map() };
    for (const r of data.roads ?? []) if (r?.points?.length > 1 && typeof r.id === 'string') {
      mapped.roads.set(r.id, r);
      const w = wayOf(r.id), l = mapped.ways.get(w);
      if (w !== r.id) { if (l) l.push(r); else mapped.ways.set(w, [r]); }
    }
    for (const a of data.areas ?? []) if (a?.polygon?.[0]?.length >= 3) mapped.areas.set(a.id, a);
    for (const p of data.props ?? []) if (p && p.kind !== 'tree') mapped.props.set(p.id, p);
    return mapped;
  };

  const taken = new Map<string, string>();
  for (const key of keys) {
    const f = files[key], rep: GroundsReport = { key, building: isObj(f) && typeof f.building === 'string' ? f.building : '', applied: [], refused: [] };
    G.reports.push(rep);
    const attempt = (label: string, fn: () => string | void) => {
      try { const said = fn(); if (said) rep.applied.push(`${label}: ${said}`); } catch (e) { rep.refused.push(`${label}: ${e instanceof Refused ? e.message : String(e)}`); }
    };
    attempt('file', () => {
      if (!isObj(f)) return no('expected an object');
      if (f.error instanceof Error) return no(f.error.message);
      only(f, ['building', 'trees', 'move', 'clear', 'cover', 'hedges', 'plants', 'objects', 'remove', 'fences', 'drives', 'aprons', 'ways', 'ramps', 'cuts', 'terraces', 'doorAccess', 'frontage', 'serviceDrops']);
      if (homes.has(rep.building)) return no('player homes keep their own grounds');
      const b = byId.get(rep.building) ?? no(`no building "${rep.building}" on this map`);
      if (taken.has(b.id)) return no(`${b.id} already has grounds in ${taken.get(b.id)}`);
      taken.set(b.id, key);
      const foot = b.polygon[0];

      const spot = (x: number, z: number) => {
        const d = gapTo(foot, x, z);
        if (d > REACH) no(`${fmt(x, z)} is ${d.toFixed(1)} m from the building; the limit is ${REACH} m`);
        const h = G.homeAt(x, z);
        if (h) no(`${fmt(x, z)} is on the grounds of ${h.name}`);
        const r = G.roadAt(x, z);
        if (r) no(`${fmt(x, z)} is on ${r.name}`);
      };
      const outline = (v: unknown, trim?: unknown): Zone => {
        if (trim !== undefined && typeof trim !== 'boolean') no('"trim" is true or false');
        if (!Array.isArray(v) || !v.every(isPt)) return no('a ring is a list of [x, z] points');
        let ring: XZ[] = v.map(([x, z]) => [x, z]);
        if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
        if (ring.length < 3 || ring.length > MAX_POINTS) no(`a ring needs 3 to ${MAX_POINTS} points`);
        if (Math.abs(ringArea(ring)) < 1) no('the ring covers less than 1 m²');
        const n = ring.length;
        for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) if ((i || j < n - 1) && cross(ring[i], ring[i + 1], ring[j], ring[(j + 1) % n])) no('the ring crosses itself');
        for (const [x, z] of ring) { const d = gapTo(foot, x, z); if (d > REACH) no(`${fmt(x, z)} is ${d.toFixed(1)} m from the building; the limit is ${REACH} m`); }
        const q = boundsOf(ring);
        for (const h of G.kept) if (meet(q, boundsOf(h.ring)) && overlaps(ring, h.ring)) no(`reaches onto the grounds of ${h.name} [${h.box.join(', ')}]`);
        let cut: string | undefined;
        for (const s of segs) if (meet(q, s.b0)) {
          const over = s.half - lineGap(ring, s.a, s.b);
          if (over > LAP && trim) cut = s.name;
          else if (over > LAP) no(`reaches ${over.toFixed(1)} m onto ${s.name}, whose curb lies ${s.half.toFixed(1)} m from its centre line ${fmt(s.a[0], s.a[1])}-${fmt(s.b[0], s.b[1])}`);
        }
        return { ring, b: q, cut };
      };

      const reachOf = (pts: XZ[]) => {
        let lo = Infinity, hi = 0;
        for (let i = 0; i < pts.length; i++) {
          const d = gapTo(foot, pts[i][0], pts[i][1]);
          hi = Math.max(hi, d); lo = Math.min(lo, i ? lineGap(foot, pts[i - 1], pts[i]) : d);
        }
        return { lo, hi };
      };
      const fits = (pts: XZ[]) => { const { lo, hi } = reachOf(pts); return lo <= REACH && hi <= REACH + SLACK; };
      const inReach = (id: string, pts: XZ[]) => {
        const { lo, hi } = reachOf(pts);
        if (lo > REACH) no(`${id} is ${lo.toFixed(1)} m from the building; the limit is ${REACH} m`);
        if (hi > REACH + SLACK) no(`${id} reaches ${hi.toFixed(1)} m from the building; a mapped feature may reach ${REACH + SLACK} m`);
      };
      const offHomes = (id: string, pts: XZ[], closed = false) => {
        const q = boundsOf(pts);
        for (const h of G.kept) if (meet(q, boundsOf(h.ring)) && (closed ? overlaps(pts, h.ring) : pts.some((p, i) => lineGap(h.ring, pts[Math.max(0, i - 1)], p) === 0))) no(`${id} reaches onto the grounds of ${h.name}`);
      };
      const free = (id: string) => { if (G.edits.has(id)) no(`${id} is already changed by ${G.edits.get(id)!.by}`); };
      const pieces = (id: string): Road[] => {
        const M = index(), one = M.roads.get(id);
        if (one) { inReach(id, one.points); return [one]; }
        const all = M.ways.get(id);
        if (!all) return [];
        const some = all.filter((r) => fits(r.points));
        if (!some.length) inReach(id, all[0].points);
        return some;
      };
      const rest = (id: string, l: Road[]) => { const n = (index().ways.get(id)?.length ?? l.length) - l.length; return n ? ` (${n} piece(s) out of reach stay)` : ''; };
      const barrier = (p: Prop) => {
        if (p.landmark) no(`${p.id} belongs to a landmark`);
        inReach(p.id, p.points!); offHomes(p.id, p.points!);
        const on = p.points!.find(([x, z]) => { const s = G.roadAt(x, z); return s && s.half - segDist(x, z, s.a, s.b) > LAP; });
        if (on) no(`${p.id} stands on ${G.roadAt(on[0], on[1])!.name}`);
        free(p.id);
      };

      listOf(f.remove, 'remove').forEach((v, i) => attempt(`remove[${i}]`, () => {
        if (isObj(v)) {
          only(v, ['kind', 'at']);
          if (typeof v.kind !== 'string' || !v.kind || !isPt(v.at)) return no('generated furniture is {"kind": ..., "at": [x, z]}');
          if (v.kind.startsWith(DRESSED)) {
            const kind = v.kind.slice(DRESSED.length);
            if (!DRESSING.has(kind)) no(`"${v.kind}" cannot be removed; dressing kinds are ${[...DRESSING].map((k) => DRESSED + k).join(', ')}`);
            spot(v.at[0], v.at[1]);
            G.undressed.push({ kind, at: v.at });
            return `removes hand-placed ${kind} near ${fmt(v.at[0], v.at[1])}`;
          }
          if (!FURNITURE.has(v.kind)) no(`generated "${v.kind}" cannot be removed; "kind" is one of ${[...FURNITURE].join(', ')}, or "${DRESSED}<kind>" for hand-placed dressing`);
          spot(v.at[0], v.at[1]);
          G.dropped.push({ kind: v.kind, at: v.at });
          return `removes generated ${v.kind} near ${fmt(v.at[0], v.at[1])}`;
        }
        if (typeof v !== 'string') return no('give a mapped id or {"kind", "at"}');
        if (/^w\d+$/.test(v)) no(`${v} is a generated id that shifts between builds; use {"kind", "at"} from --near`);
        const M = index(), a = M.areas.get(v), p = M.props.get(v);
        if (trees.has(v)) no(`${v} is a tree; list it under "trees"`);
        if (a) {
          if (!AREAS.has(a.kind) || a.landmark) no(`${v} is ${a.landmark ? 'a landmark' : a.kind}; only parking and construction areas can go`);
          inReach(v, a.polygon[0]); offHomes(v, a.polygon[0], true); free(v);
          G.edits.set(v, { by: key, layer: 'areas' });
          return `removes ${a.kind} area ${v}`;
        }
        if (p) {
          if (isBarrier(p)) barrier(p);
          else {
            if (!isGuessed(p) && !isSmall(p)) no(`${v} is ${p.landmark ? 'a landmark' : `protected ${p.kind}`}; only small furniture, path lamps and inferred furniture can go`);
            const [x, z] = p.at;
            if (p.kind === 'stop_sign') {
              const d = gapTo(foot, x, z), h = G.homeAt(x, z), s = G.roadAt(x, z);
              if (d > REACH) no(`${v} is ${d.toFixed(1)} m from the building; the limit is ${REACH} m`);
              if (h) no(`${v} is on the grounds of ${h.name}`);
              if (s && s.kind !== 'residential') no(`${v} controls ${s.name}`);
            } else spot(x, z);
            free(v);
          }
          G.edits.set(v, { by: key, layer: 'props' });
          return `removes ${p.kind} ${v}`;
        }
        const any = M.roads.get(v) ?? M.ways.get(v)?.[0] ?? no(`no mapped feature "${v}"`);
        if (any.kind === 'steps') {
          const l = M.roads.has(v) ? [any] : M.ways.get(v)!;
          if (l.length > 1) no(`${v} is ${l.length} pieces of steps; name one, such as ${l[0].id}`);
          const r = l[0], pts = r.points, len = lengthOf(pts);
          if (r.bridge || r.tunnel || Number(r.layer ?? 0) || r.tags?.covered === 'yes' || r.tags?.indoor === 'yes') no(`${r.id} is steps on a bridge, under cover or indoors`);
          if (len > MAX_STEPS) no(`${r.id} is ${len.toFixed(1)} m of steps; the limit is ${MAX_STEPS} m`);
          const [p, q] = tips(r), dp = gapTo(foot, p[0], p[1]), dq = gapTo(foot, q[0], q[1]), [inner, outer] = dp <= dq ? [p, q] : [q, p], d = Math.min(dp, dq);
          if (d > STEPS_AT) no(`${r.id} ends ${d.toFixed(1)} m from the building; steps that go end within ${STEPS_AT} m of it`);
          const box = boundsOf(pts);
          for (const o of shellsNear(box)) if (o.b.id !== b.id && (gapTo(o.b.polygon[0], inner[0], inner[1]) < d || pts.some((t, i) => i && lineGap(o.b.polygon[0], pts[i - 1], t) === 0))) no(`${r.id} leads to ${o.b.name || o.b.id}`);
          offHomes(r.id, pts);
          for (const s of segs) if (meet(box, s.b0) && pts.some((t, i) => i && (cross(pts[i - 1], t, s.a, s.b) || Math.min(segDist(t[0], t[1], s.a, s.b), segDist(pts[i - 1][0], pts[i - 1][1], s.a, s.b)) < s.half))) no(`${r.id} reaches onto ${s.name}`);
          free(r.id);
          const walks = (data.roads ?? []).filter((o) => o !== r && onFoot(o) && !(G.edits.has(o.id) && !G.edits.get(o.id)!.to) && meet(box, boundsOf(o.points), DETOUR));
          const from = (t: XZ) => walks.filter((o) => tips(o).some((e) => joins(e, t)));
          const beyond = from(inner), before = from(outer);
          if (beyond.length && before.length) {
            const away = beyond.find((o) => o.points.some(([x, z]) => gapTo(foot, x, z) > STEPS_BESIDE));
            if (away) no(`${r.id} carries on as ${away.id}, which leaves the building`);
            const seen = new Set<Road>(), open: [XZ, number][] = [[inner, 0]];
            let round = false;
            while (open.length && !round) {
              open.sort((m, n) => n[1] - m[1]);
              const [t, so] = open.pop()!;
              for (const o of from(t)) {
                if (seen.has(o)) continue;
                seen.add(o);
                const [m, n] = tips(o), next = joins(m, t) ? n : m, far = so + lengthOf(o.points);
                if (far > DETOUR) continue;
                if (joins(next, outer)) { round = true; break; }
                open.push([next, far]);
              }
            }
            if (!round) no(`${r.id} is the only way to ${beyond[0].id}; no other walk joins its ends within ${DETOUR} m`);
          }
          const link = before.length === 1 && isWalk(before[0]) && !before[0].bridge && !before[0].tunnel && !G.edits.has(before[0].id) && lengthOf(before[0].points) <= STEPS_LINK ? before[0] : undefined;
          const tail = link && tips(link).find(([x, z]) => !joins([x, z], outer));
          const stub = link && tail && from(tail).length > 2 && !G.roadAt(tail[0], tail[1]) && !G.homeAt(tail[0], tail[1]) ? link : undefined;
          G.edits.set(r.id, { by: key, layer: 'roads' });
          if (stub) G.edits.set(stub.id, { by: key, layer: 'roads' });
          if (beyond.length) G.gaps.push(inner);
          return `removes steps ${r.id}${stub ? ` and its link ${stub.id}` : ''}`;
        }
        const drive = (r: Road) => { if (r.kind !== 'service' || r.bridge || r.tunnel) no(`${r.id} is ${r.name ? `${r.name}, ` : ''}a ${r.kind} way; only service drives and aisles can go`); };
        drive(any);
        const l = pieces(v);
        for (const r of l) { drive(r); offHomes(r.id, r.points); free(r.id); }
        for (const r of l) G.edits.set(r.id, { by: key, layer: 'roads' });
        return `removes ${l.map((r) => r.id).join(' ')}${rest(v, l)}`;
      }));

      listOf(f.fences, 'fences').forEach((v, i) => attempt(`fences[${i}]`, () => {
        if (!isObj(v) || typeof v.id !== 'string') return no('expected {"id": ..., "height": ...}');
        only(v, ['id', 'height', 'style']);
        const p = index().props.get(v.id);
        if (!p || !isBarrier(p)) return no(`no mapped fence or wall "${v.id}"`);
        const h = v.height, was = p.height || parseFloat(p.tags?.height ?? '') || (p.kind === 'wall' || p.kind === 'hedge' ? 1.2 : 1.5);
        if (typeof h !== 'number' || !(h >= 0.3 && h < was)) return no(`"height" is from 0.3 m to less than its present ${was} m`);
        if (v.style !== undefined && (v.style !== 'railing' || p.kind !== 'fence')) no('"style" can only be "railing", on a fence');
        barrier(p);
        const tags = unguessed(p.tags, 'height');
        delete tags.height;
        if (v.style) { tags.fence_type = 'railing'; delete tags.material; }
        G.edits.set(p.id, { by: key, layer: 'props', to: { ...p, height: h, tags } });
        return `lowers ${p.kind} ${p.id} from ${was} to ${h} m`;
      }));

      listOf(f.drives, 'drives').forEach((v, i) => attempt(`drives[${i}]`, () => {
        if (!isObj(v) || typeof v.id !== 'string') return no('expected {"id": ..., "width": ...} or {"id": ..., "end": [x, z]}');
        only(v, ['id', 'width', 'end']);
        if (v.width === undefined && v.end === undefined) no('give "width" or "end"');
        const M = index(), any = M.roads.get(v.id) ?? M.ways.get(v.id)?.[0] ?? no(`no mapped drive "${v.id}"`);
        const open = (r: Road) => { if (r.kind !== 'service' && (v.end !== undefined || r.kind !== 'residential' || !/width/.test(r.tags?.inferred ?? ''))) no(`${r.name || v.id} is a protected ${r.kind} way; only service drives can be reshaped`); };
        open(any);
        const l = pieces(v.id);
        const w = v.width;
        if (w !== undefined && (typeof w !== 'number' || !(w >= 3))) no('"width" is at least 3 m');
        const street = l.some((r) => r.kind !== 'service');
        if (street) {
          l.forEach(open);
          if (!l.some((r) => reachOf(r.points).lo < r.width / 2 + 0.5)) no(`${l[0].name || v.id} is a public road that clears the building`);
          if ((w as number) < 3.5) no('a public street stays at least 3.5 m wide');
        }
        const next = l.map((r): Road => {
          if (r.bridge || r.tunnel) no(`${r.id} is a bridge or tunnel`);
          offHomes(r.id, r.points); free(r.id);
          if (w === undefined) return r;
          if ((w as number) >= r.width) no(`"width" must be less than the present ${r.width} m`);
          const tags = unguessed(r.tags, 'width'), width = w as number;
          if (street) { tags['parking:left'] = 'no'; tags['parking:right'] = 'no'; }
          return { ...r, width, lanes: Math.max(1, Math.min(r.lanes || 1, Math.floor(width / 2.5))), tags };
        });
        if (v.end !== undefined) {
          if (l.length > 1 || !isPt(v.end)) return no('"end" is an [x, z] point on one piece; name the piece, such as ' + l[0].id);
          const r = next[0], [x, z] = v.end, P = r.points;
          spot(x, z);
          const joined = (q: XZ) => (data.roads ?? []).some((o) => o !== l[0] && o?.points?.length > 1 && isDrivable(o) && !(G.edits.has(o.id) && !G.edits.get(o.id)!.to) && [o.points[0], o.points[o.points.length - 1]].some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < 0.5));
          const a = joined(P[0]), c = joined(P[P.length - 1]);
          if (a === c) no(`${r.id} has no single dead end to cut back`);
          const line = a ? P : [...P].reverse();
          let best = 2, k = -1, at: XZ = [x, z];
          for (let j = 1; j < line.length; j++) {
            const d = segDist(x, z, line[j - 1], line[j]);
            if (d >= best) continue;
            const [ax, az] = line[j - 1], dx = line[j][0] - ax, dz = line[j][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
            best = d; k = j; at = [ax + dx * t, az + dz * t];
          }
          if (k < 0) no(`${fmt(x, z)} is not on ${r.id}`);
          const cut: XZ[] = [...line.slice(0, k), at];
          if (cut.length > 2 && Math.hypot(cut[k - 1][0] - at[0], cut[k - 1][1] - at[1]) < 0.3) cut.splice(k - 1, 1);
          let len = 0;
          for (let j = 1; j < cut.length; j++) len += Math.hypot(cut[j][0] - cut[j - 1][0], cut[j][1] - cut[j - 1][1]);
          if (len < 3) no('less than 3 m would be left; remove the drive');
          next[0] = a ? { ...r, points: cut, to: `${r.id}:end` } : { ...r, points: cut.reverse(), from: `${r.id}:end` };
        }
        for (const r of next) {
          G.edits.set(r.id, { by: key, layer: 'roads', to: r });
          for (const s of segs) if (s.id === r.id) s.half = r.width / 2;
        }
        return `${w !== undefined ? `narrows to ${w} m` : ''}${w !== undefined && v.end ? ' and ' : ''}${v.end ? 'cuts short' : ''} ${l.map((r) => r.id).join(' ')}${rest(v.id, l)}`;
      }));

      const moveEnd = (r: Road, pts: XZ[], to: XZ, hold: number): XZ[] => {
        const [p, q] = tips(r), dp = gapTo(foot, p[0], p[1]), dq = gapTo(foot, q[0], q[1]), back = dp < dq, was = back ? p : q, d = Math.min(dp, dq);
        if (d > WALK_AT) no(`${r.id} ends ${d.toFixed(1)} m from the building; a walk end that moves lies within ${WALK_AT} m of it`);
        const by = span(was, to), len = lengthOf(pts);
        if (by > MAX_SHIFT) no(`moves the end ${by.toFixed(1)} m from ${fmt(was[0], was[1])}; the limit is ${MAX_SHIFT} m`);
        if (gapTo(foot, to[0], to[1]) > WALK_AT) no(`${fmt(to[0], to[1])} is more than ${WALK_AT} m from the building`);
        if (inside(foot, to[0], to[1]) && edgeDist(foot, to[0], to[1]) > Math.max(1, inside(foot, was[0], was[1]) ? edgeDist(foot, was[0], was[1]) : 0)) no(`${fmt(to[0], to[1])} lies inside the building`);
        spot(to[0], to[1]);
        if (len - hold < Math.max(1.5, by)) no(`leaves ${(len - hold).toFixed(1)} m of ${r.id} to take up the shift; it needs at least ${Math.max(1.5, by).toFixed(1)} m`);
        const line = back ? shifted([...pts].reverse(), to, hold) : shifted(pts, to, hold), old = back ? [...pts].reverse() : pts, box = boundsOf([...line, ...old]);
        offHomes(r.id, line);
        const along = (l: XZ[], fn: (a: XZ, c: XZ) => boolean) => l.some((c, i) => i > 0 && fn(l[i - 1], c));
        for (const o of shellsNear(box)) {
          if (o.b.id === b.id) continue;
          const ring = o.b.polygon[0];
          if (gapTo(ring, was[0], was[1]) < d || gapTo(ring, to[0], to[1]) < gapTo(foot, to[0], to[1])) no(`${r.id} leads to ${o.b.name || o.b.id}`);
          if (along(line, (a, c) => lineGap(ring, a, c) === 0) && !along(old, (a, c) => lineGap(ring, a, c) === 0)) no(`would run through ${o.b.name || o.b.id}`);
        }
        for (const { a: z } of keptAreas(box)) if (along(line, (a, c) => lineGap(z.polygon[0], a, c) === 0) && !along(old, (a, c) => lineGap(z.polygon[0], a, c) === 0)) no(`would run onto ${z.name || `${z.kind} ${z.id}`}`);
        for (const m of data.roads ?? []) {
          if (!m || m.id === r.id || !(m.points?.length > 1) || m.tunnel || m.bridge) continue;
          const e = G.edits.get(m.id);
          if (e && !e.to) continue;
          const o = (e?.to as Road | undefined) ?? m;
          if (!meet(box, boundsOf(o.points), 1)) continue;
          if (along(o.points, (a, c) => segDist(was[0], was[1], a, c) < 0.5) || tips(o).some((t) => along(old, (a, c) => segDist(t[0], t[1], a, c) < 0.5 && span(t, old[0]) > 0.5))) no(`${r.id} joins ${o.id} away from its far end`);
          if (along(line, (a, c) => along(o.points, (g, h) => cross(a, c, g, h))) && !along(old, (a, c) => along(o.points, (g, h) => cross(a, c, g, h)))) no(`would cross ${o.name || o.id}`);
        }
        return back ? line.reverse() : line;
      };

      listOf(f.ways, 'ways').forEach((v, i) => attempt(`ways[${i}]`, () => {
        if (!isObj(v) || typeof v.id !== 'string') return no('expected {"id": ..., "surface": ...}');
        only(v, ['id', 'surface', 'smooth', 'end', 'straight', ...WALK_FIELDS]);
        if (!reshapes(v) && v.surface === undefined && v.smooth !== true && v.end === undefined) no('give "surface", "smooth": true, "end", "width", "shift" or "remove": true');
        if (v.end !== undefined && !isPt(v.end)) return no('"end" is an [x, z] point');
        if (v.straight !== undefined && (v.end === undefined || typeof v.straight !== 'number' || !(v.straight >= 0))) no('"straight" is a length in metres and goes with "end"');
        if (v.surface !== undefined && (typeof v.surface !== 'string' || !Object.hasOwn(WAY_SURFACES, v.surface))) no(`"surface" is one of ${Object.keys(WAY_SURFACES).join(', ')}`);
        if (v.smooth !== undefined && typeof v.smooth !== 'boolean') no('"smooth" is true or false');
        const M = index(), any = M.roads.get(v.id) ?? M.ways.get(v.id)?.[0] ?? no(`no mapped way "${v.id}"`);
        if (reshapes(v)) return reshapeWalk(v, { G, key, b, data, no, named: (id) => (M.roads.has(id) ? [any] : M.ways.get(id) ?? []), shells: shellsNear, kept: keptAreas }, (r) => {
          const o = { ...r };
          if (v.surface !== undefined) { o.surface = WAY_SURFACES[v.surface as string]; o.tags = unguessed(o.tags, 'surface'); }
          if (v.end !== undefined) o.points = moveEnd(r, o.points, v.end as XZ, (v.straight as number | undefined) ?? 0);
          if (v.smooth) o.points = rounded(o.points);
          return o;
        });
        const ok = (r: Road) => {
          if ((r.kind !== 'service' && !isWalk(r)) || r.bridge || r.tunnel) no(`${r.id} is ${r.name ? `${r.name}, ` : ''}a ${r.kind} way; only service drives and walks can change`);
          if (v.smooth && r.kind === 'service') no('only walks can be smoothed');
          if (v.end !== undefined && (r.kind !== 'footway' && r.kind !== 'path' || r.tags?.footway === 'sidewalk' || Number(r.layer ?? 0) || r.tags?.covered === 'yes' || r.tags?.indoor === 'yes')) no(`${r.id} keeps its ends; only the end of a footway or path at grade can move`);
        };
        ok(any);
        const l = pieces(v.id).filter((r) => !isWalk(any) || isWalk(r));
        if (v.end !== undefined && l.length > 1) no(`"end" moves one piece; name it, such as ${l[0].id}`);
        const next = l.map((r): Road => {
          ok(r); offHomes(r.id, r.points);
          const was = G.edits.get(r.id);
          if (was && (was.by !== key || !was.to || isSplit(G, r.id))) free(r.id);
          const o = { ...((was?.to as Road | undefined) ?? r) };
          if (v.surface !== undefined) { o.surface = WAY_SURFACES[v.surface as string]; o.tags = unguessed(o.tags, 'surface'); }
          if (v.end !== undefined) o.points = moveEnd(r, o.points, v.end as XZ, (v.straight as number | undefined) ?? 0);
          if (v.smooth) o.points = rounded(o.points);
          return o;
        });
        for (const r of next) G.edits.set(r.id, { by: key, layer: 'roads', to: r });
        return `${[v.surface !== undefined && `resurfaces in ${v.surface}`, v.end !== undefined && `moves to ${fmt(...(v.end as XZ))} the end of`, v.smooth && 'smooths'].filter(Boolean).join(' and ')} ${l.map((r) => r.id).join(' ')}${rest(v.id, l)}`;
      }));

      if (f.serviceDrops !== undefined) attempt('serviceDrops', () => {
        if (f.serviceDrops !== false) return no('"serviceDrops" can only be false');
        G.unfed.push(b.id);
        return 'leaves out the service drop';
      });

      if (f.frontage !== undefined) attempt('frontage', () => {
        if (typeof f.frontage !== 'string' || !FRONTAGES.includes(f.frontage)) return no(`"frontage" is one of ${FRONTAGES.join(', ')}`);
        if (b.landmark) no('landmarks keep their own frontage');
        const q = boundsOf(foot);
        if (f.frontage !== 'lawn') for (const h of G.kept) if (meet(q, boundsOf(h.ring), 16)) no(`generated paving here could reach the grounds of ${h.name}; use "cover"`);
        G.frontage[b.id] = f.frontage;
        return `sets the generated frontage to ${f.frontage}`;
      });

      const trimmed = (q: Zone) => (q.cut ? ` (trimmed at ${q.cut})` : '');
      const fell = (p: Prop) => { G.felled.set(p.id, p.at); };
      const named = (t: unknown): Prop => {
        let id: unknown = t, at: XZ | undefined;
        if (isObj(t)) {
          id = t.id;
          if (t.at !== undefined) at = isPt(t.at) ? t.at : no('"at" is an [x, z] point');
        }
        if (id !== undefined && typeof id !== 'string') no('"id" must be a string');
        if (id === undefined && !at) no('give a tree id, {"id", "at"} or {"ring"}');
        let p = typeof id === 'string' ? trees.get(id) : undefined;
        if (at) {
          const [x, z] = at, d = (o: Prop) => Math.hypot(o.at[0] - x, o.at[1] - z);
          if (!p || d(p) > 1.5) { spot(x, z); p = local.filter((o) => d(o) <= 1.5).sort((m, o) => d(m) - d(o))[0] ?? no(`no tree within 1.5 m of ${fmt(x, z)}`); }
        }
        if (!p) return no(`no tree "${id}"`);
        spot(p.at[0], p.at[1]);
        return p;
      };
      listOf(f.trees, 'trees').forEach((t, i) => attempt(`trees[${i}]`, () => {
        if (isObj(t) && 'ring' in t) {
          only(t, ['ring', 'trim']);
          const q = outline(t.ring, t.trim), hit = local.filter((p) => holds(q.b, p.at[0], p.at[1]) && inside(q.ring, p.at[0], p.at[1]) && G.open(p.at[0], p.at[1]));
          G.treeRings.push(q); hit.forEach(fell);
          return `removes ${hit.length} tree(s)${hit.length ? ` ${hit.map((p) => p.id).join(' ')}` : ''}${trimmed(q)}`;
        }
        if (isObj(t)) only(t, ['id', 'at']);
        const p = named(t);
        if (G.moved.has(p.id)) no(`${p.id} is moved elsewhere`);
        fell(p);
        return `removes ${p.id} at ${fmt(p.at[0], p.at[1])}`;
      }));

      listOf(f.move, 'move').forEach((t, i) => attempt(`move[${i}]`, () => {
        if (!isObj(t) || !isPt(t.to)) return no('expected {"id": ..., "to": [x, z]}');
        only(t, ['id', 'at', 'to']);
        const p = named(t), [x, z] = t.to, q = boundsOf([t.to]);
        if (G.felled.has(p.id) || G.moved.has(p.id)) no(`${p.id} is already removed or moved`);
        spot(x, z);
        if (G.treeless(x, z)) no(`${fmt(x, z)} is inside a ring that removes trees`);
        for (const s of segs) if (holds(s.b0, x, z, 1) && segDist(x, z, s.a, s.b) < s.half + 0.8) no(`${fmt(x, z)} is within 0.8 m of the curb of ${s.name}`);
        let on = '';
        for (const { r } of waysNear(q)) {
          const drive = isDrivable(r), w = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2);
          for (let j = 1; j < r.points.length; j++) {
            const d = segDist(x, z, r.points[j - 1], r.points[j]);
            if ((drive || r.kind === 'rail' || r.kind === 'steps') && d < w + 0.8) no(`${fmt(x, z)} is on or beside ${r.name || `${r.kind} ${r.id}`}`);
            if (d < w) on = ` (on ${r.kind} ${r.id})`;
          }
        }
        for (const { b: o } of shellsNear(q)) {
          if (gapTo(o.polygon[0], x, z) < 1) no(`${fmt(x, z)} is inside or within 1 m of ${o.name || o.id}`);
          for (const e of o.entrances ?? []) {
            if (!isPt(e?.at)) continue;
            const [fx, fz] = yawForward(e.yaw ?? 0);
            if (segDist(x, z, e.at, [e.at[0] + fx * 4, e.at[1] + fz * 4]) < 1.5) no(`${fmt(x, z)} blocks the door at ${fmt(e.at[0], e.at[1])}`);
          }
        }
        for (const { a } of keptAreas(q)) if (inside(a.polygon[0], x, z)) no(`${fmt(x, z)} is on ${a.name || `${a.kind} ${a.id}`}`);
        const close = ([u, v]: XZ) => Math.hypot(u - x, v - z) < 2;
        const other = local.find((o) => o !== p && !G.felled.has(o.id) && !G.moved.has(o.id) && close(o.at));
        if (other || [...G.moved.values()].some(close)) no(`${fmt(x, z)} is within 2 m of ${other?.id ?? 'another moved tree'}`);
        G.moved.set(p.id, [x, z]);
        return `moves ${p.id} from ${fmt(p.at[0], p.at[1])} to ${fmt(x, z)}${on}`;
      }));

      let edges: Edge[] | undefined;
      listOf(f.clear, 'clear').forEach((c, i) => attempt(`clear[${i}]`, () => {
        if (!isObj(c)) return no('expected {"walls": ...} or {"ring": ...}');
        only(c, ['walls', 'depth', 'ring', 'trim', 'what']);
        if ((c.walls === undefined) === (c.ring === undefined)) no('give either "walls" or "ring"');
        let what: Set<string> | undefined;
        if (c.what !== undefined) {
          what = new Set<string>();
          for (const w of listOf(c.what, 'what')) what.add(typeof w === 'string' && (w === 'plants' || w === 'clutter' || CLUTTER.has(w)) ? w : no(`unknown kind "${w}" in "what"`));
          if (!what.size) no('"what" is empty');
        }
        const said = what ? [...what].join(', ') : 'plants, clutter';
        if (c.ring !== undefined) {
          if (c.depth !== undefined) no('"depth" goes with "walls"');
          const q = outline(c.ring, c.trim);
          G.addClearing({ ...q, what });
          return `clears ${said} in the ring${trimmed(q)}`;
        }
        if (c.trim !== undefined) no('"trim" goes with "ring"');
        const depth = c.depth ?? DEPTH;
        if (typeof depth !== 'number' || !(depth >= 0.5 && depth <= MAX_DEPTH)) return no(`"depth" is 0.5 to ${MAX_DEPTH} m`);
        edges ??= edgesOf(b);
        const picks = Array.isArray(c.walls) && !isPt(c.walls) ? c.walls : [c.walls];
        const chosen = new Set(picks.flatMap((w) => pickWalls(b, edges!, w)));
        if (!chosen.size) no('"walls" is empty');
        for (const e of chosen) { const ring = strip(e, depth); G.addClearing({ ring, b: boundsOf(ring), own: b.id, what }); }
        return `clears ${said} along ${chosen.size} wall(s)`;
      }));

      const covers = listOf(f.cover, 'cover');
      if (covers.length > MAX_COVERS) no(`"cover" has more than ${MAX_COVERS} entries`);
      const mine: { q: Zone; c: LaidCover }[] = [], loose = (v: string) => v === 'gravel' || v === 'mulch';
      let total = 0;
      covers.forEach((c, i) => attempt(`cover[${i}]`, () => {
        if (!isObj(c)) return no('expected {"surface": ..., "ring": ...}');
        only(c, ['surface', 'ring', 'keepTrees', 'border', 'over']);
        const name = c.surface;
        if (typeof name !== 'string' || !(Object.hasOwn(COVERS, name) || finishBase(name))) return no(`"surface" is one of ${[...Object.keys(COVERS), ...Object.keys(FINISHES)].join(', ')}`);
        const q = outline(c.ring), size = Math.abs(ringArea(q.ring)), lawn = name === 'lawn';
        if (total + size > MAX_AREA) no(`cover around one building is limited to ${MAX_AREA} m²`);
        if (c.keepTrees !== undefined && typeof c.keepTrees !== 'boolean') no('"keepTrees" is true or false');
        const border = c.border ?? 0;
        if (typeof border !== 'number' || !(border >= 0 && border <= 0.5)) return no('"border" is 0 to 0.5 m');
        for (const { a } of keptAreas(q.b)) if (overlaps(q.ring, a.polygon[0])) no(`reaches onto ${a.name || `${a.kind} ${a.id}`}`);
        let order = 0;
        const under: LaidCover[] = [];
        for (const o of mine) if (name !== 'bare' && o.c.surface && o.c.surface !== 'grass' && meet(o.q.b, q.b) && overlaps(o.q.ring, q.ring)) {
          if (lawn) no('lawn lies under other cover; list it first or keep the rings apart');
          const r = o.q.ring, nested = q.ring.every(([x, z]) => inside(r, x, z) && edgeDist(r, x, z) > 0.05) && !o.c.holes.some((h) => overlaps(h, q.ring));
          if (nested) under.push(o.c);
          else if (loose(finishBase(name) ?? name) && !loose(o.c.surface)) no(`${name} lies under paving; list it first, or keep it wholly inside the paving`);
          order = Math.max(order, o.c.order + 1);
        }
        if (order >= LAYERS) no(`at most ${LAYERS} covers may overlap`);
        const over = checkOver(c.over, name, q.ring, size, { G, b, no, shells: shellsNear });
        total += size;
        const trees = c.keepTrees !== false;
        const laid: LaidCover = { id: `${COVER_ID}${key}#${i}`, ring: q.ring, holes: [], surface: finishBase(name) ?? COVERS[name], border: lawn || name === 'bare' ? 0 : border, order, of: b.id, ...finishOf(name), ...over };
        for (const o of under) o.holes.push(q.ring);
        G.addCover(laid); mine.push({ q, c: laid });
        if (!trees) { G.treeRings.push(q); for (const p of local) if (holds(q.b, p.at[0], p.at[1]) && inside(q.ring, p.at[0], p.at[1]) && G.open(p.at[0], p.at[1])) fell(p); }
        return `lays ${Math.round(size)} m² of ${name}${over.over ? ' over the walks there' : ''}`;
      }));

      const aprons = listOf(f.aprons, 'aprons');
      if (aprons.length > MAX_APRONS) no(`"aprons" has more than ${MAX_APRONS} entries`);
      aprons.forEach((v, i) => attempt(`aprons[${i}]`, () => {
        if (!isObj(v) || !isPt(v.from)) return no('expected {"from": [x, z], "width": ...}');
        only(v, ['from', 'width', 'to', 'surface']);
        const from: XZ = [v.from[0], v.from[1]], width = v.width ?? 4, surface = v.surface ?? 'concrete';
        if (typeof width !== 'number' || !(width >= 2.5 && width <= 10)) return no('"width" is 2.5 to 10 m');
        if (surface !== 'concrete' && surface !== 'asphalt' && surface !== 'broom') return no('"surface" is concrete or asphalt, or broom');
        if (v.to !== undefined && !isPt(v.to)) return no('"to" is an [x, z] point on the street');
        spot(from[0], from[1]);
        const aim = (v.to as XZ | undefined) ?? from, half = width / 2;
        let seg: Seg | undefined, to: XZ = from, best = Infinity;
        for (const s of segs) {
          const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], t = Math.max(0, Math.min(1, ((aim[0] - s.a[0]) * dx + (aim[1] - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
          const c: XZ = [s.a[0] + dx * t, s.a[1] + dz * t], d = Math.hypot(aim[0] - c[0], aim[1] - c[1]) - (v.to ? 0 : s.half);
          if (d < best) { best = d; seg = s; to = c; }
        }
        if (!seg || best > (v.to ? 6 : MAX_RUN)) return no(v.to ? `no public street within 6 m of ${fmt(aim[0], aim[1])}` : `no public street within ${MAX_RUN} m of ${fmt(from[0], from[1])}`);
        if (seg.kind === 'busway') no(`${seg.name} is a busway`);
        const len = Math.hypot(to[0] - from[0], to[1] - from[1]), u: XZ = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
        const sl = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]) || 1, along: XZ = [(seg.b[0] - seg.a[0]) / sl, (seg.b[1] - seg.a[1]) / sl];
        const square = Math.abs(u[0] * along[1] - u[1] * along[0]);
        if (square < 0.7) no(`meets ${seg.name} at too shallow an angle`);
        const run = len - seg.half / square;
        if (run < 1) no(`${fmt(from[0], from[1])} is less than 1 m from the curb of ${seg.name}`);
        if (run > MAX_RUN) no(`${seg.name} is ${run.toFixed(1)} m away; an apron runs at most ${MAX_RUN} m`);
        const lean = (u[0] * along[0] + u[1] * along[1]) * Math.sign(u[0] * along[1] - u[1] * along[0]);
        const P = (o: number, d: number): XZ => [from[0] + u[0] * d - u[1] * o, from[1] + u[1] * d + u[0] * o];
        const curb = (o: number) => run + (o * lean) / square;
        const ring = [P(-half, 0), P(half, 0), P(half, Math.max(0.5, curb(half) + 0.5)), P(-half, Math.max(0.5, curb(-half) + 0.5))];
        const q: Zone = { ring, b: boundsOf(ring) };
        const wide = half + APRON_WING + APRON_FLARE, mouth = [P(-wide, curb(-wide) - 4), P(wide, curb(wide) - 4), P(wide, curb(wide) + 0.5), P(-wide, curb(-wide) + 0.5)];
        const far = gapTo(foot, ...P(0, run));
        if (far > REACH) no(`meets ${seg.name} ${far.toFixed(1)} m from the building; the limit is ${REACH} m`);
        for (const h of G.kept) for (const r of [ring, mouth]) if (meet(boundsOf(r), boundsOf(h.ring)) && overlaps(r, h.ring)) no(`reaches onto the grounds of ${h.name} [${h.box.join(', ')}]`);
        const mid = P(0, run - 0.5);
        for (const s of segs) if (s.name !== seg.name && meet(q.b, s.b0) && s.half - lineGap([P(-half, 0), P(half, 0), P(half, Math.max(0.5, curb(half) - 1)), P(-half, Math.max(0.5, curb(-half) - 1))], s.a, s.b) > LAP) no(`crosses ${s.name}`);
        for (const end of [seg.a, seg.b]) {
          const off = Math.abs((end[0] - to[0]) * along[0] + (end[1] - to[1]) * along[1]), arms = segs.filter((s) => [s.a, s.b].some((p) => Math.hypot(p[0] - end[0], p[1] - end[1]) < 0.5));
          if (arms.length > 2 && off < Math.max(...arms.map((s) => s.half)) + 3 + half) no(`too close to the junction at ${fmt(end[0], end[1])}`);
        }
        for (const { r } of waysNear(q.b)) {
          const drive = isDrivable(r);
          if (isPublicRoad(r) || !(drive || r.kind === 'rail' || r.kind === 'steps')) continue;
          const w = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2);
          for (let j = 1; j < r.points.length; j++) if (segDist(mid[0], mid[1], r.points[j - 1], r.points[j]) < w + half * 0.5 || (r.kind !== 'service' && lineGap(ring, r.points[j - 1], r.points[j]) < w)) no(`runs into ${r.name || `${r.kind} ${r.id}`}`);
        }
        const core = [P(-half + 0.3, 0.5), P(half - 0.3, 0.5), P(half - 0.3, Math.max(1, curb(half))), P(-half + 0.3, Math.max(1, curb(-half)))];
        for (const { b: o } of shellsNear(q.b)) if (o !== b && overlaps(core, o.polygon[0])) no(`runs through ${o.name || o.id}`);
        for (const { a } of keptAreas(q.b)) if (overlaps(ring, a.polygon[0])) no(`reaches onto ${a.name || `${a.kind} ${a.id}`}`);
        for (const o of G.mouths) if (meet(o.b, q.b) && overlaps(o.ring, ring)) no('overlaps another apron');
        const edge = half + 0.5, room = [P(-edge, -0.3), P(edge, -0.3), P(edge, curb(edge) + 0.5), P(-edge, curb(-edge) + 0.5)], clear: Zone = { ring: room, b: boundsOf(room) };
        for (const [t, [x, z]] of G.moved) if (inside(room, x, z)) no(`${t} was moved onto it`);
        const id = `${COVER_ID}${key}/a${i}`;
        G.aprons.push({ id, from, to, half });
        const finish = v.surface === undefined ? metFinish(G, b.id, from, u, half, run) : finishOf(surface);
        G.addCover({ id, ring, holes: [], surface: finishBase(surface) ?? surface, border: 0, order: LAYERS, of: b.id, ...finish });
        G.mouths.push(clear); G.addClearing(clear); G.treeRings.push(clear);
        const hit = local.filter((p) => !G.felled.has(p.id) && !G.moved.has(p.id) && holds(clear.b, p.at[0], p.at[1]) && inside(room, p.at[0], p.at[1]) && G.open(p.at[0], p.at[1]));
        hit.forEach(fell);
        return `lays a ${run.toFixed(1)} m ${finish.finish ?? surface} apron to ${seg.name} at ${fmt(...P(0, run))}${hit.length ? `, removing ${hit.map((p) => p.id).join(' ')}` : ''}`;
      }));

      const ramps = listOf(f.ramps, 'ramps');
      if (ramps.length > MAX_RAMPS) no(`"ramps" has more than ${MAX_RAMPS} entries`);
      ramps.forEach((v, i) => attempt(`ramps[${i}]`, () => {
        if (!isObj(v) || !isPt(v.from) || !isPt(v.to)) return no('expected {"from": [x, z], "to": [x, z], "depth": ...}');
        only(v, ['from', 'to', 'width', 'depth', 'landing', 'surface', 'open']);
        const from: XZ = [v.from[0], v.from[1]], to: XZ = [v.to[0], v.to[1]], width = v.width ?? 4, depth = v.depth, landing = v.landing ?? 0, surface = v.surface ?? 'concrete', open = v.open ?? false;
        if (typeof width !== 'number' || !(width >= 1.2 && width <= 8)) return no('"width" is 1.2 to 8 m');
        if (typeof depth !== 'number' || !(depth >= 0.3 && depth <= 3)) return no('"depth" is 0.3 to 3 m');
        if (surface !== 'concrete' && surface !== 'asphalt') return no('"surface" is concrete or asphalt');
        if (typeof open !== 'boolean') return no('"open" is true or false');
        const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (len < 2 || len > MAX_RAMP + RAMP_UNDER - RAMP_IN) no(`a ramp runs 2 to ${MAX_RAMP} m`);
        if (typeof landing !== 'number' || !(landing >= 0 && landing <= len - 1.5)) return no('"landing" leaves at least 1.5 m of slope');
        if (depth / (len - landing) > 0.35) no('steeper than 35%; lengthen the ramp or make it shallower');
        const u: XZ = [(to[0] - from[0]) / len, (to[1] - from[1]) / len], half = width / 2;
        const P = (o: number, d: number): XZ => [from[0] + u[0] * d - u[1] * o, from[1] + u[1] * d + u[0] * o];
        const slab = (w: number, a: number, c: number) => [P(-w, a), P(w, a), P(w, c), P(-w, c)];
        const ring = slab(half, 0, len), q = outline(ring), room = slab(half + 0.8, -0.3, len + 0.8), clear: Zone = { ring: room, b: boundsOf(room) };
        for (const h of G.kept) if (meet(clear.b, boundsOf(h.ring)) && overlaps(room, h.ring)) no(`too close to the grounds of ${h.name} [${h.box.join(', ')}]`);
        for (const { r } of waysNear(q.b)) {
          const drive = isDrivable(r), w = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2), keep = isPublicRoad(r) ? w + 3.5 : w;
          const body = slab(half, Math.min(1.5, len / 3), len);
          for (let j = 1; j < r.points.length; j++) if (lineGap(isPublicRoad(r) ? ring : body, r.points[j - 1], r.points[j]) < keep - (isPublicRoad(r) ? 0 : 0.3)) no(`runs into ${r.name || `${r.kind} ${r.id}`}`);
        }
        let under = 0;
        for (const { b: o } of shellsNear(q.b)) {
          if (o !== b) { if (overlaps(room, o.polygon[0])) no(`too close to ${o.name || o.id}`); continue; }
          if (inside(foot, from[0], from[1])) no('"from" lies inside the building');
          for (let d = 0; d < len - RAMP_IN; d += 0.5) if (inside(foot, ...P(0, d))) { under = len - d; break; }
        }
        if (under) {
          if (under > RAMP_UNDER + 0.01) no(`${under.toFixed(1)} m of the ramp lies inside the building; the limit is ${RAMP_UNDER} m`);
          if (landing < under - RAMP_IN) no(`only the last ${RAMP_IN} m of a ramp's slope may run into the building; a "landing" of at least ${(under - RAMP_IN).toFixed(1)} m carries it up to ${RAMP_UNDER} m in`);
          const holes = b.polygon.slice(1), w = half - 0.1, deep = slab(w, len - under + 1, len);
          const held = (x: number, z: number) => inPolygon(b.polygon, x, z);
          for (let d = len - under + 1; d < len + 0.5; d += 0.5) for (const o of [-w, 0, w]) if (!held(...P(o, Math.min(d, len)))) no('a ramp this far into the building must stay inside its footprint');
          if (holes.some((h) => overlaps(deep, h)) || foot.some(([x, z]) => inside(deep, x, z))) no('a ramp this far into the building must stay inside its footprint');
        }
        if (len - Math.max(0, under - RAMP_IN) > MAX_RAMP) no(`a ramp runs 2 to ${MAX_RAMP} m, not counting a landing more than ${RAMP_IN} m inside the building`);
        for (const { a } of keptAreas(q.b)) if (overlaps(ring, a.polygon[0])) no(`reaches onto ${a.name || `${a.kind} ${a.id}`}`);
        for (const o of G.mouths) if (meet(o.b, clear.b) && overlaps(o.ring, room)) no('overlaps an apron or another ramp');
        for (const [t, [x, z]] of G.moved) if (inside(room, x, z)) no(`${t} was moved onto it`);
        G.ramps.push({ id: `${COVER_ID}${key}/r${i}`, from, to, half, depth, landing, surface, open });
        G.mouths.push(clear); G.addClearing(clear); G.treeRings.push(clear);
        const hit = local.filter((p) => !G.felled.has(p.id) && holds(clear.b, p.at[0], p.at[1]) && inside(room, p.at[0], p.at[1]) && G.open(p.at[0], p.at[1]));
        hit.forEach(fell);
        return `sinks a ${len.toFixed(1)} m ramp ${depth} m deep${hit.length ? `, removing ${hit.map((p) => p.id).join(' ')}` : ''}`;
      }));

      if (f.terraces !== undefined) layTerraces(f.terraces, { G, key, b, data, prefix: COVER_ID, attempt, no, outline, ways: waysNear, shells: shellsNear, kept: keptAreas });
      if (f.doorAccess !== undefined) layAccess(f.doorAccess, { G, b, data, attempt, no, spot, ways: waysNear, shells: shellsNear });
      if (f.cuts !== undefined) layCuts(f.cuts, {
        b, terrain: data.terrain, attempt, no,
        place: (ring) => { outline(ring); },
        ways: (q) => waysNear(q).map((o) => o.r),
        shells: (q) => shellsNear(q).map((o) => o.b),
        kept: (q) => keptAreas(q).map((o) => o.a),
        taken: (ring) => { const q = boundsOf(ring); return G.mouths.some((o) => meet(o.b, q) && overlaps(o.ring, ring)); },
        find: (id) => { const M = index(), r = M.roads.get(id); return { roads: r ? [r] : M.ways.get(id) ?? [], area: M.areas.get(id), prop: M.props.get(id) }; },
        mayDrop: (p) => !p.landmark && (isBarrier(p) || isSmall(p) || isGuessed(p) || p.kind === 'lamp'),
        drop: (layer, id) => { G.edits.set(id, { by: key, layer }); },
        add: (site) => { G.cuts.push(site); },
        clear: (ring) => {
          const clear: Zone = { ring, b: boundsOf(ring) };
          G.mouths.push(clear); G.addClearing(clear); G.treeRings.push(clear);
          for (const p of local) if (holds(clear.b, p.at[0], p.at[1]) && inside(ring, p.at[0], p.at[1]) && G.open(p.at[0], p.at[1])) fell(p);
        },
      });

      const hedges = listOf(f.hedges, 'hedges');
      if (hedges.length > MAX_HEDGES) no(`"hedges" has more than ${MAX_HEDGES} entries`);
      let run = 0;
      hedges.forEach((h, i) => attempt(`hedges[${i}]`, () => {
        if (!isObj(h)) return no('expected {"path": [[x, z], ...]}');
        only(h, ['path', 'height', 'width']);
        const path = h.path, height = h.height ?? 1, width = h.width ?? 0.9;
        if (!Array.isArray(path) || path.length < 2 || path.length > 20 || !path.every(isPt)) return no('"path" is a list of 2 to 20 [x, z] points');
        if (typeof height !== 'number' || !(height >= 0.4 && height <= 2.5)) return no('"height" is 0.4 to 2.5 m');
        if (typeof width !== 'number' || !(width >= 0.5 && width <= 1.5)) return no('"width" is 0.5 to 1.5 m');
        let len = 0;
        for (let k = 1; k < path.length; k++) len += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
        if (len < 1) no('a hedge is at least 1 m long');
        if (run + len > MAX_HEDGE) no(`hedges around one building are limited to ${MAX_HEDGE} m`);
        const q = boundsOf(path), half = width / 2;
        const cross1 = waysNear(q), close = shellsNear(q);
        for (let k = 1; k < path.length; k++) {
          const a = path[k - 1], c = path[k], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.5));
          for (let m = 0; m <= n; m++) {
            const x = a[0] + ((c[0] - a[0]) * m) / n, z = a[1] + ((c[1] - a[1]) * m) / n;
            spot(x, z);
            if (G.onApron(x, z)) no(`${fmt(x, z)} is on an apron or ramp`);
            if (G.terraces.length) { const t = offTerrace(G, x, z, half); if (t) no(`${fmt(x, z)} ${t}`); }
            if (G.access.length) { const w = onAccess(G, x, z, half); if (w) no(`${fmt(x, z)} ${w}`); }
            for (const { r } of cross1) {
              const w = Math.max(isDrivable(r) ? 1.25 : 0.4, (r.width || (isDrivable(r) ? 7 : 2)) / 2);
              for (let j = 1; j < r.points.length; j++) if (segDist(x, z, r.points[j - 1], r.points[j]) < w + half * 0.6) no(`${fmt(x, z)} is on ${r.name || `${r.kind} ${r.id}`}`);
            }
            for (const { b: o } of close) {
              if (gapTo(o.polygon[0], x, z) < half * 0.6) no(`${fmt(x, z)} is inside or against ${o.name || o.id}`);
              for (const e of o.entrances ?? []) {
                if (!isPt(e?.at) || (o.id === b.id && G.access.length && waived(G, b.id, e.at))) continue;
                const [fx, fz] = yawForward(e.yaw ?? 0), out: XZ = [e.at[0] + fx * 4, e.at[1] + fz * 4];
                if (segDist(x, z, e.at, out) < 1.2 + half) no(`${fmt(x, z)} blocks the door at ${fmt(e.at[0], e.at[1])}`);
              }
            }
          }
        }
        run += len;
        G.hedges.push({ id: `${COVER_ID}${key}/h${i}`, path: path.map(([x, z]) => [x, z]), height, width, b: q });
        for (let k = 1; k < path.length; k++) {
          const a = path[k - 1], c = path[k], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
          if (l < 0.3) continue;
          const ring = strip({ a, b: c, d: [(c[0] - a[0]) / l, (c[1] - a[1]) / l], n: [-(c[1] - a[1]) / l, (c[0] - a[0]) / l], len: l }, half + 0.6, half + 0.6);
          G.addClearing({ ring, b: boundsOf(ring) });
        }
        return `plants ${len.toFixed(1)} m of hedge`;
      }));
      if (f.objects !== undefined) layObjects(f.objects, { G, key, b, data, attempt, no, spot, outline, ways: waysNear, shells: shellsNear, trees: local });
      if (f.plants !== undefined) layPlants(f.plants, { G, key, b, data, attempt, no, spot, outline, ways: waysNear, shells: shellsNear, trees: local });
    });
  }
  return G;
}

export function surveyGrounds(data: WorldData, id: string) {
  const b = data.buildings.find((q) => q.id === id);
  if (!b) return undefined;
  const G = resolveGrounds(data, { survey: { building: id } }), foot = b.polygon[0], q = boundsOf(foot), r1 = (v: number) => Math.round(v * 10) / 10;
  const face = (n: XZ) => Object.keys(COMPASS)[(Math.round((Math.atan2(n[0], -n[1]) * 4) / Math.PI) + 8) % 8];
  return {
    refused: G.reports[0].refused,
    walls: edgesOf(b).filter((e) => e.len >= 2).map((e) => ({ faces: face(e.n), from: e.a, to: e.b, length: r1(e.len) })),
    trees: data.props.filter(isTree).filter((p) => holds(q, p.at[0], p.at[1], REACH)).map((p) => ({ id: p.id, at: p.at, height: p.height, away: r1(gapTo(foot, p.at[0], p.at[1])), locked: G.homeAt(...p.at)?.name ?? G.roadAt(...p.at)?.name })).filter((t) => t.away <= REACH).sort((m, o) => m.away - o.away),
    homes: G.kept.filter((h) => meet(q, boundsOf(h.ring), REACH)).map((h) => ({ name: h.name, box: h.box })),
    features: ([
      ...(data.roads ?? []).filter((r) => r.kind === 'service' && r.points?.length > 1 && meet(q, boundsOf(r.points), REACH)).map((r) => ({ id: r.id, kind: r.tags?.service ?? 'service', width: r.width, points: r.points })),
      ...(data.roads ?? []).filter((r) => r.kind === 'steps' && r.points?.length > 1 && meet(q, boundsOf(r.points), STEPS_AT) && resolveGrounds(data, { survey: { building: id, remove: [r.id] } }).edits.has(r.id)).map((r) => ({ id: r.id, kind: 'steps', width: r.width, points: r.points })),
      ...(data.areas ?? []).filter((a) => AREAS.has(a.kind) && !a.landmark && a.polygon?.[0]?.length >= 3 && meet(q, boundsOf(a.polygon[0]), REACH)).map((a) => ({ id: a.id, kind: a.kind, m2: Math.round(Math.abs(ringArea(a.polygon[0]))), ring: a.polygon[0] })),
      ...data.props.filter((p) => isBarrier(p) && !p.landmark && meet(q, boundsOf(p.points!), REACH)).map((p) => ({ id: p.id, kind: p.kind, height: p.height, points: p.points })),
      ...data.props.filter((p) => (isGuessed(p) || isSmall(p)) && gapTo(foot, p.at[0], p.at[1]) <= REACH).map((p) => ({ id: p.id, kind: p.kind, at: p.at })),
    ] as { id: string; points?: XZ[]; ring?: XZ[] }[]).flatMap((o) => {
      const pts = o.points ?? o.ring;
      if (!pts) return [o];
      const ds = pts.map(([x, z]) => gapTo(foot, x, z)), lo = Math.min(...pts.map((p, i) => lineGap(foot, pts[Math.max(0, i - 1)], p))), hi = Math.max(...ds);
      return lo > REACH ? [] : [{ ...o, away: r1(lo), ...(hi > REACH + SLACK ? { locked: `reaches ${r1(hi)} m away` } : {}) }];
    }),
    walks: (data.roads ?? []).filter((r) => r.points?.length > 1 && isWalk(r) && !r.bridge && !r.tunnel && meet(q, boundsOf(r.points), REACH)).filter((r) => r.points.every(([x, z]) => gapTo(foot, x, z) <= REACH + SLACK) && r.points.some((p, i) => lineGap(foot, r.points[Math.max(0, i - 1)], p) <= REACH)).map((r) => ({ id: r.id, kind: r.kind, width: r.width, surface: r.surface, points: r.points })),
    roads: (data.roads ?? []).filter(isPublicRoad).filter((r) => meet(q, boundsOf(r.points), REACH)).map((r) => ({ id: r.id, name: r.name || r.id, halfWidth: r1(Math.max(1.25, (r.width || 7) / 2)), points: r.points })),
  };
}

export function furnitureNear(data: WorldData, id: string, items: { kind: string; x: number; z: number }[], dressed = false) {
  const b = data.buildings.find((q) => q.id === id);
  if (!b) return [];
  const G = resolveGrounds(data, { survey: { building: id } }), foot = b.polygon[0], q = boundsOf(foot), r1 = (v: number) => Math.round(v * 10) / 10;
  if (G.reports[0].refused.length) return [];
  return items.filter((it) => (dressed ? DRESSING : FURNITURE).has(it.kind) && holds(q, it.x, it.z, REACH) && gapTo(foot, r1(it.x), r1(it.z)) <= REACH && G.open(r1(it.x), r1(it.z))).map((it) => ({ kind: dressed ? DRESSED + it.kind : it.kind, at: [r1(it.x), r1(it.z)] }));
}

type Files = Record<string, unknown>;
type NodeLike = { getBuiltinModule?(name: string): unknown };
const keyOf = (path: string) => /zz-showcase-([^/]+)\/grounds\.json$/.exec(path)?.[1] ?? path;

function fromBundle(): Files | undefined {
  try {
    const found = import.meta.glob<unknown>('../districts/zz-showcase-*/grounds.json', { eager: true, import: 'default' });
    return Object.fromEntries(Object.entries(found).map(([p, v]) => [keyOf(p), v]));
  } catch { return undefined; }
}

function fromDisk(): Files {
  const proc = (globalThis as { process?: NodeLike }).process;
  if (!proc?.getBuiltinModule) return {};
  const fs = proc.getBuiltinModule('node:fs') as { existsSync(f: URL): boolean; readdirSync(d: URL): string[]; readFileSync(f: URL, e: 'utf8'): string };
  const dir = new URL('../districts/', import.meta.url), out: Files = {};
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir)) {
    const f = new URL(`${d}/grounds.json`, dir);
    if (!d.startsWith('zz-showcase-') || !fs.existsSync(f)) continue;
    try { out[d.slice(12)] = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (error) { out[d.slice(12)] = { error }; }
  }
  return out;
}

let files: Files | undefined, forced = false, cache = new WeakMap<object, ResolvedGrounds | null>();

export function setGroundsFiles(f?: Files) { files = f; forced = !!f; cache = new WeakMap(); }

export function groundsOf(data: WorldData): ResolvedGrounds | undefined {
  if (!data) return undefined;
  let g = cache.get(data);
  if (g === undefined) {
    files ??= fromBundle() ?? fromDisk();
    g = null;
    if (Object.keys(files).length && (forced || (!data.manifest?.fixture && !off()))) {
      g = resolveGrounds(data, files);
      if (!forced) for (const r of g.reports) for (const m of r.refused) console.warn(`grounds ${r.key}: refused ${m}`);
    }
    cache.set(data, g);
  }
  return g ?? undefined;
}
export const applyGrounds = (data: WorldData) => groundsOf(data)?.apply(data);
function off() {
  const q = new URLSearchParams((globalThis as { location?: { search?: string } }).location?.search ?? '');
  return q.has('raw') || (q.get('skip') ?? '').split(',').includes('grounds');
}
