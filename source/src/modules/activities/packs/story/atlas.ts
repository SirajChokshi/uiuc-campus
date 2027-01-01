import type { Road, XZ } from '../../../../core/data.ts';
import { centroid, yawFromDir } from '../../../../core/geo.ts';
import { SNACKS, type ShopKind } from '../../goods.ts';
import { dist, RoadGraph, Topology, type Path } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { kit, type Activity } from '../../plan.ts';
import { isCarRoad, namesOf, rngFrom, type Site, type Sites } from '../../sites.ts';
import { hasHairpin, routeCost, smooth, toPath, turnsOf, walkLine } from './rules.ts';

export interface Stop {
  name: string;
  lane: XZ;
  yaw: number;
  center: XZ;
  dx: number; dz: number;
  width: number;
  oneway: boolean;
  curb: XZ;
  site?: Site;
}

export interface Leg { from: Stop; to: Stop; path: Path }

const MAIN: Partial<Record<Road['kind'], number>> = { primary: 1.05, secondary: 1, tertiary: 1, residential: 1.5 };
const PLAIN = /(Hall|Library|Museum|Auditorium|Arena|Institute|Laboratory|Lab|Building|Field)$|^Siebel/;

const OK_KINDS = /academic|university|library|dorm|residen|apartment|cultur|museum|athlet|venue|civic|office|commercial|retail|dining|college/;
const DULL = /cultural|heritage|latino|la casa|lgbt|women|equality|counsel|alpha|beta|gamma|delta|kappa|sigma|theta|omega|chi$|\bchi\b|\bphi\b|\bpi\b|zeta|\btau\b|\bmu\b|\beta\b|lambda|omicron|\brho\b|iota|\bnu\b|farmhouse|triangle|acacia|\bdfw|pavilion|,|ymca|annex|office|services|comput|survey|research|admin|admissions|records|safety|#|fabricat|testing|facilit(y|ies)$|headhouse|greenhouse|radiation|nuclear|connector|food service|center for|\d+$|house$|former|church|chapel|temple|synagogue|mosque|catholic|christian|jewish|islamic|hillel|newman|wesley/i;

const right = (p: XZ, dx: number, dz: number, o: number): XZ => [p[0] - dz * o, p[1] + dx * o];
const laneShift = (w: number, one: boolean) => (one ? Math.min(2.5, w / 8) : Math.min(4, w / 4));
export const short = (n: string) => n.replace(/^University of Illinois /, '').replace(/^The (\w+) Archives and Center.*$/, '$1 Archives').replace(/^Carl R\. /, '').replace(/^John Bardeen /, '').replace(/^Steven S\. /, '').replace(/ Center for the Performing Arts$/, ' Center').replace(/ Quadrangle$/, ' Quad').replace(/^(North|South|East|West) /, '');

function stitch(roads: Road[], use: (r: Road) => boolean): Road[] {
  const raw = roads.filter((r) => !r.from && !r.to && !r.bridge && r.points.length > 1 && use(r));
  if (!raw.length || raw.length > 400) return roads;
  const cuts = new Map<Road, { i: number; t: number; at: XZ }[]>(raw.map((r) => [r, []]));
  for (let m = 0; m < raw.length; m++) for (let n = m + 1; n < raw.length; n++) {
    const P = raw[m].points, Q = raw[n].points;
    for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) {
      const a = P[i - 1], b = P[i], c = Q[j - 1], d = Q[j];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1], den = ux * vz - uz * vx;
      if (Math.abs(den) < 1e-6) continue;
      const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den, s = ((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) / den;
      if (t <= 0.001 || t >= 0.999 || s <= 0.001 || s >= 0.999) continue;
      const at: XZ = [a[0] + ux * t, a[1] + uz * t];
      cuts.get(raw[m])!.push({ i, t, at }); cuts.get(raw[n])!.push({ i: j, t: s, at });
    }
  }
  return roads.flatMap((r) => {
    const list = cuts.get(r)?.sort((p, q) => p.i - q.i || p.t - q.t);
    if (!list?.length) return [r];
    const out: Road[] = [];
    let pts: XZ[] = [r.points[0]], k = 0;
    for (let i = 1; i < r.points.length; i++) {
      for (; k < list.length && list[k].i === i; k++) { out.push({ ...r, points: [...pts, list[k].at] }); pts = [list[k].at]; }
      pts.push(r.points[i]);
    }
    out.push({ ...r, points: pts });
    return out;
  });
}

export class Atlas {
  readonly sites: Sites;
  readonly big: boolean;
  readonly k: number;
  private roads?: RoadGraph;
  private pool?: (Site & { stop: Stop })[];
  private taken: XZ[];
  private used: XZ[] = [];
  readonly home: XZ;
  nav?: (a: XZ, b: XZ) => XZ[];
  private trips = new Map<string, Path | null>();

  constructor(sites: Sites, big: boolean, existing: readonly Activity[] = []) {
    this.sites = sites; this.big = big; this.k = big ? 1 : 0.6;
    this.taken = existing.filter((a) => !a.themed && a.kind !== 'intro').map((a) => a.at);
    this.home = sites.spawn;
  }

  private mainRoad = (r: Road) => !r.tunnel && (MAIN[r.kind] ?? 0) > 0 && !/private|no/.test(r.tags?.access ?? '');

  get graph(): RoadGraph {
    if (this.roads) return this.roads;
    const all = this.sites.data.roads ?? [];
    let g = new RoadGraph(stitch(all, this.mainRoad), (r) => (this.mainRoad(r) && this.sites.inBounds(r.points[0], 40) && this.sites.inBounds(r.points[r.points.length - 1], 40) ? MAIN[r.kind]! * (r.width < 7 ? 1.3 : 1) : 0), true, new Topology());
    if (g.empty || g.extent < 1500) g = this.sites.graph('legal');
    return (this.roads = g);
  }
  get empty() { return this.graph.empty; }

  find(...names: (string | RegExp)[]): Site | undefined {
    for (const n of names) {
      const re = typeof n === 'string' ? new RegExp(`^${n}$`, 'i') : n;
      const l = this.sites.landmarks.find((q) => re.test(q.name));
      if (l) return l;
      const b = this.sites.buildings.find((q) => namesOf(q).some((m) => re.test(m)));
      const s = b && this.sites.building(b);
      if (s) return s;
    }
    return undefined;
  }

  sightAt(i: number): Site {
    const l = this.sites.landmarks;
    return l[i % Math.max(1, l.length)] ?? { id: `spot${i}`, name: 'campus', at: this.home, center: this.home, size: 5 };
  }

   
  stop(p: XZ, name: string, r = 160, site?: Site, before = 14, after = 25): Stop | null {
    const { geo } = this.sites;
    let hits = geo.roadsNear(p[0], p[1], r, this.mainRoad).filter((h) => !h.road.bridge && h.road.width >= 7);
    if (!hits.length) hits = geo.roadsNear(p[0], p[1], r, (q) => isCarRoad(q) && !q.bridge);
    let best: Stop | null = null, low = Infinity;
    const seen = new Set<string>();
    for (const h of hits.slice(0, 14)) {
      const key = `${h.road.name}${Math.round(h.x / 30)},${Math.round(h.z / 30)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let { x, z } = h;
      let dx = h.dx, dz = h.dz;
      if (!h.road.oneway && (p[0] - x) * -dz + (p[1] - z) * dx < 0) { dx = -dx; dz = -dz; }
      for (const o of [0, 15, -15, 30, -30, 45, -45]) {
        const q = geo.nearestRoad(x + dx * o, z + dz * o, 8, (m) => m === h.road || (!!m.name && m.name === h.road.name && this.mainRoad(m)));
        if (!q || q.road.bridge) continue;
        let ux = q.dx, uz = q.dz;
        if (ux * dx + uz * dz < 0) { if (q.road.oneway) continue; ux = -ux; uz = -uz; }
        const c: XZ = [q.x, q.z];
        if (!this.straight(c, ux, uz, before, after)) continue;
        const cost = dist(c, p) + Math.max(0, 12 - q.road.width) * 8 + (q.road.kind === 'residential' ? 25 : 0) + (q.road.kind === 'service' ? 200 : 0) + (q.road.oneway && q.road.width < 9.5 && this.big ? 60 : 0);
        if (cost < low) { low = cost; best = this.makeStop(c, ux, uz, q.road, name, p, site); }
        break;
      }
    }
    return best;
  }

  private makeStop(c: XZ, dx: number, dz: number, road: Road, name: string, toward: XZ, site?: Site): Stop {
    const side = (toward[0] - c[0]) * -dz + (toward[1] - c[1]) * dx >= -1 ? 1 : -1;
    const lane = right(c, dx, dz, laneShift(road.width, !!road.oneway));
    const edge = right(c, dx, dz, side * (road.width / 2 + 3));
    return { name, lane, yaw: yawFromDir(dx, dz), center: c, dx, dz, width: road.width, oneway: !!road.oneway, curb: this.sites.open(edge, 16, 1.2), site };
  }

  private straight(c: XZ, dx: number, dz: number, before: number, after: number) {
    if (!this.sites.inBounds(c, 30)) return false;
    for (const t of [-before, after * 0.5, after]) {
      const x = c[0] + dx * t, z = c[1] + dz * t;
      const h = this.sites.geo.nearestRoad(x, z, 4, (r) => isCarRoad(r) && r.kind !== 'service') ?? this.sites.geo.nearestRoad(x, z, 4, isCarRoad);
      if (!h || Math.abs(h.dx * dx + h.dz * dz) < 0.94) return false;
    }
    for (let t = -before; t <= after; t += 6) {
      const x = c[0] + dx * t, z = c[1] + dz * t;
      if (this.sites.geo.roadsNear(x, z, 6, (r) => isCarRoad(r) && r.kind !== 'service').some((h) => Math.abs(h.dx * dx + h.dz * dz) < 0.7)) return false;
    }
    return true;
  }

  flip(s: Stop): Stop {
    if (s.oneway) return s;
    const dx = -s.dx, dz = -s.dz;
    return { ...s, dx, dz, yaw: yawFromDir(dx, dz), lane: right(s.center, dx, dz, laneShift(s.width, false)) };
  }

  openRun(c: XZ, dx: number, dz: number, max = 150) {
    for (let t = 0; t <= max; t += 6) {
      const x = c[0] + dx * t, z = c[1] + dz * t;
      if (this.sites.geo.roadsNear(x, z, 8, (r) => isCarRoad(r) && r.kind !== 'service').some((h) => Math.abs(h.dx * dx + h.dz * dz) < 0.7)) return t;
      if (t > 0 && !this.sites.geo.nearestRoad(x, z, 6, isCarRoad)) return t;
    }
    return max;
  }

  finish(l: Leg, reach = 200 * this.k): Leg {
    const p = l.path, turns = turnsOf(p), last = turns[turns.length - 1], k = this.k, run = 110 * k;
    if (!last || p.length - last.s >= run) return l;
    const signals = (this.sites.data.props ?? []).filter((q) => q.kind === 'signal' && dist(q.at, l.to.center) < 400).map((q) => q.at);
    let best: { at: XZ; dx: number; dz: number; s: number } | null = null, top = -Infinity;
    for (let s = last.s - 30 * k; s >= Math.max(p.length - reach, p.length * 0.5); s -= 8) {
      const prev = [...turns].reverse().find((t) => t.s < s), c = p.sample(s);
      const back = Math.min(prev ? s - prev.s : Infinity, 400), ahead = this.openRun(c.at, c.dx, c.dz, 100);
      const sig = signals.reduce((m, q) => Math.min(m, dist(q, c.at)), 200);
      const v = Math.min(back, 140 * k) + Math.min(ahead, 70 * k) + Math.min(sig, 70 * k) * 0.5 - (p.length - s) * 0.3;
      if (back >= run * 0.7 && v > top) { top = v; best = { ...c, s }; }
    }
    if (!best) return l;
    const h = this.sites.geo.nearestRoad(best.at[0], best.at[1], 12, isCarRoad);
    if (!h) return l;
    const to = this.makeStop([h.x, h.z], best.dx, best.dz, h.road, l.to.name, l.to.curb, l.to.site), s = best.s;
    return { from: l.from, to, path: toPath([...p.points.filter((_q, i) => p.s[i] < s - 2).map((q) => q.at), best.at]) };
  }

  midway(l: Leg, share = 0.45): Stop | null {
    const p = l.path, turns = turnsOf(p);
    for (const o of [0, -0.04, 0.04, -0.08, 0.08, -0.12, 0.12, -0.16, 0.16]) {
      const s = p.length * (share + o), q = p.sample(s);
      if (turns.some((t) => s > t.s - 25 && s < t.s + 40)) continue;
      const h = this.sites.geo.nearestRoad(q.at[0], q.at[1], 8, isCarRoad);
      if (!h || h.road.bridge || Math.abs(h.dx * q.dx + h.dz * q.dz) < 0.9) continue;
      const c: XZ = [h.x, h.z];
      if (!this.straight(c, q.dx, q.dz, 12, 12)) continue;
      return this.makeStop(c, q.dx, q.dz, h.road, this.nameNear(c), right(c, q.dx, q.dz, 10));
    }
    return null;
  }

  shift(s: Stop, d: number): Stop {
    const m = (p: XZ): XZ => [p[0] + s.dx * d, p[1] + s.dz * d];
    return { ...s, lane: m(s.lane), center: m(s.center), curb: this.sites.open(m(s.curb), 12, 1) };
  }

  along(s: Stop, d: number, out = 1): XZ {
    const side = (s.curb[0] - s.center[0]) * -s.dz + (s.curb[1] - s.center[1]) * s.dx >= 0 ? 1 : -1;
    return this.sites.open(right([s.center[0] + s.dx * d, s.center[1] + s.dz * d], s.dx, s.dz, side * (s.width / 2 + 3 + out)), 14, 1.2);
  }

  private ahead(a: XZ, heading: XZ) {
    const g = this.graph, fwd = (n: number) => (g.nodes[n].at[0] - a[0]) * heading[0] + (g.nodes[n].at[1] - a[1]) * heading[1];
    const side = (n: number) => Math.abs((g.nodes[n].at[0] - a[0]) * -heading[1] + (g.nodes[n].at[1] - a[1]) * heading[0]);
    const seen = new Set<number>([g.nearest(a)]);
    for (const k of [15, 40, 80, 150]) seen.add(g.nearest([a[0] + heading[0] * k, a[1] + heading[1] * k]));
    for (const n of seen) { if (seen.size > 60) break; for (const e of g.nodes[n].edges) seen.add(e.to); }
    let best = -1, low = Infinity;
    const behind = new Set<number>();
    for (const n of seen) {
      const f = fwd(n), l = side(n);
      if (l > 14) continue;
      if (f < -4) { behind.add(n); continue; }
      if (f + l * 3 < low) { low = f + l * 3; best = n; }
    }
    return { start: best >= 0 ? best : g.nearest(a), behind };
  }

  road(a: XZ, b: XZ, heading?: XZ): Path | null {
    const g = this.graph;
    if (g.empty) return null;
    const { start, behind } = heading ? this.ahead(a, heading) : { start: g.nearest(a), behind: undefined };
    const end = g.nearest(b), limit = dist(a, b) * 3 + 500;
    const ids = g.tree(start, limit, behind).pathTo(end);
    if (!ids.length) return null;
    let pts = ids.map((i) => g.nodes[i].at);
    if (pts.length === 1) return dist(a, b) > 5 ? toPath([a, b]) : null;
    const trimEnd = (list: XZ[], p: XZ) => {
      if (list.length < 2) return list;
      const u = list[list.length - 2], v = list[list.length - 1], L = dist(u, v) || 1;
      const t = ((p[0] - u[0]) * (v[0] - u[0]) + (p[1] - u[1]) * (v[1] - u[1])) / L, off = Math.abs((p[0] - u[0]) * (v[1] - u[1]) - (p[1] - u[1]) * (v[0] - u[0])) / L;
      return off < 12 && t < L ? [...list.slice(0, -1), [u[0] + ((v[0] - u[0]) * Math.max(0, t)) / L, u[1] + ((v[1] - u[1]) * Math.max(0, t)) / L] as XZ] : [...list, p];
    };
    pts = trimEnd(trimEnd(pts, b).reverse(), a).reverse();
    return toPath(pts);
  }

  leg(from: Stop, ideal: number, opts: { prefer?: (string | RegExp)[]; avoid?: XZ[]; fixed?: boolean; toward?: XZ; keepOut?: number; min?: number; anywhere?: boolean } = {}): Leg | null {
    ideal *= this.k;
    const avoid = opts.avoid ?? [];
    const g = this.graph;
    const dirs = from.oneway ? [from] : [from, this.flip(from)].slice(0, opts.fixed ? 1 : 2);
    const trees = dirs.map((d) => { const q = this.ahead(d.center, [d.dx, d.dz]); return g.tree(q.start, ideal * 1.8 + 200, q.behind).len; });
    const reach = (p: XZ) => Math.min(...trees.map((t) => t.get(g.nearest(p)) ?? Infinity));
    const tryLeg = (to: Stop, bonus: number): [Leg, number] | null => {
      let best: [Leg, number] | null = null;
      for (const d of dirs) {
        const real = this.guided(d.center, to.center);
        const path = real ?? this.road(d.center, to.center, [d.dx, d.dz]);
        if (!path || path.length < (opts.min ?? ideal * 0.45)) continue;
        const a = path.sample(2), m = path.sample(Math.min(60, path.length)).at;
        if (a.dx * d.dx + a.dz * d.dz < 0.5 || (m[0] - d.center[0]) * d.dx + (m[1] - d.center[1]) * d.dz < 0) continue;
        let end = to;
        const z = path.sample(path.length - 3);
        if (z.dx * to.dx + z.dz * to.dz < -0.5) end = this.flip(to);
        const c = routeCost(path, dist(d.center, to.center), ideal) - bonus + (hasHairpin(path) ? 6 : 0) + (this.used.some((u) => dist(u, to.center) < 60) ? 1.5 : 0);
        if (!best || c < best[1]) best = [{ from: d, to: end, path }, c];
      }
      return best;
    };
    let best: [Leg, number] | null = null;
    const consider = (r: [Leg, number] | null) => { if (r && (!best || r[1] < best[1])) best = r; };
    for (const [i, n] of (opts.prefer ?? []).entries()) {
      const s = this.find(n);
      if (!s || avoid.some((v) => dist(v, s.at) < 80)) continue;
      const st = this.stop(s.at, short(s.name), 160, s);
      if (st) consider(tryLeg(st, 6 - i * 0.3));
      if (best && i >= 2) break;
    }
    if (!best && !opts.anywhere) {
      const back = (p: XZ) => (opts.toward ? dist(p, opts.toward) / ideal : 0);
      const cands = this.venues()
        .filter((v) => dist(v.stop.center, from.center) < ideal * 1.1 && avoid.every((a) => dist(a, v.stop.center) > (opts.keepOut ?? 120) * this.k))
        .map((v) => ({ v, l: reach(v.stop.center) }))
        .filter((c) => c.l > ideal * 0.6 && c.l < ideal * 1.6)
        .map((c) => ({ ...c, score: Math.abs(c.l - ideal) / ideal + back(c.v.stop.center) - (c.v.known ? 0.4 : 0) - (c.v.stop.width > 11 ? 0.2 : 0) }))
        .sort((m, n) => m.score - n.score).slice(0, 8);
      for (const c of cands) consider(tryLeg(c.v.stop, (c.v.known ? 0.6 : 0) - back(c.v.stop.center) * 1.5));
    }
    for (const loose of [0, 1]) if (!best) {
      const rng = rngFrom(`leg${Math.round(from.center[0])},${Math.round(from.center[1])},${loose}`);
      for (let i = 0; i < 24; i++) {
        const a = rng() * 6.28, r = ideal * (loose ? 0.2 + rng() * 0.6 : 0.45 + rng() * 0.4);
        const p: XZ = [from.center[0] + Math.cos(a) * r, from.center[1] + Math.sin(a) * r];
        if (!this.sites.inBounds(p, 20)) continue;
        const st = this.stop(p, '', 200, undefined, 8, 12);
        if (st && avoid.every((v) => dist(v, st.center) > 50)) consider(tryLeg({ ...st, name: this.nameNear(st.center) }, 0));
        if (best && i > 12) break;
      }
    }
    const got = (best as [Leg, number] | null)?.[0] ?? null;
    if (got) this.used.push(got.to.center);
    return got;
  }

  nameNear(p: XZ, r = 150) {
    const near = kit.nearest([...this.sites.landmarks.filter((l) => !/Plots|Memorial Stadium|Red Grange|Japan House/.test(l.name)), ...this.sites.buildingsAround(p, 0, r, this.big ? /^(academic|dorm|library)/ : OK_KINDS, 6, (b) => !!b.name && !DULL.test(b.name) && !/library|studies/i.test(b.name))], p)[0];
    return near && dist(near.at, p) < r ? short(near.name) : short(this.sites.streetAt(p) ?? 'the corner');
  }

  private guided(a: XZ, b: XZ): Path | null {
    if (!this.nav) return null;
    const key = `${Math.round(a[0])},${Math.round(a[1])},${Math.round(b[0])},${Math.round(b[1])}`;
    let p = this.trips.get(key);
    if (p === undefined) {
      let r: XZ[] = [];
      try { r = this.nav(a, b) ?? []; } catch { r = []; }
      p = r.length > 1 && dist(r[0], a) < 15 && dist(r[r.length - 1], b) < 15 ? toPath(r) : null;
      this.trips.set(key, p);
    }
    return p;
  }
  stopFor(n: string | RegExp): Stop | null { const s = this.find(n); return s ? this.stop(s.at, short(s.name), 160, s) : null; }
  private faceAlong(s: Stop, q: { dx: number; dz: number }) { return q.dx * s.dx + q.dz * s.dz < -0.5 ? this.flip(s) : s; }

  join(from: Stop, to: Stop, fixed = false): Leg | null {
    const real = this.guided(from.center, to.center);
    if (real && real.length > 30) {
      const a = real.sample(6), start = this.faceAlong(from, a);
      if (fixed && a.dx * from.dx + a.dz * from.dz < -0.3) return null;
      return { from: start, to: this.faceAlong(to, real.sample(real.length - 6)), path: real };
    }
    let best: Leg | null = null;
    for (const d of from.oneway || fixed ? [from] : [from, this.flip(from)]) {
      const path = this.road(d.center, to.center, [d.dx, d.dz]);
      if (!path) continue;
      const a = path.sample(2);
      if (a.dx * d.dx + a.dz * d.dz < 0.5 && path.length > 60) continue;
      const z = path.sample(path.length - 3);
      const leg = { from: d, to: z.dx * to.dx + z.dz * to.dz < -0.5 ? this.flip(to) : to, path };
      const score = (l: Leg) => l.path.length + (hasHairpin(l.path) ? 400 : 0);
      if (!best || score(leg) < score(best)) best = leg;
    }
    return best;
  }

  tour(from: Stop, len: number, seed: string, toward?: XZ): Leg | null {
    len *= this.big ? 1 : 0.6;
    const g = this.graph;
    if (g.empty) return null;
    const lead: XZ = [from.center[0] + from.dx * 25, from.center[1] + from.dz * 25];
    const start = g.nearest(lead), rng = rngFrom(seed);
    let best: Leg | null = null, low = Infinity;
    const behind = new Set([g.nearest([from.center[0] - from.dx * 40, from.center[1] - from.dz * 40])]);
    behind.delete(start);
    let tree = g.tree(start, len * 1.5, behind, 40);
    for (let attempt = 0; attempt < 8; attempt++) {
      const t0 = tree;
      const opts = [...t0.len].filter(([n, l]) => l > len * 0.75 && l < len * 1.3 && g.nodes[n].width >= 8 && this.sites.inBounds(g.nodes[n].at, 80));
      if (!opts.length) { len *= 0.8; if (len < 150) break; tree = g.tree(start, len * 1.5, behind, 40); continue; }
      let pick = opts[Math.floor(rng() * opts.length)][0], top = Infinity;
      for (let i = 0; i < 12; i++) {
        const [n, l] = opts[Math.floor(rng() * opts.length)], p = g.nodes[n].at;
        const sc = Math.abs(l - len) / len + dist(p, toward ?? this.home) / 700 + Math.abs(dist(p, from.center) / l - 0.65);
        if (sc < top) { top = sc; pick = n; }
      }
      const path = kit.cutBacktracks(toPath([from.center, ...t0.pathTo(pick).map((n) => g.nodes[n].at)]));
      if (path.length < len * 0.5) continue;
      const a = path.sample(4);
      if (a.dx * from.dx + a.dz * from.dz < 0.5) continue;
      const endS = path.length - 25, e = path.sample(endS);
      const cut = toPath([...path.points.filter((_q, i) => path.s[i] < endS - 3).map((q) => q.at), e.at]);
      const turns = turnsOf(cut).length, want = clamp3(len);
      const cost = Math.abs(turns - want) * 0.8 + Math.abs(cut.length - len) / len + (turns === 0 ? 1 : 0);
      if (cost >= low) continue;
      const h = this.sites.geo.nearestRoad(e.at[0], e.at[1], 15, isCarRoad);
      if (!h) continue;
      const name = this.nameNear(e.at, 130);
      low = cost;
      best = { from, to: this.makeStop(e.at, e.dx, e.dz, h.road, name, right(e.at, e.dx, e.dz, 10)), path: cut };
    }
    if (best) return best;
    return this.leg(from, (len / this.k) * 0.8, { fixed: true }) ?? this.leg(from, 500, { toward });
  }

  lanePath(p: Path): Path {
    let memo = 2, memoAt: XZ | null = null;
    return smooth(p, (at) => {
      if (memoAt && dist(memoAt, at) < 10) return memo;
      memoAt = at;
      const h = this.sites.geo.nearestRoad(at[0], at[1], 8, isCarRoad);
      if (h) memo = laneShift(h.road.width, !!h.road.oneway);
      return memo;
    });
  }

  stopsNear(p: XZ, r: number) { return this.venues().map((v) => v.stop).filter((s) => dist(s.center, p) > r * 0.25 && dist(s.center, p) < r).sort((m, n) => Math.abs(dist(m.center, p) - r * 0.6) - Math.abs(dist(n.center, p) - r * 0.6)); }

  private venues() {
    if (this.pool) return this.pool;
    const R = this.big ? 1300 : 5000, out: (Site & { stop: Stop })[] = [];
    const add = (s: Site | null) => {
      if (!s || dist(s.at, this.home) > R || out.some((o) => dist(o.center, s.center) < 60 * this.k || o.name === s.name)) return;
      const st = this.stop(s.at, short(s.name), this.big ? 90 : 160, s);
      if (st && dist(st.center, s.at) < (this.big ? 120 : 170) && !out.some((o) => dist(o.stop.center, st.center) < 50 * this.k)) out.push({ ...s, stop: st });
    };
    for (const l of this.sites.landmarks) if (!/Morrow|Plots|Memorial Stadium|Red Grange|Japan House|Observatory|Alma Mater|Fountain/i.test(l.name)) add(l);
    const named = this.sites.buildings.filter((b) => b.name && OK_KINDS.test(b.kind ?? '') && !DULL.test(b.name) && (!this.big || PLAIN.test(b.name)) && !UNSUITABLE.test(b.name) && !SOLEMN.test(b.name) && dist(b.polygon[0][0], this.home) < R);
    const cells = new Map<string, typeof named[0]>();
    for (const b of named) {
      const c = centroid(b.polygon[0]), key = `${Math.floor(c[0] / 150)},${Math.floor(c[1] / 150)}`;
      if (!cells.has(key) || /dorm|library/.test(b.kind)) cells.set(key, b);
    }
    for (const b of cells.values()) if (out.length < 90) add(this.sites.building(b));
    return (this.pool = out);
  }

  anyStop(p: XZ, name: string, site?: Site): Stop {
    const s = this.stop(p, name, 200, site) ?? this.stop(p, name, 400, site, 6, 10);
    if (s) return s;
    const g = this.graph, n = g.nodes[g.nearest(p)], e = g.nodes[n.edges[0].to].at, L = dist(n.at, e) || 1;
    const dx = (e[0] - n.at[0]) / L, dz = (e[1] - n.at[1]) / L;
    return { name, lane: n.at, center: n.at, yaw: yawFromDir(dx, dz), dx, dz, width: n.width, oneway: false, curb: this.sites.open(right(n.at, dx, dz, n.width / 2 + 3)), site };
  }

  walk(a: XZ, b: XZ) {
    return walkLine(a, b, (p, q) => this.open(p, q), (p, q) => this.sites.graph('walk').route(p, q)?.points.map((c) => c.at) ?? []);
  }
  open(a: XZ, b: XZ) { return this.sites.clearLine(a, b) && !this.sites.fenced(a, b); }

  stage(p: XZ, yaw = 0): XZ {
    const base = this.sites.outsideVista(p), shops = this.sites.shops.filter((s) => dist(s.at, base) < 80);
    let first: XZ | undefined;
    for (let i = 0; i < 60; i++) {
      const r = i === 0 ? 0 : 3 + i * 0.6, a = yaw + i * 2.4, q: XZ = [base[0] + Math.cos(a) * r, base[1] + Math.sin(a) * r];
      if (this.sites.blocked(q, 2) || this.sites.onRoadway(q) || this.sites.inVista(q)) continue;
      first ??= q;
      if (this.taken.every((t) => dist(t, q) > 16) && shops.every((s) => dist(s.at, q) > 7)) { this.taken.push(q); return q; }
    }
    return first ?? this.sites.open(base, 60, 1.5);
  }

  meetAt(s: Stop, back = 10): XZ { return this.stage(this.along(s, -back, 3)); }

  beside(p: XZ, r = 2.5, yaw = 0): XZ { return this.sites.nearby(p, r, r + 1.5, yaw); }

  stroll(from: XZ, ideal: number, prefer: (string | RegExp)[] = [], avoid: XZ[] = []): Site {
    const fits = (s: Site) => {
      const d = dist(s.at, from);
      return d > ideal * 0.55 && d < ideal * 1.5 && avoid.every((a) => dist(a, s.at) > 25) && this.walk(from, s.at).length < ideal * 1.8;
    };
    for (const n of prefer) { const s = this.find(n); if (s && dist(s.at, from) > 45 && dist(s.at, from) < 170 && this.walk(from, s.at).length < 200) return { ...s, name: short(s.name) }; }
    const score = (s: Site) => Math.abs(dist(s.at, from) - ideal) - (s.known ? 25 : 0);
    const list = [...this.sites.landmarks, ...this.sites.buildingsAround(from, ideal * 0.6, ideal * 1.4, OK_KINDS, 16, (b) => !!b.name && !DULL.test(b.name) && (!this.big || PLAIN.test(b.name)))]
      .filter((s) => !/Plots/.test(s.name) && dist(s.center, from) > 40).sort((m, n) => score(m) - score(n));
    for (const s of list.slice(0, 10)) if (fits(s)) return { ...s, name: short(s.name) };
    const rng = rngFrom(`stroll${Math.round(from[0])}`), at = this.sites.nearby(from, ideal * 0.6, ideal, rng() * 6.28);
    return { id: 'stroll', name: short(this.sites.streetAt(at) ?? 'the corner'), at, center: at, size: 5 };
  }

  shop(from: XZ, ideal: number, kinds: ShopKind[]): Site {
    const want = new Set(kinds);
    const pick = (set: ReadonlySet<ShopKind>) => this.sites.shopsAround(from, 30, Math.min(170, ideal * 2), set)
      .filter((s) => !s.building || !/union/i.test(s.building.name ?? '') || dist(s.at, s.business.at) < 30)
      .sort((m, n) => Math.abs(dist(m.at, from) - ideal) - Math.abs(dist(n.at, from) - ideal))[0];
    const s = pick(want) ?? pick(SNACKS);
    return s ? this.sites.shopSite(s) : this.stroll(from, ideal);
  }

  downTheBlock(s: Stop, from: XZ, len = 45): XZ {
    const spots = [1, -1].flatMap((k) => [5, 9, 2].flatMap((o) => [1, 0.8].map((m) => this.along(s, k * len * m, o))));
    return spots.find((q) => dist(q, from) > len * 0.65 && this.open(from, q)) ?? this.sites.nearby(from, len * 0.7, len, kit.yawTo(s.curb, from));
  }

  loop(s: Stop, from: XZ): XZ[] {
    const tries = [1, -1].map((k) => [this.along(s, k * 14, 13), this.along(s, k * 27, 9), this.along(s, k * 8, 1)]);
    const good = (l: XZ[]) => [from, ...l].every((q, i, all) => !i || (this.open(all[i - 1], q) && dist(all[i - 1], q) > 6));
    return tries.find(good) ?? this.scatter(this.sites.nearby(from, 22, 28, kit.yawTo(s.center, s.curb) + 1), this.beside(s.curb, 6), 3, 4, 'loop');
  }

  offAndOn(a: XZ, b: XZ): XZ[] {
    const path = this.walk(a, b), [c, ...rest] = this.trailing(a, b, [0.06, 0.2, 0.32]), q = path.sample(path.length * 0.06);
    const side = [10, -10, 7, -7].map((o) => right(c, q.dx, q.dz, o)).find((p) => !this.sites.blocked(p, 1.2) && !this.sites.onRoadway(p) && this.open(a, p) && this.open(p, c));
    return [side ?? c, ...rest];
  }

  trailing(a: XZ, b: XZ, shares: number[]): XZ[] {
    const path = this.walk(a, b);
    return shares.map((k, i) => {
      const c = path.sample(path.length * k);
      const q = [3, 1.5].flatMap((o) => [i % 2 ? 1 : -1, i % 2 ? -1 : 1].map((m) => right(c.at, c.dx, c.dz, o * m)))
        .find((p) => !this.sites.blocked(p, 1) && !this.sites.onRoadway(p) && this.open(c.at, p));
      return q ?? this.sites.open(c.at, 6, 0.8);
    });
  }

  scatter(a: XZ, b: XZ, n: number, spread = 8, seed = 'scatter'): XZ[] {
    const path = walkLine(a, b, () => false, (p, q) => (dist(p, q) < 60 && this.open(p, q) ? [] : this.sites.graph('walk').route(p, q)?.points.map((c) => c.at) ?? []));
    const rng = rngFrom(seed), out: XZ[] = [];
    for (let i = 0; i < n; i++) {
      const c = path.sample((path.length * (i + 1)) / (n + 0.5) * (i === n - 1 && n > 1 ? 1.1 : 1));
      let spot = c.at;
      for (let t = 0; t < 10; t++) {
        const o = (i % 2 ? 1 : -1) * spread * (t < 5 ? 0.4 + rng() * 0.6 : (10 - t) / 8) * (t > 6 ? -1 : 1);
        const q = right(c.at, c.dx, c.dz, o);
        if (!this.sites.blocked(q, 1.2) && !this.sites.onRoadway(q) && this.open(c.at, q) && out.every((u) => dist(u, q) > 6)) { spot = q; break; }
      }
      out.push(this.sites.open(spot, 12, 1));
    }
    return out;
  }
}

const clamp3 = (len: number) => Math.min(4, Math.max(2, Math.round(len / 280)));
