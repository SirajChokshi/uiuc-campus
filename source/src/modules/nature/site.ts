import type { Area, Bounds, Building, Entrance, Polygon, Road, WorldData, XZ } from '../../core/data.ts';
import { groundsOf, type ResolvedGrounds } from '../../core/building-grounds.ts';
import { bareByTerrace } from '../../core/building-terraces.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, yawForward } from '../../core/geo.ts';

export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function rngFrom(seed: number) {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function noise2(x: number, y: number, seed = 0): number {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class Grid<T> {
  private cells = new Map<number, T[]>();
  readonly size: number;
  constructor(size: number) { this.size = size; }
  static key(i: number, j: number) { return (i + 8192) * 16384 + (j + 8192); }
  cell(i: number, j: number) { return this.cells.get(Grid.key(i, j)); }
  at(x: number, z: number): readonly T[] { return this.cell(Math.floor(x / this.size), Math.floor(z / this.size)) ?? EMPTY; }
  add(item: T, minX: number, minZ: number, maxX = minX, maxZ = minZ) {
    const s = this.size;
    for (let i = Math.floor(minX / s); i <= Math.floor(maxX / s); i++)
      for (let j = Math.floor(minZ / s); j <= Math.floor(maxZ / s); j++) {
        const k = Grid.key(i, j), c = this.cells.get(k);
        if (c) c.push(item); else this.cells.set(k, [item]);
      }
  }
  remove(item: T, x: number, z: number) {
    const c = this.cell(Math.floor(x / this.size), Math.floor(z / this.size)), i = c ? c.indexOf(item) : -1;
    if (i >= 0) c!.splice(i, 1);
  }
  each(x: number, z: number, r: number, fn: (t: T) => void) {
    const s = this.size;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const c = this.cell(i, j);
        if (c) for (const t of c) fn(t);
      }
  }
}
const EMPTY: never[] = [];

interface Seg { ax: number; az: number; dx: number; dz: number; len: number; half: number; left: number; right: number; drive: boolean }
interface Shape<T> { item: T; poly: Polygon; b: Bounds; area: number }
interface Keepout { x: number; z: number; r: number; fx: number; fz: number; reach: number }

type Zone = Shape<Area> & { ground: Ground; rank: number };

const REACH = 12;

const FLAT = /^(cross(ing|walk)|manhole|level_crossing)$/;
export const TREE_KINDS = new Set(['tree', 'tree_row']);
export const PLANT_KINDS = new Set(['shrub', 'bush', 'hedge', 'flowerbed', 'flower_bed']);

export function sidewalkWidth(r: Road) {
  return r.kind === 'service' ? 0.5 : r.kind === 'residential' ? 3.1 : 2.7;
}
export function hasSidewalk(r: Road, side: 'left' | 'right') {
  if (!isDrivable(r)) return false;
  const s = r.sidewalk ?? (r.kind === 'service' || r.kind === 'busway' ? 'none' : 'both');
  return s === 'both' || s === side;
}

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v)); return Number.isFinite(n) ? n : 0; };
export const roadWidth = (r: Road) => num(r.width) || (isDrivable(r) ? 7 : r.kind === 'rail' ? 4 : 2);

export type Ground = 'open' | 'lawn' | 'park' | 'wood' | 'garden' | 'turf' | 'blocked';

const RANK: Record<string, number> = { field: 0, other: 0, park: 1, grass: 2, wood: 2, construction: 3, garden: 4, sand: 4, track: 5, pitch: 6, plaza: 6, parking: 6, water: 7 };

export function doorRoom(b: Building, e: Entrance) {
  const x = e as Entrance & { width?: number; treatment?: string }, tag = `${x.treatment ?? ''} ${e.kind ?? ''} ${b.facade?.features?.join(' ') ?? ''}`;
  const w = num(x.width) / 2 + 1;
  if (/portico|colonnade|column/.test(tag) && (e.main || /portico/.test(x.treatment ?? e.kind ?? ''))) return 7.5;
  if (/porch/.test(tag)) return 4.5;
  if (!e.main) return Math.max(2.2, w);
  return Math.max(/house|residential/.test(b.kind) ? 3.5 : 4, w);
}

export function groundOf(a: Area): Ground | null {
  const t = a.tags ?? {}, surface = t.surface ?? '';
  switch (a.kind) {
    case 'grass': return 'lawn';
    case 'park': return 'park';
    case 'wood': return 'wood';
    case 'garden': return 'garden';
    case 'pitch': return /turf|asphalt|concrete|acrylic|clay|ice|tartan|sand/.test(surface) || /tennis|basketball|volleyball|hockey|pickleball|futsal|skate/.test(a.sport ?? t.sport ?? '') ? 'blocked' : 'turf';
    case 'parking': return /underground/.test(t.parking ?? '') ? null : 'blocked';
    case 'water': case 'plaza': case 'track': case 'sand': case 'field': case 'construction': return 'blocked';
    case 'other':
      if (t.natural === 'scrub' || t.natural === 'shrubbery') return 'garden';
      if (t.natural === 'grassland' || t.landuse === 'meadow' || t.landuse === 'village_green' || t.landuse === 'cemetery' || t.leisure === 'recreation_ground') return 'lawn';
      if (/industrial|railway|garages|quarry|brownfield/.test(t.landuse ?? '') || (surface && !/grass/.test(surface)) || t.amenity || t.leisure === 'swimming_pool' || t.natural === 'wetland') return 'blocked';
      return null;
    default: { const never: never = a.kind; void never; return 'blocked'; }
  }
}

export interface SiteHooks {
  entrances?: (b: Building) => Entrance[];
  surfaceAt?: (x: number, z: number) => string;
  exact?: boolean;
  obstacles?: (x: number, z: number, r: number) => { x: number; z: number; r: number }[];
  clearings?: { x: number; z: number; r: number }[];
  footprints?: { x: number; z: number; r: number }[];
  treeless?: (x: number, z: number) => boolean;
  gone?: (id: string) => boolean;
  crowds?: (x: number, z: number) => boolean;
  patches?: readonly { id?: string; polygon: Polygon; clear: boolean; trees?: boolean; felled?: boolean }[];
  grate?: (x: number, z: number) => boolean;
  covered?: (x: number, z: number, r: number) => boolean;
}

const QUAD = /\bquad(rangle)?\b/i, SPORTS = /playing field|playfield|athletic complex|prairie|detention basin/i;
const QUAD_RIM = 20;

const SOFT = /grass|lawn|turf|meadow|dirt|soil|earth|ground|mulch|moss|leaf|leaves|snow|terrain|forest|wood_?chips/;
export const isSoft = (s: string | undefined) => !s || SOFT.test(s);
export const isGrassy = (s: string | undefined) => !s || /grass|lawn|turf|meadow|terrain|ground/.test(s);

export class Site {
  readonly bounds: Bounds;
  private segs = new Grid<Seg>(24);
  private shapes = new Grid<Shape<Building>>(32);
  private areas = new Grid<Zone>(64);
  private keep = new Grid<Keepout>(24);
  private prints = new Grid<{ x: number; z: number; r: number }>(24);
  private patches = new Grid<{ poly: Polygon; b: Bounds; clear: boolean; trees?: boolean; felled?: boolean; front?: boolean }>(32);
  private art = new Grid<number>(16);
  private hooks: SiteHooks;
  readonly grounds?: ResolvedGrounds;
  readonly areaInfo: { area: Area; ground: Ground; size: number; b: Bounds }[] = [];
  private quads: { poly: Polygon; b: Bounds; formal: boolean }[] = [];

  constructor(data: WorldData, hooks: SiteHooks = {}) {
    this.bounds = data.manifest.bounds;
    this.hooks = hooks;
    this.grounds = groundsOf(data);
    for (const r of data.roads) {
      if (r.tunnel || (r.layer ?? 0) < 0 || !r.points) continue;
      const w = roadWidth(r), drive = isDrivable(r) || r.kind === 'rail';
      const half = w / 2 + (r.kind === 'rail' ? 1.5 : 0);
      const walk = (s: 'left' | 'right') => (!isDrivable(r) ? 0 : (hasSidewalk(r, s) && !hooks.exact ? sidewalkWidth(r) : 0) + 0.3);
      const left = walk('left'), right = walk('right');
      this.line(r.points, half, left, right, drive);
    }
    for (const b of data.buildings) {
      if (!b.polygon?.[0] || b.polygon[0].length < 3) continue;
      this.shape(b, b.polygon);
      for (const p of b.parts ?? []) if (p.polygon?.[0]?.length >= 3 && (p.minHeight ?? 0) < 8) this.shape(b, p.polygon);
      let ents: Entrance[] = b.entrances ?? [];
      try { ents = hooks.entrances?.(b) ?? ents; } catch {   }
      for (const e of ents) {
        if (!e?.at) continue;
        const [fx, fz] = yawForward(e.yaw ?? 0);
        this.keepout(e.at[0], e.at[1], doorRoom(b, e), fx, fz, e.main ? 9 : 5);
      }
    }
    for (const a of data.areas) {
      if (!a.polygon?.[0] || a.polygon[0].length < 3) continue;
      const ground = a.landmark ? 'blocked' : groundOf(a);
      if (!ground) continue;
      const s = { item: a, poly: a.polygon, b: boundsOf(a.polygon[0]), area: Math.abs(ringArea(a.polygon[0])), ground, rank: a.landmark ? 8 : a.kind === 'other' && a.tags?.surface ? 3 : RANK[a.kind] ?? 0 };
      this.areas.add(s, s.b.minX, s.b.minZ, s.b.maxX, s.b.maxZ);
      this.areaInfo.push({ area: a, ground: s.ground, size: s.area, b: s.b });
      if ((ground === 'park' || ground === 'lawn') && a.name && (QUAD.test(a.name) || SPORTS.test(a.name))) this.quads.push({ poly: a.polygon, b: s.b, formal: QUAD.test(a.name) });
    }
    for (const p of data.props) {
      if (!p.landmark && (TREE_KINDS.has(p.kind) || FLAT.test(p.kind) || ((PLANT_KINDS.has(p.kind) || /hedge/.test(p.kind)) && !(hooks.exact && p.points)))) continue;
      if (p.points && p.points.length > 1) { this.line(p.points, 0.3, 0, 0, false); continue; }
      if (!p.at) continue;
      if (p.landmark && p.kind === 'tree') { this.keepout(p.at[0], p.at[1], 2); continue; }
      const big = /fountain|statue|shelter|memorial|monument|artwork/.test(p.kind);
      this.keepout(p.at[0], p.at[1], Math.max(num(p.radius), big ? 3 : 1) + 0.3);
      if (/statue|sculpture|memorial|monument|artwork/.test(p.kind)) this.around(p.at[0], p.at[1]);
    }
    for (const s of data.transit?.stops ?? []) this.keepout(s.at[0], s.at[1], 4);
    for (const p of data.places ?? []) if (!/district|area|neighbo|park|quad|region/.test(p.kind)) this.keepout(p.at[0], p.at[1], 3);
    for (const c of hooks.clearings ?? []) this.keepout(c.x, c.z, c.r);
    for (const f of hooks.footprints ?? []) { const e = f.r + 5; this.around(f.x, f.z); this.prints.add(f, f.x - e, f.z - e, f.x + e, f.z + e); }
    for (const clear of [false, true]) for (const q of hooks.patches ?? []) {
      if (q.clear !== clear || !(q.polygon?.[0]?.length >= 3)) continue;
      const b = boundsOf(q.polygon[0]);
      this.patches.add({ poly: q.polygon, b, clear, trees: q.trees, felled: q.felled, front: q.id?.startsWith('front:') }, b.minX - 4, b.minZ - 4, b.maxX + 4, b.maxZ + 4);
    }
    const sp = data.manifest.spawn?.at;
    if (sp) this.keepout(sp[0], sp[1], 3);
  }

  private around(x: number, z: number) { this.art.add(1, x - 4, z - 4, x + 4, z + 4); }

  private line(pts: XZ[], half: number, left: number, right: number, drive: boolean) {
    const pad = half + Math.max(left, right) + REACH;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-3) continue;
      const s: Seg = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, half, left, right, drive };
      const n = Math.ceil(len / 48);
      if (n === 1) { this.segs.add(s, Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad); continue; }
      for (let k = 0; k < n; k++) {
        const l = len / n, x0 = ax + s.dx * l * k, z0 = az + s.dz * l * k, x1 = x0 + s.dx * l, z1 = z0 + s.dz * l;
        this.segs.add({ ...s, ax: x0, az: z0, len: l }, Math.min(x0, x1) - pad, Math.min(z0, z1) - pad, Math.max(x0, x1) + pad, Math.max(z0, z1) + pad);
      }
    }
  }

  private shape(item: Building, poly: Polygon) {
    const b = boundsOf(poly[0]);
    this.shapes.add({ item, poly, b, area: 0 }, b.minX - REACH, b.minZ - REACH, b.maxX + REACH, b.maxZ + REACH);
  }

  private keepout(x: number, z: number, r: number, fx = 0, fz = 0, reach = 0) {
    const ex = x + fx * reach, ez = z + fz * reach, p = r + 4;
    this.keep.add({ x, z, r, fx, fz, reach }, Math.min(x, ex) - p, Math.min(z, ez) - p, Math.max(x, ex) + p, Math.max(z, ez) + p);
  }

  inBounds(x: number, z: number, m = 0) {
    const b = this.bounds;
    return x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m;
  }

  roadGap(x: number, z: number, walks = true, driveOnly = false): number {
    let best = REACH;
    for (const s of this.segs.at(x, z)) {
      if (driveOnly && !s.drive) continue;
      const px = x - s.ax, pz = z - s.az;
      let t = px * s.dx + pz * s.dz;
      t = t < 0 ? 0 : t > s.len ? s.len : t;
      const ex = px - s.dx * t, ez = pz - s.dz * t;
      let d = Math.sqrt(ex * ex + ez * ez) - s.half;
      if (walks) d -= px * s.dz - pz * s.dx > 0 ? s.left : s.right;
      if (d < best) best = d;
    }
    return best;
  }

  wallGap(x: number, z: number): number {
    let best = REACH;
    for (const s of this.shapes.at(x, z)) {
      const b = s.b;
      if (x < b.minX - best || x > b.maxX + best || z < b.minZ - best || z > b.maxZ + best) continue;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(s.poly, x, z)) return 0;
      for (const ring of s.poly) best = Math.min(best, ringDist(ring, x, z, best));
    }
    return best;
  }

  keepGap(x: number, z: number): number {
    let best = 4;
    for (const k of this.keep.at(x, z)) {
      const px = x - k.x, pz = z - k.z;
      const t = Math.min(Math.max(px * k.fx + pz * k.fz, 0), k.reach);
      const d = Math.hypot(px - k.fx * t, pz - k.fz * t) - k.r;
      if (d < best) best = d;
    }
    return best;
  }

  openGround(x: number, z: number): 'quad' | 'rim' | 'sports' | null {
    for (const q of this.quads) {
      const m = q.formal ? QUAD_RIM : 0;
      if (x < q.b.minX - m || x > q.b.maxX + m || z < q.b.minZ - m || z > q.b.maxZ + m) continue;
      if (inPolygon(q.poly, x, z)) return q.formal ? 'quad' : 'sports';
      if (m && ringDist(q.poly[0], x, z, m) < m) return 'rim';
    }
    return null;
  }

  quadGap(x: number, z: number) {
    let best = 80;
    for (const q of this.quads) {
      if (!q.formal || x < q.b.minX - best || x > q.b.maxX + best || z < q.b.minZ - best || z > q.b.maxZ + best) continue;
      best = inPolygon(q.poly, x, z) ? 0 : ringDist(q.poly[0], x, z, best);
    }
    return best;
  }

  quadDepth(x: number, z: number) {
    for (const q of this.quads) if (q.formal && inPolygon(q.poly, x, z)) return ringDist(q.poly[0], x, z);
    return 0;
  }

  areaAt(x: number, z: number) {
    let hit: (Zone) | undefined;
    for (const s of this.areas.at(x, z)) {
      const b = s.b;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (hit && (s.rank < hit.rank || (s.rank === hit.rank && s.area >= hit.area))) continue;
      if (inPolygon(s.poly, x, z)) hit = s;
    }
    return hit;
  }
  ground(x: number, z: number): Ground { return this.grounds?.coverAt(x, z)?.surface === 'grass' ? 'lawn' : this.areaAt(x, z)?.ground ?? 'open'; }

  surface(x: number, z: number) { return this.hooks.surfaceAt?.(x, z); }

  free(x: number, z: number, road: number, wall: number, keep = 0.5) {
    if (!(this.inBounds(x, z, 2) && this.keepGap(x, z) >= keep && this.roadGap(x, z) >= road && this.wallGap(x, z) >= wall)) return false;
    if (!this.soft(x, z, Math.min(road, 1))) return false;
    return !this.blocked(x, z, keep + 0.5);
  }

  soft(x: number, z: number, r = 0) {
    if (!isSoft(this.surface(x, z))) return false;
    if (!this.hooks.exact || r <= 0) return true;
    return isSoft(this.surface(x + r, z)) && isSoft(this.surface(x - r, z)) && isSoft(this.surface(x, z + r)) && isSoft(this.surface(x, z - r));
  }
  onPrint(x: number, z: number, r: number) {
    for (const f of this.prints.at(x, z)) if (Math.hypot(x - f.x, z - f.z) - f.r < r) return true;
    return false;
  }

  pour(list: readonly { polygon: Polygon }[]) { for (const q of list) { const b = boundsOf(q.polygon[0]); this.patches.add({ poly: q.polygon, b, clear: true }, b.minX - 4, b.minZ - 4, b.maxX + 4, b.maxZ + 4); } }
  gone(id: string) { return !!this.hooks.gone?.(id) || !!this.grounds?.felled.has(id); }
  treeless(x: number, z: number) {
    if (this.hooks.treeless?.(x, z) || this.grounds?.treeless(x, z)) return true;
    for (const q of this.patches.at(x, z)) if (q.felled && (inPolygon(q.poly, x, z) || ringDist(q.poly[0], x, z, 0.8) < 0.8)) return true;
    return false;
  }
  crowds(x: number, z: number) { return !!this.hooks.crowds?.(x, z); }
  covered(x: number, z: number, r: number) { return !!this.hooks.covered?.(x, z, r); }
  cleared(x: number, z: number, r: number) {
    if (this.grounds?.paved(x, z, r)) return true;
    for (const q of this.patches.at(x, z)) if (q.clear && (inPolygon(q.poly, x, z) || ringDist(q.poly[0], x, z, r) < r) && !(q.front && this.areaAt(x, z)?.item.tags?.planter === 'yes')) return true;
    return false;
  }

  roots(x: number, z: number, r = 0) { return this.soft(x, z, r) || this.inGrate(x, z) || !!this.grounds?.coverAt(x, z); }
  inGrate(x: number, z: number) {
    for (const q of this.patches.at(x, z)) if (q.trees && inPolygon(q.poly, x, z)) return !this.hooks.grate || this.hooks.grate(x, z);
    return false;
  }

  blocked(x: number, z: number, r: number) {
    return this.onPrint(x, z, r) || !!this.hooks.obstacles?.(x, z, r + 1).some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
  }

  grassMask(minX: number, minZ: number, n: number, cell: number, out: Uint8Array) {
    const size = n * cell, maxX = minX + size, maxZ = minZ + size;
    out.fill(1);
    const shapes: (Zone)[] = [];
    const seen = new Set<unknown>();
    this.areas.each(minX + size / 2, minZ + size / 2, size / 2, (s) => { if (!seen.has(s)) { seen.add(s); shapes.push(s); } });
    shapes.sort((a, b) => a.rank - b.rank || b.area - a.area);
    const code: Record<Ground, number> = { open: 1, lawn: 2, park: 2, wood: 3, garden: 3, turf: 4, blocked: 0 };
    for (const s of shapes) fillPoly(s.poly, minX, minZ, n, cell, out, code[s.ground]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, c = out[k];
      if (!c) continue;
      const x = minX + (i + 0.5) * cell, z = minZ + (j + 0.5) * cell;
      if (!this.inBounds(x, z)) out[k] = 0;
    }
    const laid = new Set<{ poly: Polygon; clear: boolean }>();
    this.patches.each(minX + size / 2, minZ + size / 2, size / 2, (q) => laid.add(q));
    for (const clear of [false, true]) for (const q of laid) if (q.clear === clear) fillPoly(q.poly, minX, minZ, n, cell, out, clear ? 0 : code.lawn);
    this.shapes.each(minX + size / 2, minZ + size / 2, size / 2, (s) => { if (!seen.has(s)) { seen.add(s); fillPoly(s.poly, minX, minZ, n, cell, out, 0); } });
    this.segs.each(minX + size / 2, minZ + size / 2, size / 2, (s) => {
      if (seen.has(s)) return;
      seen.add(s);
      const bx = s.ax + s.dx * s.len, bz = s.az + s.dz * s.len, r = s.half + 0.15;
      if (Math.max(s.ax, bx) + r < minX || Math.min(s.ax, bx) - r > maxX || Math.max(s.az, bz) + r < minZ || Math.min(s.az, bz) - r > maxZ) return;
      const i0 = Math.max(0, Math.floor((Math.min(s.ax, bx) - r - minX) / cell)), i1 = Math.min(n - 1, Math.floor((Math.max(s.ax, bx) + r - minX) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(s.az, bz) - r - minZ) / cell)), j1 = Math.min(n - 1, Math.floor((Math.max(s.az, bz) + r - minZ) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = minX + (i + 0.5) * cell - s.ax, pz = minZ + (j + 0.5) * cell - s.az;
        const t = Math.min(Math.max(px * s.dx + pz * s.dz, 0), s.len), ex = px - s.dx * t, ez = pz - s.dz * t;
        if (ex * ex + ez * ez < r * r) out[j * n + i] = 0;
      }
    });
    this.prints.each(minX + size / 2, minZ + size / 2, size / 2, (f) => {
      if (seen.has(f)) return;
      seen.add(f);
      const e = f.r + cell;
      const i0 = Math.max(0, Math.floor((f.x - e - minX) / cell)), i1 = Math.min(n - 1, Math.floor((f.x + e - minX) / cell));
      const j0 = Math.max(0, Math.floor((f.z - e - minZ) / cell)), j1 = Math.min(n - 1, Math.floor((f.z + e - minZ) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(minX + (i + 0.5) * cell - f.x, minZ + (j + 0.5) * cell - f.z) - f.r < cell * 0.5) out[j * n + i] = 0;
    });
    if (this.hooks.surfaceAt && this.art.at(minX + size / 2, minZ + size / 2).length) {
      const M = n + 1, bare = new Uint8Array(M * M);
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const key = this.hooks.surfaceAt(minX + i * cell, minZ + j * cell);
        if (!isGrassy(key)) bare[j * M + i] = /dirt/.test(key) ? 1 : 2;
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const q = j * M + i, k = j * n + i, worst = Math.max(bare[q], bare[q + 1], bare[q + M], bare[q + M + 1]);
        if (worst === 2 || (worst === 1 && out[k] !== 3)) out[k] = 0;
      }
    } else if (this.hooks.surfaceAt) {
      const step = Math.max(1, Math.round(1 / cell));
      for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) {
        let c = 0;
        for (let v = j; v < Math.min(n, j + step) && !c; v++) for (let u = i; u < Math.min(n, i + step) && !c; u++) c = out[v * n + u];
        if (!c) continue;
        const key = this.hooks.surfaceAt(minX + (i + step / 2) * cell, minZ + (j + step / 2) * cell);
        if (isGrassy(key) || (c === 3 && /dirt/.test(key))) continue;
        for (let v = j; v < Math.min(n, j + step); v++) for (let u = i; u < Math.min(n, i + step); u++) out[v * n + u] = 0;
      }
    }
    if (this.grounds?.covers.length) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (out[k] && (this.grounds.paved(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell, cell * 0.75) || (this.grounds.terraces.length && bareByTerrace(this.grounds, minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell, cell * 0.75)))) out[k] = 0;
    }
  }
}

export function ringDist(ring: XZ[], x: number, z: number, best = Infinity) {
  let b2 = best * best;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0], az = ring[j][1], dx = ring[i][0] - ax, dz = ring[i][1] - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - ax - dx * t, ez = z - az - dz * t, d2 = ex * ex + ez * ez;
    if (d2 < b2) b2 = d2;
  }
  return Math.sqrt(b2);
}

export function fillPoly(poly: Polygon, minX: number, minZ: number, n: number, cell: number, out: Uint8Array, v: number) {
  const xs: number[] = [];
  for (let j = 0; j < n; j++) {
    const z = minZ + (j + 0.5) * cell;
    xs.length = 0;
    for (const ring of poly) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const a = ring[i], b = ring[k];
      if (a[1] > z !== b[1] > z) xs.push(a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    for (let m = 0; m + 1 < xs.length; m += 2) {
      const i0 = Math.max(0, Math.ceil((xs[m] - minX) / cell - 0.5)), i1 = Math.min(n, Math.ceil((xs[m + 1] - minX) / cell - 0.5));
      if (i1 > i0) out.fill(v, j * n + i0, j * n + i1);
    }
  }
}

export function* along(pts: XZ[], spacing: number, start: number) {
  let next = start, acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    while (next <= acc + len) {
      const t = next - acc;
      yield { x: ax + dx * t, z: az + dz * t, dx, dz, s: next };
      next += spacing;
    }
    acc += len;
  }
}
