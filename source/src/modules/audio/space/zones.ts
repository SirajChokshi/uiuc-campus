import { takeMap } from '../move-fire/early-maps.ts';
import { flows, type Flow } from '../nsound/stillwater.ts';
import type { Area, Bounds, Building, Business, Road, WorldData, XZ } from '../../../core/data.ts';
import { SpatialHash, boundsOf, centroid, inPolygon, isDrivable, ringArea, type Geo } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { tradeOf } from '../nsound/storefronts.ts';
import { clamp, smoothstep } from '../dsp.ts';
import { atWork } from '../nsound/works.ts';
import { nearestOnRing, roofY } from './geometry.ts';
import { noteHours, shut } from '../nsound/opening.ts';

export const ZONES = ['quad', 'street', 'downtown', 'stadium', 'creek', 'dorm', 'homes', 'park'] as const;
export type Zone = (typeof ZONES)[number];
export type ZoneMix = Record<Zone, number>;
export const noZones = (): ZoneMix => ({ quad: 0, street: 0, downtown: 0, stadium: 0, creek: 0, dorm: 0, homes: 0, park: 0 });

export function dominant(z: ZoneMix): Zone | 'campus' {
  let best: Zone | 'campus' = 'campus', top = 0.25;
  const bias: Partial<ZoneMix> = { creek: 1.3, stadium: 1.25, quad: 1.15, homes: 0.6, park: 0.7 };
  for (const k of ZONES) { const v = z[k] * (bias[k] ?? 1); if (v > top) { top = v; best = k; } }
  return best;
}

export interface Source { at: V3; dist: number; kind: string; id: string; name?: string }
export interface Venue extends Source {   size: number; indoor: boolean; inside: boolean; radius: number }

export interface Surround {
  zones: ZoneMix;
  creek: Source | null; pond: Source | null; still: number;
  venue: Venue | null;
  bar: Source | null; patio: Source | null; food: Source | null;
  pitch: Source | null; flag: Source | null; vent: Source | null; window: Source | null; works: Source | null;
  road: (Source & { weight: number; dx: number; dz: number }) | null;
  rail: Source | null;
  shops: number;
}

interface Region { ring: XZ[]; rings?: XZ[][]; box: Bounds; c: XZ; area: number; kind: string; id: string; reach: number; gain: number; r?: number; flow?: Flow }
interface Shop { b: Business; x: number; z: number; kind: 'bar' | 'food' | 'shop' | 'office' }

const pt = (x: number, z: number): Bounds => ({ minX: x, maxX: x, minZ: z, maxZ: z });
const boxDist = (b: Bounds, x: number, z: number) => Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
const near = { x: 0, z: 0, d: 0 };
const isMajor = (r: Road) => r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary' || r.kind === 'busway';
const CLASS: Record<string, number> = { primary: 1, secondary: 0.75, tertiary: 0.5, busway: 0.3, residential: 0.15 };

function perimeter(r: XZ[]) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]); return s; }

export function waterKind(a: Area): 'creek' | 'pond' | null {
  const t = `${a.tags?.water ?? ''} ${a.tags?.waterway ?? ''} ${a.name ?? ''}`;
  if (/pool/i.test(t)) return null;
  if (/stream|river|creek|brook|canal|ditch|drain|run\b|branch/i.test(t)) return 'creek';
  if (/lake|pond|basin|reservoir|ponds/i.test(t)) return 'pond';
  const r = a.polygon[0], width = (2 * Math.abs(ringArea(r))) / (perimeter(r) || 1);
  return width < 9 && perimeter(r) > 150 ? 'creek' : 'pond';
}

function shopKind(b: Business): Shop['kind'] | null {
  const c = tradeOf(b);
  if (/apartment|campus|dorm/.test(c) || b.storefront === 'interior' || b.storefront === 'basement') return null;
  if (/\bbar\b|pub|tavern|nightclub|brew/.test(c)) return 'bar';
  if (/restaurant|food|cafe|coffee|dessert/.test(c)) return 'food';
  if (/office|health|bank|auto|service/.test(c)) return 'office';
  return 'shop';
}

function downsample(r: XZ[], max = 400): XZ[] { if (r.length <= max) return r; const k = Math.ceil(r.length / max); return r.filter((_, i) => i % k === 0); }

export class Zones {
  private geo: Geo;
  private regions = new SpatialHash<Region>(160);
  private shops = new SpatialHash<Shop>(80);
  private shopCells = new Map<string, { x: number; z: number; n: number }>();
  private venues: (Venue & { ring: XZ[] | null })[] = [];
  private strips: { x: number; z: number }[] = [];
  private towns: { x: number; z: number; r: number }[] = [];
  private spots = new SpatialHash<{ x: number; z: number; kind: string; id: string; h: number; name?: string }>(64);
  private rails: Road[] = [];
  private named = false;
  readonly counts: Record<string, number> = {};

  static of(data: WorldData, geo: Geo) { return takeMap(Zones, data, geo); }

  constructor(data: WorldData, geo: Geo) {
    this.geo = geo; noteHours(this, data.businesses);
    const places = (data.places ?? []).filter((p) => p.at);
    const bump = (k: string) => { this.counts[k] = (this.counts[k] ?? 0) + 1; };
    const add = (kind: string, id: string, rings: XZ[][], reach: number, gain = 1) => {
      const ring = rings[0], g: Region = { ring: downsample(ring), rings: rings.length > 1 ? rings : undefined, box: boundsOf(ring), c: centroid(ring), area: Math.abs(ringArea(ring)), kind, id, reach, gain };
      this.regions.insert(g, g.box); bump(kind);
      return g;
    };

    const quads: Region[] = [], cut = flows(data.areas, waterKind);
    for (const a of data.areas ?? []) {
      if (!(a.polygon?.[0]?.length >= 3)) continue;
      const name = a.name ?? '';
      if (a.kind === 'water') { const k = waterKind(a); if (k && !cut.get(a.id)?.empty) add(k, a.id, a.polygon, 45).flow = cut.get(a.id); continue; }
      if (a.kind === 'pitch' || a.kind === 'track') { if (Math.abs(ringArea(a.polygon[0])) > 150) add(`pitch:${a.kind === 'track' ? 'running' : a.sport ?? 'soccer'}`, a.id, a.polygon, 60); continue; }
      if (a.kind === 'construction') { if (atWork(a)) add('works', a.id, a.polygon, 90); continue; }
      if (!/grass|park|wood|garden|field|plaza/.test(a.kind)) continue;
      if (/\bquad(rangle)?\b/i.test(name)) { quads.push(add('quad', a.id, a.polygon, 35)); continue; }
      const size = Math.abs(ringArea(a.polygon[0]));
      if ((a.kind === 'park' || a.kind === 'wood' || a.kind === 'field') && size > 4000) add('park', a.id, a.polygon, 40, a.kind === 'wood' ? 1 : 0.8);
    }
    for (const p of places) {
      if ((p.kind === 'quad' || /\bquad(rangle)?$/i.test(p.name)) && !quads.some((q) => boxDist(q.box, p.at[0], p.at[1]) < 40)) this.circle('quad', p.id, p.at, 60, 30);
      if (p.kind === 'district' && /downtown|midtown|city cent|old town/i.test(p.name)) { this.towns.push({ x: p.at[0], z: p.at[1], r: /downtown/i.test(p.name) ? 420 : 200 }); bump('downtown'); }
    }

    for (const b of data.businesses ?? []) {
      const kind = b.at && shopKind(b);
      if (!kind) continue;
      const s = { b, x: b.at[0], z: b.at[1], kind };
      this.shops.insert(s, pt(s.x, s.z));
      if (kind !== 'office') {
        const k = `${Math.floor(s.x / 200)},${Math.floor(s.z / 200)}`, c = this.shopCells.get(k) ?? { x: 0, z: 0, n: 0 };
        c.x += s.x; c.z += s.z; c.n++; this.shopCells.set(k, c);
      }
      if (kind === 'bar') this.spot(b.at, 'bar', b.id, 1.5, b.name);
      if (kind === 'food') this.spot(b.at, 'food', b.id, 1.5, b.name);
      if (b.patio && kind !== 'office') this.spot(b.at, 'patio', b.id, 1.3, b.name);
    }

    const campus = places.find((p) => p.kind === 'district' && /campus ?town/i.test(p.name));
    for (const r of data.roads ?? []) {
      if (r.kind === 'rail' && !r.tags?.service && r.points.length > 1) this.rails.push(r);
      if (!r.name || !isDrivable(r) || !/\bgreen st/i.test(r.name)) continue;
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 20));
        for (let k = 0; k < n; k++) {
          const x = ax + ((bx - ax) * (k + 0.5)) / n, z = az + ((bz - az) * (k + 0.5)) / n;
          if (campus ? Math.hypot(x - campus.at[0], z - campus.at[1]) > 750 : this.inTown(x, z) > 0.3) continue;
          this.strips.push({ x, z });
        }
      }
    }
    this.strips = this.strips.filter(({ x, z }) => this.density(x, z, 130) >= 3);
    const main = this.rails.filter((r) => !/branch|spur|siding/i.test(r.name ?? ''));
    if (main.length) this.rails = main;
    if (this.strips.length) bump('street');
    this.named = this.strips.length > 0 || this.towns.length > 0;
    if (this.named) this.findTowns();
    this.shopCells.clear();
    if (!this.strips.length && campus) { this.strips.push({ x: campus.at[0], z: campus.at[1] }); }

    for (const b of data.buildings ?? []) {
      if (!(b.polygon?.[0]?.length >= 3)) continue;
      const ring = b.polygon[0], size = Math.abs(ringArea(ring));
      if (b.kind === 'dorm' && size > 200) add('dorm', b.id, b.polygon, 95, clamp(0.55 + Math.sqrt(size * Math.max(1, b.levels || 3)) / 140));
      else if (b.kind === 'house') { const [x, z] = centroid(ring); this.spot([x, z], 'house', b.id, 1); }
      else if ((b.kind === 'stadium' || b.kind === 'arena') && size > (b.kind === 'arena' ? 6000 : 400) && !/scoreboard|concession/i.test(b.name ?? '')) {
        const indoor = b.kind === 'arena';
        this.venue(b.id, b.name, ring, centroid(ring), clamp(Math.sqrt(size) / 170, 0.35, 1), indoor, roofY(b) - (indoor ? 0 : b.height * 0.5));
        bump('stadium');
      }
      if (/academic|office|commercial|hospital|medical|dorm|utility|library/.test(b.kind) && size > 250 && b.height > 4 && !b.absent?.includes('hvac')) this.vent(b);
    }
    for (const p of places) {
      if (p.kind !== 'stadium') continue;
      const known = this.venues.find((v) => Math.hypot(v.at.x - p.at[0], v.at.z - p.at[1]) < 120);
      if (known) { if (known.size < 0.6) { known.at.x = p.at[0]; known.at.z = p.at[1]; known.name = p.name; known.radius = Math.max(known.radius, 45); } continue; }
      this.venue(p.id, p.name, null, p.at, 0.4, false, geo.height(p.at[0], p.at[1]) + 6); bump('stadium');
    }
    this.venues = this.venues.sort((m, n) => n.size - m.size).filter((v, i, all) => !all.slice(0, i).some((o) => Math.hypot(o.at.x - v.at.x, o.at.z - v.at.z) < o.radius + 40));

    for (const p of data.props ?? []) if (p.kind === 'flagpole' && p.at) this.spot(p.at, 'flag', p.id, Math.min(8, (p.height ?? 10) * 0.6));
  }

  private circle(kind: string, id: string, at: XZ, r: number, reach: number) {
    const box = { minX: at[0] - r, maxX: at[0] + r, minZ: at[1] - r, maxZ: at[1] + r };
    this.regions.insert({ ring: [], box, c: at, area: Math.PI * r * r, kind, id, reach, gain: 1, r }, box);
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
  }
  private spot(at: XZ, kind: string, id: string, h: number, name?: string) { this.spots.insert({ x: at[0], z: at[1], kind, id, h, name }, pt(at[0], at[1])); }

  private venue(id: string, name: string | undefined, ring: XZ[] | null, c: XZ, size: number, indoor: boolean, y: number) {
    const radius = Math.max(40, size * 110);
    this.venues.push({ id, name, kind: 'venue', at: { x: c[0], y, z: c[1] }, dist: 0, size, indoor, inside: false, radius, ring });
  }

  private vent(b: Building) {
    const ring = b.polygon[0], [cx, cz] = centroid(ring);
    let h = 0; for (let i = 0; i < b.id.length; i++) h = (h * 31 + b.id.charCodeAt(i)) | 0;
    h = Math.abs(h);
    if (h % 2 && b.kind !== 'utility') return;
    const door = b.entrances?.find((e) => e.main) ?? b.entrances?.[0];
    let i = h % ring.length;
    if (door) {
      let far = -1;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k], c = ring[(k + 1) % ring.length];
        if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 8) continue;
        const d = Math.hypot((a[0] + c[0]) / 2 - door.at[0], (a[1] + c[1]) / 2 - door.at[1]);
        if (d > far) { far = d; i = k; }
      }
    }
    const a = ring[i], c = ring[(i + 1) % ring.length], mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, l = Math.hypot(mx - cx, mz - cz) || 1;
    this.spot([mx + ((mx - cx) / l) * 1, mz + ((mz - cz) / l) * 1], 'vent', b.id, Math.min(3.5, b.height * 0.6));
  }

  private density(x: number, z: number, r: number, offices = false) {
    let n = 0;
    for (const s of this.shops.query(x, z, r)) if ((offices || s.kind !== 'office') && Math.hypot(s.x - x, s.z - z) < r) n += offices && s.kind === 'office' ? 0.6 : 1;
    return n;
  }
  private inTown(x: number, z: number) { let k = 0; for (const t of this.towns) k = Math.max(k, 1 - smoothstep(t.r * 0.65, t.r, Math.hypot(x - t.x, z - t.z))); return k; }
  private onStrip(x: number, z: number) {
    let d = Infinity;
    for (const s of this.strips) { const e = (s.x - x) ** 2 + (s.z - z) ** 2; if (e < d) d = e; }
    return 1 - smoothstep(70, 190, Math.sqrt(d));
  }
  private findTowns() {
    for (const c of [...this.shopCells.values()].sort((m, n) => n.n - m.n)) {
      if (c.n < 8) break;
      const x = c.x / c.n, z = c.z / c.n;
      if (this.inTown(x, z) > 0 || this.onStrip(x, z) > 0 || this.strips.some((s) => Math.hypot(s.x - x, s.z - z) < 450)) continue;
      if (this.density(x, z, 180) < 16) continue;
      this.towns.push({ x, z, r: 280 }); this.counts.downtown = (this.counts.downtown ?? 0) + 1;
    }
  }

  at(x: number, z: number, hour?: number): Surround {
    const zones = noZones(), geo = this.geo;
    const o: Surround = { zones, creek: null, pond: null, still: 0, venue: null, bar: null, patio: null, food: null, pitch: null, flag: null, vent: null, window: null, works: null, road: null, rail: null, shops: 0 };
    const src = (px: number, pz: number, h: number, dist: number, kind: string, id: string, name?: string): Source => ({ at: { x: px, y: geo.height(px, pz) + h, z: pz }, dist, kind, id, name });
    let dorm = 0;

    for (const g of this.regions.query(x, z, 95)) {
      const bd = boxDist(g.box, x, z);
      if (bd > g.reach) continue;
      let d: number, px: number, pz: number;
      if (g.r) { d = Math.max(0, Math.hypot(g.c[0] - x, g.c[1] - z) - g.r); px = g.c[0]; pz = g.c[1]; }
      else if (bd === 0 && inPolygon(g.rings ?? [g.ring], x, z)) { d = 0; px = x; pz = z; }
      else { nearestOnRing(g.ring, x, z, near); d = near.d; px = near.x; pz = near.z; }
      if (g.flow) ({ d, x: px, z: pz } = g.flow.nearest(x, z, near));
      if (d > g.reach) continue;
      const k = (1 - smoothstep(g.reach * 0.15, g.reach, d)) * g.gain;
      const closest = (key: 'creek' | 'pond' | 'pitch' | 'works' | 'window', h: number, kind = g.kind, ax = px, az = pz) => { if (!o[key] || d < o[key]!.dist) o[key] = src(ax, az, h, d, kind, g.id); };
      if (g.kind === 'creek') { zones.creek = Math.max(zones.creek, 1 - smoothstep(3, 38, d)); closest('creek', 0.3); }
      else if (g.kind === 'pond') { o.still = Math.max(o.still, 1 - smoothstep(3, 40, d)); closest('pond', 0.3); }
      else if (g.kind === 'works') closest('works', 2, 'works', px + (g.c[0] - px) * 0.3, pz + (g.c[1] - pz) * 0.3);
      else if (g.kind === 'dorm') { dorm += k; if (d > 6) closest('window', 6, 'window'); }
      else if (g.kind === 'quad' || g.kind === 'park') zones[g.kind] = Math.max(zones[g.kind], k);
      else closest('pitch', 1, g.kind.slice(6), px + (g.c[0] - px) * 0.5, pz + (g.c[1] - pz) * 0.5);
    }
    zones.dorm = clamp(dorm / 1.1);

    let houses = 0;
    const REACH: Record<string, number> = { bar: 60, patio: 40, food: 30, flag: 40, vent: 24 };
    for (const s of this.spots.query(x, z, 90)) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (s.kind === 'house') { if (d < 90) houses += 1 - d / 110; continue; }
      const key = s.kind as 'bar' | 'patio' | 'food' | 'flag' | 'vent';
      if (d < REACH[key] && (!o[key] || d < o[key]!.dist) && !shut(this, s.id, hour)) o[key] = src(s.x, s.z, s.h, d, key, s.id, s.name);
    }
    zones.homes = clamp((houses - 3) / 12);

    let n = 0, all = 0;
    for (const s of this.shops.query(x, z, 110)) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d > 110) continue;
      const w = 1 - smoothstep(40, 110, d);
      if (s.kind === 'office') all += w * 0.6; else { n += w; all += w; }
    }
    o.shops = clamp(n / 10);
    const town = this.inTown(x, z);
    zones.downtown = town * clamp(0.55 + all / 16);
    if (this.named) zones.street = this.onStrip(x, z) * clamp(0.5 + n / 12) * (1 - town);
    else zones.street = clamp((n - 0.5) / 2.5);
    zones.homes *= 1 - Math.max(zones.downtown, zones.street, zones.dorm, zones.quad);
    zones.park *= 1 - zones.street * 0.6;

    let bestV = 0;
    for (const v of this.venues) {
      const c = Math.hypot(v.at.x - x, v.at.z - z), reach = v.indoor ? 120 : 120 + 260 * v.size;
      if (c > v.radius + reach) continue;
      const inside = c < v.radius * 0.6 || (v.ring ? v.size >= 0.6 && inPolygon([v.ring], x, z) : c < v.radius);
      const d = inside ? 0 : Math.max(1, c - v.radius);
      const k = (1 - smoothstep(0, reach, d)) * (0.55 + 0.45 * v.size) * (v.indoor ? 0.6 : 1);
      if (k > bestV) { bestV = k; const { ring: _r, ...rest } = v; o.venue = { ...rest, dist: d, inside }; }
    }
    zones.stadium = bestV;

    let loud = 0;
    for (const h of geo.roadsNear(x, z, 120, isMajor)) {
      const aadt = Number(h.road.tags?.aadt), w = aadt > 0 ? clamp(Math.sqrt(aadt / 20000), 0.1, 1.2) : CLASS[h.road.kind] ?? 0.2;
      const l = w * (1 - h.dist / 120) ** 1.5;
      if (l > loud) { loud = l; o.road = { ...src(h.x, h.z, 1, h.dist, h.road.kind, h.road.name ?? h.road.id, h.road.name), weight: w, dx: h.dx, dz: h.dz }; }
    }
    return o;
  }

  railNear(x: number, z: number, max = 2500): Source | null {
    let best: Source | null = null;
    for (const r of this.rails) for (let i = 0; i + 1 < r.points.length; i++) {
      const [ax, az] = r.points[i], dx = r.points[i + 1][0] - ax, dz = r.points[i + 1][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
      if (d < (best?.dist ?? max)) best = { at: { x: px, y: 0, z: pz }, dist: d, kind: 'rail', id: r.id };
    }
    if (best) best.at.y = this.geo.height(best.at.x, best.at.z) + 4;
    return best;
  }
  get hasRail() { return this.rails.length > 0; }
}
