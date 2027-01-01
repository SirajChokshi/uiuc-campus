import { COVER_ID, groundsOf } from '../../core/building-grounds.ts';
import type { Area, Building, Entrance, Road, WorldData, XZ } from '../../core/data.ts';
import { SpatialHash, boundsOf, inPolygon, isDrivable, ringArea, yawForward, type Geo } from '../../core/geo.ts';
import { homeApproach } from '../homes/approach.ts';
import type { WallFace } from '../buildings/api.ts';
import type { PlantSpot, TreeInfo } from '../nature/api.ts';
import type { Planting } from './terrainfix/bakes/bed-gaps.ts';
import type { Storefront } from '../signage/api.ts';
import type { AlleyFurniture, ParkingStall, StreetProp, TreeGrates } from '../world/api.ts';
import { boxOf, gapTo, onRect, overlap, reachOf, rect, segGap, type Rect } from './geom.ts';

export interface Env {
  data: WorldData;
  geo: Geo;
  seed: number;
  groundY(x: number, z: number): number;
  surfaceAt(x: number, z: number): string;
  stalls?(x: number, z: number, r: number): ParkingStall[];
  props?(x: number, z: number, r: number): StreetProp[];
  anchors?(x: number, z: number, r: number): { x: number; z: number }[];
  trees?(x: number, z: number, r: number): TreeInfo[];
  beds?(b: Building): readonly PlantSpot[];
  planting?(b: Building): Planting;
  entrances?(b: Building): Entrance[];
  walls?(id: string): WallFace[] | undefined;
  warmWalls?(id: string): boolean;
  fronts?(b: Building): Storefront[];
  frontsNear?(x: number, z: number, r: number): Storefront[];
  authored?(b: Building): boolean;
  keep?: { x: number; z: number; r: number }[];
  stops?: XZ[];
  patches?: readonly { id?: string; polygon: XZ[][]; clear: boolean; trees?: boolean }[];
  taken?(x: number, z: number, r: number): readonly PlantSpot[];
  grates?: Pick<TreeGrates, 'spot' | 'has'>;
  alleys?: AlleyFurniture;
}

const THING: [RegExp, number, number][] = [
  [/bike_shelter/, 9, 6], [/share|motorcycle/, 7, 7], [/rack|bicycle/, 6, 4.5], [/bench/, 2.4, 1.8], [/picnic|cafe_table/, 3.2, 3.2],
  [/fountain|tower/, 6, 6], [/pylon/, 9, 9], [/sculpture|statue|installation|notice|info_board|building_sign/, 3.4, 2.6],
  [/gate|parking_entrance|chain/, 7, 7], [/dumpster|asset/, 3, 3], [/cabinet|planter|kiosk|charger|charging|give_box|repair/, 2, 2],
  [/meter|bollard|pole|lamp/, 0.7, 0.7], [/./, 1.1, 1.1],
];
const THINGS = new Map<string, [number, number]>();
const thingSize = (k: string) => {
  let v = THINGS.get(k);
  if (!v) { const t = THING.find(([re]) => re.test(k))!; THINGS.set(k, (v = [t[1], t[2]])); }
  return v;
};

export const isStreet = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel;
export const isAlley = (r: Road) => r.kind === 'service' && r.tags?.service === 'alley';
const isCrossing = (r: Road) => r.tags?.footway === 'crossing' || (!!r.tags?.crossing && r.tags.crossing !== 'no' && !isDrivable(r));
const hidden = (r: Road) => !!r.tunnel || r.tags?.indoor === 'yes';
export const halfWidth = (r: Road) => Math.max(isDrivable(r) ? 1.25 : 0.4, (r.width || (isDrivable(r) ? 7 : 2)) / 2);
export const WALKABLE = /sidewalk|concrete|paver|brick|limestone|stone/;
const NEVER = /water|sand|track/;

type Seg = { ax: number; az: number; bx: number; bz: number; r: number };
type Disc = { x: number; z: number; r: number };
const pt = (x: number, z: number, r = 0) => ({ minX: x - r, minZ: z - r, maxX: x + r, maxZ: z + r });

function doorway(at: XZ, yaw: number, half: number, reach: number): Rect {
  const [fx, fz] = yawForward(yaw);
  return rect(at[0] + fx * (reach / 2 - 1), at[1] + fz * (reach / 2 - 1), yaw, half * 2, reach + 2);
}

export function doorRoom(b: Building, e: Entrance, authored = false): Rect {
  const tag = `${e.kind ?? ''} ${e.treatment ?? ''}`, half = (e.width ?? 1.2) / 2;
  if (authored) return doorway(e.at, e.yaw ?? 0, e.main ? 5 : 3, e.main ? 14 : 8);
  if (/garage|loading|gate/.test(tag) || e.door === 'overhead') return doorway(e.at, e.yaw ?? 0, Math.max(1.8, half) + 1, 8);
  if (/portico/.test(tag)) return doorway(e.at, e.yaw ?? 0, Math.max(6, half + 2), 12);
  if (/porch/.test(tag)) return doorway(e.at, e.yaw ?? 0, Math.max(3.5, half + 2), 7);
  const big = !/house|residential/.test(b.kind);
  const side = Math.max(half + 1.2, e.main ? (big ? 3.5 : 2.5) : 1.8) + (e.ramp ? 3 : 0);
  return doorway(e.at, e.yaw ?? 0, side, (e.main ? (big ? 10 : 8) : 5) + (e.steps ?? 0) * 0.3);
}

function frontRoom(f: Storefront): Rect[] {
  const out: Rect[] = [];
  if (f.mode === 'kiosk') return [rect(f.center[0], f.center[1], f.yaw, f.width + 6, 10)];
  const deep = f.business.patio ? 7 : 3.5;
  if (f.mode !== 'wall') out.push(doorway(f.center, f.yaw, f.width / 2 + 0.6, deep));
  else out.push(doorway(f.center, f.yaw, f.width / 2 + 0.5, 1.5));
  out.push(doorway(f.door, f.yaw, 1.8, 6));
  for (const c of f.cover ?? []) if (c.bottom - f.y < 3) out.push(c.bottom === c.top ? rect(c.center[0], c.center[1], c.yaw, c.width + 2, 2.5) : doorway(c.center, c.yaw, c.width / 2 + 0.5, 2.5));
  return out;
}

export interface Allowance {
  host?: Building;
  want?: 'hard' | 'soft';
  jamb?: boolean;
  slim?: boolean;
  edge?: boolean;
  service?: boolean;
  pad?: number;
}

export class Site {
  readonly env: Env;
  private areas = new SpatialHash<Area>(64);
  private segs = new SpatialHash<Seg>(32);
  private discs = new SpatialHash<Disc>(32);
  private rooms = new SpatialHash<Rect>(32);
  private nodes = new SpatialHash<Disc>(32);
  private roads = new SpatialHash<{ r: Road; i: number }>(32);
  private seen = new Set<string>();
  private laid = new SpatialHash<XZ[][]>(32);
  private lots = new Map<string, boolean>();

  constructor(env: Env) {
    this.env = env;
    const d = env.data;
    for (const a of d.areas ?? []) {
      if (!(a.polygon?.[0]?.length > 2) || a.kind === 'grass') continue;
      if (a.kind === 'other' && !/railway|quarry|brownfield/.test(a.tags?.landuse ?? '') && !/playground|swimming/.test(a.tags?.leisure ?? '') && !a.landmark) continue;
      if (a.kind === 'parking' && /underground/.test(a.tags?.parking ?? '')) continue;
      this.areas.insert(a, boundsOf(a.polygon[0]));
    }
    for (const p of env.patches ?? []) if (p.id?.startsWith(COVER_ID)) continue; else if (p.clear && !p.trees) this.areas.insert({ id: '', kind: 'track', polygon: p.polygon }, boundsOf(p.polygon[0]));
    else if (p.trees) this.laid.insert(p.polygon, boundsOf(p.polygon[0]));

    const ends = new Map<string, { x: number; z: number; n: number; w: number; major: number }>();
    for (const r of d.roads ?? []) {
      if (!r.points || r.points.length < 2 || hidden(r)) continue;
      for (let i = 0; i + 1 < r.points.length; i++) this.roads.insert({ r, i }, boundsOf([r.points[i], r.points[i + 1]]));
      if (!isDrivable(r)) continue;
      for (const p of [r.points[0], r.points[r.points.length - 1]]) {
        const k = `${Math.round(p[0])},${Math.round(p[1])}`;
        let e = ends.get(k);
        if (!e) ends.set(k, (e = { x: p[0], z: p[1], n: 0, w: 0, major: 0 }));
        e.n++; e.w = Math.max(e.w, halfWidth(r)); if (r.kind !== 'service') e.major++;
      }
    }
    for (const e of ends.values()) if (e.n >= 3 && e.major >= 1) this.nodes.insert({ x: e.x, z: e.z, r: e.w + (e.major >= 3 ? 7 : 3) }, pt(e.x, e.z, e.w + 7));

    for (const s of [...(d.transit?.stops ?? []).map((s) => s.at), ...(env.stops ?? [])]) this.disc(s[0], s[1], 7);
    if (d.manifest?.spawn) this.disc(d.manifest.spawn.at[0], d.manifest.spawn.at[1], 4);
    for (const k of env.keep ?? []) this.disc(k.x, k.z, k.r);
    for (const p of d.places ?? []) if (p.at && /memorial|monument|attraction/.test(p.kind) && !p.buildingId) this.disc(p.at[0], p.at[1], 10);

    for (const p of d.props ?? []) {
      if (p.points?.length) {
        if (/power_line|cable/.test(p.kind)) continue;
        const r = /hedge/.test(p.kind) ? 0.9 : 0.45;
        for (let i = 0; i + 1 < p.points.length; i++) {
          const [ax, az] = p.points[i], [bx, bz] = p.points[i + 1];
          this.segs.insert({ ax, az, bx, bz, r }, { minX: Math.min(ax, bx) - r, maxX: Math.max(ax, bx) + r, minZ: Math.min(az, bz) - r, maxZ: Math.max(az, bz) + r });
        }
        continue;
      }
      if (!p.at) continue;
      const [x, z] = p.at;
      if (/cross/.test(p.kind)) this.disc(x, z, 6);
      else if (p.kind === 'tree') { if (!env.trees) this.disc(x, z, 1); }
      else if (/mural/.test(p.kind)) this.disc(x, z, Math.max(6, (p.radius ?? 0) + 2));
      else if (/shelter|bus_stop/.test(p.kind)) this.disc(x, z, 6);
      else if (p.landmark) this.disc(x, z, (p.radius ?? 3) + 4);
      else if (!env.props || /gate|entrance|chain|motorcycle|share|manhole|billboard/.test(p.kind)) {
        this.thing(p.kind, x, z, p.yaw ?? 0, p.radius);
      }
      const cap = parseInt(p.tags?.capacity ?? '') || 0;
      if (cap > 12 && /rack/.test(p.kind)) this.room(rect(x, z, p.yaw ?? 0, Math.min(16, cap * 0.8), cap > 40 ? 10 : 5));
    }
    for (const f of env.alleys?.fences ?? []) for (let i = 1; i < f.length; i++) {
      const [ax, az] = f[i - 1], [bx, bz] = f[i];
      this.segs.insert({ ax, az, bx, bz, r: 0.45 }, { minX: Math.min(ax, bx) - 0.45, maxX: Math.max(ax, bx) + 0.45, minZ: Math.min(az, bz) - 0.45, maxZ: Math.max(az, bz) + 0.45 });
    }
    for (const p of env.alleys?.taken ?? []) this.room(rect(p.x, p.z, p.yaw, p.w + 0.5, p.d + 0.5));
    for (const b of d.buildings ?? []) for (const p of b.parts ?? []) if (p.minHeight > 2 && p.polygon?.[0]?.length > 2) this.areas.insert({ id: '', kind: 'track', polygon: p.polygon }, boundsOf(p.polygon[0]));
    if (!env.fronts) for (const b of d.businesses ?? []) if (b.at && !(b.level && b.level > 0) && !/interior|upper|basement/.test(b.storefront ?? ''))
      this.room(b.yaw !== undefined ? doorway(b.at, b.yaw, (b.frontageWidth ?? 7) / 2 + 0.5, b.patio ? 7 : 4) : rect(b.at[0], b.at[1], 0, 8, 8));
  }

  paved(x: number, z: number) { for (const p of this.laid.at(x, z) ?? []) if (inPolygon(p, x, z)) return true; return false; }

  private disc(x: number, z: number, r: number) { this.discs.insert({ x, z, r }, pt(x, z, r)); }
  private room(r: Rect) { this.rooms.insert(r, boxOf(r)); }
  private thing(kind: string, x: number, z: number, yaw: number, radius?: number) {
    if (radius && radius > 0) { this.disc(x, z, Math.min(radius, 25) + 0.6); return; }
    const [w, d] = thingSize(kind);
    this.room(rect(x, z, yaw, w + 0.4, d + 0.4));
  }

  private gather(x: number, z: number, R: number) {
    const C = 48, E = this.env;
    for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++) for (let j = Math.floor((z - R) / C); j <= Math.floor((z + R) / C); j++) {
      const k = `${i},${j}`;
      if (this.seen.has(k)) continue;
      this.seen.add(k);
      const cx = (i + 0.5) * C, cz = (j + 0.5) * C, mine = (a: number, b: number) => Math.floor(a / C) === i && Math.floor(b / C) === j;
      for (const p of E.props?.(cx, cz, 34.1) ?? []) if (p.kind !== 'tree' && mine(p.x, p.z)) this.thing(p.kind, p.x, p.z, p.yaw, p.radius);
      for (const a of E.anchors?.(cx, cz, 34.1) ?? []) if (mine(a.x, a.z)) this.disc(a.x, a.z, 1.2);
      for (const f of E.frontsNear?.(cx, cz, 34.1) ?? []) if (!f.buildingId && (mine(f.center[0], f.center[1]) || mine(f.door[0], f.door[1]))) for (const r of frontRoom(f)) this.room(r);
    }
  }

  entrances(b: Building) {
    try { return this.env.entrances?.(b) ?? b.entrances ?? []; } catch { return b.entrances ?? []; }
  }

  areaAt(x: number, z: number) {
    let found: Area | undefined;
    for (const a of this.areas.at(x, z) ?? []) if (inPolygon(a.polygon, x, z)) { if (a.kind !== 'park' && a.kind !== 'parking' && a.kind !== 'plaza') return a; found = a; }
    return found;
  }

  private ways(r: Rect, slim: boolean, edge = false): boolean {
    for (const { r: w, i } of this.roads.query(r.x, r.z, reachOf(r) + 22)) {
      const [ax, az] = w.points[i], [bx, bz] = w.points[i + 1], hw = halfWidth(w), g = segGap(r, ax, az, bx, bz);
      if (w.kind === 'rail') { if (g < hw + 5) return false; continue; }
      if (isDrivable(w)) {
        if (w.kind === 'service') { if (g < hw + (slim ? 0.05 : isAlley(w) ? 0.35 : 0.6)) return false; continue; }
        if (g < hw + (w.bridge ? 3 : edge ? 0.45 : 0.7)) return false;
        const side = (r.x - ax) * -(bz - az) + (r.z - az) * (bx - ax) > 0 ? 'right' : 'left';
        const walk = w.sidewalk ?? 'both';
        if (!edge && (walk === 'both' || walk === side) && g < hw + (w.kind === 'residential' ? 3.4 : 3.0)) return false;
        continue;
      }
      if (isCrossing(w)) { if (g < hw + 1.5) return false; continue; }
      if (g < (slim ? 0.6 : w.kind === 'steps' ? hw + 1 : w.kind === 'cycleway' ? hw + 0.3 : Math.max(1.0, hw > 2 ? hw - 0.8 : hw + 0.15))) return false;
    }
    return true;
  }

  private doors = new Map<Building, Rect[]>();
  private doorsOf(b: Building) {
    let l = this.doors.get(b);
    if (!l) {
      const hand = !!b.landmark || !!this.env.authored?.(b);
      l = this.entrances(b).filter((e) => e?.at).map((e) => doorRoom(b, e, hand));
      for (const f of this.env.fronts?.(b) ?? []) l.push(...frontRoom(f));
      this.doors.set(b, l);
    }
    return l;
  }

  private otherWall(r: Rect, host?: Building, jamb?: boolean) {
    for (const b of this.env.geo.buildingsNear(r.x, r.z, 16)) {
      const ring = b.polygon?.[0];
      if (!ring) continue;
      if (!(jamb && b === host)) for (const q of this.doorsOf(b)) if (overlap(r, q)) return true;
      if (inPolygon(b.polygon, r.x, r.z) && b !== host) return true;
      const gap = b === host ? 0 : b.landmark || this.env.authored?.(b) ? 4 : b.kind === 'canopy' ? 2 : host ? 0.8 : 1.6;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (gap ? segGap(r, ring[j][0], ring[j][1], ring[i][0], ring[i][1]) < gap : segGap(r, ring[j][0], ring[j][1], ring[i][0], ring[i][1]) === 0) return true;
    }
    return false;
  }

  private lotFree(a: Area) {
    let stalled = this.lots.get(a.id);
    if (stalled === undefined) {
      const b = boundsOf(a.polygon[0]);
      const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, half = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
      const bay = Math.abs(ringArea(a.polygon[0])) < 3000 && this.env.geo.roadsNear(cx, cz, half + 22, isStreet).length > 0;
      stalled = !!this.env.stalls && (!bay || this.env.stalls(cx, cz, half).some((s) => s.areaId === a.id));
      this.lots.set(a.id, stalled);
    }
    return stalled;
  }

  fits(r: Rect, o: Allowance = {}): number | null {
    const { geo } = this.env, R = reachOf(r), pad = o.pad ?? 0, B = this.env.data.manifest.bounds;
    if (r.x < B.minX + 5 || r.x > B.maxX - 5 || r.z < B.minZ + 5 || r.z > B.maxZ - 5) return null;
    if (!this.ways(r, !!o.slim, o.edge)) return null;
    for (const n of this.nodes.query(r.x, r.z, R)) if (gapTo(r, n.x, n.z) < n.r) return null;
    this.gather(r.x, r.z, R + 28);
    for (const n of this.discs.query(r.x, r.z, R + pad)) if (gapTo(r, n.x, n.z) < n.r + pad) return null;
    for (const q of this.rooms.query(r.x, r.z, R + pad)) if (overlap(r, q, pad)) return null;
    for (const s of this.segs.query(r.x, r.z, R + pad)) if (segGap(r, s.ax, s.az, s.bx, s.bz) < s.r + pad) return null;
    if (this.otherWall(r, o.host, o.jamb)) return null;

    let lo = Infinity, hi = -Infinity, lot = false;
    for (let i = 0; i < 5; i++) {
      const [x, z] = i === 4 ? [r.x, r.z] : onRect(r, (i & 1 ? 1 : -1) * r.hw * 0.9, (i & 2 ? 1 : -1) * r.hd * 0.9);
      const a = this.areaAt(x, z);
      if (a) {
        if (a.landmark) return null;
        if (a.kind === 'parking') { if (!o.host || !this.lotFree(a)) return null; lot = true; }
        else if (o.service || (a.kind !== 'plaza' && a.kind !== 'park')) return null;
      }
      const s = this.env.surfaceAt(x, z);
      if (NEVER.test(s) || (o.want === 'hard' && /grass|dirt|mulch/.test(s)) || (o.want === 'soft' && !/grass|dirt/.test(s))) return null;
      if (!o.slim && !o.edge && ((s === 'sidewalk' && a?.kind !== 'plaza') || this.paved(x, z))) return null;
      const y = this.env.groundY(x, z);
      if (Math.abs(y - geo.height(x, z)) > 0.6) return null;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (!o.slim && hi - lo > 0.12 + Math.max(r.hw, r.hd) * 0.12) return null;
    if (lot) for (const s of this.env.stalls!(r.x, r.z, R + 10)) {
      const [fx, fz] = yawForward(s.yaw);
      if (overlap(r, rect(s.x - fx * 3, s.z - fz * 3, s.yaw, s.width, s.length + 6), 0.4)) return null;
    }
    if (homeApproach(this.env.data)(r.x, r.z, R)) return null;
    for (const q of this.env.taken?.(r.x, r.z, R + 1) ?? []) if (overlap(r, rect(q.x, q.z, q.yaw, q.sx, q.sz), 0.4)) return null;
    const stood = groundsOf(this.env.data)?.stumpsNear(r.x, r.z, R + 3), trees = this.env.trees?.(r.x, r.z, R + 3) ?? [];
    for (const t of stood?.length ? [...trees, ...stood] : trees) { const g = gapTo(r, t.x, t.z); if (g < t.trunk + 0.5 || (g < 1.1 && this.paved(t.x, t.z))) return null; }
    if (o.host) for (const p of this.env.beds?.(o.host) ?? []) if (Math.abs(p.x - r.x) < 6 && Math.abs(p.z - r.z) < 6 && overlap(r, rect(p.x, p.z, p.yaw, p.sx * 0.85, p.sz * 0.85), 0.1)) return null;
    return lo;
  }
}
