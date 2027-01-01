import type { Building, Road, XZ } from '../../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, ringArea, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import { driveFrom } from '../../../njobs/oneway.ts';
import { off, type Rng, type Roads, type Stop } from '../../../packs/jobs/roads.ts';
import type { Reach, Setting } from '../api.ts';
import type { Atlas, Place } from '../contract.ts';
import { BUILDINGS, FAME, GREENS, SHOPS, STREETS, type Want } from './gazetteer.ts';
import { StreetIndex } from './streetindex.ts';

export const REACH: Record<Reach, [number, number]> = { near: [170, 380], mid: [450, 750], far: [900, 1400] };
export const SMALL = 0.45;

export const LIKES: Record<Want, Setting[]> = {
  speeder: ['avenue', 'strip'], dodger: ['lanes', 'quad', 'strip'], getaway: ['strip', 'landmark', 'lanes'], split: ['lot', 'quad', 'strip', 'landmark'],
  stakeout: ['strip', 'landmark', 'lanes'], sting: ['lot', 'landmark'], finale: ['landmark', 'quad'], hideout: ['lot', 'lanes'], meetup: ['lot', 'lanes', 'quad'],
};

const SHUN = /church|chapel|funeral|hospital|police|jail|school\b|health|medical|carle|hillel|newman|chabad|catholic|jewish|ministry|ministries|memorial|red grange|morrow|observatory|fountain|diana|archives|museum|japan house|round barns|private|undergraduate|dialysis|vascular|cemeter|field$/i;
const TENDER = /cemeter|graveyard|burial|infant|yingying|children|child ?care|daycare|preschool|nursery|elementary|middle school|boys & girls|funeral|hospice|cancer|oncology|planned parenthood|rehab|counseling|crisis|hillel|chabad/i;
const SHORT: [RegExp, string][] = [[/Krannert Center.*/, 'Krannert Center'], [/John Bardeen.*/, 'Bardeen Quad'], [/Siebel Center for Computer Science/, 'Siebel Center'], [/Gies Memorial Stadium/, 'the stadium'],
  [/^Illini Union$/, 'the Illini Union'], [/^Main Library$/, 'the Main Library'], [/^Armory$/, 'the Armory'], [/^Main Quad$/, 'the Main Quad'], [/^South Quad$/, 'the South Quad'],
  [/^Grainger Engineering Library$/, 'Grainger Library'], [/^Business Instructional Facility$/, 'the BIF'], [/^Beckman Quadrangle$/, 'Beckman Quad'], [/^Scott Park.*/, 'Scott Park'], [/Arboretum$/, 'the Arboretum']];

const short = new Map<string, string>();
export const streetName = (n: string) => {
  let s = short.get(n);
  if (s === undefined) { if (short.size > 4000) short.clear(); short.set(n, (s = shorten(n))); }
  return s;
};
const shorten = (n: string) => n.replace(/^(North|South|East|West) /, '').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd');

const MAJOR: Partial<Record<Road['kind'], number>> = { primary: 1, secondary: 1, tertiary: 1.05, residential: 1.25 };
const open = (r: Road) => !!r.points && r.points.length > 1 && !r.tunnel && !/private|no/.test(r.tags?.access ?? '');
const street = (r: Road) => !!MAJOR[r.kind] && open(r) && !r.bridge;

export const bandOf = (atlas: Atlas, reach: Reach | [number, number]): [number, number] => {
  const [lo, hi] = typeof reach === 'string' ? REACH[reach] : reach, k = atlas.big ? 1 : SMALL;
  return [lo * k, hi * k];
};
export function reachOf(atlas: Atlas, d: number): Reach {
  const k = atlas.big ? 1 : SMALL;
  return d < ((REACH.near[1] + REACH.mid[0]) / 2) * k ? 'near' : d < ((REACH.mid[1] + REACH.far[0]) / 2) * k ? 'mid' : 'far';
}

interface Ground { name: string; at: XZ }

class Beat implements Atlas {
  readonly roads: Roads;
  readonly big: boolean;
  private made?: Place[];
  private grounds?: Ground[];
  private suited = new Map<Place, readonly Want[]>();
  private fame = new Map<Place, number>();
  private graves: { ring: XZ[]; box: ReturnType<typeof boundsOf> }[] = [];
  private streets?: StreetIndex;
  private tender = new Map<Building, boolean>();
  private sorrow: XZ[] = [];
  private memo?: { from: XZ; limit: number; at: (p: XZ) => number };

  constructor(roads: Roads) {
    this.roads = roads;
    const b = roads.sites.data.manifest.bounds;
    this.big = b.maxX - b.minX > 2000;
  }

  private job?: Generator<void, Place[]>;
  get places(): Place[] { if (!this.made) this.warm(Infinity); return this.made!; }
  warm(ms: number) {
    if (this.made) return true;
    const job = (this.job ??= this.survey()), end = performance.now() + ms;
    for (;;) {
      const r = job.next();
      if (r.done) { this.made = r.value; this.job = this.streets = undefined; return true; }
      if (performance.now() > end) return false;
    }
  }

  reachFrom(from: XZ, limit: number) {
    const m = this.memo;
    if (m && m.limit >= limit && dist(m.from, from) < 1) return m.at;
    const o: XZ = [from[0], from[1]], raw = driveFrom(this.roads.sites.graph('legal'), o, limit);
    const at = (p: XZ) => Math.max(dist(o, p), raw(p));
    this.memo = { from: o, limit, at };
    return at;
  }

  known(from: XZ, to: XZ) { const m = this.memo; return m && dist(m.from, from) < 1 ? m.at(to) : Infinity; }

  private decent(p: XZ) {
    if (!this.roads.sites.within(p)) return false;
    for (const { ring, box } of this.graves) {
      if (p[0] < box.minX - 50 || p[0] > box.maxX + 50 || p[1] < box.minZ - 50 || p[1] > box.maxZ + 50) continue;
      if (inPolygon([ring], p[0], p[1]) || ring.some((q) => Math.abs(q[0] - p[0]) < 50 && dist(q, p) < 50)) return false;
    }
    if (this.roads.clearOfSorrow(p)) return true;
    if (!this.big || this.sorrow.some((o) => Math.abs(o[0] - p[0]) < 80 && dist(o, p) < 80)) return false;
    const geo = this.roads.sites.geo;
    return !geo.buildingsNear(p[0], p[1], 60).some((b) => this.isTender(b)) && !geo.buildingsNear(p[0], p[1], 22).some((b) => b.kind === 'religious');
  }
  private isTender(b: Building) {
    let t = this.tender.get(b);
    if (t === undefined) this.tender.set(b, (t = b.kind === 'hospital' || TENDER.test(b.name ?? '')));
    return t;
  }

  private stopOn(h: { road: Road; x: number; z: number; dx: number; dz: number }, toward: XZ): Stop | null {
    const sites = this.roads.sites, g = sites.graph('car');
    let c: XZ = [h.x, h.z];
    const n = g.nodes[g.nearest(c)];
    if (!n || dist(n.at, c) > 120) return null;
    if (n.edges.length > 2 && dist(n.at, c) < 18) {
      const along = (c[0] - n.at[0]) * h.dx + (c[1] - n.at[1]) * h.dz >= 0 ? 1 : -1, q = off(n.at, h.dx, h.dz, 22 * along);
      const again = sites.geo.nearestRoad(q[0], q[1], 8, (r) => street(r) && r.name === h.road.name);
      if (!again) return null;
      h = again; c = [again.x, again.z];
    }
    const known = this.roads.stopAt(c, 6);
    if (known && dist(known.center, c) < 30 && known.name === (h.road.name || known.name)) return this.decent(known.center) ? known : null;
    if (!this.decent(c)) return null;
    const r = h.road, flip = !r.oneway && (toward[0] - c[0]) * -h.dz + (toward[1] - c[1]) * h.dx < 0;
    const dx = flip ? -h.dx : h.dx, dz = flip ? -h.dz : h.dz, yaw = yawFromDir(dx, dz);
    const curb = this.roads.verge(c, yaw, r.width, 1, 0.8) ?? this.roads.verge(c, yaw, r.width, -1, 0.8) ?? off(c, -dz, dx, r.width / 2 - 0.6);
    return { lane: off(c, -dz, dx, r.width / (r.oneway ? 8 : 4)), center: c, curb, yaw, name: r.name || 'the roadside', oneway: !!r.oneway, width: r.width, leg: 0 };
  }

  private near(p: XZ, reach: number, taken: Place[], gap: number, only?: Iterable<Road>): Stop | null {
    const sites = this.roads.sites, free = (s: Stop | null) => !!s && taken.every((o) => dist(o.stop.center, s.center) >= gap);
    this.streets ??= new StreetIndex((sites.geo.world.roads ?? []).filter(street));
    const hits = this.streets.near(p[0], p[1], reach, only);
    const tried: XZ[] = [];
    for (const h of hits) {
      if (tried.some((q) => dist(q, [h.x, h.z]) < 35)) continue;
      if (tried.push([h.x, h.z]) > (only ? 14 : 8)) break;
      const s = this.stopOn(h, p);
      if (free(s)) return s;
      if (tried.length > 3) continue;
      for (const d of [45, -45, 80, -80]) {
        const q = off([h.x, h.z], h.dx, h.dz, d), k = sites.geo.nearestRoad(q[0], q[1], 10, (r) => street(r) && r.name === h.road.name);
        const t = k && dist([k.x, k.z], p) < reach + 40 ? this.stopOn(k, p) : null;
        if (free(t)) return t;
      }
    }
    return null;
  }

  private *survey(): Generator<void, Place[]> {
    const { roads } = this, sites = roads.sites, out: Place[] = [], g = sites.graph('legal');
    if (g.empty) return out;
    const areas = (sites.data.areas ?? []).filter((a) => a.polygon?.[0]?.length > 2);
    this.graves = areas.filter((a) => /cemeter/i.test(a.name ?? '')).map((a) => ({ ring: a.polygon[0], box: boundsOf(a.polygon[0]) }));
    const d = sites.data;
    for (const list of [d.places ?? [], d.props ?? []]) for (const q of list) if (q.at && q.name && (TENDER.test(q.name) || SOLEMN.test(q.name))) this.sorrow.push(q.at);
    yield;
    const campus = this.big && sites.landmarks.some((l) => l.name === 'Illini Union');
    const room = this.big ? 40 : 25;
    const grounds: Ground[] = (this.grounds = []);
    const names = new Set<string>(), has = (name: string) => names.has(name);
    const put = (name: string, setting: Setting, stop: Stop | null, ground: XZ, suits: readonly Want[] = [], fame = 0) => {
      if (!stop || !name || has(name)) return;
      const n = g.nearest(stop.center);
      if (n < 0 || dist(g.nodes[n].at, stop.center) > 150) return;
      const p: Place = { name, setting, stop: { ...stop, name }, ground };
      out.push(p); names.add(name); this.suited.set(p, suits); this.fame.set(p, fame);
    };
    const add = (name: string, setting: Setting, p: XZ, reach: number, suits?: readonly Want[], fame = 0, ground = p) => {
      if (has(name) || !sites.inBounds(p, 100)) return;
      put(name, setting, this.near(p, reach, out, room), ground, suits, fame);
    };

    for (const l of sites.landmarks) {
      yield;
      const name = tidy(l.name);
      if (SHUN.test(name) || (!/quad/i.test(name) && UNSUITABLE.test(l.name)) || SOLEMN.test(l.name) || name.length > 30) continue;
      if (l.grounds) grounds.push({ name, at: sites.open(l.center, 40) });
      const suits = FAME.find(([re]) => re.test(name))?.[1] ?? [];
      const fame = l.known ? Math.max(0.4, 1.4 - (l.rank ?? 20) / 15) : 0.2;
      add(name, l.grounds ? 'quad' : 'landmark', l.grounds ? l.center : l.at, l.grounds ? 280 : 220, suits, fame, l.grounds ? l.center : l.at);
    }

    if (campus) {
      const named = new Map<string, Road[]>();
      for (const r of sites.data.roads ?? []) if (r.name && street(r)) { const k = streetName(r.name), l = named.get(k); if (l) l.push(r); else named.set(k, [r]); }
      for (const [st, name, setting, p] of STREETS) {
      yield;
        const set = new Set(named.get(st) ?? []);
        if (set.size) put(name, setting, this.near(p, 240, out, room, set), p, setting === 'avenue' ? ['speeder'] : setting === 'lanes' ? ['dodger'] : ['getaway', 'stakeout'], 0.8);
      }
      for (const p of out) if (p.setting === 'strip' || p.setting === 'avenue' || p.setting === 'lanes') p.ground = p.stop.curb;
      const titled = sites.buildings.filter((q) => q.name);
      for (const [re, name, suits] of BUILDINGS) {
      yield;
        const b = titled.find((q) => re.test(q.name!)), s = b && sites.building(b);
        if (s) add(name, 'landmark', s.at, 200, suits, 0.6);
      }
      for (const [re, name] of SHOPS) {
      yield;
        const s = sites.shops.filter((q) => re.test(q.business.name ?? '')).sort((a, b) => dist(a.at, sites.spawn) - dist(b.at, sites.spawn))[0];
        if (s) add(name, 'strip', s.at, 90, ['stakeout', 'getaway'], 0.6);
      }
      for (const [re, name] of GREENS) {
      yield;
        if (grounds.some((q) => q.name === name)) continue;
        const a = areas.filter((q) => q.name && re.test(q.name)).sort((x, y) => Math.abs(ringArea(y.polygon[0])) - Math.abs(ringArea(x.polygon[0])))[0];
        if (!a) continue;
        const c = centroid(a.polygon[0]), at = sites.open(c, 60);
        if (sites.blocked(at)) continue;
        grounds.push({ name, at });
        add(name, 'quad', at, Math.min(300, 120 + Math.sqrt(Math.abs(ringArea(a.polygon[0]))) / 2), ['dodger', 'meetup'], 0.4);
      }
    }

    yield;
    const marks = out.filter((o) => (o.setting === 'landmark' || o.setting === 'quad') && o.name.length < 24);
    const lots = areas.filter((a) => a.kind === 'parking' && !SHUN.test(a.name ?? '')).map((a) => {
      const b = boundsOf(a.polygon[0]);
      return { a, size: (b.maxX - b.minX) * (b.maxZ - b.minZ), at: centroid(a.polygon[0]), code: /^[A-F]\d{1,2}$/.test(a.name ?? '') ? `Lot ${a.name}` : '' };
    }).filter((l) => l.size > (this.big ? 3000 : 600)).sort((x, y) => y.size * (y.code ? 1.5 : 1) - x.size * (x.code ? 1.5 : 1)).slice(0, 120);
    for (const l of lots) {
      yield;
      if (!sites.inBounds(l.at, 120) || (campus && !l.code && dist(l.at, sites.spawn) > 1300) || out.some((o) => o.setting === 'lot' && dist(o.ground, l.at) < (this.big ? 300 : 100))) continue;
      const stop = this.near(l.at, 140, out, room);
      if (!stop) continue;
      let by: Place | undefined, low = Infinity;
      for (const m of marks) { const e = dist(m.ground, l.at); if (!by || e < low) { by = m; low = e; } }
      const st = streetName(sites.streetAt(stop.center) ?? '');
      const beside = by && dist(by.ground, l.at) < 300 ? by.name : '';
      const name = l.code && beside && `${l.code} by ${beside}`.length <= 30 ? `${l.code} by ${beside}` : beside ? `the lot by ${beside}` : l.code ? `${l.code}${st ? ` off ${st}` : ''}` : st ? `the lot off ${st}` : '';
      if (SHUN.test(name)) continue;
      put(name, 'lot', stop, l.at, ['hideout', 'meetup', 'sting', 'split'], l.code ? 0.5 : 0.1);
    }

    const mid = (r: Road): XZ => { const a = r.points[0], b = r.points[r.points.length - 1]; return r.points.length > 2 ? r.points[r.points.length >> 1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const total = new Map<string, number>();
    const named = (sites.data.roads ?? []).filter((r) => r.name && street(r) && !/carle|hospital|court$/i.test(r.name));
    const same = new Map<string, Road[]>();
    for (const r of named) {
      const k = streetName(r.name!); let len = 0; for (let i = 1; i < r.points.length; i++) len += dist(r.points[i - 1], r.points[i]); total.set(k, (total.get(k) ?? 0) + len);
      const l = same.get(r.name!); if (l) l.push(r); else same.set(r.name!, [r]);
    }
    yield;
    const spacing = this.big ? 380 : 120, least = this.big ? 300 : 60;
    const long = named.filter((r) => (total.get(streetName(r.name!)) ?? 0) >= least).map((r) => { const p = mid(r); return { r, p, d: dist(p, sites.spawn) }; }).sort((a, b) => a.d - b.d);
    const begun = new Set<string>();
    for (const { r, p } of long) {
      const name = streetName(r.name!);
      if (has(name) || begun.has(name) || !sites.inBounds(p, 120)) continue;
      if (out.some((o) => Math.abs(o.stop.center[0] - p[0]) < spacing && dist(o.stop.center, p) < spacing)) continue;
      if (out.some((o) => o.name.startsWith(name))) { begun.add(name); continue; }
      yield;
      const setting: Setting = r.kind === 'residential' ? 'lanes' : 'avenue';
      const stop = this.near(p, 60, out, room, same.get(r.name!));
      if (stop) put(name, setting, stop, stop.curb);
    }
    return out;
  }

  pick(what: Want, from: XZ, reach: Reach | [number, number], rng: Rng, avoid: readonly Place[] = [], home?: XZ): Place | null {
    const [lo, hi] = bandOf(this, reach), k = this.big ? 1 : SMALL;
    const likes = LIKES[what], want = (lo + hi) / 2, places = this.places;
    const far = this.reachFrom(from, hi * 1.6 + 300);
    const apart = (gap: number) => (p: Place) => !avoid.includes(p) && avoid.every((a) => dist(a.stop.center, p.stop.center) > gap);
    const rate = (p: Place, d: number) => {
      const i = likes.indexOf(p.setting), suited = this.suited.get(p)?.includes(what);
      const fit = suited ? -1.2 : i < 0 ? 6 : i * 0.7;
      const miss = d < lo ? (lo - d) / (40 * k) : d > hi ? (d - hi) / (40 * k) : 0;
      const drift = home && this.big ? Math.max(0, dist(home, p.stop.center) - 1100) / 200 + Math.max(0, dist(this.roads.sites.spawn, p.stop.center) - 1500) / 250 : 0;
      return fit + miss * 2 + Math.abs(d - want) / want + drift + rng() * 1.8 - (this.fame.get(p) ?? 0);
    };
    const floor = Math.min(lo * 0.8, 110 * k), crow = Math.min(lo * 0.6, 260 * k);
    const all = places.filter((p) => dist(from, p.stop.center) > crow && dist(from, p.stop.center) < hi * 1.6 + 300).map((p) => ({ p, d: far(p.stop.center) })).filter((q) => Number.isFinite(q.d) && q.d > floor);
    const inBand = all.filter((q) => q.d >= lo && q.d <= hi);
    const fits = (p: Place) => this.suits(p, what);
    const best = (pool: typeof all) => pool.map((q) => ({ p: q.p, s: rate(q.p, q.d) })).sort((a, b) => a.s - b.s)[0]?.p ?? null;
    const good = best(inBand.filter((q) => apart(150 * k)(q.p) && fits(q.p))) ?? best(inBand.filter((q) => apart(60 * k)(q.p) && fits(q.p)));
    if (good) return good;
    const made = this.anywhere(from, lo, hi, rng, avoid, likes);
    if (made && likes.includes(made.setting)) return made;
    const other = best(inBand.filter((q) => apart(60 * k)(q.p))) ?? made;
    if (other) return other;
    const rest = all.filter((q) => apart(60 * k)(q.p));
    const close = best(rest.length ? rest : all);
    if (close) return close;
    const s = this.roads.find(from, lo, hi, rng, { rough: true });
    return s && { name: streetName(s.name), setting: 'lanes', stop: s, ground: s.curb };
  }

  private anywhere(from: XZ, lo: number, hi: number, rng: Rng, avoid: readonly Place[], likes: Setting[]): Place | null {
    const sites = this.roads.sites, g = sites.graph('legal'), far = this.reachFrom(from, hi * 1.6 + 300);
    const start = g.nearest(from);
    if (start < 0) return null;
    const nodes: XZ[] = [];
    for (const [i, d] of g.tree(start, hi).len) for (const e of g.nodes[i].edges) {
      const a = g.nodes[i].at, b = g.nodes[e.to].at;
      for (let m = 10; m < e.len; m += 30) if (d + m > lo + 10 && d + m < hi - 10) nodes.push([a[0] + ((b[0] - a[0]) * m) / e.len, a[1] + ((b[1] - a[1]) * m) / e.len]);
    }
    const pool = nodes
      .filter((p) => sites.inBounds(p, 100) && dist(p, from) > Math.min(lo * 0.6, 260 * (this.big ? 1 : SMALL)) && avoid.every((a) => dist(a.stop.center, p) > 50));
    let spare: Place | null = null;
    for (let i = 0; i < 60 && pool.length; i++) {
      const p = pool.splice(Math.floor(rng() * pool.length), 1)[0];
      const h = sites.geo.nearestRoad(p[0], p[1], 15, (r) => street(r) && !!r.name && !SHUN.test(r.name));
      const stop = h && this.stopOn(h, p);
      if (!h || !stop) continue;
      const d = far(stop.center);
      if (d < lo || d > hi) continue;
      const name = streetName(h.road.name!), setting: Setting = h.road.kind === 'residential' ? 'lanes' : 'avenue';
      const place: Place = { name, setting, stop: { ...stop, name }, ground: stop.curb };
      if (likes.includes(setting)) return place;
      spare ??= place;
    }
    return spare;
  }

  suits(p: Place, what: Want) { return LIKES[what].includes(p.setting) || !!this.suited.get(p)?.includes(what); }

  groundNear(p: XZ, within = 450) {
    void this.places;
    let best: Ground | null = null, low = Infinity;
    for (const g of this.grounds ?? []) {
      const d = dist(g.at, p);
      const pull = d * (/quad/i.test(g.name) ? 0.6 : 1);
      if (d < within && pull < low) { low = pull; best = g; }
    }
    return best;
  }
}

function tidy(n: string) { for (const [re, s] of SHORT) if (re.test(n)) return s; return n; }

const made = new WeakMap<Roads, Beat>();
export function atlasOf(roads: Roads): Atlas { let b = made.get(roads); if (!b) made.set(roads, (b = new Beat(roads))); return b; }

export function driveBetween(atlas: Atlas, a: XZ, b: XZ) {
  let d = atlas instanceof Beat ? atlas.known(a, b) : Infinity;
  if (atlas instanceof Beat && !Number.isFinite(d)) d = atlas.reachFrom(a, dist(a, b) * 3 + 400)(b);
  return Number.isFinite(d) ? d : atlas.roads.length(a, b, true);
}

export const suits = (atlas: Atlas, p: Place, what: Want) => (atlas instanceof Beat ? atlas.suits(p, what) : LIKES[what].includes(p.setting));

export const warmAtlas = (roads: Roads, ms: number) => (atlasOf(roads) as Beat).warm(ms);
