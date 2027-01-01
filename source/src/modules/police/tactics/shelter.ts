import type { Area, Bounds, Building, Entrance, Polygon, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, SpatialHash, yawForward, yawFromDir } from '../../../core/geo.ts';
import { clamp, dist, isStreet, type Obstacles, type RoadGraph } from '../nav.ts';

export type ShelterKind = 'alley' | 'covered' | 'garage' | 'lot' | 'nook';

export interface Shelter {
  kind: ShelterKind;
  reach: number;
  cool: number;
  roofed: boolean;
  id: string;
}

const RULES: Record<ShelterKind, { reach: number; cool: number; roofed: boolean }> = {
  garage: { reach: 12, cool: 2.4, roofed: true },
  covered: { reach: 24, cool: 1.8, roofed: true },
  alley: { reach: 32, cool: 1.6, roofed: false },
  nook: { reach: 18, cool: 1.7, roofed: false },
  lot: { reach: 40, cool: 1.3, roofed: false },
};

export const shelter = (kind: ShelterKind, id: string): Shelter => ({ kind, id, ...RULES[kind] });

export function shelterReach(s: Shelter, level: number, still: boolean) {
  return s.reach * (0.75 + level * 0.1) * (still ? 0.6 : 1);
}

export function shelterCool(s: Shelter, still: boolean) { return still ? s.cool + 0.4 : s.cool; }

export const isGarage = (b: Pick<Building, 'kind' | 'name' | 'height'>) =>
  b.kind === 'parking' || (b.height > 5 && b.kind !== 'canopy' && /parking (garage|deck|structure|ramp)/i.test(b.name ?? ''));
const covered = (r: Road) => !!r.tunnel || r.tags?.covered === 'yes' || r.tags?.tunnel === 'building_passage';
export const isAlley = (r: Road) => r.kind === 'service' && (r.tags?.service === 'alley' || /\balley\b/i.test(r.name ?? ''));
const hides = (r: Road) => covered(r) ? r.kind !== 'rail' : r.kind === 'service' && !/drive-through|parking_aisle/.test(r.tags?.service ?? '');
const open = (b: Building) => b.height >= 2.5 && (b.kind === 'canopy' || (!!b.parts?.length && b.parts.every((p) => p.minHeight > 2.5)));

export interface Door { at: XZ; yaw: number; garage: Building }

interface Zone { poly: Polygon; b: Bounds; s: Shelter }
interface Seg { road: Road; a: XZ; b: XZ }

class Ways {
  private hash = new SpatialHash<Seg>(48);
  readonly list: Seg[] = [];
  constructor(roads: Road[]) {
    for (const road of roads) {
      if (!hides(road)) continue;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i];
        if (dist(a[0], a[1], b[0], b[1]) < 0.1) continue;
        const s = { road, a, b };
        this.list.push(s); this.hash.insert(s, boundsOf([a, b]));
      }
    }
  }
  snap(x: number, z: number, r: number) {
    let best: Seg | null = null, bd = r;
    for (const s of this.hash.query(x, z, r)) { const d = off(x, z, s.a, s.b); if (d < bd) { bd = d; best = s; } }
    if (!best) return null;
    const l = dist(best.a[0], best.a[1], best.b[0], best.b[1]);
    return { road: best.road, dist: bd, dx: (best.b[0] - best.a[0]) / l, dz: (best.b[1] - best.a[1]) / l };
  }
}

export class Hideouts {
  readonly garages: Building[];
  private ways: Ways | null = null;
  private zones: SpatialHash<Zone> | null = null;
  private memo = new Map<number, Shelter | null>();
  private data: { roads: Road[]; buildings: Building[]; areas: Area[] };
  private roads: RoadGraph;
  private obs: Obstacles;
  private gate: Map<Building, Door[]> = new Map();
  private near?: (x: number, z: number, r: number, f: (r: Road) => boolean) => { road: Road; dist: number; dx: number; dz: number } | null | undefined;
  private entrances: (b: Building) => Entrance[];

  constructor(data: { roads: Road[]; buildings: Building[]; areas: Area[] }, roads: RoadGraph, obs: Obstacles, entrances: (b: Building) => Entrance[] = (b) => b.entrances ?? [], near?: Hideouts['near']) {
    this.data = data; this.near = near; this.roads = roads; this.obs = obs; this.entrances = entrances;
    this.garages = data.buildings.filter((b) => b.polygon?.[0]?.length > 2 && isGarage(b));
  }

  private build() {
    if (this.zones) return;
    if (!this.near) this.ways = new Ways(this.data.roads);
    this.zones = new SpatialHash<Zone>(64);
    const add = (poly: Polygon, s: Shelter) => { if (poly?.[0]?.length > 2) { const b = boundsOf(poly[0]); this.zones!.insert({ poly, b, s }, b); } };
    for (const a of this.data.areas) if (a.kind === 'parking' && a.polygon?.[0]?.length > 2 && !/multi|underground|rooftop|street_side|lane/.test(a.tags?.parking ?? '') && Math.abs(ringArea(a.polygon[0])) > 500) add(a.polygon, shelter('lot', a.id));
    for (const b of this.data.buildings) {
      if (isGarage(b)) add(b.polygon, shelter('garage', b.id));
      else if (open(b) && b.polygon?.[0] && Math.abs(ringArea(b.polygon[0])) > 25 && !/bridge/i.test(b.name ?? '')) add(b.polygon, shelter('covered', b.id));
    }
  }

  at(x: number, z: number, driving: boolean): Shelter | null {
    const key = (Math.floor(x / 2) + 8192) * 40000 + (Math.floor(z / 2) + 8192) * 2 + (driving ? 1 : 0);
    let s = this.memo.get(key);
    if (s === undefined) {
      if (this.memo.size > 4000) this.memo.clear();
      this.memo.set(key, (s = this.find(x, z, driving)));
    }
    return s;
  }

  private find(x: number, z: number, driving: boolean): Shelter | null {
    this.build();
    let lot: Shelter | null = null;
    for (const q of this.zones!.at(x, z) ?? []) {
      if (x < q.b.minX || x > q.b.maxX || z < q.b.minZ || z > q.b.maxZ || !inPolygon(q.poly, x, z)) continue;
      if (q.s.kind === 'lot') lot = q.s; else return q.s;
    }
    const w = this.near ? this.near(x, z, 8, hides) : this.ways!.snap(x, z, 8);
    const inside = !!w && w.dist < Math.max(3, w.road.width / 2 + 1.5);
    if (inside && covered(w!.road)) return shelter('covered', w!.road.id);
    const street = this.roads.snap(x, z, 40, (e) => isStreet(e.road));
    const depth = street ? street.dist - street.edge.road.width / 2 : 99;
    if (depth < 5) return null;
    if (inside && depth > 10) {
      const r = w!.road;
      if (isAlley(r)) return shelter('alley', r.id);
      if (!r.tags?.service || r.tags.service === 'driveway') {
        const k = 22, l = !this.obs.sees(x, z, x - w!.dz * k, z + w!.dx * k), o = !this.obs.sees(x, z, x + w!.dz * k, z - w!.dx * k);
        if (l && o) return shelter('alley', r.id);
      }
    }
    if (!driving && depth > 8 && this.enclosed(x, z) >= 5) return shelter('nook', `nook${Math.round(x / 15)},${Math.round(z / 15)}`);
    return driving && depth > 10 ? lot : null;
  }

  enclosed(x: number, z: number, r = 14) {
    let n = 0;
    for (let i = 0; i < 8; i++) { const a = i * 0.7854; if (!this.obs.sees(x, z, x + Math.cos(a) * r, z + Math.sin(a) * r)) n++; }
    return n;
  }

  doors(g: Building): Door[] {
    let out = this.gate.get(g);
    if (out) return out;
    out = [];
    const all = this.entrances(g) ?? g.entrances ?? [];
    const car = all.filter((e) => e.kind === 'garage' || e.kind === 'gate' || (e.width ?? 0) >= 4 || /vehicle|ramp|garage|drive|exit/i.test(e.name ?? ''));
    const add = (x: number, z: number, fx: number, fz: number) => {
      for (const k of [5, 7, 9]) {
        const px = x + fx * k, pz = z + fz * k;
        if (this.obs.inBuilding(px, pz) || out.some((o) => dist(o.at[0], o.at[1], px, pz) < 20)) return;
        if (this.obs.free(px, pz, 1.6, false)) { out!.push({ at: [px, pz], yaw: yawFromDir(-fx, -fz), garage: g }); return; }
      }
    };
    for (const e of car) { const [fx, fz] = yawForward(e.yaw); add(e.at[0], e.at[1], fx, fz); }
    if (!out.length) {
      const b = boundsOf(g.polygon[0]), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      this.build();
      for (const r of this.data.roads) {
        if (!isDrivable(r) || isStreet(r) || r.points.length < 2) continue;
        const [x0, z0] = r.points[0];
        if (x0 < b.minX - 150 || x0 > b.maxX + 150 || z0 < b.minZ - 150 || z0 > b.maxZ + 150) continue;
        const ring = g.polygon[0];
        for (const p of [r.points[0], r.points[r.points.length - 1]]) {
          let best: XZ | null = null, bd = 12;
          for (let i = 0; i < ring.length; i++) { const q = nearest(p, ring[i], ring[(i + 1) % ring.length]), d = dist(p[0], p[1], q[0], q[1]); if (d < bd) { bd = d; best = q; } }
          if (best) {
            const o = bd > 1 && !inPolygon(g.polygon, p[0], p[1]) ? [p[0] - best[0], p[1] - best[1]] : [best[0] - cx, best[1] - cz], l = Math.hypot(o[0], o[1]) || 1;
            add(best[0], best[1], o[0] / l, o[1] / l);
          }
        }
      }
      if (!out.length) for (const e of all.slice(0, 1)) { const [fx, fz] = yawForward(e.yaw); add(e.at[0], e.at[1], fx, fz); }
    }
    this.gate.set(g, out);
    return out;
  }

  doorsNear(x: number, z: number, r: number): Door[] {
    const out: Door[] = [];
    for (const g of this.garages) { const [gx, gz] = g.polygon[0][0]; if (Math.abs(gx - x) < r + 150 && Math.abs(gz - z) < r + 150) for (const d of this.doors(g)) if (dist(d.at[0], d.at[1], x, z) < r) out.push(d); }
    return out.sort((a, b) => dist(a.at[0], a.at[1], x, z) - dist(b.at[0], b.at[1], x, z));
  }

  spots(x: number, z: number, max: number, need = 1, screened = true): XZ[] {
    this.build(); this.ways ??= new Ways(this.data.roads);
    const found: { p: XZ; k: number }[] = [];
    const used = new Set<Road>();
    for (const e of this.ways!.list) {
      const r = e.road;
      if (Math.abs(e.a[0] - x) > max + 60 || Math.abs(e.a[1] - z) > max + 60 || !isDrivable(r) || used.has(r) || !(isAlley(r) || !r.tags?.service || covered(r))) continue;
      if (dist(e.a[0], e.a[1], e.b[0], e.b[1]) < 20) continue;
      for (const f of [0.5, 0.25, 0.75]) {
        const p: XZ = [e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f], d = dist(p[0], p[1], x, z);
        if (d > max) continue;
        const s = this.roads.snap(p[0], p[1], 160, (q) => isStreet(q.road));
        if (!s || s.dist < 25 || this.obs.inBuilding(p[0], p[1])) continue;
        if (screened && this.obs.sees(s.x, s.z, p[0], p[1])) continue;
        const k = this.at(p[0], p[1], true)?.kind;
        if (k !== 'alley' && k !== 'covered') continue;
        found.push({ p, k: d }); used.add(r);
        break;
      }
    }
    return found.sort((a, b) => a.k - b.k).slice(0, need).map((o) => o.p);
  }
}


function nearest(p: XZ, a: XZ, b: XZ): XZ {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return [a[0] + dx * t, a[1] + dz * t];
}
function off(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.sqrt((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2);
}
