import type { Prop, Road, XZ } from '../../../../core/data.ts';
import { isDrivable, SpatialHash } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { NoLeaving } from '../../nbike/leave.ts';
import type { Sites } from '../../sites.ts';
import { passable } from './route.ts';
import { parking, segDist, Zone } from './rules.ts';

export interface Hub {
  id: string;
  at: XZ;
  name: string;
  fit: boolean;
  mapped: boolean;
}

const HUB = /^(bike_share|bicycle_rental|bike_rental|scooter_share)$/, RACK = /^(bike_rack|bicycle_parking|bike_parking|bicycle_rack|scooter_rack|bike_shelter|bicycle_shelter)$/;
const isHub = (p: Prop) => HUB.test(p.kind) || (RACK.test(p.kind) && /^(yes|true|1)$/i.test(p.tags?.bike_share ?? ''));
const HUB_REACH = 16;
const RACK_REACH = 10;
const path = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && !r.tunnel;
const shun = (n: string) => UNSUITABLE.test(n) || SOLEMN.test(n) || /church|chapel|funeral|hospital|police|jail|school\b/i.test(n);
const GREEK = /^(alpha|beta|gamma|delta|zeta|theta|kappa|lambda|sigma|tau|phi|chi|psi|omega|pi)\b/i;
const dull = /annex|tower|#|\d$|garage|parking|research house|study hall$|record|^building\b/i;

function wallDist(ring: XZ[], p: XZ) {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) d = Math.min(d, segDist(p, ring[i], ring[(i + 1) % ring.length]));
  return d;
}

export function placeName(sites: Sites, p: XZ) {
  const options: { name: string; score: number }[] = [];
  for (const l of sites.landmarks) {
    const d = Math.max(0, dist(l.center, p) - l.size);
    if (d < 110 && !l.grounds) options.push({ name: l.name, score: d - (l.known ? 22 : 5) + (l.name.length > 34 ? 15 : 0) });
  }
  for (const b of sites.geo.buildingsNear(p[0], p[1], 90)) {
    if (!b.name || /utility|canopy|parking|greenhouse|fraternity|sorority|greek|house|religious/.test(b.kind) || GREEK.test(b.name) || b.polygon[0].length < 3) continue;
    const d = wallDist(b.polygon[0], p);
    if (d < 90) options.push({ name: b.name, score: d + (dull.test(b.name) ? 35 : 0) + (shun(b.name) ? 60 : 0) + (b.name.length > 34 ? 15 : 0) });
  }
  options.sort((a, b) => a.score - b.score || (a.name < b.name ? -1 : 1));
  if (options[0]) return options[0].name;
  return sites.geo.nearestRoad(p[0], p[1], 150, (r) => isDrivable(r) && !!r.name && r.kind !== 'service')?.road.name ?? '';
}

export class Network {
  readonly sites: Sites;
  readonly hubs: Hub[] = [];
  readonly zone: Zone;
  private racks = new SpatialHash<XZ>(32);
  private closed?: NoLeaving;

  constructor(sites: Sites, big: boolean) {
    this.sites = sites;
    const raw: { id: string; at: XZ; name?: string }[] = [];
    for (const p of sites.data.props ?? []) {
      if (!p?.at || !Number.isFinite(p.at[0] + p.at[1])) continue;
      if (isHub(p)) { if (sites.inBounds(p.at, 30) && !p.points) raw.push(p); }
      else if (RACK.test(p.kind)) this.racks.insert(p.at, { minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] });
    }
    raw.sort((a, b) => dist(a.at, sites.spawn) - dist(b.at, sites.spawn) || (a.id < b.id ? -1 : 1));
    const taken = new Set<string>();
    for (const q of raw) {
      if (this.hubs.some((h) => dist(h.at, q.at) < 35)) continue;
      const name = q.name || placeName(sites, q.at) || 'Campus';
      taken.add(name);
      this.hubs.push({ id: q.id, at: [q.at[0], q.at[1]], name, fit: !shun(name), mapped: true });
    }
    const mapped = this.hubs.length;
    if (mapped < 3) this.invent(big, taken);
    const b = sites.data.manifest.bounds, m = Math.min(90, (b.maxX - b.minX) * 0.06);
    const box = { minX: b.minX + m, minZ: b.minZ + m, maxX: b.maxX - m, maxZ: b.maxZ - m };
    this.zone = mapped >= 3 && big ? new Zone(this.hubs.map((h) => h.at), 650, box) : new Zone([], 0, box);
  }

  private invent(big: boolean, taken: Set<string>) {
    const { sites } = this, gap = big ? 350 : 140;
    const pool = [...sites.landmarks].sort((a, b) => dist(a.at, sites.spawn) - dist(b.at, sites.spawn));
    pool.push(...sites.buildingsAround(sites.spawn, 60, big ? 1200 : 450, /./, 16));
    for (const s of pool) {
      if (this.hubs.length >= (big ? 8 : 5)) break;
      if (taken.has(s.name) || shun(s.name) || !sites.inBounds(s.at, 40)) continue;
      const at = this.curbside(sites.outsideVista(s.at));
      if (this.hubs.some((h) => dist(h.at, at) < gap) || sites.blocked(at)) continue;
      taken.add(s.name);
      this.hubs.push({ id: `hub:${s.id}`, at, name: s.name, fit: true, mapped: false });
    }
    for (let i = 0; this.hubs.length < 4 && i < 8; i++) {
      const a = i * 2.4, r = gap * (1 + (i % 3) * 0.6), at = this.curbside(sites.open([sites.spawn[0] + Math.cos(a) * r, sites.spawn[1] + Math.sin(a) * r], 60));
      if (!sites.inBounds(at, 30) || this.hubs.some((h) => dist(h.at, at) < gap * 0.6)) continue;
      const name = sites.geo.nearestRoad(at[0], at[1], 200, (q) => !!q.name)?.road.name ?? ['East stop', 'South stop', 'West stop', 'North stop'][Math.round(a) % 4];
      this.hubs.push({ id: `hub:${i}`, at, name, fit: true, mapped: false });
    }
  }

  private curbside(p: XZ): XZ {
    const way = (r: Road) => (path(r) || isDrivable(r)) && !r.tunnel && !r.bridge && r.kind !== 'service';
    const w = this.sites.geo.nearestRoad(p[0], p[1], 250, (r) => way(r) && passable(this.sites, r.points)) ?? this.sites.geo.nearestRoad(p[0], p[1], 150, way);
    if (!w) return p;
    const off = w.road.width / 2 + (path(w.road) ? 0 : 2.5);
    const k = (p[0] - w.x) * -w.dz + (p[1] - w.z) * w.dx < 0 ? -1 : 1, q: XZ = [w.x - w.dz * off * k, w.z + w.dx * off * k];
    return this.sites.blocked(q, 0.5) ? this.sites.open(q, 12, 0.8) : q;
  }

  nearest(p: XZ, ok: (h: Hub) => boolean = () => true) {
    let best: Hub | undefined, d = Infinity;
    for (const h of this.hubs) { const e = dist(h.at, p); if (e < d && ok(h)) { d = e; best = h; } }
    return best ? { hub: best, d } : null;
  }
  around(p: XZ, r: number) { return this.hubs.filter((h) => dist(h.at, p) < r).sort((a, b) => dist(a.at, p) - dist(b.at, p)); }

  lane(p: XZ, fx: number, fz: number) {
    const w = this.sites.geo.nearestRoad(p[0], p[1], 2, isDrivable);
    if (!w || Math.abs(w.dx * fx + w.dz * fz) < 0.8 || w.road.kind === 'service') return 0;
    return Math.max(0, Math.min(5, w.road.width / 2 - 1.3));
  }

  parkingAt(p: XZ) {
    const near = this.nearest(p), hub = !!near && near.d < HUB_REACH;
    const depth = this.zone.depth(p), rack = this.racks.query(p[0], p[1], RACK_REACH).some((q) => dist(q, p) < RACK_REACH);
    if (hub || rack || depth < 0) return parking({ depth, hub, rack, street: false, closed: false });
    const ways = this.sites.geo.roadsNear(p[0], p[1], 16);
    const street = ways.some((h) => (h.road.kind === 'rail' || (isDrivable(h.road) && h.road.kind !== 'service')) && h.dist < h.road.width / 2 - 0.3)
      && !ways.some((h) => path(h.road) && h.road.tags?.footway !== 'crossing' && !h.road.tags?.crossing && h.dist < h.road.width / 2);
    return parking({ depth, hub, rack, street, closed: (this.closed ??= new NoLeaving(this.sites)).at(p) });
  }

  approach(h: Hub): XZ {
    if (!h.mapped) return h.at;
    const w = this.sites.geo.nearestRoad(h.at[0], h.at[1], 14, (r) => path(r) && r.tags?.footway !== 'crossing');
    return w ? [w.x, w.z] : this.sites.open(h.at, 20, 1);
  }
}
