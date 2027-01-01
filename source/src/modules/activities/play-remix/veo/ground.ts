import type { Area, Bounds, Prop, XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, SpatialHash, yawFromDir } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { placeName, type Hub, type Network } from '../../packs/veo/hubs.ts';
import { ease, over, passable, toPath } from '../../packs/veo/route.ts';
import { segDist } from '../../packs/veo/rules.ts';
import { isClassroom, type Site, type Sites } from '../../sites.ts';
import type { Ground, Setting, Spot } from './api.ts';
import { rideTime, Rounds, waitingWay } from './lanes.ts';

export const PACE = 1.15;

export interface Stop { hub: Hub; at: XZ; name: string; setting: Setting }

const SKIP_PROP = /emergency_phone|tree|lamp|crossing|signal|fence|wall/;
const grim = (p: Prop) => !!p.tags?.memorial || /memorial|cemetery/i.test(`${p.tags?.historic ?? ''} ${p.name ?? ''}`) || SOLEMN.test(p.name ?? '');
const shun = (n: string) => UNSUITABLE.test(n) || SOLEMN.test(n) || /church|chapel|funeral|hospital|police|cemetery|health|clinic|child|veterans|studies|cultural|newman|catholic|christian|lutheran|wesley|hillel|ministr|channing|ymca/i.test(n);

export function settingOf(sites: Sites, name: string, at: XZ): Setting {
  if (/library/i.test(name)) return 'library';
  if (/recreation|freer|armory|huff|arena|stadium|gym|activit/i.test(name)) return 'sport';
  if (/band|music|krannert|\bart\b|dance|design|performing|smith memorial/i.test(name)) return 'arts';
  const b = sites.geo.buildingsNear(at[0], at[1], 120).find((q) => q.name === name);
  if (b && /dorm|residen|apartment/.test(b.kind)) return 'dorm';
  if (b && isClassroom(b)) return 'class';
  if (/hall|lab|building|sciences|center|quad/i.test(name)) return 'class';
  return 'other';
}

function nearestOn(ring: XZ[], p: XZ): XZ {
  let best = ring[0], d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const q: XZ = [a[0] + dx * t, a[1] + dz * t], e = dist(p, q);
    if (e < d) { d = e; best = q; }
  }
  return best;
}

export class Campus implements Ground {
  readonly net: Network;
  readonly sites: Sites;
  readonly big: boolean;
  readonly home: Stop;
  readonly stops: Stop[];
  private rounds: Rounds;
  private things = new SpatialHash<Prop>(32);
  private patches: { area: Area; box: Bounds; size: number }[] = [];
  private ways = new Map<string, Path | null>();
  private times = new Map<string, number>();

  constructor(net: Network, big: boolean, home: Hub) {
    this.net = net; this.sites = net.sites; this.big = big;
    this.rounds = new Rounds(net, home);
    const stop = (hub: Hub): Stop => ({ hub, at: net.approach(hub), name: hub.name, setting: settingOf(net.sites, hub.name, hub.at) });
    this.home = stop(home);
    this.stops = (big ? this.rounds.stops : net.hubs.filter((h) => h.fit)).filter((h) => h.name !== home.name && !shun(h.name)).map(stop);
    const reach = 800;
    for (const p of this.sites.data.props ?? []) {
      if (!p?.at || p.points || SKIP_PROP.test(p.kind) || dist(p.at, home.at) > reach || grim(p)) continue;
      this.things.insert(p, { minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] });
    }
    for (const area of this.sites.data.areas ?? []) {
      const ring = area?.polygon?.[0];
      if (!ring || ring.length < 3) continue;
      const box = boundsOf(ring);
      if (box.maxX < home.at[0] - reach || box.minX > home.at[0] + reach || box.maxZ < home.at[1] - reach || box.minZ > home.at[1] + reach) continue;
      this.patches.push({ area, box, size: (box.maxX - box.minX) * (box.maxZ - box.minZ) });
    }
    this.patches.sort((a, b) => a.size - b.size);
    if (big) this.fill(stop);
  }

  private fill(stop: (h: Hub) => Stop) {
    const S = this.sites, from = this.home.at;
    const wanted = (b: { name?: string; kind: string }) => !!b.name && b.name.length <= 32 && !shun(b.name) && !/&|annex|connector|lounge|\d/i.test(b.name);
    for (const site of S.buildingsAround(from, 120, 480, /academic|dorm|library|arena|dining/, 40, (b) => wanted(b) && (b.kind !== 'academic' || isClassroom(b)))) {
      if (this.stops.some((q) => q.name === site.name || dist(q.at, site.at) < 90) || dist(site.at, from) < 120) continue;
      const w = this.path(site.at, 25);
      if (!w || S.blocked(w.at) || S.inVista(w.at) || this.net.zone.depth(w.at) < 80) continue;
      if (S.geo.roadsNear(w.at[0], w.at[1], 20, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2 + 4)) continue;
      this.stops.push(stop({ id: `door:${site.id}`, at: w.at, name: site.name, fit: true, mapped: false }));
    }
  }

  props(p: XZ, r: number, kind: RegExp) {
    return this.things.query(p[0], p[1], r).filter((q) => kind.test(q.kind) && dist(q.at, p) <= r).sort((a, b) => dist(a.at, p) - dist(b.at, p));
  }
  areas(p: XZ, r: number, kinds: readonly string[]) {
    const out: { area: Area; edge: XZ; d: number }[] = [];
    for (const { area, box } of this.patches) {
      if (!kinds.includes(area.kind) || p[0] < box.minX - r || p[0] > box.maxX + r || p[1] < box.minZ - r || p[1] > box.maxZ + r) continue;
      if (area.name && shun(area.name)) continue;
      const edge = nearestOn(area.polygon[0], p), d = inPolygon(area.polygon, p[0], p[1]) ? 0 : dist(edge, p);
      if (d <= r) out.push({ area, edge, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  areaAt([x, z]: XZ) {
    for (const { area, box } of this.patches) if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && inPolygon(area.polygon, x, z)) return area.kind;
    return '';
  }
  landmarks(p: XZ, r: number): Site[] {
    return this.sites.landmarks.filter((l) => dist(l.at, p) <= r && !shun(l.name)).sort((a, b) => dist(a.at, p) - dist(b.at, p));
  }
  path(p: XZ, r = 30) {
    const w = this.sites.geo.nearestRoad(p[0], p[1], r, waitingWay);
    return w ? { at: [w.x, w.z] as XZ, dx: w.dx, dz: w.dz, width: w.road.width } : null;
  }
  clear(p: XZ, margin = 1) {
    const S = this.sites;
    if (S.blocked(p, margin) || S.onRoadway(p) || this.net.zone.depth(p) < 40) return false;
    if (/water|construction|field/.test(this.areaAt(p))) return false;
    return !this.props(p, 3.5, /./).some((q) => dist(q.at, p) < (/fountain|statue|installation|shelter/.test(q.kind) ? 2.6 : 1.8));
  }
  walkable(a: XZ, b: XZ) {
    const S = this.sites;
    if (!S.clearLine(a, b) || S.fenced(a, b)) return false;
    const n = Math.ceil(dist(a, b) / 5);
    for (let i = 1; i < n; i++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (S.blocked(q) || S.geo.roadsNear(q[0], q[1], 8, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2)) return false;
    }
    return true;
  }
  beside(thing: XZ, toward: XZ, gap: number) {
    const a0 = Math.atan2(toward[1] - thing[1], toward[0] - thing[0]);
    for (let i = 0; i < 12; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6), q: XZ = [thing[0] + Math.cos(a) * gap, thing[1] + Math.sin(a) * gap];
      if (this.clear(q)) return q;
    }
    return null;
  }
  name(p: XZ) { return placeName(this.sites, p) || this.home.name; }

  usual(from: XZ, near: number, far: number, ok: (p: XZ) => boolean, rng: () => number, toward?: XZ): Spot | null {
    const lean = toward ? Math.atan2(toward[1] - from[1], toward[0] - from[0]) : rng() * Math.PI * 2;
    for (let i = 0; i < 28; i++) {
      const a = lean + (rng() - 0.5) * (0.8 + i * 0.25), r = near + (far - near) * (0.2 + rng() * 0.6);
      const c: XZ = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r], w = this.path(c, 14);
      let at = c, yaw = yawFromDir(Math.cos(lean), Math.sin(lean));
      if (w) {
        const o = Math.min(1.2, w.width / 2) * (rng() < 0.5 ? 1 : -1);
        at = [w.at[0] - w.dz * o, w.at[1] + w.dx * o];
        const k = w.dx * Math.cos(lean) + w.dz * Math.sin(lean) < 0 ? -1 : 1;
        yaw = yawFromDir(w.dx * k, w.dz * k);
      } else if (this.big && i < 20) continue;
      if (ok(at)) return { at, yaw };
    }
    return null;
  }

  tryWay(a: XZ, b: XZ) { return this.rounds.way(a, b); }
  way(a: XZ, b: XZ): Path {
    const d = dist(a, b), S = this.sites;
    if (d < 1) return toPath([a, [b[0] + 0.5, b[1]]]);
    const r = this.tryWay(a, b);
    if (r) return r;
    if (d < 30 && S.clearLine(a, b)) return toPath([a, b]);
    const mid = [...over(S, a, b)];
    if (mid.length > 1 && segDist(a, mid[0], mid[1]) < 8) mid.shift();
    const n = mid.length;
    if (n > 1 && segDist(b, mid[n - 2], mid[n - 1]) < 8) mid.pop();
    return toPath(ease(S, [a, ...mid, b]));
  }
  between(a: Stop, b: Stop): Path | null {
    const key = `${a.hub.id}>${b.hub.id}`;
    let r = this.ways.get(key);
    if (r === undefined) {
      r = this.tryWay(a.at, b.at);
      if (!r && !this.big) { const w = this.way(a.at, b.at); if (passable(this.sites, w.points.map((q) => q.at))) r = w; }
      this.ways.set(key, r);
    }
    return r;
  }
  time(a: Stop, b: Stop) {
    const key = `${a.hub.id}>${b.hub.id}`;
    let t = this.times.get(key);
    if (t === undefined) { const r = this.between(a, b); this.times.set(key, (t = r ? rideTime(r) * PACE : Infinity)); }
    return t;
  }
}
