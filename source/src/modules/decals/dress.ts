
import type { Area, Bounds, Building, Business, Entrance, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, SpatialHash, yawForward, yawFromDir, type RoadHit } from '../../core/geo.ts';
import type { Quality } from '../../core/types.ts';
import { posterGroup } from '../buildings/sites/_posters.ts';
import type { Storefront } from '../signage/api.ts';
import type { Dressing as Fixture } from '../streetlife/api.ts';
import type { GroundPatch, ParkingStall, StreetProp } from '../world/api.ts';
import { FrontWear } from './blur/roads-fronts.ts';
import type { DecalAnchor, DecalGroup, DecalKind } from './api.ts';
import { fits, type Catalog, type Decal, type Side } from './catalog.ts';
import { hash, rng } from './library.ts';
import { restrained } from './mf-wear-scan.ts';
import { BLOCKED, CELL, EMPTY, MASONRY, OPENING, OTHER, REACH, type Wall } from './walls.ts';

export interface Dressing { reach: number; walls: number; density: number }
export const DRESSING: Record<Quality, Dressing> = {
  low: { reach: 40, walls: 30, density: 0.35 },
  medium: { reach: 64, walls: 55, density: 0.7 },
  high: { reach: 90, walls: 80, density: 1 },
  ultra: { reach: 120, walls: 100, density: 1 },
};
export const TILE = 32;
export const PLACED: ReadonlySet<string> = new Set<DecalKind>(['gum', 'stain', 'stain_dirt', 'stain_oil', 'scuff',
  'leak', 'leak_drip', 'leak_base', 'poster', 'poster_cluster', 'poster_remnant']);

export interface Around {
  cat: Catalog;
  bounds: Bounds;
  roads: readonly Road[]; areas: readonly Area[]; buildings: readonly Building[]; businesses: readonly Business[];
  stops: readonly { at: XZ }[];
  fronts: readonly Storefront[];
  paved?: readonly GroundPatch[];
  weathered: boolean;
  stallOil: 'none' | 'world' | 'roadwear';
  ground(x: number, z: number): number;
  terrain(x: number, z: number): number;
  surface(x: number, z: number): string;
  buildingAt(x: number, z: number): Building | undefined;
  roadsNear(x: number, z: number, r: number): RoadHit[];
  stalls(x: number, z: number, r: number): ParkingStall[];
  props(x: number, z: number, r: number): StreetProp[];
  fixtures?(x: number, z: number, r: number): Fixture[];
  entrances(b: Building): Entrance[];
  frontsOf(id: string): Storefront[];
}

type R = () => number;
const strHash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const unit = (h: number) => (h >>> 0) / 4294967296;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const one = <T>(l: readonly T[], r: R) => l[Math.min(l.length - 1, Math.floor(r() * l.length))];
const some = (n: number, r: R) => Math.floor(n + r());
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const point = ([x, z]: readonly [number, number]) => ({ minX: x, maxX: x, minZ: z, maxZ: z });

const MADE_OF: Record<string, string> = { brick: 'brick', stone: 'stone', concrete: 'concrete', render: 'plaster' };
const grows = (d: Decal) => d.tags.some((t) => t === 'moss' || t === 'algae' || t === 'lichen');
const strength = (d: Decal, k: number) => (d.spare ? k : d.mode === 'cover' ? lerp(k, 1, 0.2) * 0.85 : Math.min(1, lerp(k, 1, 0.6) * 1.2));
const near = (d: Decal, size: number, own: number) => (d.spare ? size : clamp(size, own * 0.75, own * 1.3));
const PAVED = /^(sidewalk|concrete|cement|asphalt|pavers|brick_red|stone|paving)/, SMOOTH = /^(sidewalk|concrete|cement|stone)/, LOT = /^(asphalt|concrete|sidewalk|pavers)/;
const plan = (p: [number, number, number]): XZ => [p[0], p[2]];
const CORNERS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const vehicular = (r: Road) => (isDrivable(r) || r.kind === 'rail') && !r.bridge;

const DRAW: Record<string, number> = { bar: 1, fast_food: 1, convenience: 0.9, campus_dining: 0.9, cafe: 0.85, restaurant: 0.8, entertainment: 0.8, dessert: 0.7, liquor: 0.6, grocery: 0.5, store: 0.4, fitness: 0.4, auto: 0.15, bank: 0.1, health: 0.1 };
const FOOD = /bar|food|restaurant|cafe|dessert|dining|convenience/;
const FLYERS: Record<string, number> = { bar: 0.7, entertainment: 0.7, cafe: 0.5, campus_dining: 0.4, restaurant: 0.15, fast_food: 0.15, convenience: 0.15, liquor: 0.15, apartments: 0.1 };
function flyers(t: Business) {
  const what = (t.subcategory ?? '').toLowerCase(), k = FLYERS[t.category] ?? 0;
  if (/stadium|concession|truck|wine|fine dining|steak|escape/.test(what) || t.storefront === 'interior' || t.storefront === 'mobile') return 0;
  if (/record|music|book|venue|concert|nightclub|night club|vintage|thrift|comic/.test(what)) return 0.6;
  if (/late.night|coffee|coop|co-op/.test(what)) return Math.max(k, 0.3) * (t.brand ? 0.6 : 1);
  return t.brand || t.patio ? k * 0.2 : k;
}
const FOOT: Record<string, number> = { dining: 1.2, dorm: 1, academic: 0.8, library: 0.8, arena: 0.6, commercial: 0.5, stadium: 0.5, residential: 0.25, office: 0.2, hotel: 0.2, religious: 0.15 };

function patchy(x: number, z: number, size: number, salt: number) {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g);
  const at = (a: number, b: number) => unit(hash(i + a, j + b, salt));
  return lerp(lerp(at(0, 0), at(1, 0), s), lerp(at(0, 1), at(1, 1), s), t);
}

function middle(b: Building): XZ {
  const r = b.polygon[0]; let x = 0, z = 0;
  for (const p of r) { x += p[0]; z += p[1]; }
  return [x / r.length, z / r.length];
}

class Traffic {
  private static S = 40; private static K = 4;
  private g: Float32Array; private x0: number; private z0: number; private n: number; private m: number;
  constructor({ minX, minZ, maxX, maxZ }: Bounds) {
    const S = Traffic.S;
    this.x0 = minX; this.z0 = minZ; this.n = Math.ceil((maxX - minX) / S) + 1; this.m = Math.ceil((maxZ - minZ) / S) + 1;
    this.g = new Float32Array(this.n * this.m);
  }
  private static kernel = Array.from({ length: 81 }, (_, q) => Math.exp(-(((q % 9) - 4) ** 2 + (Math.floor(q / 9) - 4) ** 2) / 6));
  add(x: number, z: number, k: number) {
    const { S, K, kernel } = Traffic, ci = Math.round((x - this.x0) / S), cj = Math.round((z - this.z0) / S);
    for (let j = Math.max(0, cj - K); j <= Math.min(this.m - 1, cj + K); j++) for (let i = Math.max(0, ci - K); i <= Math.min(this.n - 1, ci + K); i++) this.g[j * this.n + i] += k * kernel[(j - cj + K) * 9 + i - ci + K];
  }
  at(x: number, z: number) {
    const i = Math.round((x - this.x0) / Traffic.S), j = Math.round((z - this.z0) / Traffic.S);
    return i < 0 || j < 0 || i >= this.n || j >= this.m ? 0 : 1 - Math.exp(-this.g[j * this.n + i] / 5);
  }
}

function stainedByRoadwear(s: ParkingStall) {
  const h = ((Math.round(s.x * 8) * 73856093 ^ Math.round(s.z * 8) * 19349663) + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return unit(t ^ (t >>> 14)) < 0.45;
}

interface Seg { r: Road; a: XZ; len: number; dx: number; dz: number; seed: number }
interface Door { x: number; z: number; dx: number; dz: number; k: number; food: boolean }

const NEGLECT: Record<string, number> = { utility: 0.8, parking: 0.85, commercial: 0.45, other: 0.5, residential: 0.4, academic: 0.3, dorm: 0.3, dining: 0.3, arena: 0.4, stadium: 0.5, office: 0.25, hotel: 0.2, religious: 0.25, library: 0.2, medical: 0.1, hospital: 0.05, house: 0.25 };
const POSTERS: Record<string, number> = { dorm: 0.6, dining: 0.6, academic: 0.3, commercial: 0.12, parking: 0.6, residential: 0.12, arena: 0.3, utility: 0.12 };
export function reachOf(b: Building): [number, number, number] {
  const q = boundsOf(b.polygon[0]);
  return [(q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, Math.hypot(q.maxX - q.minX, q.maxZ - q.minZ) / 2 + 3];
}
export const dressable = (b: Building) => !b.landmark && b.kind !== 'canopy' && b.kind !== 'greenhouse' && b.height > 2 && b.polygon?.[0]?.length > 2;

export class Dresser {
  private A: Around;
  private density: number;
  private paved: FrontWear;
  private traffic: Traffic;
  private segs = new SpatialHash<Seg>(TILE);
  private areas = new SpatialHash<Area>(64);
  private doors = new SpatialHash<Door>(TILE);
  private stops = new SpatialHash<XZ>(TILE);
  private tenants = new Map<string, Business[]>();

  constructor(A: Around, density: number) { this.A = A; this.density = density; this.traffic = new Traffic(A.bounds); this.paved = new FrontWear(A.paved ?? [], density); }

  *prepare(): Generator<void> {
    const A = this.A;
    let n = 0;
    for (const r of A.roads) {
      if (n > 300) { n = 0; yield; }
      n++;
      if (r.bridge || r.tunnel || !r.points) continue;
      const walk = r.kind === 'footway' && !/crossing|island/.test(r.tags?.footway ?? ''), drive = r.kind === 'service' && r.tags?.service === 'driveway';
      if (!walk && !drive) continue;
      const seed = strHash(r.id);
      for (let i = 1; i < r.points.length; i++) {
        n += 3;
        const a = r.points[i - 1], b = r.points[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 0.5) this.segs.insert({ r, a, len, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, seed: seed + i }, boundsOf([a, b]));
      }
    }
    yield;
    for (const a of A.areas) {
      if (++n % 100 === 0) yield;
      if ((a.kind === 'plaza' || a.kind === 'parking') && a.polygon?.[0]?.length > 2) this.areas.insert(a, boundsOf(a.polygon[0]));
    }
    const T = this.traffic;
    const door = ([x, z]: XZ, yaw: number, k: number, food: boolean) => { const [dx, dz] = yawForward(yaw); this.doors.insert({ x, z, dx, dz, k, food }, point([x, z])); };
    for (const b of A.businesses) {
      if (++n % 60 === 0) yield;
      if (!b.at) continue;
      if (b.buildingId) { const l = this.tenants.get(b.buildingId); if (l) l.push(b); else this.tenants.set(b.buildingId, [b]); }
      if (b.storefront !== 'interior') T.add(b.at[0], b.at[1], 0.6 * (DRAW[b.category] ?? 0.2));
    }
    for (const f of A.fronts) {
      if (++n % 100 === 0) yield;
      if (f.door && (f.mode === 'full' || f.mode === 'kiosk')) door(f.door, f.yaw, DRAW[f.business.category] ?? 0.25, FOOD.test(f.business.category));
    }
    n = 0;
    for (const b of A.buildings) {
      const k = FOOT[b.kind];
      if (!k || !b.polygon?.[0]?.length) continue;
      if ((n += 1 + (b.entrances?.length ?? 0)) > 60) { n = 0; yield; }
      T.add(...middle(b), k * clamp(0.5 + (Math.abs(ringArea(b.polygon[0])) * (b.levels || 2)) / 4000, 0.6, 4));
      for (const e of b.entrances ?? []) if (e.at && !/garage|gate|loading|service/.test(e.kind ?? '')) door(e.at, e.yaw, (e.main ? 0.6 : 0.2) * Math.min(1, k), b.kind === 'dining');
    }
    for (const s of A.stops) if (s?.at) { this.stops.insert(s.at, point(s.at)); T.add(s.at[0], s.at[1], 0.2); }
  }

  busy(x: number, z: number) { return this.traffic.at(x, z); }

  private pick(kind: DecalKind, on: Side, r: R, material: string, ...prefer: ((d: Decal) => boolean)[]): Decal | undefined {
    const all = this.A.cat.exactly(kind, on).filter((d) => fits(d, material));
    if (!all.length) return undefined;
    for (const f of prefer) { const fit = all.filter(f); if (fit.length) return one(fit, r); }
    return one(all, r);
  }

  private lay(g: DecalGroup, r: R, kind: DecalKind, x: number, z: number, size: number, opacity: number, o: { yaw?: number; long?: number; on?: RegExp; road?: boolean; prefer?: (d: Decal) => boolean } = {}) {
    const A = this.A, on = o.on ?? PAVED, here = A.surface(x, z), d = on.test(here) ? this.pick(kind, 'ground', r, here, ...(o.prefer ? [o.prefer] : [])) : undefined;
    if (!d) return false;
    const seed = Math.floor(r() * 1e9), yaw = o.yaw ?? r() * Math.PI * 2, k = Math.sqrt(d.size[1] / d.size[0]), s0 = near(d, size, d.size[0] * k);
    const w = s0 / k, h = s0 * (o.long ?? k), reach = w * 0.3, y = A.ground(x, z);
    if (A.buildingAt(x, z) || Math.abs(y - A.terrain(x, z)) > 0.8) return false;
    if (!o.road) for (const q of A.roadsNear(x, z, 18)) if (vehicular(q.road) && q.dist < q.road.width / 2 + reach) return false;
    const [fx, fz] = yawForward(yaw);
    for (const [i, j] of CORNERS) if (!on.test(A.surface(x + (fx * j * h - fz * i * w) * 0.3, z + (fz * j * h + fx * i * w) * 0.3))) return false;
    return !!g.ground(d.id, x, z, { size: [w, h], yaw, y, seed, opacity: strength(d, opacity), fit: true, anchor: 'center' });
  }

  private gather(g: DecalGroup, r: R, x: number, z: number, spread: number, k: number, food: boolean) {
    for (let i = some(k * 2.2 * this.density, r); i > 0; i--) {
      const a = r() * 6.283, d = spread * Math.sqrt(r()), u = r(), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (u < 0.35 * k) this.lay(g, r, 'gum', px, pz, lerp(1.1, 1.4, r()), 1, { on: SMOOTH, prefer: (q) => q.tags.includes('dense') || (q.size[0] > 0.8 && !q.spare) });
      else if (u < 0.75 + (food ? 0.15 : 0) * k) this.lay(g, r, food && u > 0.8 ? 'stain_oil' : 'stain', px, pz, lerp(0.5, 1, r()), lerp(0.45, 0.75, r()));
      else this.lay(g, r, 'stain_dirt', px, pz, lerp(1.6, 2.6, r()), lerp(0.5, 0.8, r()));
    }
  }

  *tile(g: DecalGroup, ti: number, tj: number): Generator<void> {
    const A = this.A, D = this.density, x0 = ti * TILE, z0 = tj * TILE, cx = x0 + TILE / 2, cz = z0 + TILE / 2, R0 = TILE * 0.71;
    const own = (x: number, z: number) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;

    for (const s of this.segs.query(cx, cz, TILE / 2)) {
      const r = rng(hash(ti, tj, s.seed)), half = (s.r.width || 1.8) / 2, yaw = yawFromDir(s.dx, s.dz);
      const at = (t: number, o: number): XZ => [s.a[0] + s.dx * t - s.dz * o, s.a[1] + s.dz * t + s.dx * o];
      let t0 = 0, t1 = s.len;
      for (const [p, d, lo] of [[s.a[0], s.dx, x0], [s.a[1], s.dz, z0]]) {
        if (Math.abs(d) < 1e-9) { if (p < lo - half || p > lo + TILE + half) t1 = -1; continue; }
        const a = (lo - half - p) / d, b = (lo + TILE + half - p) / d;
        t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (t1 <= t0) continue;
      const span = t1 - t0;
      if (s.r.kind === 'service') {
        if (r() < (span / 14) * D) { const [x, z] = at(lerp(t0, t1, r()), (r() - 0.5) * half * 0.6); if (own(x, z)) this.lay(g, r, 'stain_oil', x, z, lerp(0.9, 1.4, r()), 0.7, { on: LOT, road: true }); }
        continue;
      }
      const [mx, mz] = at((t0 + t1) / 2, 0), busy = this.busy(mx, mz);
      for (let i = some((span / 5) * D * (0.4 + 0.8 * busy) * clamp(half / 1.1, 0.7, 2), r); i > 0; i--) {
        const u = r(), o = (r() * 2 - 1) * half, t = lerp(t0, t1, r()), [x, z] = at(t, o * 0.75), clump = 0.35 + 1.3 * patchy(x, z, 22, 7), keep = r(), size = r();
        if (!own(x, z) || keep > clump) continue;
        if (u < 0.06 + 0.2 * busy) { if (busy > 0.12 || size < 0.2) this.lay(g, r, 'gum', x, z, lerp(1, 1.4, size), 1, { on: SMOOTH, prefer: (q) => q.size[0] > 0.8 }); }
        else if (u < 0.5) this.lay(g, r, 'stain', x, z, lerp(0.5, 1.1, size), lerp(0.4, 0.7, r()));
        else this.lay(g, r, 'stain_dirt', ...at(t, o * 0.4), Math.min(half * 1.9, lerp(1.5, 2.4, size)), lerp(0.55, 0.9, r()), { yaw: yaw + (r() - 0.5) * 0.4, long: 1.7 });
      }
      yield;
    }

    for (const a of this.areas.query(cx, cz, TILE / 2)) {
      const r = rng(hash(ti, tj, strHash(a.id))), lot = a.kind === 'parking', busy = this.busy(cx, cz);
      if (lot) {
        for (let i = some(2.5 * D, r); i > 0; i--) {
          const x = x0 + r() * TILE, z = z0 + r() * TILE, size = lerp(2.5, 4, r()), k = lerp(0.5, 0.8, r());
          if (inPolygon(a.polygon, x, z)) this.lay(g, r, 'stain_dirt', x, z, size, k, { on: LOT, road: true });
        }
        continue;
      }
      for (let i = some((22 * (0.3 + busy)) * D, r); i > 0; i--) {
        const x = x0 + r() * TILE, z = z0 + r() * TILE, u = r(), size = r();
        if (!inPolygon(a.polygon, x, z) || patchy(x, z, 18, 3) < 0.3) continue;
        if (u < 0.18 * busy) this.lay(g, r, 'gum', x, z, lerp(1, 1.4, size), 1, { on: SMOOTH, prefer: (q) => q.size[0] > 0.8 });
        else if (u < 0.5) this.lay(g, r, 'stain', x, z, lerp(0.5, 1.1, size), 0.55);
        else this.lay(g, r, 'stain_dirt', x, z, lerp(1.8, 3.2, size), 0.6);
      }
      yield;
    }

    yield* this.paved.tile(g, ti, tj, TILE, { busy: (x, z) => this.busy(x, z), patchy: (x, z) => patchy(x, z, 22, 7), roadsNear: A.roadsNear, smooth: SMOOTH, lay: this.lay.bind(this) });

    for (const d of this.doors.query(cx, cz, TILE / 2)) {
      const x = d.x + d.dx * 1.6, z = d.z + d.dz * 1.6;
      if (own(x, z)) { this.gather(g, rng(hash(d.x, d.z, 11)), x, z, 2.2, d.k, d.food); yield; }
    }
    for (const [x, z] of this.stops.query(cx, cz, TILE / 2)) if (own(x, z)) this.gather(g, rng(hash(x, z, 12)), x, z, 2.5, 1, false);

    for (const p of A.props(cx, cz, R0)) {
      if (!own(p.x, p.z)) continue;
      const r = rng(hash(p.x, p.z, 13)), [fx, fz] = yawForward(p.yaw ?? 0), k = p.kind, busy = this.busy(p.x, p.z);
      if (/^(bin|trash|recycl)/.test(k)) {
        if (r() < 0.9 * D + 0.1) this.lay(g, r, 'stain_dirt', p.x, p.z, 1.8, 0.9);
        this.gather(g, r, p.x + fx * 0.6, p.z + fz * 0.6, 1, 0.5 + busy * 0.5, true);
      } else if (/dumpster/.test(k)) {
        if (r() < D) { this.lay(g, r, 'stain_dirt', p.x + fx, p.z + fz, 3.5, 1, { road: true }); this.lay(g, r, 'stain_oil', p.x + fx * 1.8, p.z + fz * 1.8, 1.4, 0.8, { road: true }); }
      } else if (/^(bench|picnic)/.test(k)) this.gather(g, r, p.x + fx * 0.9, p.z + fz * 0.9, 1.2, 0.3 + 0.7 * busy, false);
      else if (/^(shelter|kiosk|transit|notice|mailbox)/.test(k)) this.gather(g, r, p.x + fx, p.z + fz, 1.5, /shelter/.test(k) ? 0.8 : 0.4, false);
      else if (/bike_rack|bike_shelter/.test(k)) { if (r() < 0.3 + 0.4 * busy) this.gather(g, r, p.x, p.z, 1.5, 0.4 + 0.3 * busy, false); }
      else if (/drink/.test(k)) this.lay(g, r, 'stain', p.x + fx * 0.6, p.z + fz * 0.6, 1.1, 0.8);
      else continue;
      yield;
    }

    for (const f of A.fixtures?.(cx, cz, R0) ?? []) {
      const refuse = f.kind === 'dumpster' || f.kind === 'grease' || f.kind === 'trashbags';
      if (!own(f.x, f.z) || !(refuse || f.kind === 'litter_bin' || f.kind === 'newsbox')) continue;
      const r = rng(hash(f.x, f.z, 15)), [fx, fz] = yawForward(f.yaw), out = f.radius * 0.8, x = f.x + fx * out, z = f.z + fz * out;
      if (!refuse) this.gather(g, r, x, z, 1, f.kind === 'newsbox' ? 0.4 : 0.8, f.kind === 'litter_bin');
      else if (r() < D) {
        this.lay(g, r, 'stain_dirt', x, z, 3, 0.9, { road: true });
        this.lay(g, r, f.kind === 'trashbags' ? 'stain' : 'stain_oil', x + fx * 0.6, z + fz * 0.6, lerp(1, 1.5, r()), 0.8, { road: true });
      }
      yield;
    }

    const share = (A.stallOil === 'none' ? 0.45 : 0.25) * lerp(0.5, 1, D);
    for (const s of A.stalls(cx, cz, R0)) {
      if (!own(s.x, s.z)) continue;
      const r = rng(hash(s.x, s.z, 14)), wear = 0.5 + patchy(s.x, s.z, 30, 5);
      if (r() > share * wear || (A.stallOil === 'roadwear' && stainedByRoadwear(s))) continue;
      const [fx, fz] = yawForward(s.yaw), along = (r() < 0.85 ? 1 : -1) * (s.length || 5) * lerp(0.12, 0.26, r()), side = (r() - 0.5) * 0.5;
      this.lay(g, r, 'stain_oil', s.x + fx * along - fz * side, s.z + fz * along + fx * side, lerp(0.8, 1.25, r()), lerp(0.55, 0.95, r()), { on: LOT, road: true, yaw: s.yaw + (r() - 0.5) * 0.6, long: 1.35 });
      yield;
    }
  }

  private hang(g: DecalGroup, W: Wall, d: Decal, s: number, y: number, w: number, h: number, anchor: DecalAnchor, opacity: number, r: R, rotation = 0) {
    const seed = Math.floor(r() * 1e9), shown = restrained(d, seed, opacity, strength(d, opacity), this.A.weathered);
    if (shown > 0 || opacity <= 0) g.add({ kind: d.id, at: W.at(s, y, 0.004), normal: [W.nx, 0, W.nz], size: [w, h], anchor, opacity: shown, rotation, seed });
  }

  private leak(g: DecalGroup, W: Wall, kind: DecalKind, s: number, top: number, w: number, h: number, opacity: number, r: R) {
    const lush = r() < 0.1 + 0.3 * clamp(-W.nz, 0, 1), rust = r() < 0.3, made = MADE_OF[W.cladding] ?? '';
    const shaped = (q: Decal) => q.size[0] > 1.8 === w > 1.8, toned = (q: Decal) => grows(q) === lush && q.tags.includes('rust') === rust;
    const d = this.pick(kind, 'wall', r, made, (q) => shaped(q) && toned(q), shaped, toned);
    if (!d) return;
    if (!d.spare) {
      const k = d.size[1] / d.size[0];
      if (kind === 'leak_drip') { h = near(d, h, d.size[1]); w = h / k; } else h = clamp(h, w * k * 0.7, w * k * 1.5);
    }
    const lip = top - 0.04, room = W.drop(s - w * 0.4, s + w * 0.4, lip, Math.max(W.foot(s - w / 2), W.foot(s + w / 2)));
    const len = Math.min(room, h);
    if (len < 0.5) return;
    this.hang(g, W, d, s, lip, w, len, 'top', opacity, r);
  }

  *building(g: DecalGroup, b: Building, walls: Wall[]): Generator<void> {
    const A = this.A, D = this.density, seed = strHash(b.id), R0 = rng(seed), [cx, cz] = middle(b);
    const old = b.yearBuilt && b.yearBuilt > 1700 ? clamp((2015 - b.yearBuilt) / 90, -0.2, 1) : /contemporary|modern/.test(b.style ?? '') ? 0 : 0.45;
    const wear = clamp((NEGLECT[b.kind] ?? 0.35) * 0.65 + old * 0.35 + (R0() - 0.5) * 0.3, 0.05, 1);
    yield;
    const busy = this.busy(cx, cz), doors = (A.entrances(b) ?? []).filter((e) => e.at), fronts = A.frontsOf(b.id) ?? [];
    const main = doors.find((e) => e.main) ?? doors[0], front = b.front ?? main?.yaw;
    const pitched = (!!b.roof && b.roof.shape !== 'flat' && !b.parts?.length) || !!b.roof?.eaves;
    const weathered = A.weathered ? 0.5 : 1, faint = A.weathered ? 0.85 : 1;

    const tenants = this.tenants.get(b.id) ?? [], flyer = Math.max(0, ...tenants.map(flyers));
    const clean = b.kind === 'utility' ? Math.abs(ringArea(b.polygon[0])) < 150 : !POSTERS[b.kind] || (/residential|commercial|office/.test(b.kind) && ((b.yearBuilt ?? 0) > 2005 || /contemporary/.test(b.style ?? '')));
    const lure = clean ? 0 : Math.max(POSTERS[b.kind], flyer) * 1.6 * clamp(busy * 1.5 - 0.3, 0, 1);
    let posters = R0() < lure * 1.3 * (D < 0.5 ? 0.6 : 1) ? 1 + some(lure * 0.6, R0) : 0;

    const fixtures = posters > 0 ? (A.fixtures?.(...reachOf(b)) ?? []).filter((f) => f.kind !== 'tree_grate') : [];
    const order = walls.map((W) => ({ W, k: R0() })).sort((p, q) => p.k - q.k).map((o) => o.W);
    for (const W of order) {
      const mid = (W.s0 + W.s1) / 2, [mx, , mz] = W.at(mid, 0, 1.5), r = rng(hash(mx, mz, seed));
      if (A.buildingAt(mx, mz)) continue;
      const ground = W.foot(mid);
      if (W.y0 > ground + 6) continue;
      const facing = yawFromDir(W.nx, W.nz), away = front === undefined ? 0 : Math.cos(facing - front), back = away < -0.5 && !doors.some((e) => e.main && Math.cos(e.yaw - facing) > 0.7);
      const neglect = clamp(wear + (back ? 0.25 : away > 0.5 ? -0.1 : 0.1), 0.05, 1.2), walkBy = PAVED.test(A.surface(mx, mz));
      const local = (x: number, z: number) => [(x - W.x) * W.nz - (z - W.z) * W.nx, (x - W.x) * W.nx + (z - W.z) * W.nz];
      const taken: [number, number][] = [];
      for (const f of fixtures) {
        const [s, o] = local(f.x, f.z);
        if (o > -0.5 && o < f.radius + 0.6) taken.push([s - f.radius - 0.3, s + f.radius + 0.3]);
      }
      for (const f of fronts) for (const c of f.cover?.length ? f.cover : [{ center: f.center, yaw: f.yaw, width: f.width, bottom: f.y - 1, top: f.y + 4.5 }]) {
        const [s, o] = local(c.center[0], c.center[1]);
        if (Math.abs(o) < 2.5 && Math.cos(c.yaw - facing) > 0.5) W.mark(s - c.width / 2 - 0.3, s + c.width / 2 + 0.3, c.bottom - 0.3, c.top + 0.4, BLOCKED);
      }
      const here: number[] = [];
      for (const e of doors) {
        const [s, o] = local(e.at[0], e.at[1]), half = (e.width ?? 1.4) / 2 + 0.3;
        if (Math.abs(o) > 2 || s < W.s0 - 3 || s > W.s1 + 3) continue;
        W.mark(s - half, s + half, -1e4, W.foot(s) + 2.8, BLOCKED);
        if (!/garage|gate|loading/.test(e.kind ?? '')) here.push(s);
      }

      if (posters > 0 && W.len > 1.5) posters -= this.posters(posterGroup(g, b.id), W, r, here, taken);
      const hard = W.cladding !== 'boards' && W.cladding !== 'panels' && W.cladding !== 'none' && W.cladding !== 'trim';
      const mats = hard ? 1 : W.cladding === 'panels' ? 0.6 : 0.3, house = b.kind === 'house' ? 0.5 : 1;

      for (const o of W.openings) {
        const roll = r(), w0 = o.s1 - o.s0, s = (o.s0 + o.s1) / 2, more = patchy(W.x + s, o.y0 * 2 + W.z, 9, seed & 255);
        if (w0 < 0.4 || roll > (0.06 + 0.4 * neglect) * (0.4 + 1.2 * more) * mats * house * weathered * D) continue;
        const wide = o.garage || o.continuous, w = Math.min(w0 * lerp(0.75, 1.05, r()), 3.2), at = wide && w0 > 3.2 ? s + (r() - 0.5) * (w0 - w) : s;
        this.leak(g, W, 'leak', at, o.y0, w, lerp(0.8, 1.2, r()) * clamp(w * 1.3, 0.8, 2.4), lerp(0.6, 1, r()) * faint, r);
      }
      yield;

      if (hard || b.kind === 'utility') for (let s = W.s0 + lerp(0.8, 4, r()); s < W.s1 - 0.8; s += lerp(2.5, 7, r()) / (0.4 + neglect)) {
        const roll = r(), w = lerp(1.4, 3, r()), h = lerp(1.2, 2.6, r()) * (b.kind === 'house' ? 0.6 : 1), i = W.col(s);
        if (roll > neglect * 0.8 * house * weathered * D || s - w / 2 < W.s0 || s + w / 2 > W.s1) continue;
        const lips: number[] = [];
        for (let j = Math.max(1, W.row(W.foot(s) + 2.2)); j <= W.rows; j++) {
          const v = W.get(i, j - 1), u = W.get(i, j);
          if ((v === MASONRY || v === OTHER) && (u === BLOCKED || (u === EMPTY && !pitched && W.y0 + j * CELL < ground + REACH - 0.5))) lips.push(W.y0 + j * CELL);
        }
        if (!lips.length || (pitched && r() < 0.7)) continue;
        const lip = one(lips, r);
        this.leak(g, W, 'leak', s, lip - CELL * 0.5, w, h, lerp(0.6, 0.95, r()) * faint, r);
      }

      if (hard && b.kind !== 'house' && r() < (W.len / 25) * neglect * 1.3 * D * (A.weathered ? 0.6 : 1)) {
        const s = lerp(W.s0 + 0.5, W.s1 - 0.5, r()), y = W.foot(s) + lerp(2.4, 6, r());
        if (W.clear(s - 0.3, s + 0.3, y - 0.4, y + 0.2, true)) this.leak(g, W, 'leak_drip', s, y, 0.6, lerp(1.4, 2.2, r()), lerp(0.65, 1, r()) * faint, r);
      }

      if (W.y0 < ground + 0.4) for (let s = W.s0; s < W.s1 - 1; ) {
        const w = Math.min(W.s1 - s, lerp(1.8, 3.2, r())), c = s + w / 2, roll = r(), shade = clamp(0.3 - W.nz * 0.5, 0, 1);
        s += w + r() * 2;
        if (roll > (0.15 + 0.6 * neglect) * (0.4 + 1.2 * patchy(mx + c, mz, 12, 9)) * mats * weathered * lerp(0.6, 1, D) * (0.8 + shade * 0.5)) continue;
        const moss = shade > 0.5 || (!walkBy && neglect > 0.6), lush = r() < (moss ? 0.5 : 0.1);
        const d = this.pick('leak_base', 'wall', r, MADE_OF[W.cladding] ?? '', (q) => grows(q) === lush);
        if (!d) break;
        const lo = Math.min(W.foot(c - w / 2), W.foot(c + w / 2)), hi = Math.max(W.foot(c - w / 2), W.foot(c + w / 2));
        if (hi - lo > 0.35) continue;
        let h = lerp(0.6, 1.1, r()) * (0.7 + neglect * 0.6);
        const base = Math.max(lo - 0.05, W.y0);
        while (h > 0.3 && !W.clear(c - w * 0.4, c + w * 0.4, hi + 0.12, hi + h)) h *= 0.7;
        if (h > 0.3) this.hang(g, W, d, c, base, w, hi + h - base, 'bottom', lerp(0.65, 1, r()) * faint, r);
      }
      yield;

      if (hard && b.kind !== 'house') for (let n = some((W.len / 14) * neglect * (walkBy ? 1.3 : 0.5) * D, r); n > 0; n--) {
        const nearDoor = here.length && r() < 0.4, size = lerp(0.8, 1.5, r()), kind: DecalKind = r() < 0.45 ? 'stain_dirt' : 'stain';
        const s = nearDoor ? one(here, r) + (r() < 0.5 ? -1 : 1) * lerp(1.6, 3, r()) : lerp(W.s0 + size, W.s1 - size, r());
        const made = MADE_OF[W.cladding] ?? '', scuff = () => this.pick('scuff', 'wall', r, made);
        const d = (kind === 'stain' ? scuff() ?? this.pick('stain', 'wall', r, made) : this.pick(kind, 'wall', r, made) ?? scuff());
        if (!d) continue;
        const k = Math.sqrt(d.size[1] / d.size[0]), y = W.foot(s) + (d.wallHeight ? d.wallHeight + r() * 0.2 : lerp(0.8, 1.6, r()));
        const w = d.kind === 'scuff' && !d.spare ? d.size[0] * lerp(0.8, 1.2, r()) : (size * 1.3) / k, h = d.kind === 'scuff' && !d.spare ? w * k * k : (size * 1.1) * k;
        if (y - h / 2 < W.foot(s) - 0.05 || !W.clear(s - w * 0.4, s + w * 0.4, y - h * 0.35, y + h * 0.35, true)) continue;
        this.hang(g, W, d, s, y, w, h, 'center', lerp(0.6, 0.95, r()) * faint, r, kind === 'stain_dirt' ? (r() - 0.5) * 0.8 : 0);
      }
      if (walkBy && b.kind !== 'house') for (let n = some((W.len / 10) * (0.3 + neglect) * D, r); n > 0; n--) {
        const [x, , z] = W.at(lerp(W.s0 + 1, W.s1 - 1, r()), 0, 0.8);
        this.lay(g, r, 'stain_dirt', x, z, 1.6, 0.7, { yaw: yawFromDir(W.nz, -W.nx), long: 1.8, on: LOT, road: !A.roadsNear(x, z, 15).some((q) => isDrivable(q.road) && q.road.kind !== 'service' && q.dist < q.road.width / 2 + 1) });
      }
      yield;
    }
  }

  private posters(g: DecalGroup, W: Wall, r: R, doors: number[], taken: [number, number][]) {
    const free = (a: number, b: number) => !taken.some(([l, h]) => a < h && b > l);
    const beside = doors.flatMap((s) => [-1, 1].map((k) => s + k * lerp(1.5, 2.6, r())));
    const tries = [...beside, ...Array.from({ length: clamp(Math.ceil(W.len / 1.5), 4, 20) }, () => lerp(W.s0 + 0.5, W.s1 - 0.5, r()))];
    for (let n = 0; n < tries.length; n++) {
      const s = tries[n], u = r(), y = W.foot(s) + lerp(1.45, 1.65, r());
      if (!W.clear(s - 0.3, s + 0.3, y - 0.3, y + 0.3, true)) continue;
      const [x, z] = plan(W.at(s, 0, 1.2)), [fx, fz] = plan(W.at(s, 0, 5)), floor = this.A.surface(x, z);
      if (!floor || this.A.buildingAt(x, z) || (this.A.buildingAt(fx, fz) && this.A.buildingAt(...plan(W.at(s, 0, 3))))) continue;
      if (n >= beside.length && !(PAVED.test(floor) && this.A.roadsNear(x, z, 10).some((q) => q.road.kind === 'footway' || q.road.kind === 'cycleway' || (isDrivable(q.road) && q.dist < q.road.width / 2 + 5)))) continue;
      for (const kind of (u < 0.45 ? ['poster_cluster', 'poster'] : u < 0.85 ? ['poster'] : ['poster_remnant']) as DecalKind[]) {
        const d = this.pick(kind, 'wall', r, '');
        if (!d) continue;
        const k = clamp(0.62 / d.size[1], 0.6, 1.3) * (kind === 'poster_cluster' ? 1.35 : 1), w = d.size[0] * k, h = d.size[1] * k;
        const ok = (c: number) => free(c - w / 2, c + w / 2) && W.clear(c - w / 2 - 0.1, c + w / 2 + 0.1, y - h / 2 - 0.1, y + h / 2 + 0.1, true);
        const c = [0, 0.4, -0.4, 0.8, -0.8].map((o) => s + o).find(ok);
        if (c === undefined) continue;
        this.hang(g, W, d, c, y, w, h, 'center', 1, r, (r() - 0.5) * 0.05);
        let right = c + w / 2;
        const extra = kind === 'poster' && r() < 0.6 ? this.pick(r() < 0.6 ? 'poster' : 'poster_remnant', 'wall', r, '') : undefined;
        if (extra && extra !== d) {
          const k2 = clamp(0.6 / extra.size[1], 0.6, 1.3), w2 = extra.size[0] * k2, h2 = extra.size[1] * k2, c2 = right + 0.08 + w2 / 2, y2 = y + (r() - 0.5) * 0.15;
          if (free(c2 - w2 / 2, c2 + w2 / 2) && W.clear(c2 - w2 / 2, c2 + w2 / 2 + 0.15, y2 - h2 / 2 - 0.1, y2 + h2 / 2 + 0.1, true)) { this.hang(g, W, extra, c2, y2, w2, h2, 'center', 1, r, (r() - 0.5) * 0.06); right = c2 + w2 / 2; }
        }
        W.mark(c - w / 2 - 0.1, right + 0.1, y - h / 2 - 0.1, y + h / 2 + 0.1, OPENING);
        return 1;
      }
    }
    return 0;
  }
}
