import type { Building, Road, WorldData, XZ } from '../../../core/data.ts';
import { isDrivable, wrapAngle, yawForward, yawFromDir, type Geo } from '../../../core/geo.ts';
import { fuelStations } from '../../world/fuel/host.ts';
import { KNOWN } from '../../world/fuel/known.ts';
import { SIZE } from '../../world/fuel/look.ts';
import { LANE, place, yawOf, type Island, type Station } from '../../world/fuel/plan.ts';
import { accessibleStall } from '../../world/storefronts/fuel-islands.ts';
import { shellOf } from '../../world/storefronts/fuel-store.ts';
import { OVERHANG, STOP, wheelStops, type WheelStop } from '../../world/storefronts/wheel-stops.ts';
import { bbox, dist, inPoly, inRing, segDist, segX } from '../../world/util.ts';
import type { VehicleKind } from '../api.ts';
import type { Pose, Spot } from '../parking.ts';
import { intrusion } from '../spacing.ts';
import { occupancy, pickKind, type Use } from '../uses.ts';

export interface Footprint { x: number; z: number; fx: number; fz: number; hw: number; hl: number }
export interface Host {
  geo: Geo;
  rng: (name: string) => () => number;
  sizeOf: (k: VehicleKind) => { w: number; l: number };
  open: (f: Footprint) => boolean;
}
export interface Stall { head: XZ; fx: number; fz: number; length: number; width: number; stop?: WheelStop; reserved?: boolean }
export interface Through { a: XZ; b: XZ; sides: { island: Island; side: number }[] }

export const CUSTOMERS: Use = { fill: 0.35, vary: 0.15, mix: [['sedan', 40], ['suv', 32], ['hatchback', 18], ['pickup', 6], ['sports', 4]], pool: 'private' };
export const CLEAR = { island: 0.7, fixture: 0.8, wall: 0.8, car: 0.4 };
const PUMP_GAP = 0.85;
export const DOORWAY = 2.6;
const CANOPY = /canopy|^roof$/i;
const QUIET = /^(parking_aisle|driveway)$/;

const foot = (x: number, z: number, fx: number, fz: number, hw: number, hl: number): Footprint => ({ x, z, fx, fz, hw, hl });
const footOf = (f: { at: XZ; yaw: number }, hw: number, hl: number) => foot(f.at[0], f.at[1], Math.sin(f.yaw), Math.cos(f.yaw), hw, hl);
const pt = (f: Footprint, u: number, v: number): XZ => [f.x + f.fx * u - f.fz * v, f.z + f.fz * u + f.fx * v];
const corners = (f: Footprint): XZ[] => [pt(f, f.hl, f.hw), pt(f, f.hl, -f.hw), pt(f, -f.hl, -f.hw), pt(f, -f.hl, f.hw)];
const apart = (a: Footprint, b: Footprint) => -intrusion(a, b);

function toPoint(f: Footprint, x: number, z: number) {
  const rx = x - f.x, rz = z - f.z;
  return Math.hypot(Math.max(0, Math.abs(rx * f.fx + rz * f.fz) - f.hl), Math.max(0, Math.abs(rz * f.fx - rx * f.fz) - f.hw));
}
export function toSegment(f: Footprint, a: XZ, b: XZ) {
  let d = Math.min(toPoint(f, ...a), toPoint(f, ...b));
  if (d === 0) return 0;
  const c = corners(f);
  for (let i = 0; i < 4; i++) {
    if (segX(a, b, c[i], c[(i + 1) % 4])) return 0;
    d = Math.min(d, segDist(...c[i], a, b));
  }
  return d;
}
export function toPolygon(f: Footprint, poly: XZ[][]) {
  if (inPoly(poly, f.x, f.z)) return 0;
  let d = Infinity;
  for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((d = Math.min(d, toSegment(f, r[j], r[i]))) === 0) return 0;
  return d;
}

export function stallsOf(s: Station): Stall[] {
  const stops = wheelStops(s), marked = accessibleStall(s);
  return s.stalls.flatMap((row) => {
    const { from, to, count, depth, skew = 0 } = row;
    const len = dist(from, to), length = Math.hypot(depth, skew);
    if (!(len > 0) || !(count > 0) || !depth) return [];
    const tx = (to[0] - from[0]) / len, tz = (to[1] - from[1]) / len, pitch = len / count;
    const fx = (tx * skew - tz * depth) / length, fz = (tz * skew + tx * depth) / length, width = (pitch * Math.abs(depth)) / length;
    return Array.from({ length: count }, (_, i): Stall => ({ head: [from[0] + tx * pitch * (i + 0.5), from[1] + tz * pitch * (i + 0.5)], fx, fz, length, width, ...(marked?.row === row && marked.k === i ? { reserved: true } : {}) }));
  }).map((q, i) => (stops[i] ? { ...q, stop: stops[i] } : q));
}

export function setbacks(q: Stall): number[] {
  if (!q.stop) return [0.2, 0.5, 0.8, 1.1];
  const at = q.stop.inset + STOP.depth / 2 - OVERHANG;
  return [at, at + 0.15];
}

export function throughsOf(s: Station): Through[] {
  const out: Through[] = [];
  for (const island of s.islands) for (const side of [-1, 1]) {
    const off = side * (island.hw + LANE / 2), a = place(island, off, -island.hl - 3), b = place(island, off, island.hl + 3);
    const l = dist(a, b), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    const along = (p: XZ) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz, across = (p: XZ) => Math.abs((p[1] - a[1]) * ux - (p[0] - a[0]) * uz);
    const join = out.find((t) => across(t.a) < 1.5 && across(t.b) < 1.5 && Math.max(along(t.a), along(t.b)) > -4 && Math.min(along(t.a), along(t.b)) < l + 4);
    if (!join) { out.push({ a, b, sides: [{ island, side }] }); continue; }
    const u = [0, l, along(join.a), along(join.b)], lo = Math.min(...u), hi = Math.max(...u);
    join.a = [a[0] + ux * lo, a[1] + uz * lo]; join.b = [a[0] + ux * hi, a[1] + uz * hi];
    join.sides.push({ island, side });
  }
  return out;
}

export const blocked = (list: Through[], f: Footprint) => list.filter((t) => toSegment(f, t.a, t.b) < 1.2);

function yardOf(s: Station): Footprint[] {
  const y = shellOf(s)?.yard;
  if (!y) return [];
  const out = [...(y.bins ?? []), ...(y.sheds ?? [])].map((r) => footOf({ at: r.at, yaw: yawOf(r.facing) }, (r.w ?? 4) / 2, (r.d ?? 3) / 2));
  for (const w of shellOf(s)!.leanTos ?? []) out.push(foot(w.a[0] + (w.tx * w.len + w.nx * w.depth) / 2, w.a[1] + (w.tz * w.len + w.nz * w.depth) / 2, w.nx, w.nz, w.len / 2, w.depth / 2));
  for (const r of y.runs ?? []) for (let i = 1; i < r.line.length; i++) {
    const [a, b] = [r.line[i - 1], r.line[i]], l = dist(a, b);
    if (l > 0) out.push(foot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, 0.15, l / 2));
  }
  return out;
}

export function obstaclesOf(s: Station): { f: Footprint; gap: number }[] {
  const fixtures = [...s.fixtures, ...(KNOWN[s.id]?.extras ?? []).map((e) => ({ kind: e.kind, at: e.at, yaw: yawOf(e.facing) }))];
  return [
    ...s.islands.map((i) => ({ f: footOf(i, i.hw, i.hl), gap: CLEAR.island })),
    ...fixtures.map((q) => ({ f: footOf(q, SIZE[q.kind].w / 2, SIZE[q.kind].d / 2), gap: CLEAR.fixture })),
    { f: footOf(s.price, s.price.width / 2, 0.3), gap: CLEAR.fixture },
    ...yardOf(s).map((f) => ({ f, gap: 0.3 })),
  ];
}

const shuffled = <T>(list: T[], r: () => number) => list.map((v) => ({ v, k: r() })).sort((p, q) => p.k - q.k).map((p) => p.v);
const isStreet = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.bridge && !r.tunnel;

function heading(list: Through[], geo: Geo, fallback: number) {
  const reach = (p: XZ, q: XZ) => {
    const l = dist(p, q);
    return geo.nearestRoad(p[0] + ((p[0] - q[0]) / l) * 10, p[1] + ((p[1] - q[1]) / l) * 10, 60, isStreet)?.dist ?? 60;
  };
  const o = list[0], ux = o.b[0] - o.a[0], uz = o.b[1] - o.a[1], same = (t: Through) => (t.b[0] - t.a[0]) * ux + (t.b[1] - t.a[1]) * uz > 0;
  const lean = list.reduce((n, t) => n + (same(t) ? 1 : -1) * (reach(t.a, t.b) - reach(t.b, t.a)), 0) / list.length;
  const dir = Math.abs(lean) < 4 ? fallback : lean < 0 ? 1 : -1;
  return (t: Through): XZ => {
    const [from, to] = (same(t) ? dir : -dir) > 0 ? [t.a, t.b] : [t.b, t.a], l = dist(from, to);
    return [(to[0] - from[0]) / l, (to[1] - from[1]) / l];
  };
}

export function forecourtSpots(s: Station, host: Host): Spot[] {
  const { geo, rng } = host, r = rng(`fuel:${s.id}`), box = bbox(s.apron);
  const cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2, R = Math.hypot(box.maxX - cx, box.maxZ - cz) + 10;
  const walls: Building[] = geo.buildingsNear(cx, cz, R).filter((b) => b.id !== s.canopy && !CANOPY.test(b.kind ?? '') && b.polygon?.[0]?.length > 2);
  const ways: { a: XZ; b: XZ; gap: number }[] = [];
  for (const road of new Set(geo.roadsNear(cx, cz, R).map((h) => h.road))) {
    if (road.bridge || road.tunnel || (road.kind === 'service' && QUIET.test(road.tags?.service ?? ''))) continue;
    const gap = road.kind === 'rail' ? 10 : Math.max((road.width || 4) / 2, 0.8) + (isDrivable(road) ? 1 : 0.2);
    for (let i = 1; i < road.points.length; i++) ways.push({ a: road.points[i - 1], b: road.points[i], gap });
  }
  const fixed = obstaclesOf(s), throughs = throughsOf(s), most = Math.floor(throughs.length / 2);
  const taken: Footprint[] = [], shut = new Set<Through>(), out: Spot[] = [];

  const fits = (f: Footprint, wall: number) => {
    const c = corners(f);
    if (!c.every((p, i) => inRing(s.apron, ...p) && s.apron.every((q, j) => !segX(p, c[(i + 1) % 4], q, s.apron[(j + 1) % s.apron.length])))) return false;
    if (fixed.some((o) => apart(f, o.f) < o.gap) || taken.some((o) => apart(f, o) < CLEAR.car)) return false;
    const hit = blocked(throughs, f);
    if (hit.some((t) => shut.has(t)) || shut.size + hit.length > most) return false;
    if (walls.some((b) => toPolygon(f, b.polygon) < wall)) return false;
    if (ways.some((w) => segDist(f.x, f.z, w.a, w.b) < w.gap + f.hl + f.hw && toSegment(f, w.a, w.b) < w.gap)) return false;
    return host.open(f);
  };
  const park = (id: string, places: (hw: number, hl: number) => Footprint[], wall: number) => {
    const first = pickKind(r(), CUSTOMERS);
    for (const kind of new Set<VehicleKind>([first, 'sedan', 'hatchback'])) {
      const { w, l } = host.sizeOf(kind);
      for (const f of places(w / 2, l / 2)) {
        if (!fits(f, wall)) continue;
        out.push({ id: `fuel:${s.id}:${id}`, x: f.x, z: f.z, yaw: wrapAngle(yawFromDir(f.fx, f.fz)), kind, pool: id[0] === 'p' ? 'fuel' : CUSTOMERS.pool });
        taken.push(f);
        for (const t of blocked(throughs, f)) shut.add(t);
        return true;
      }
    }
    return false;
  };

  const spread = <T>(list: T[], want: number, crowds: (c: T) => boolean, put: (c: T) => boolean) => {
    let n = 0;
    for (const loose of [false, true]) for (const c of shuffled(list, r)) if (n < want && (loose || !crowds(c)) && put(c)) n++;
  };

  const lean = r() < 0.5 ? 1 : -1, used = new Set<Island>(), way = throughs.length ? heading(throughs, geo, lean) : undefined;
  const places = throughs.flatMap((t) => t.sides.map((q) => ({ t, ...q })));
  spread(places, Math.min(most, throughs.length >= 4 ? 2 : 1), ({ t, island }) => used.has(island) || taken.some((o) => toSegment(o, t.a, t.b) < 6), ({ t, island: i, side }) => {
    if (!way || shut.has(t)) return false;
    const [fx, fz] = way(t), ahead = fx * Math.sin(i.yaw) + fz * Math.cos(i.yaw) > 0 ? 1 : -1;
    const done = shuffled(i.pumps, r).some((p) => park(`p${s.islands.indexOf(i)}.${side}`, (hw, hl) => [0.7, 0, -0.7].map((lead) => {
      const [x, z] = place(i, side * (i.hw + PUMP_GAP + hw), p + lead * ahead);
      return foot(x, z, fx, fz, hw, hl);
    }), 1.5));
    if (done) used.add(i);
    return done;
  });

  const stalls = stallsOf(s), filled: Stall[] = [];
  const doors = (walls.find((b) => b.id === s.store)?.entrances ?? []).map((e) => e.at);
  const fill = stalls.length ? Math.max(1, Math.round(stalls.length * occupancy(CUSTOMERS, r()))) : 0;
  spread(stalls, fill, (q) => filled.some((o) => dist(o.head, q.head) < 4.5), (q) => {
    if (q.reserved || filled.includes(q)) return false;
    if (doors.some((d) => dist(d, q.head) < DOORWAY)) return false;
    const done = park(`s${stalls.indexOf(q)}`, (hw, hl) => (hw * 2 > q.width - 0.3 || hl * 2 + (q.stop ? setbacks(q)[0] - 0.4 : 0) > q.length + 0.4 ? [] : setbacks(q).map((back) => {
      const d = back + hl;
      return foot(q.head[0] + q.fx * d, q.head[1] + q.fz * d, -q.fx, -q.fz, hw, hl);
    })), CLEAR.wall);
    if (done) filled.push(q);
    return done;
  });
  return out;
}

export function footprintOf(p: Pose, { w, l }: { w: number; l: number }): Footprint {
  const [fx, fz] = yawForward(p.yaw);
  return foot(p.x, p.z, fx, fz, w / 2, l / 2);
}

export class Forecourts {
  private host: Host;
  private sites: { s: Station; x: number; z: number; r: number; spots?: Spot[] }[];
  constructor(data: WorldData, host: Host) {
    this.host = host;
    this.sites = (fuelStations(data) ?? []).map((s) => {
      const b = bbox(s.apron), x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
      return { s, x, z, r: Math.hypot(b.maxX - x, b.maxZ - z) };
    });
  }
  join(out: Spot[], x: number, z: number, r: number): Spot[] {
    for (const q of this.sites) {
      if (Math.hypot(q.x - x, q.z - z) > r + q.r) continue;
      out = out.filter((o) => !inRing(q.s.apron, o.x, o.z));
      for (const o of (q.spots ??= forecourtSpots(q.s, this.host))) if (Math.hypot(o.x - x, o.z - z) <= r) out.push(o);
    }
    return out;
  }
}
