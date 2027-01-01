import type { Area, Bounds, Prop, Road, XZ } from '../../../core/data.ts';
import { boundsOf, isDrivable, SpatialHash, yawFromDir } from '../../../core/geo.ts';
import { within } from '../fire-scout/quick.ts';
import { dist } from '../graph.ts';
import { SOLEMN } from '../landmarks.ts';
import { isCarRoad, type Sites } from '../sites.ts';
import type { Net, Snap } from './net.ts';
import { chunks, finish, Job, type Steps } from './slices.ts';

export interface Pull { at: XZ; curb: XZ; yaw: number; heading: number }
export interface Kerb { snap: Snap; street?: string; pulls: Pull[];   cost: number }

const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service';
const isWalk = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.tunnel && !r.bridge && r.tags?.footway !== 'crossing' && r.tags?.footway !== 'traffic_island' && r.tags?.footway !== 'access_aisle' && r.tags?.indoor !== 'yes';
const isBike = (r: Road) => r.kind === 'cycleway' && !r.tunnel;
const isRail = (r: Road) => r.kind === 'rail' && !r.tunnel && !r.bridge;
const isCrossing = (r: Road) => r.kind === 'footway' && r.tags?.footway === 'crossing';
const isHazard = (r: Road) => isDrivable(r) || isRail(r) || isCrossing(r);
const closed = (r: Road) => /^(no|private)$/.test(r.tags?.access ?? '') || /^(no|private)$/.test(r.tags?.motor_vehicle ?? '') || r.tags?.covered === 'yes';

const CLEAR = 18;
const DEAD_END = 8;

const ROOM: Record<string, number> = { tree: 0.6, lamp: 0.4, parking_meter: 0.3, stop_sign: 0.3, yield_sign: 0.3, bike_rack: 1.4, signal_pole: 0.5, bench: 1.2, recycling: 0.8, statue: 2.5, trash_can: 0.5, picnic_table: 1.5, utility_pole: 0.4, mailbox: 0.6, emergency_phone: 0.5, hydrant: 0.5, planter: 1.2, bike_share: 3, bike_repair: 0.8, dumpster: 1.6, fountain: 3, shelter: 2.5, flagpole: 0.4, bollard: 0.3, little_library: 0.5, drinking_fountain: 0.5, info_board: 0.8, charging_station: 0.6, book_drop: 0.7, give_box: 0.7, vending_machine: 0.8, street_cabinet: 0.8, installation: 1.5, block: 0.8, motorcycle_parking: 2, tower: 2, power_pylon: 3 };
const BARRIER = new Set(['gate', 'lift_gate', 'swing_gate', 'chain', 'bollard', 'block']);
const BEDS = new Set(['garden', 'pitch', 'track', 'parking', 'water', 'construction']);
const SOMBRE = /cemeter|graveyard|burial|yingying|funeral|hospice|crisis/i;

const off = (x: number, z: number, dx: number, dz: number, d: number): XZ => [x + dx * d, z + dz * d];

function gapTo(r: Road, [x, z]: XZ) {
  let low = Infinity;
  const pts = r.points;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], az = pts[i - 1][1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z, d = ex * ex + ez * ez;
    if (d < low) low = d;
  }
  return Math.sqrt(low);
}

export class Curbs {
  private sites: Sites;
  private net: Net;
  private props?: Buckets;
  private marks?: Buckets;
  private beds?: SpatialHash<Area>;
  private sombre: XZ[] = [];
  private roads = new Map<number, Road | null>();
  private spots = new Map<number, Kerb | null>();

  readonly indexing: Job<void>;

  constructor(sites: Sites, net: Net) { this.sites = sites; this.net = net; this.indexing = new Job(this.gather()); }

  private index() { if (!this.indexing.done) this.indexing.get(); }

  private *gather(): Steps {
    const list = (this.sites.data.props ?? []) as Prop[], stops = this.sites.data.transit?.stops ?? [];
    const b = this.sites.data.manifest.bounds;
    const props = (this.props = new Buckets(b, 24, list.length + stops.length)), marks = (this.marks = new Buckets(b, 48, 2048));
    yield;
    yield* chunks(list.length, 800, (i0, i1) => { for (let i = i0; i < i1; i++) {
      const p = list[i];
      if (!p?.at) continue;
      if (p.name && (SOMBRE.test(p.name) || SOLEMN.test(p.name))) this.sombre.push(p.at);
      if (p.points) continue;
      const k = p.kind, r = k === 'tree' ? 0.6 : ROOM[k];
      if (r) props.add(p.at[0], p.at[1], k === 'tree' ? r : Math.min(6, Math.max(r, p.radius ?? 0)));
      if (k === 'tree' || k === 'lamp') continue;
      if (k === 'crossing' || k === 'signal') marks.add(p.at[0], p.at[1], 0);
      else if (k === 'level_crossing' || BARRIER.has(k)) marks.add(p.at[0], p.at[1], 1);
    } });
    for (const s of stops) if (s?.at) props.add(s.at[0], s.at[1], s.shelter ? 2.5 : 1.2);
    for (const p of this.sites.data.places ?? []) if (p?.at && (p.kind === 'memorial' || SOMBRE.test(p.name ?? '') || SOLEMN.test(p.name ?? ''))) this.sombre.push(p.at);
    const beds = (this.beds = new SpatialHash<Area>(64));
    yield;
    const areas = this.sites.data.areas ?? [];
    yield* chunks(areas.length, 200, (i0, i1) => {
      for (let i = i0; i < i1; i++) { const a = areas[i]; if (a?.polygon?.[0]?.length >= 3 && BEDS.has(a.kind)) beds.insert(a, boundsOf(a.polygon[0])); }
    });
  }

  cluttered(p: XZ, m = 0.7) {
    this.index();
    return this.props!.any(p[0], p[1], m + 6, (d2, r) => d2 < (r + m) * (r + m));
  }
  private nearMark(x: number, z: number, r: number) {
    this.index();
    return this.marks!.any(x, z, 15, (d2, gate) => d2 < (gate ? 225 : r * r));
  }
  private ground(p: XZ) { this.index(); return this.beds!.at(p[0], p[1])?.find((a) => within(a.polygon, p[0], p[1]))?.kind; }

  open(p: XZ, m = 0.7) { return !this.sites.onRoadway(p) && !this.cluttered(p, m) && !this.sites.blocked(p, m); }

  roadOf(s: number): Road | null {
    let r = this.roads.get(s);
    if (r !== undefined) return r;
    const N = this.net, mid = N.at(s, N.slen[s] / 2), [dx, dz] = N.dir(s), minor = !!N.sminor[s];
    const hits = this.sites.geo.roadsNear(mid.x, mid.z, 3.5, minor ? isCarRoad : isStreet);
    r = (hits.find((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.8) ?? hits[0])?.road ?? null;
    this.roads.set(s, r);
    return r;
  }

  private span(c: number, lax: boolean): [number, number] | null {
    const N = this.net, L = N.chainLen[c];
    const k = lax ? 0.6 : 1, lo = (N.chainEnds[c * 2] ? CLEAR : DEAD_END) * k, hi = L - (N.chainEnds[c * 2 + 1] ? CLEAR : DEAD_END) * k;
    return hi >= lo ? [lo, hi] : null;
  }

  guessNear(p: XZ, r: number): Snap | null {
    const N = this.net, streets = !this.onlyMinor(), s = N.snap(p, r, streets);
    if (!s || this.span(N.schain[s.seg], false)) return s && this.guess(s);
    for (const h of N.near(p, Math.min(r, s.off + 60), streets)) if (this.span(N.schain[h.seg], false)) return this.guess(h);
    return s;
  }

  guess(s: Snap): Snap {
    const c = this.net.schain[s.seg], span = this.span(c, false);
    if (!span) return s;
    const d = this.net.along(s), e = Math.min(span[1], Math.max(span[0], d));
    return e === d ? s : this.net.onChain(c, e);
  }

  private walkAt(x: number, z: number, nx: number, nz: number, half: number, lax: boolean): { p: XZ; paved: boolean } | null {
    const S = this.sites, geo = S.geo, mid: XZ = [x, z];
    const probe = off(x, z, nx, nz, half + 4);
    const around = geo.roadsNear(probe[0], probe[1], 18);
    const fits = (p: XZ) => {
      if (this.cluttered(p, lax ? 0.5 : 0.7)) return false;
      for (const h of around) {
        const r = h.road, drive = isDrivable(r);
        const pad = drive ? r.width / 2 + 0.8 : isRail(r) ? 4 : lax ? -1 : isCrossing(r) ? 1.5 : isBike(r) ? Math.max(0.8, r.width / 2 + 0.3) : -1;
        if (pad < 0) continue;
        const slack = Math.hypot(p[0] - probe[0], p[1] - probe[1]);
        if (h.dist - slack > pad) continue;
        if (gapTo(r, p) < pad) return false;
      }
      const g = this.ground(p);
      if (g && !(lax && g === 'parking')) return false;
      if (S.blocked(p, lax ? 0.5 : 0.7) || S.fenced(mid, p)) return false;
      const d = dist(mid, p);
      for (let q = half; q < d; q += 1.5) if (S.solidAt(x + nx * q, z + nz * q)) return false;
      return true;
    };
    let walk: XZ | undefined, low = Infinity;
    for (const h of around) {
      if (h.dist > 6 || !isWalk(h.road) || Math.abs(h.dx * nx + h.dz * nz) > 0.5) continue;
      const o = (h.x - x) * nx + (h.z - z) * nz;
      if (o < half + 0.5 || o > half + 9) continue;
      const score = Math.abs(o - half - 3) + (h.road.tags?.footway === 'sidewalk' ? 0 : 2);
      if (score < low) { low = score; walk = off(x, z, nx, nz, Math.max(o, half + 1.2)); }
    }
    if (walk) {
      if (fits(walk)) return { p: walk, paved: true };
      const o = dist(mid, walk);
      for (const d of [-0.8, 0.8]) { const p = off(x, z, nx, nz, Math.max(half + 1.1, o + d)); if (fits(p)) return { p, paved: true }; }
    }
    for (const d of lax ? [2, 1.3, 3, 4.5, 6] : [2, 3, 1.3, 4.2]) { const p = off(x, z, nx, nz, half + d); if (fits(p)) return { p, paved: false }; }
    return null;
  }

  private median(x: number, z: number, nx: number, nz: number, road: Road) {
    const q = off(x, z, nx, nz, road.width / 2 + 10);
    return this.sites.geo.roadsNear(q[0], q[1], 12, (r) => r !== road && isCarRoad(r) && (r.kind !== 'service' || r.width > 5)).some((h) => {
      const o = (h.x - x) * nx + (h.z - z) * nz;
      return o > 2 && o < road.width / 2 + 16 && Math.abs(h.dx * nx + h.dz * nz) < 0.5;
    });
  }

  spot(c: number, d: number, lax = false): Kerb | null {
    const N = this.net, span = this.span(c, lax);
    if (!span) return null;
    d = Math.round(Math.min(span[1], Math.max(span[0], d)) / 3) * 3;
    d = Math.min(span[1], Math.max(span[0], d));
    const id = (c * 16384 + Math.round(d)) * 2 + (lax ? 1 : 0);
    const had = this.spots.get(id);
    if (had !== undefined) return had;
    const k = this.make(c, d, lax);
    this.spots.set(id, k);
    return k;
  }

  private make(c: number, d: number, lax: boolean): Kerb | null {
    const N = this.net, S = this.sites, snap = N.onChain(c, d), road = this.roadOf(snap.seg);
    if (!road || road.bridge || road.tunnel || closed(road) || (road.layer ?? 0) !== 0) return null;
    const { x, z } = snap, mid: XZ = [x, z], [dx, dz] = N.dir(snap.seg), half = Math.max(2.5, (road.width || 8) / 2);
    if (!S.inBounds(mid, lax ? 25 : 40)) return null;
    if (!lax && road.width < 6) return null;
    const a = N.onChain(c, d - 10), b = N.onChain(c, d + 10);
    const l1 = Math.hypot(x - a.x, z - a.z), l2 = Math.hypot(b.x - x, b.z - z);
    if (l1 > 2 && l2 > 2 && ((x - a.x) * (b.x - x) + (z - a.z) * (b.z - z)) / (l1 * l2) < (lax ? 0.8 : 0.94)) return null;
    for (const h of S.geo.roadsNear(x, z, 24, isHazard)) {
      if (h.road === road) continue;
      if (h.road.kind === 'rail') { if (h.dist < 20) return null; continue; }
      if (h.road.kind === 'footway') { if (!lax && h.dist < 6) return null; continue; }
      const cross = Math.abs(h.dx * dx + h.dz * dz) < 0.75;
      if (!cross) {
        if (!lax && h.road.kind !== 'service' && (h.road.kind === 'busway' || h.road.name !== road.name)) for (const e of [h.road.points[0], h.road.points[h.road.points.length - 1]]) {
          const ex = e[0] - x, ez = e[1] - z;
          if (Math.abs(ex * dx + ez * dz) < 16 && Math.abs(ex * -dz + ez * dx) < 4) return null;
        }
        continue;
      }
      const minor = h.road.kind === 'service';
      if (h.dist < (minor ? (lax ? 3 : 7) : (lax ? 10 : 14) + h.road.width / 2)) return null;
    }
    if (this.nearMark(x, z, lax ? 4 : 8)) return null;
    if (!lax && this.sombre.some((g) => Math.abs(g[0] - x) < 45 && Math.abs(g[1] - z) < 45)) return null;
    if (S.solidAt(x, z) || S.solidAt(x + dx * 4, z + dz * 4) || S.solidAt(x - dx * 4, z - dz * 4)) return null;

    const two = !!N.stwo[snap.seg];
    const pulls: Pull[] = [];
    let paved = 0;
    const add = (heading: number, right: boolean) => {
      const fx = dx * heading, fz = dz * heading, side = right ? 1 : -1, nx = -fz * side, nz = fx * side;
      if (!two && this.median(x, z, nx, nz, road)) return;
      const lane = two ? Math.min(half / 2 + (half > 7 ? 1.5 : 0), Math.max(1, half - 1.6)) : Math.max(0, Math.min(half * 0.4, half - 1.6));
      const at = off(x, z, nx, nz, lane);
      if (S.solidAt(at[0], at[1])) return;
      const w = this.walkAt(x, z, nx, nz, half, lax);
      if (!w) return;
      if (w.paved) paved++;
      pulls.push({ at, curb: w.p, yaw: yawFromDir(fx, fz), heading });
    };
    add(1, true);
    if (two) add(-1, true); else add(1, false);
    if (!pulls.length) return null;
    let cost = paved ? 0 : 12;
    if (road.kind === 'primary') cost += 25; else if (road.kind === 'service') cost += 60;
    if (two && road.width < 7) cost += 20;
    if (!road.name) cost += 15;
    if (two && pulls.length < 2) cost += 15;
    if (lax) cost += 40;
    return { snap, street: road.name || undefined, pulls, cost };
  }

  find(p: XZ, r = 110, lax = false): Kerb | null { return finish(this.search(p, r, lax)); }
  *search(p: XZ, r = 110, lax = false): Steps<Kerb | null> {
    const N = this.net, out: { k: Kerb; v: number }[] = [];
    let tried = 0;
    const streets = !this.onlyMinor();
    let hits = N.near(p, Math.min(r, 60), streets);
    if (r > 60 && (!hits.length || hits[0].off > 35 || hits.filter((h) => this.span(N.schain[h.seg], lax)).length < 2)) hits = N.near(p, r, streets);
    yield;
    for (const h of hits) {
      if (tried >= 4 || (out.length && h.off > out[0].v + 10)) break;
      const c = N.schain[h.seg], span = this.span(c, lax);
      if (!span) continue;
      tried++;
      const d0 = Math.min(span[1], Math.max(span[0], N.along(h)));
      for (const o of [0, 9, -9, 18, -18, 30, -30]) {
        const d = d0 + o;
        if (o && (d < span[0] - 1 || d > span[1] + 1)) continue;
        const k = this.spot(c, d, lax);
        yield;
        if (!k) continue;
        out.push({ k, v: Math.hypot(k.snap.x - p[0], k.snap.z - p[1]) + k.cost });
        out.sort((m, n) => m.v - n.v);
        break;
      }
    }
    return out[0]?.k ?? null;
  }

  private minorOnly?: boolean;
  onlyMinor() {
    if (this.minorOnly === undefined) { this.minorOnly = true; for (let s = 0; s < this.net.m; s++) if (!this.net.sminor[s]) { this.minorOnly = false; break; } }
    return this.minorOnly;
  }
}

class Buckets {
  private x0: number; private z0: number; private size: number; private w: number; private h: number;
  private head: Int32Array; private next: Int32Array; private v: Float32Array; private n = 0;
  constructor(b: Bounds, size: number, cap: number) {
    this.x0 = b.minX; this.z0 = b.minZ; this.size = size;
    this.w = Math.max(1, Math.ceil((b.maxX - b.minX) / size) + 1); this.h = Math.max(1, Math.ceil((b.maxZ - b.minZ) / size) + 1);
    this.head = new Int32Array(this.w * this.h).fill(-1); this.next = new Int32Array(cap); this.v = new Float32Array(cap * 3);
  }
  private col(x: number) { return Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / this.size))); }
  private row(z: number) { return Math.min(this.h - 1, Math.max(0, Math.floor((z - this.z0) / this.size))); }
  add(x: number, z: number, r: number) {
    if (this.n === this.next.length) { const a = new Int32Array(this.n * 2), v = new Float32Array(this.n * 6); a.set(this.next); v.set(this.v); this.next = a; this.v = v; }
    const c = this.col(x) * this.h + this.row(z), i = this.n++;
    this.v[i * 3] = x; this.v[i * 3 + 1] = z; this.v[i * 3 + 2] = r;
    this.next[i] = this.head[c]; this.head[c] = i;
  }
  any(x: number, z: number, reach: number, hit: (d2: number, r: number) => boolean) {
    const v = this.v;
    for (let i = this.col(x - reach), i1 = this.col(x + reach); i <= i1; i++) for (let j = this.row(z - reach), j1 = this.row(z + reach); j <= j1; j++)
      for (let k = this.head[i * this.h + j]; k >= 0; k = this.next[k]) { const dx = v[k * 3] - x, dz = v[k * 3 + 1] - z; if (hit(dx * dx + dz * dz, v[k * 3 + 2])) return true; }
    return false;
  }
}
