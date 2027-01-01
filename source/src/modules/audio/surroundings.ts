import type { Area, Bounds, Prop, Road, WorldData, XZ } from '../../core/data.ts';
import { takeMap } from './move-fire/early-maps.ts';
import type { V3 } from '../../core/physics.ts';
import { SpatialHash, boundsOf, centroid, inPolygon, isDrivable, toWorld, type Geo } from '../../core/geo.ts';
import { clamp, smoothstep } from './dsp.ts';
import { atWork } from './nsound/works.ts';

interface AreaRef { kind: string; area: Area; b: Bounds }
export interface Place { green: number; urban: number; water: number; works: number; roads: number; busy: number; fountain: Fountain | null }
export interface Fountain { id: string; x: number; y: number; z: number }
interface Spout { readonly prop: string; readonly x: number; readonly y: number; readonly z: number }

const ROAD_WEIGHT: Record<string, number> = { primary: 1, secondary: 0.7, tertiary: 0.45, busway: 0.2, residential: 0.15, service: 0.05 };

export function roadWeight(r: Road) {
  const aadt = Number(r.tags?.aadt);
  return aadt > 0 && Number.isFinite(aadt) ? clamp(Math.sqrt(aadt / 20000), 0.05, 1.2) : ROAD_WEIGHT[r.kind] ?? 0.1;
}

function edgeDist(r: XZ[], x: number, z: number) {
  let best = Infinity;
  const step = Math.ceil(r.length / 600);
  for (let i = 0; i < r.length; i += step) {
    const [ax, az] = r[i], [bx, bz] = r[(i + step) % r.length], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), ex = ax + dx * t - x, ez = az + dz * t - z;
    best = Math.min(best, ex * ex + ez * ez);
  }
  return Math.sqrt(best);
}

export class Places {
  private areas = new SpatialHash<AreaRef>(128);
  private trees = new Map<number, number>();
  private shops = new SpatialHash<XZ>(64);
  private fountains = new SpatialHash<Prop>(64);
  private geo: Geo;

  static of(data: WorldData, geo: Geo) { return takeMap(Places, data, geo); }

  constructor(data: WorldData, geo: Geo) {
    this.geo = geo;
    for (const a of data.areas ?? []) {
      if (!a.polygon?.[0] || a.polygon[0].length < 3) continue;
      const kind = /grass|park|wood|garden|field/.test(a.kind) ? 'green' : a.kind === 'water' || (a.kind === 'construction' && atWork(a)) ? a.kind : '';
      if (!kind) continue;
      const b = boundsOf(a.polygon[0]);
      if (b.maxX - b.minX > 6000 || b.maxZ - b.minZ > 6000) continue;
      this.areas.insert({ kind, area: a, b }, b);
    }
    for (const p of data.props ?? []) {
      if (!p.at) continue;
      if (p.kind === 'tree') { const k = Math.floor(p.at[0] / 40) * 4096 + Math.floor(p.at[1] / 40); this.trees.set(k, (this.trees.get(k) ?? 0) + 1); }
      else if (/fountain/.test(p.kind) && !/drinking/.test(p.kind)) this.fountains.insert(p, { minX: p.at[0], maxX: p.at[0], minZ: p.at[1], maxZ: p.at[1] });
    }
    for (const b of data.businesses ?? []) if (b.at) this.shops.insert(b.at, { minX: b.at[0], maxX: b.at[0], minZ: b.at[1], maxZ: b.at[1] });
  }

  at(x: number, z: number, spouts: readonly Spout[] = []): Place {
    const out: Place = { green: 0, urban: 0, water: 0, works: 0, roads: 0, busy: 0, fountain: null };
    for (const a of this.areas.query(x, z, 80)) {
      const b = a.b, box = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
      const reach = a.kind === 'green' ? 20 : 80;
      if (box > reach) continue;
      const d = box === 0 && inPolygon(a.area.polygon, x, z) ? 0 : edgeDist(a.area.polygon[0], x, z);
      const k = 1 - smoothstep(0, reach, d);
      if (a.kind === 'green') out.green = Math.max(out.green, k * 0.7);
      else if (a.kind === 'water') out.water = Math.max(out.water, 1 - smoothstep(3, 40, d));
      else out.works = Math.max(out.works, k);
    }
    let trees = 0;
    const ci = Math.floor(x / 40), cj = Math.floor(z / 40);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) trees += this.trees.get((ci + i) * 4096 + cj + j) ?? 0;
    out.green = clamp(out.green + trees / 80);

    for (const h of this.geo.roadsNear(x, z, 200, isDrivable)) {
      out.roads += roadWeight(h.road) * (1 - h.dist / 200);
    }
    out.roads = clamp(out.roads / 1.8);
    let shops = 0;
    for (const [sx, sz] of this.shops.query(x, z, 80)) if (Math.hypot(sx - x, sz - z) < 80) shops++;
    out.busy = clamp(shops / 12);
    let mass = 0;
    for (const b of this.geo.buildingsNear(x, z, 50)) mass += Math.min(b.height, 40) / 40;
    out.urban = clamp(mass / 4 + out.busy * 0.5);
    let fd = 50;
    for (const s of spouts) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < fd) { fd = d; out.fountain = { id: s.prop, x: s.x, y: s.y, z: s.z }; }
    }
    for (const f of this.fountains.query(x, z, 50)) {
      const [fx, fz] = f.at, d = Math.hypot(fx - x, fz - z);
      if (d >= fd || spouts.some((s) => s.prop === f.id || Math.hypot(s.x - fx, s.z - fz) < Math.max(20, f.radius ?? 0))) continue;
      fd = d; out.fountain = { id: f.id, x: fx, y: this.geo.height(fx, fz) + 1, z: fz };
    }
    return out;
  }
}

export type WalkSignal = (node: string, road: Road) => string;
export interface Crosswalk { id: string; at: V3; sound: string }

export function findCrosswalk(geo: Geo, signal: WalkSignal, x: number, z: number): Crosswalk | null {
  let best: Crosswalk | null = null, bd = 30;
  for (const { road: r } of geo.roadsNear(x, z, 40, isDrivable)) {
    const n = r.points.length;
    if (n < 2) continue;
    for (const [node, a, b] of [[r.from, r.points[0], r.points[1]], [r.to, r.points[n - 1], r.points[n - 2]]] as const) {
      if (!node || Math.hypot(a[0] - x, a[1] - z) > 45 || signal(node, r) !== 'walk') continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const side = (dx * (z - a[1]) - dz * (x - a[0]) < 0 ? -1 : 1) * (r.width / 2 + 1.5), o = Math.min(10, len / 2);
      const px = a[0] + dx * o - dz * side, pz = a[1] + dz * o + dx * side, d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = { id: `${node}/${r.id}/${Math.sign(side)}`, at: { x: px, y: geo.height(px, pz) + 1.2, z: pz }, sound: Math.abs(dx) > Math.abs(dz) ? 'crosswalk_tick' : 'crosswalk_loop' }; }
    }
  }
  return best;
}

const ALTGELD = { lat: 40.1094, lon: -88.2284 };

export function findTower(data: WorldData, geo: Geo) {
  const re = /altgeld/i;
  const b = (data.buildings ?? []).find((q) => (re.test(q.name ?? '') || re.test(q.landmark ?? '')) && q.polygon?.[0]?.length);
  if (b) { const [x, z] = centroid(b.polygon[0]); return { x, y: b.baseY + Math.max(b.height, 35), z }; }
  const named: { name?: string; at: XZ }[] = [...(data.places ?? []), ...(data.props ?? [])];
  const real = !data.manifest.fixture && !!data.manifest.frame;
  const hit = named.find((p) => p.at && re.test(p.name ?? '')) ?? (real ? undefined : named.find((p) => p.at && /bell.?tower/i.test(p.name ?? '')));
  const at: XZ = hit?.at ?? (real ? toWorld(data.manifest.frame, ALTGELD.lat, ALTGELD.lon) : data.places?.find((p) => p.kind === 'landmark')?.at ?? data.manifest.spawn.at);
  return { x: at[0], y: geo.height(at[0], at[1]) + 38, z: at[1] };
}
