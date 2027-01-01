
import type { Area, Bounds, Building, Polygon, Road, WorldData, XZ } from '../core/data.ts';
import { SpatialHash, boundsOf, inPolygon, isDrivable, ringArea, yawFromDir, type Geo } from '../core/geo.ts';
import type { Ground, Habitat, P, Perch } from '../modules/nature/birds/flock.ts';
import type { WorldService } from '../modules/world/api.ts';
import { PolyIndex, segDist } from '../modules/world/util.ts';

const SHOPS = /^(commercial|office|hotel|dining|mixed_use)$/, PAVING = /concrete|sidewalk|paver|brick|limestone|stone|gravel/;
const SOFT = /grass|lawn|turf|meadow|dirt|soil|earth|ground|mulch|moss|leaf|leaves|snow|terrain|forest|wood_?chips/;
const QUAD = /\bquad(rangle)?\b/i, NO_PERCH = /canopy|stadium|arena/;
const RANK: Record<string, number> = { field: 0, other: 0, park: 1, grass: 2, wood: 2, construction: 3, garden: 4, sand: 4, track: 5, pitch: 6, plaza: 6, parking: 6, water: 7 };

export interface Mass { poly: Polygon; y0: number; y1: number; eave: number; roof: number; open: boolean; grounded: boolean; grid?: unknown }
export interface Hit { dist: number; point: P; normal: P }

export interface Surroundings {
  data: Pick<WorldData, 'areas' | 'roads' | 'manifest'>;
  geo: Pick<Geo, 'height' | 'buildingsNear' | 'buildingAt' | 'roadsNear'>;
  world?: Partial<Pick<WorldService, 'groundY' | 'surfaceAt' | 'concreteRoadAt' | 'propsNear'>>;
  trees(x: number, z: number, r: number): readonly { x: number; z: number; trunk: number }[];
  covered(x: number, z: number, r: number): boolean;
  ray(from: P, dir: P, length: number): Hit | null;
  roof(x: number, z: number): number | undefined;
  masses(id: string): readonly Mass[] | undefined;
  seen(x: number, y: number, z: number): boolean;
}

type Use = 'lawn' | 'green' | 'plaza' | 'shut';

function useOf(a: Area): Use | null {
  if (a.landmark) return 'shut';
  const t = a.tags ?? {}, surface = t.surface ?? '';
  switch (a.kind) {
    case 'grass': case 'park': return 'lawn';
    case 'wood': case 'garden': return 'green';
    case 'plaza': return 'plaza';
    case 'parking': return /underground/.test(t.parking ?? '') ? null : 'shut';
    case 'pitch': case 'water': case 'track': case 'sand': case 'field': case 'construction': return 'shut';
    case 'other':
      if (t.natural === 'scrub' || t.natural === 'shrubbery') return 'green';
      if (t.natural === 'grassland' || t.landuse === 'meadow' || t.landuse === 'village_green' || t.landuse === 'cemetery' || t.leisure === 'recreation_ground') return 'lawn';
      if (/industrial|railway|garages|quarry|brownfield/.test(t.landuse ?? '') || (surface && !/grass/.test(surface)) || t.amenity || t.leisure === 'swimming_pool' || t.natural === 'wetland') return 'shut';
      return null;
    default: { const never: never = a.kind; void never; return 'shut'; }
  }
}

interface Zone extends Bounds { poly: Polygon; use: Use; rank: number; size: number; rows?: PolyIndex }
interface Prop { x: number; z: number; r: number }

const inBox = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
function holds(q: Zone, x: number, z: number) {
  if (!inBox(q, x, z)) return false;
  if (q.poly[0].length > 64) return (q.rows ??= new PolyIndex(q.poly, q.minZ, q.maxZ)).has(x, z);
  return inPolygon(q.poly, x, z);
}
function within(poly: Polygon, x: number, z: number, r: number) {
  for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if ((a[0] < x - r && b[0] < x - r) || (a[0] > x + r && b[0] > x + r) || (a[1] < z - r && b[1] < z - r) || (a[1] > z + r && b[1] > z + r)) continue;
    if (segDist(x, z, a, b) < r) return true;
  }
  return false;
}
export const touches = (poly: Polygon, b: Bounds, x: number, z: number, r: number) => inBox(b, x, z, r) && (inPolygon(poly, x, z) || (r > 0 && within(poly, x, z, r)));

const driven = (r: Road) => !r.tunnel && (r.layer ?? 0) >= 0 && (isDrivable(r) || r.kind === 'rail');
const halfOf = (r: Road) => (Number(r.width) || (r.kind === 'rail' ? 4 : 7)) / 2 + (r.kind === 'rail' ? 1.5 : 0);
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
const DOWN: P = { x: 0, y: -1, z: 0 };
const CELL = 32, WIDE = 20;
const INSET = 0.12;

export function habitat(S: Surroundings): Habitat {
  const { geo, world } = S, bounds = S.data.manifest.bounds;
  const zones = new SpatialHash<Zone>(64), quads: Zone[] = [];
  for (const a of S.data.areas) {
    if (!(a.polygon?.[0]?.length >= 3)) continue;
    const use = useOf(a);
    if (!use) continue;
    const q: Zone = { ...boundsOf(a.polygon[0]), poly: a.polygon, use, size: Math.abs(ringArea(a.polygon[0])), rank: a.landmark ? 8 : a.kind === 'other' && a.tags?.surface ? 3 : RANK[a.kind] ?? 0 };
    zones.insert(q, q);
    if (use === 'lawn' && a.name && QUAD.test(a.name)) quads.push(q);
  }
  let reach = 0;
  for (const r of S.data.roads) if (driven(r)) reach = Math.max(reach, halfOf(r));
  reach = Math.min(reach, 30) + 0.6;

  const ground = (x: number, z: number) => {
    const t = geo.height(x, z), g = world?.groundY?.(x, z, t);
    return g !== undefined && Number.isFinite(g) && Math.abs(g - t) < 1.5 ? g : t;
  };
  const zoneAt = (x: number, z: number) => {
    let hit: Zone | undefined;
    const l = zones.at(x, z);
    if (l) for (let i = 0; i < l.length; i++) {
      const q = l[i];
      if (hit && (q.rank < hit.rank || (q.rank === hit.rank && q.size >= hit.size))) continue;
      if (holds(q, x, z)) hit = q;
    }
    return hit;
  };
  const byWall = (x: number, z: number) => {
    for (const b of geo.buildingsNear(x, z, 1)) {
      if (inPolygon(b.polygon, x, z) || within(b.polygon, x, z, 1)) return true;
      if (b.parts) for (const p of b.parts) if (p.polygon?.[0]?.length >= 3 && (p.minHeight ?? 0) < 8 && (inPolygon(p.polygon, x, z) || within(p.polygon, x, z, 1))) return true;
    }
    return false;
  };
  const byRoad = (x: number, z: number) => {
    for (const h of geo.roadsNear(x, z, reach, driven)) if (h.dist - halfOf(h.road) < 0.6) return true;
    return false;
  };

  const props = new Map<number, Prop[]>();
  const blocked = (x: number, z: number) => {
    if (!world?.propsNear) return false;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = key(i, j);
    let l = props.get(k);
    if (!l) {
      if (props.size > 64) props.clear();
      props.set(k, (l = []));
      for (const o of world.propsNear((i + 0.5) * CELL, (j + 0.5) * CELL, CELL * 0.71 + WIDE + 4)) {
        if (o.radius !== undefined) { if (o.radius > 0) l.push({ x: o.x, z: o.z, r: Math.min(o.radius, WIDE) + 0.3 }); }
        else if (o.kind !== 'tree' && !o.id.startsWith('alley:')) l.push({ x: o.x, z: o.z, r: /fountain|statue/.test(o.kind) ? 1.3 : 1.1 });
      }
    }
    for (let n = 0; n < l.length; n++) { const o = l[n], dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz < o.r * o.r) return true; }
    return false;
  };

  const o: P = { x: 0, y: 0, z: 0 }, dir: P = { x: 0, y: 0, z: 0 };
  const down = (x: number, y: number, z: number, length: number) => { o.x = x; o.y = y; o.z = z; return S.ray(o, DOWN, length); };

  const cover = (x: number, z: number): Ground => {
    if (!(x > bounds.minX + 5 && x < bounds.maxX - 5 && z > bounds.minZ + 5 && z < bounds.maxZ - 5)) return null;
    const q = zoneAt(x, z);
    if (q?.use === 'shut') return null;
    const t = geo.height(x, z), s = world?.surfaceAt?.(x, z, t);
    const kind = (!s || SOFT.test(s)) && q?.use !== 'plaza' ? 'grass' : (s === undefined || PAVING.test(s)) && !world?.concreteRoadAt?.(x, z) ? 'paved' : null;
    if (!kind || byWall(x, z) || byRoad(x, z) || blocked(x, z) || S.covered(x, z, 0.5)) return null;
    for (const tr of S.trees(x, z, 2)) if (Math.hypot(tr.x - x, tr.z - z) < tr.trunk + 0.3) return null;
    return down(x, ground(x, z) + 2.5, z, 2.4) ? null : kind;
  };

  const towns = new Map<number, number>();
  const town = (x: number, z: number) => {
    const i = Math.floor(x / 24), j = Math.floor(z / 24), k = key(i, j);
    let v = towns.get(k);
    if (v === undefined) {
      let shops = 0, blocks = 0;
      for (const b of geo.buildingsNear(i * 24 + 12, j * 24 + 12, 30)) {
        if (SHOPS.test(b.kind ?? '')) shops++;
        else if (b.kind === 'residential' && (b.height ?? 0) > 11) blocks++;
      }
      v = quads.some((q) => touches(q.poly, q, x, z, 15)) ? 0 : Math.min(1, shops * 0.35 + blocks * 0.25);
      towns.set(k, v);
    }
    return v;
  };

  const coping = (masses: readonly Mass[], x: number, z: number, nx: number, nz: number): Perch | null => {
    const px = x - nx * 0.6, pz = z - nz * 0.6;
    let m: Mass | undefined;
    for (const q of masses) if ((!m || q.roof > m.roof) && inPolygon(q.poly, px, pz)) m = q;
    if (!m || m.grid || m.open) return null;
    const roof = m.roof;
    if (down(x + nx * 1.2, roof + 2, z + nz * 1.2, 3)) return null;
    const deck = down(px, roof + 2, pz, 3);
    if (!deck || deck.normal.y < 0.98 || Math.abs(deck.point.y - roof) > 0.3) return null;
    const floor = deck.point.y;
    dir.x = -nx; dir.y = 0; dir.z = -nz;
    const wall = (y: number) => { o.x = x + nx; o.y = y; o.z = z + nz; return S.ray(o, dir, 1.6); };
    const face = wall(floor - 0.2);
    if (!face) return null;
    const edge = face.dist - 1;
    let y = floor;
    if (wall(floor + 0.1)) {
      let lo = floor + 0.1, hi = floor + 2.5;
      if (wall(hi)) return null;
      for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (wall(mid)) lo = mid; else hi = mid; }
      y = hi;
    }
    const d = edge + INSET;
    return { x: x - nx * d, y, z: z - nz * d, yaw: yawFromDir(nx, nz) };
  };
  const footing = (id: string, x: number, z: number, nx: number, nz: number) => {
    const masses = S.masses(id), p = masses?.length ? coping(masses, x, z, nx, nz) : null;
    if (!p) return null;
    const up = p.y - ground(p.x, p.z);
    if (up < 3 || up > 28) return null;
    p.beside = (along) => { const q = coping(masses!, x + nz * along, z - nx * along, nx, nz); return q && Math.abs(q.y - p.y) < 0.5 ? q : null; };
    return p;
  };
  const ledge = (x: number, z: number, r: number, rnd: () => number): Perch | null => {
    const list = geo.buildingsNear(x, z, r).filter((b: Building) => !b.landmark && !NO_PERCH.test(b.kind ?? '') && (b.height ?? 8) < 28);
    if (!list.length) return null;
    const b = list[Math.floor(rnd() * list.length)], ring: XZ[] = b.polygon[0];
    let best: { x: number; z: number; nx: number; nz: number; score: number } | null = null;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], dx = ring[(i + 1) % ring.length][0] - ax, dz = ring[(i + 1) % ring.length][1] - az, l = Math.hypot(dx, dz);
      if (l < 6) continue;
      const along = ((x - ax) * dx + (z - az) * dz) / l, t = Math.max(2, Math.min(l - 2, along + (rnd() - 0.5) * 16)), px = ax + (dx / l) * t, pz = az + (dz / l) * t;
      let nx = dz / l, nz = -dx / l;
      if (inPolygon(b.polygon, px + nx * 0.5, pz + nz * 0.5)) { nx = -nx; nz = -nz; }
      const d = Math.hypot(x - px, z - pz) || 1, face = ((x - px) * nx + (z - pz) * nz) / d;
      if (face > 0.4 && d > 10 && d < r && (!best || d < best.score)) best = { x: px, z: pz, nx, nz, score: d };
    }
    return best && footing(b.id, best.x, best.z, best.nx, best.nz);
  };

  return {
    ground, cover, town, ledge,
    trees: (x, z) => S.trees(x, z, 20).length,
    clear: (a, b) => {
      const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      dir.x = (b.x - a.x) / l; dir.y = (b.y - a.y) / l; dir.z = (b.z - a.z) / l;
      if (S.ray(a, dir, l)) return false;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, y = (a.y + b.y) / 2, under = geo.buildingAt(mx, mz);
      return !under || y > (S.roof(mx, mz) ?? geo.height(mx, mz) + (under.height ?? 10) + 1);
    },
    seen: S.seen,
  };
}
