import type { TransitRoute, WorldData, XZ } from '../../core/data.ts';
import { inPolygon, isDrivable, yawFromDir, type Geo } from '../../core/geo.ts';
import type { Walkways } from '../world/api.ts';
import { Barriers, disc, rect, touches, type Blob } from './clutter.ts';
import { abreast, type Footprint } from './footprints.ts';
import type { Network, Pattern, Stop } from './network.ts';
import { busRoad, pose } from './path.ts';

export interface StopLine { route: TransitRoute; label: string; headsign: string }

export const SHELTER_DEPTH = 1.6;

export interface Site {
  stop: Stop;
  x: number; z: number;
  dx: number; dz: number;
  yaw: number;
  curb: number;
  shelter: number;
  sx: number; sz: number;
  sdx: number; sdz: number;
  reach: number;
  bench: boolean;
  more: ShelterSpot[];
  lines: StopLine[];
}

export type ShelterSpot = Pick<Site, 'shelter' | 'sx' | 'sz' | 'sdx' | 'sdz' | 'reach'>;
export const bodies = (s: Site): ShelterSpot[] => (s.more.length ? [s, ...s.more] : s.shelter > 0 || s.bench ? [s] : []);

const DIRS: Record<string, string> = { north: 'N', south: 'S', east: 'E', west: 'W' };

export function signLabel(r: TransitRoute, headsign: string) {
  const m = /^(north|south|east|west|[A-Z])\s+to\b/i.exec(headsign);
  const d = m ? DIRS[m[1].toLowerCase()] ?? m[1].toUpperCase() : '';
  return `${r.shortName}${d} ${r.name}`.trim();
}

export function linesAt(stop: Stop, running?: (p: Pattern) => boolean): StopLine[] {
  let calls = running ? stop.calls.filter((c) => running(c.pattern)) : [];
  if (!calls.length) calls = [...stop.calls].sort((m, n) => Number(n.pattern.periods.has('day')) - Number(m.pattern.periods.has('day')));
  const seen = new Map<string, StopLine>();
  for (const { pattern: p } of calls) if (!seen.has(p.family)) seen.set(p.family, { route: p.route, label: signLabel(p.route, p.headsign), headsign: p.headsign });
  return [...seen.values()].sort((m, n) => (parseInt(m.route.shortName) || 999) - (parseInt(n.route.shortName) || 999));
}

const BUS_SHELTER = /bus_shelter|transit_shelter/;

export interface Surroundings {
  blobs?(x: number, z: number, r: number, claimed?: ReadonlySet<string>): Blob[];
  props?: boolean;
  trees?: boolean;
  street?(x: number, z: number): boolean;
  solid?(b: Blob): boolean;
  walkways?: Walkways;
}

interface Frame { x: number; z: number; dx: number; dz: number; curb: number; at(a: number, l: number): XZ }

const SLIDES = [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8, 10, -10, 13, -13, 16, -16];

export const signFoot = (s: Site) => rect(s.x, s.z, s.dx, s.dz, 0.15, 0.32);
export function bodyFoot(s: Pick<Site, 'sx' | 'sz' | 'sdx' | 'sdz' | 'shelter'>, front = 0, grow = 0) {
  const len = s.shelter || 2.4, dep = s.shelter ? SHELTER_DEPTH + 0.5 : 1.1;
  return rect(s.sx + s.sdz * front / 2, s.sz - s.sdx * front / 2, s.sdx, s.sdz, len / 2 + grow, (dep + front) / 2 + grow);
}

const unitsLen = (n: number) => 3.9 + (n - 1) * 4.3;
const shell = (s: Parameters<typeof bodyFoot>[0]) => rect(s.sx, s.sz, s.sdx, s.sdz, s.shelter / 2, 0.82);

function inPlace(f: Footprint, H: Frame, open: (b: Blob) => boolean, ground: (x: number, z: number) => boolean): ShelterSpot | null {
  const k = f.ux * H.dx + f.uz * H.dz < 0 ? -1 : 1, dx = f.ux * k, dz = f.uz * k;
  const units = Math.min(4, Math.max(1, Math.floor((f.hu * 2 + 1.7) / 4.3)));
  for (let n = units; n >= 1; n--) {
    const len = unitsLen(n), slack = Math.max(1.8, f.hu - len / 2 + 0.8);
    for (let step = 0; step <= slack; step += 0.4) for (const v of step > 1.8 ? [0] : [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) for (const u of step ? [step, -step] : [0]) {
      const x = f.x + dx * u - dz * v, z = f.z + dz * u + dx * v, reach = (z - H.z) * H.dx - (x - H.x) * H.dz - H.curb;
      const spot = { shelter: len, sx: x, sz: z, sdx: dx, sdz: dz, reach: Math.max(SHELTER_DEPTH / 2 + 0.2, reach) }, q = shell(spot);
      if (!open(q)) continue;
      let ok = true;
      for (let a = -q.hu + 0.1; a <= q.hu && ok; a += (2 * q.hu - 0.2) / (n + 2)) for (const w of [-0.65, 0.65]) if (!ground(x + dx * a - dz * w, z + dz * a + dx * w)) { ok = false; break; }
      if (ok) return spot;
    }
  }
  return null;
}

export class StopLayout {
  readonly sites: Site[] = [];
  private around: Surroundings;
  private geo: Geo;
  private all: Stop[];
  private mapped: XZ[] = [];
  private infer: boolean;
  private barriers: Barriers;
  private weight = new Map<Stop, number>();
  private replaced = new Map<Stop, ShelterSpot[]>();
  readonly claimed = new Set<string>();

  constructor(net: Network, data: WorldData, geo: Geo, around: Surroundings = {}) {
    this.geo = geo; this.around = around;
    for (const pr of data.props ?? []) if (pr.at && (BUS_SHELTER.test(pr.kind) || (pr.kind === 'shelter' && (pr.tags?.shelter_type === 'public_transport' || pr.tags?.public_transport || pr.tags?.highway === 'bus_stop')))) this.mapped.push(pr.at);
    this.barriers = new Barriers(data, !around.props, !around.trees);
    this.all = [...net.stops.values()];
    this.infer = !this.mapped.length && !this.all.some((s) => s.data.shelter !== undefined);
    for (const s of this.all) this.weight.set(s, new Set(s.calls.map((c) => c.pattern.family)).size + (s.data.shelter || s.footprints?.length ? 100 : 0));
    for (const stop of this.all.sort((a, b) => this.weight.get(b)! - this.weight.get(a)!)) this.sites.push(this.place(stop, []));
  }

  private built(x: number, z: number) {
    const b = this.geo.buildingAt(x, z);
    return !!b && (!this.claimed.has(b.id) || this.geo.buildingsNear(x, z, 0).some((o) => !this.claimed.has(o.id) && inPolygon(o.polygon, x, z)));
  }

  settle(site: Site, extra: Blob[], solid: (b: Blob) => boolean) {
    const hits = (b: Blob, pad: number) => extra.some((o) => touches(b, o, pad)) || solid(b);
    const moves = (site.shelter || site.bench) && !this.replaced.get(site.stop)?.length;
    if (!hits(signFoot(site), 0.15) && !(moves && hits(bodyFoot(site), 0.1))) return false;
    const before = this.sites.indexOf(site);
    this.sites.splice(before, 1);
    Object.assign(site, this.place(site.stop, extra, solid), { lines: site.lines });
    this.sites.splice(before, 0, site);
    return true;
  }

  private onRoad(x: number, z: number, pad: number) { return this.geo.roadsNear(x, z, 25, isDrivable).some((h) => h.dist < h.road.width / 2 + pad); }

  private place(stop: Stop, extra: Blob[], solid = this.around.solid): Site {
    const { geo, all } = this;
    const { pattern, i } = stop.calls[0], path = pattern.path, s0 = path.loop ? pattern.calls[i].s + 4 : Math.min(pattern.calls[i].s + 4, path.length);
    const o0 = path.at(s0, pose());
    const gather = () => [...this.barriers.near(o0.x, o0.z, 60), ...(this.around.blobs?.(o0.x, o0.z, 60, this.claimed) ?? []), ...extra];
    let blobs = gather();
    const others = this.sites.filter((o) => Math.abs(o.x - o0.x) < 70 && Math.abs(o.z - o0.z) < 70);
    const mine: ShelterSpot[] = [...(this.replaced.get(stop) ?? [])];
    const crossings = this.barriers.crossings.query(o0.x, o0.z, 60);
    const crowded = (b: Blob, pad: number) => blobs.some((o) => touches(b, o, pad)) || !!solid?.(b);
    const taken = (b: Blob, pad: number) => others.some((o) => touches(b, signFoot(o), pad + 1) || bodies(o).some((q) => touches(b, bodyFoot(q), pad + 0.6))) || mine.some((q) => touches(b, bodyFoot(q), pad));

    const frames = new Map<number, Frame>();
    const frame = (along: number): Frame => {
      const key = Math.round(along * 2);
      let fr = frames.get(key);
      if (fr) return fr;
      const at0 = s0 + along, f = path.body(at0, 4, pose()), q = path.at(at0, pose());
      const dx = f.dx, dz = f.dz, rx = -dz, rz = dx, u = path.under(at0);
      const road = (u && geo.nearestRoad(q.x, q.z, 24, (r) => r === u.road)) || geo.roadsNear(q.x, q.z, 14, busRoad).find((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.7);
      let curb = Math.max(1.8, road ? road.road.width / 2 - ((q.x - road.x) * rx + (q.z - road.z) * rz) : 2.6);
      const at = (a: number, l: number): XZ => [q.x + dx * a + rx * l, q.z + dz * a + rz * l];
      for (let k = 0; k < 16 && this.onRoad(...at(0, curb + 0.5), 0); k++) curb += 0.75;
      if (this.around.street) for (let k = 0; k < 6 && this.around.street(...at(0, curb + 0.6)); k++) curb += 0.75;
      frames.set(key, (fr = { x: q.x, z: q.z, dx, dz, curb, at }));
      return fr;
    };
    const ground = (x: number, z: number, pad: number) => !this.built(x, z) && !this.onRoad(x, z, pad) && !(this.around.street?.(x, z) && geo.roadsNear(x, z, 20, isDrivable).some((h) => h.road.kind !== 'service' && h.dist < h.road.width / 2 + 6));
    if (!this.replaced.has(stop) && stop.footprints?.length) {
      for (const f of stop.footprints) {
        const at = abreast(path, s0, f);
        if (at === null) continue;
        this.claimed.add(f.id); blobs = gather();
        const spot = inPlace(f, frame(at - s0), (q) => !crowded(q, 0) && !taken(q, 0), (x, z) => ground(x, z, -0.4));
        if (spot) mine.push(spot); else { this.claimed.delete(f.id); blobs = gather(); }
      }
      this.replaced.set(stop, [...mine]);
    }
    const F = frame(0), [ax, az] = stop.data.at;
    const off = (ax - F.x) * -F.dz + (az - F.z) * F.dx, along = Math.min(Math.max((ax - F.x) * F.dx + (az - F.z) * F.dz, -4), 4);
    const inset = off > F.curb + 0.7 && off < F.curb + 5 ? off - F.curb : 0.9;
    const inCrossing = (H: Frame, half: number) => crossings.some(([cx, cz]) => {
      const u = (cx - H.x) * H.dx + (cz - H.z) * H.dz, w = (cz - H.z) * H.dx - (cx - H.x) * H.dz;
      return Math.abs(u) < half + 2 && Math.abs(w - H.curb) < 14;
    });
    const free = ([x, z]: XZ, H: { dx: number; dz: number }, pad = 0.45) => {
      const b = rect(x, z, H.dx, H.dz, 0.15, 0.32);
      return !blobs.some((o) => touches(b, o, o.h !== undefined && o.h < 1.3 ? pad * 0.6 : pad)) && !solid?.(b) && !others.some((o) => Math.hypot(o.x - x, o.z - z) < 3) && !taken(b, 0) && ground(x, z, 0.35);
    };

    let G = F, a = along, l = F.curb + inset;
    search: for (const strict of [true, false]) for (const da of SLIDES) {
      const H = frame(along + da);
      if (strict && inCrossing(H, 0)) continue;
      for (const c of [inset, 0.9, 1.6, 2.6]) if (free(H.at(0, H.curb + c), H, strict ? 0.45 : 0.2)) { G = H; a = along + da; l = H.curb + c; break search; }
    }
    const [x, z] = G.at(0, l);
    const lines = linesAt(stop);
    const site: Site = { stop, x, z, dx: G.dx, dz: G.dz, yaw: yawFromDir(G.dx, G.dz), curb: l - G.curb, shelter: 0, sx: x, sz: z, sdx: G.dx, sdz: G.dz, reach: 0, bench: false, more: [], lines };

    const named = /shelter|platform|terminal|plaza/i.test(stop.data.name);
    if (mine.length) { const [first, ...more] = mine; Object.assign(site, first, { more }); }
    const want = (stop.data.shelter ?? (/shelter/i.test(stop.data.name) || this.mapped.some((m) => Math.hypot(m[0] - ax, m[1] - az) < 20) || (this.infer && (named || lines.length >= 3 || all.length < 10))));
    type Spot = { H: Frame; mx: number; mz: number; reach: number };
    const tryAt = (ca: number, gap: number, len: number, tidy: boolean, last = false): Spot | null => {
      const H = frame(ca), dep = len ? SHELTER_DEPTH : 0.8, reach = gap + dep / 2, [mx, mz] = H.at(0, H.curb + reach);
      const foot = bodyFoot({ sx: mx, sz: mz, sdx: H.dx, sdz: H.dz, shelter: len });
      const front = len ? bodyFoot({ sx: mx, sz: mz, sdx: H.dx, sdz: H.dz, shelter: len }, Math.max(0, gap - 0.3)) : foot;
      if (touches(foot, signFoot(site), 1) || taken(foot, 0.4) || crowded(foot, tidy ? 0.5 : 0.2)) return null;
      if (!last && this.around.walkways?.blocks(mx, mz, H.dx, H.dz, (len || 2) / 2, dep / 2)) return null;
      if (tidy && (inCrossing(H, foot.hu) || blobs.some((o) => touches(front, o, 0)))) return null;
      if (len && tidy && blobs.some((o) => (o.h ?? 0) > 4 && o.hu > 0.6 && touches(foot, o, 1))) return null;
      if (H.curb > G.curb + 2) return null;
      const steps = Math.max(2, Math.round(foot.hu * 1.2));
      for (let k = 0; k <= steps; k++) for (const w of [-1, 1]) {
        const [px, pz] = H.at(((k / steps) * 2 - 1) * foot.hu, H.curb + reach + w * foot.hv);
        if (!ground(px, pz, 0.15)) return null;
      }
      if (geo.roadsNear(mx, mz, foot.hu + 3, (r) => r.kind === 'cycleway' || r.kind === 'rail' || r.kind === 'steps' || (tidy && r.kind === 'footway')).some((h) => {
        if (h.road.kind === 'footway' && Math.abs(h.dx * H.dx + h.dz * H.dz) > 0.7) return false;
        return h.dist - (h.road.width || 2) / 2 < foot.hv && touches(foot, disc(h.x, h.z, (h.road.width || 2) / 2));
      })) return null;
      return { H, mx, mz, reach };
    };
    const put = (p: Spot) => Object.assign(site, { sx: p.mx, sz: p.mz, sdx: p.H.dx, sdz: p.H.dz, reach: p.reach });

    if (want && !site.shelter) {
      const sameSide = (o: Stop) => { const c = o.calls[0], q = c.pattern.path.at(c.pattern.calls[c.i].s, pose()); return q.dx * G.dx + q.dz * G.dz > 0.7; };
      const tight = all.some((o) => o !== stop && o.data.shelter && Math.hypot(o.data.at[0] - ax, o.data.at[1] - az) < 35 && sameSide(o));
      const lens = tight ? [3.6] : named && lines.length >= 3 ? [10.8, 7.2, 3.6] : lines.length >= 4 ? [7.2, 3.6] : [3.6];
      place: for (const [tidy, far, gaps] of [[true, [0, 2, 4], [1.8, 1.2, 3]], [false, [0, 2, 4], [1.4, 0.8, 2.4]], [true, [7, 10, 14], [1.4, 0.8, 2.4, 3.6]], [false, [0, 2, 5, 8, 12, 16, 20], [1.2, 0.6, 2, 3]]] as const)
        for (const len of lens) for (const more of far) for (const gap of gaps) for (const side of [-1, 1]) {
          const p = tryAt(a + side * (len / 2 + 2 + more), gap, len, tidy);
          if (p) { put(p).shelter = len; break place; }
        }
      if (!site.shelter && this.around.walkways) behind: for (const more of [0, 3, 6, 10, 14]) for (const gap of [2.8, 3.4, 4, 4.6, 5.2]) for (const side of [-1, 1]) {
        const p = tryAt(a + side * (1.8 + 2 + more), gap, 3.6, false);
        if (p) { put(p).shelter = 3.6; break behind; }
      }
      if (!site.shelter && this.around.walkways && stop.data.shelter) kept: for (const more of [0, 2, 5, 8]) for (const gap of [1.2, 2, 0.6, 3]) for (const side of [-1, 1]) {
        const p = tryAt(a + side * (1.8 + 2 + more), gap, 3.6, false, true);
        if (p) { put(p).shelter = 3.6; break kept; }
      }
    }
    if (!mine.length && site.shelter && Math.hypot(site.sx - x, site.sz - z) > site.shelter / 2 + 6) {
      const H = { dx: site.sdx, dz: site.sdz }, end = (site.shelter / 2) * ((F.x - site.sx) * H.dx + (F.z - site.sz) * H.dz < -1 ? -1 : 1), m = Math.sign(end);
      sign: for (const back of [site.reach - 0.9, Math.max(0, SHELTER_DEPTH / 2 + 0.2)]) for (const o of [end + 2 * m, end + 3 * m, -(end + 2 * m), end + 4.5 * m, -(end + 3.5 * m)]) {
        const p: XZ = [site.sx + site.sdx * o + site.sdz * back, site.sz + site.sdz * o - site.sdx * back];
        if (free(p, H)) { Object.assign(site, { ...H, x: p[0], z: p[1], yaw: yawFromDir(H.dx, H.dz), curb: site.reach - back }); break sign; }
      }
    }
    if (!site.shelter && lines.length >= 2 && !blobs.some((b) => (b.kind === 'bench' || b.kind === 'seat') && Math.hypot(b.x - x, b.z - z) < 10)) {
      const here = rect(x, z, G.dx, G.dz, 4, 2.5);
      if (!blobs.some((b) => touches(here, b, 0) && b.kind !== 'tree')) seat: for (const gap of this.around.walkways ? [1.8, 2.6, 3.4, 4.2, 1.1] : [1.8]) for (const o of [-3.5, 3.5, -5.5]) {
        const p = tryAt(a + o, gap, 0, true);
        if (p) { put(p).bench = true; break seat; }
      }
    }
    return site;
  }
}

export const layoutStops = (net: Network, data: WorldData, geo: Geo, around?: Surroundings) => new StopLayout(net, data, geo, around).sites;
