import { ShapeUtils, Vector2 } from 'three';
import type { Area, Bounds, Prop, XZ } from '../../core/data.ts';
import type { Paving } from './fronts.ts';
import { notch, type Patch } from './grounds.ts';
import { surf, surfaceOf, type Surf } from './surfaces.ts';
import type { Terrain } from './terrain.ts';
import { seatWater, type Seat } from './terrainfix/water/level.ts';
import { riseOf, withoutGuesses } from './terrainfix/layers/order.ts';
import { PolyIndex, hashStr, Grid, area, bbox, cleanRing, inPoly, inRing, obb, segX, type OBB } from './util.ts';

export function triangulate(rings: XZ[][]): { pts: XZ[]; idx: number[] } {
  const v = rings.map((r) => r.map((p) => new Vector2(p[0], p[1])));
  const faces = ShapeUtils.triangulateShape(v[0], v.slice(1));
  return { pts: v.flat().map((p) => [p.x, p.y] as XZ), idx: faces.flat() };
}

export interface Zone {
  a: Area;
  poly: XZ[][];
  b: Bounds;
  size: number;
  s: Surf;
  pri: number;
  lift: number;
  water: boolean;
  level: number;
  seat?: Seat;
  hard: boolean;
  bare?: boolean;
  basin?: 'pool' | 'fountain';
  sport: string;
  box?: OBB;
  stalls?: Stall[];
  painted?: Stall[];
  tri?: { pts: XZ[]; idx: number[] };
  index?: PolyIndex;
  laid?: [number, number, number][][];
  front?: Paving;
  patch?: Patch;
}
export interface Stall { x: number; z: number;   yaw: number; w: number; l: number }

const BASE: Record<string, [Surf, number, boolean]> = {
  field: [surf('crops', 'dirt'), 0, false],
  other: [surf('grass'), 0, false],
  park: [surf('grass', 'grass', 0xf4ffe8), 1, false],
  grass: [surf('grass', 'grass', 0xf0ffd8), 2, false],
  wood: [surf('grass', 'dirt', 0xa89878), 2, false],
  construction: [surf('dirt'), 3, false],
  garden: [surf('mulch'), 4, false],
  sand: [surf('sand'), 4, false],
  track: [surf('track', 'asphalt', 0xc0604c), 5, true],
  pitch: [surf('turf', 'grass'), 6, false],
  plaza: [surf('pavers'), 6, true],
  parking: [surf('asphalt', 'asphalt', 0xf0f0f0), 6, true],
  water: [surf('dirt', 'water'), 7, false],
};

const COURTS: Record<string, number> = { tennis: 0x5f86b8, pickleball: 0x5f86b8, basketball: 0x7d8a96, volleyball: 0, beachvolleyball: 0, futsal: 0x6f9a78, skateboard: 0xd0d0d0 };

const HARD_PATCH = /^(asphalt|concrete|sidewalk|pavers|limestone|wood)$/;
const stack = (z: Zone) => (z.patch ? z.patch.order + 1000 : 0);

export class Zones {
  list: Zone[] = [];
  grid = new Grid<Zone>(64);

  constructor(areas: Area[], t: Terrain, inside: (x: number, z: number) => boolean = () => false, fountains: Prop[] = [], patches: Patch[] = []) {
    const dressed = new Map(patches.filter((q) => q.clear && q.surface).map((q): [Area, Patch] => [{ id: `patch:${q.id}`, kind: 'plaza', polygon: q.polygon, tags: { surface: q.surface! } }, q]));
    for (const a of dressed.size ? [...areas, ...dressed.keys()] : areas) {
      const outer = cleanRing(a.polygon?.[0]);
      if (outer.length < 3) continue;
      const size = Math.abs(area(outer));
      if (size < 1) continue;
      const poly = [outer, ...a.polygon.slice(1).map(cleanRing).filter((r) => r.length >= 3)];
      const tags = a.tags ?? {};
      if (a.kind === 'parking' && /multi-storey|underground|rooftop/.test(tags.parking ?? '')) continue;
      let [s, pri, hard] = BASE[a.kind] ?? BASE.other;
      let sport = (a.sport ?? tags.sport ?? '').split(';')[0];
      if (tags.indoor === 'yes') continue;
      let pool = false;
      const swim = tags.water === 'swimming_pool' || tags.leisure === 'swimming_pool';
      if (a.kind === 'water' && (swim || (size < 3000 && !tags.water && !tags.waterway && !tags.natural))) {
        const o = obb(outer), roofed = inside(o.cx, o.cz) && outer.filter(([x, z]) => inside(x, z)).length > outer.length / 2;
        if (roofed) continue;
        pool = swim || /\bpool\b/i.test(a.name ?? '') || (!!tags.access && size < 1500);
        if (pool && /indoor/i.test(a.name ?? '')) continue;
      }
      if (tags.landuse === 'farmyard') s = surf('dirt', 'dirt', 0xd8d0b8);
      const play = tags.leisure === 'playground';
      if (play) { sport = 'playground'; s = surf('mulch'); pri = 5; }
      if (a.kind === 'other' && !tags.surface && !play) {
        if (/industrial|railway|garages/.test(tags.landuse ?? '')) { s = surf('gravel'); pri = 1; }
        else continue;
      }
      if (a.kind === 'plaza' && hashStr(a.id) % 3 === 0) s = surf('pavers_grey');
      if (a.kind === 'garden' && size > 1500) s = surf('grass', 'grass', 0xe0f0c8);
      if (a.kind === 'other' && tags.landuse === 'railway') s = surf('gravel', 'gravel', 0xa8a090);
      if (a.kind === 'pitch') {
        if (sport === 'beachvolleyball' || (sport === 'volleyball' && !tags.surface)) s = surf('sand');
        else if (COURTS[sport]) { s = surf('court', 'asphalt', COURTS[sport]); hard = true; }
        else if (sport === 'athletics' && !tags.surface) {
          const o = obb(outer);
          if (size < 60) { s = surf('concrete'); hard = true; } else if (o.hw < 5 && o.hl > o.hw * 3) { s = BASE.track[0]; hard = true; }
        }
      }
      if (a.kind !== 'water' && tags.surface) {
        const o = surfaceOf(a.kind === 'parking' && tags.surface.startsWith('concrete:') ? 'concrete' : tags.surface, s);
        if (!(a.kind === 'pitch' && o.key === 'asphalt' && COURTS[sport])) s = o;
        if (a.kind === 'other' && !play) pri = 3;
        hard = ['asphalt', 'concrete', 'sidewalk', 'pavers'].includes(s.key);
      }
      const patch = dressed.get(a);
      if (patch) { s = surfaceOf(patch.surface, surf('concrete')); pri = 6; hard = HARD_PATCH.test(s.key); if (s.key === 'gravel') s = { ...s, tint: 0xd8c8ae }; }
      const b = bbox(outer), water = a.kind === 'water';
      let level = NaN;
      if (water) {
        const hs = outer.map(([x, z]) => t.at(x, z)).sort((p, q) => p - q);
        const lo = hs[Math.floor(hs.length * 0.1)], hi = hs[Math.floor(hs.length * 0.9)];
        const linear = /river|stream|canal|ditch/.test(tags.water ?? tags.waterway ?? '') || Math.max(b.maxX - b.minX, b.maxZ - b.minZ) > 400;
        if (!linear && hi - lo < 1.2) level = hs[Math.floor(hs.length * 0.5)] + 0.06;
      }
      const z: Zone = { a, poly, b, size, s, pri, lift: 0.006 + pri * 0.002, water, level, hard, sport };
      if (poly.reduce((n, r) => n + r.length, 0) > 24) z.index = new PolyIndex(poly, b.minZ, b.maxZ);
      if (patch) { z.patch = patch; z.lift += riseOf(patch.order); }
      if (pool) z.basin = 'pool';
      else if (water && size < 800 && (tags.amenity === 'fountain' || /fountain/i.test(a.name ?? '') || fountains.some((f) => f.id === a.id || (inPoly(poly, f.at[0], f.at[1]) && !tags.natural)))) z.basin = 'fountain';
      this.list.push(z);
    }
    seatWater(this.list, t);
    for (const q of patches) if (!q.clear) this.reclaim(q);
    this.list = withoutGuesses(this.list);
    this.list.sort((p, q) => p.pri - q.pri || stack(p) - stack(q) || q.size - p.size);
    this.list.forEach((z, i) => { z.pri = z.pri + (i / this.list.length) * 0.4; this.grid.addB(z, z.b); });
  }

  private reclaim(q: Patch) {
    const cut = q.polygon[0], cb = bbox(cut);
    let tangled = false;
    for (const z of this.list) {
      if (!z.hard && !z.patch && !z.water && z.s.key !== 'grass' && q.id.startsWith('grounds:') && cb.minX <= z.b.maxX && cb.maxX >= z.b.minX && cb.minZ <= z.b.maxZ && cb.maxZ >= z.b.minZ) tangled = true;
      if (!z.hard || z.patch || cb.minX > z.b.maxX || cb.maxX < z.b.minX || cb.minZ > z.b.maxZ || cb.maxZ < z.b.minZ) continue;
      const r = z.poly[0], crosses = cut.some((c, i) => r.some((o, j) => segX(c, cut[(i + 1) % cut.length], o, r[(j + 1) % r.length])));
      if (!crosses && !inPoly(z.poly, cut[0][0], cut[0][1])) { tangled ||= inRing(cut, r[0][0], r[0][1]); continue; }
      const left = crosses && notch(r, cut);
      if (left && left.length >= 3) z.poly = [left, ...z.poly.slice(1)];
      else if (!crosses) z.poly = [...z.poly, cut];
      else { tangled = true; continue; }
      z.b = bbox(z.poly[0]);
      if (z.index) z.index = new PolyIndex(z.poly, z.b.minZ, z.b.maxZ);
    }
    if (tangled) this.list.push({ a: { id: `patch:${q.id}`, kind: 'grass', polygon: q.polygon }, poly: q.polygon, b: cb, size: Math.abs(area(cut)), s: surf('grass'), pri: 6, lift: 0.02, water: false, level: NaN, hard: true, sport: '', patch: q });
  }

  at(x: number, z: number): Zone | undefined {
    const c = this.grid.at(x, z);
    for (let i = c.length - 1; i >= 0; i--) {
      const q = c[i], b = q.b;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (q.index ? q.index.has(x, z) : inPoly(q.poly, x, z)) return q;
    }
    return undefined;
  }
  has(x: number, z: number, kind: string) {
    for (const q of this.grid.at(x, z)) if (q.a.kind === kind && x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && (q.index ? q.index.has(x, z) : inPoly(q.poly, x, z))) return q;
    return undefined;
  }
}

export const zoneBox = (z: Zone) => (z.box ??= obb(z.poly[0]));
export const zoneTri = (z: Zone) => (z.tri ??= triangulate(z.poly));
export const waterY = (z: Zone, t: Terrain, x: number, zz: number) => (z.seat ? z.level : Number.isNaN(z.level) ? t.at(x, zz) + 0.08 : Math.max(z.level, t.at(x, zz) + 0.04));

export function stallsOf(z: Zone, blocked: (x: number, zz: number) => boolean): Stall[] {
  if (z.stalls) return z.stalls;
  const out: Stall[] = (z.stalls = []), poly = z.a.polygon, ring = poly[0];
  if (z.size < 60 || z.size > 400000 || z.a.tags?.access === 'no') return out;
  const W = 2.8, D = 5.4, mod = D * 2 + 7;
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length], l = Math.hypot(x1 - x0, z1 - z0);
    if (l > best) { best = l; ux = (x1 - x0) / l; uz = (z1 - z0) / l; }
  }
  const vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of ring) { const u = x * ux + y * uz, v = x * vx + y * vz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const depth = v1 - v0;
  if (depth < D - 0.4) return out;
  const rows: [number, number][] = [];
  if (depth < mod - 2) rows.push([depth < D + 1 ? (v0 + v1) / 2 : v0 + D / 2 + 0.3, -1]);
  else {
    const n = Math.max(1, Math.floor((depth + 2) / mod)), start = v0 + (depth - n * mod) / 2;
    for (let i = 0; i < n; i++) rows.push([start + i * mod + D / 2, -1], [start + (i + 1) * mod - D / 2, 1]);
  }
  const cols = Math.floor((u1 - u0) / W), us = u0 + (u1 - u0 - cols * W) / 2;
  const at = (u: number, v: number): XZ => [u * ux + v * vx, u * uz + v * vz];
  for (const [v, dir] of rows) for (let c = 0; c < cols; c++) {
    const u = us + (c + 0.5) * W, [x, y] = at(u, v);
    if (!inPoly(z.poly, x, y) || blocked(x, y)) continue;
    if (![[-1, -2.3], [-1, 2.3], [1, -2.3], [1, 2.3]].every(([a, b]) => { const p = at(u + a, v + b); return inPoly(z.poly, p[0], p[1]) && !blocked(p[0], p[1]); })) continue;
    out.push({ x, z: y, yaw: Math.atan2(-vx * dir, -vz * dir), w: W, l: D });
  }
  return out;
}
