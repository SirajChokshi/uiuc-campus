import type { Road, XZ } from '../../../../../core/data.ts';
import { centroid, inPolygon, ringArea } from '../../../../../core/geo.ts';
import { dist, Path } from '../../../graph.ts';
import { openRoad } from '../../../packs/garage/lots.ts';
import type { Sites } from '../../../sites.ts';
import type { Brief, Place, Rng, Setting } from '../contract.ts';

export interface Pose { at: XZ; yaw: number }
export interface Hide extends Pose { curb: XZ; street?: string; lot?: string }

export const pathOf = (pts: readonly XZ[], width = 2) => new Path(pts.map((at) => ({ at, width })));
export function local(p: Pose, f: number, r = 0): XZ {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  return [p.at[0] + fx * f - fz * r, p.at[1] + fz * f + fx * r];
}
export function rel(p: Pose, q: XZ): [number, number] {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), dx = q[0] - p.at[0], dz = q[1] - p.at[1];
  return [dx * fx + dz * fz, dz * fx - dx * fz];
}
export const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const bearing = (a: XZ, b: XZ) => COMPASS[(Math.round(Math.atan2(b[0] - a[0], a[1] - b[1]) / (Math.PI / 4)) + 8) % 8];

const QUIET: Partial<Record<Road['kind'], number>> = { residential: 0, service: 0.3, tertiary: 0.8, secondary: 1.6, primary: 2.2 };
const parkable = (r: Road) => openRoad(r) && r.points.length > 1 && r.width >= (r.kind === 'service' ? 5.5 : 6.5) && !/private|customers/.test(r.tags?.access ?? '');

function kerb(sites: Sites, r: Road, way: Path, s: number, dir: number): Hide | null {
  const q = way.sample(s), yaw = Math.atan2(-q.dx * dir, -q.dz * dir), mid = { at: q.at, yaw };
  const at = local(mid, 0, r.kind === 'service' ? Math.max(0, r.width / 2 - 1.8) : Math.max(1.2, r.width / 2 - 1.4));
  const curb = local(mid, 0, r.width / 2 + 1.8);
  if (!sites.inBounds(at, 30) || sites.blocked(at, 1) || sites.blocked(curb, 0.5)) return null;
  return { at, yaw, curb, street: r.name || undefined };
}

interface LotArea { id: string; at: XZ; name?: string; poly: XZ[][] }
const lots = new WeakMap<Sites, LotArea[]>();
function lotsOf(sites: Sites) {
  let l = lots.get(sites);
  if (!l) {
    l = [];
    for (const a of sites.data.areas ?? []) {
      if (a.kind !== 'parking' || !a.polygon?.[0]?.length || Math.abs(ringArea(a.polygon[0])) < 500) continue;
      if (/underground|multi-storey|rooftop/.test(a.tags?.parking ?? '') || /private/.test(a.tags?.access ?? '')) continue;
      l.push({ id: a.id, at: centroid(a.polygon[0]), name: a.name, poly: a.polygon });
    }
    lots.set(sites, l);
  }
  return l;
}

export function walkWay(sites: Sites, a: XZ, b: XZ): Path {
  const r = dist(a, b) > 25 || !sites.clearLine(a, b) ? sites.graph('walk').route(a, b) : null;
  const pts: XZ[] = [a];
  for (const q of [...(r?.points.map((p) => p.at) ?? []), b]) if (dist(pts[pts.length - 1], q) > 1) pts.push(q);
  if (pts.length < 2) pts.push([b[0] + 1, b[1]]);
  return pathOf(pts);
}

export function hideNear(b: Brief, place: Place, lo: number, hi: number): { hide: Hide; way: Path } | null {
  const { sites, rng } = b, from = place.curb, k = b.atlas.scale;
  lo *= k; hi *= k;
  const cands: { h: Hide; cost: number }[] = [];
  const rate = (h: Hide, bias: number) => {
    const d = dist(from, h.at);
    if (d < lo || d > hi || dist(h.at, b.lot.at) < 110 * k) return;
    const seen = sites.clearLine(from, h.at) ? 0.8 : 0, passed = dist(h.at, b.from) < dist(from, b.from) - 40 ? 0.6 : 0;
    const same = h.street && h.street === place.street ? 0.7 : 0;
    cands.push({ h, cost: bias + seen + passed + same + rng() * 1.2 });
  };
  for (const l of lotsOf(sites)) {
    const d = dist(from, l.at);
    if (d < lo - 30 || d > hi + 30) continue;
    for (const hit of sites.geo.roadsNear(l.at[0], l.at[1], 40, (r) => r.kind === 'service' && parkable(r)).slice(0, 3)) {
      const way = pathOf(hit.road.points, hit.road.width);
      if (way.length < 20) continue;
      const q = way.sample(way.length * (0.3 + rng() * 0.4));
      if (!inPolygon(l.poly, q.at[0], q.at[1]) || sites.blocked(q.at, 1)) continue;
      rate({ at: q.at, yaw: Math.atan2(-q.dx, -q.dz), curb: q.at, lot: l.id }, -0.6);
      break;
    }
  }
  const hits = sites.geo.roadsNear(from[0], from[1], hi, parkable).map((h) => ({ h, k: rng() })).sort((x, y) => x.k - y.k).map((x) => x.h);
  for (let i = 0; i < hits.length && cands.length < 40; i++) {
    const r = hits[i].road, way = pathOf(r.points, r.width);
    if (way.length < 40) continue;
    const h = kerb(sites, r, way, 16 + rng() * (way.length - 32), r.oneway || rng() < 0.5 ? 1 : -1);
    if (h) rate(h, QUIET[r.kind] ?? 1);
  }
  cands.sort((x, y) => x.cost - y.cost);
  const reach = sites.graph('legal').reachFrom(place.lane, 1500);
  for (const { h } of cands.slice(0, 8)) {
    if (!(reach(h.at) < 1400)) continue;
    const way = walkWay(sites, from, h.curb);
    if (way.length < dist(from, h.at) * 1.8 + 30) return { hide: h, way };
  }
  return null;
}

export function areaAround(p: XZ, r: number, rng: Rng): XZ {
  const a = rng() * Math.PI * 2, d = r * (0.3 + rng() * 0.3);
  return [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d];
}

export function standNear(sites: Sites, p: XZ): XZ { return sites.open(p, 16, 0.8); }


export interface Row extends Pose { curb: XZ; out: number; width: number }

export const BEHIND = 10, AHEAD = 24;

function rowOn(sites: Sites, r: Road, way: Path, s: number, dir: number, strict: boolean): Row | null {
  const a = dir > 0 ? s - BEHIND : s - AHEAD, z = dir > 0 ? s + AHEAD : s + BEHIND;
  if (strict && (a < 12 || z > way.length - 12)) return null;
  const q = way.sample(s), p0 = way.sample(a), p1 = way.sample(z);
  if (strict && p0.dx * p1.dx + p0.dz * p1.dz < 0.995) return null;
  const yaw = Math.atan2(-q.dx * dir, -q.dz * dir), mid = { at: q.at, yaw };
  const side = Math.max(1.3, r.width / 2 - 1.4), row = { at: local(mid, 0, side), yaw };
  if (strict) {
    if (Math.abs(rel(row, p0.at)[1] + side) > 0.6 || Math.abs(rel(row, p1.at)[1] + side) > 0.6) return null;
    for (let f = -BEHIND; f <= AHEAD; f += 4) for (const x of [1.6, -3.6]) if (sites.blocked(local(row, f, x), 0.6)) return null;
    for (const f of [-BEHIND, 6, AHEAD]) {
      const c = local(row, f, -side);
      if (sites.geo.roadsNear(c[0], c[1], 14, (o) => o !== r && openRoad(o)).some((h) => h.dist < h.road.width / 2 + 6)) return null;
    }
  }
  const curb = local(row, 0, r.width / 2 - side + 1.8);
  if (!sites.inBounds(row.at, 30) || sites.blocked(curb, 0.5)) return null;
  return { ...row, curb, out: 3.4, width: r.width };
}

export function rowNear(sites: Sites, place: Place, strict = true): Row | null {
  const ok = (r: Road) => parkable(r) && r.kind !== 'service' && r.kind !== 'primary' && r.width >= (strict ? 8 : 6.5);
  let hits = sites.geo.roadsNear(place.center[0], place.center[1], strict ? 70 : 200, ok);
  if (!strict && !hits.length) hits = sites.geo.roadsNear(place.center[0], place.center[1], 300, (r) => openRoad(r) && r.points.length > 1);
  for (const h of hits.slice(0, 5)) {
    const r = h.road, way = pathOf(r.points, r.width), s0 = way.project([h.x, h.z]).s;
    const right = (place.at[0] - h.x) * -h.dz + (place.at[1] - h.z) * h.dx >= 0 ? 1 : -1;
    for (const d of [0, 15, -15, 30, -30, 45, -45]) for (const dir of r.oneway ? [1] : [right, -right]) {
      const s = strict ? s0 + d : Math.min(Math.max(s0 + d, 0), way.length);
      const row = rowOn(sites, r, way, s, dir, strict);
      if (row) return row;
    }
  }
  return null;
}

export function fit<V extends { id: string; like: readonly Setting[] }>(b: Brief, all: readonly V[], ok?: (p: Place) => boolean): { v: V; place: Place } | null {
  const ask = { from: b.from, near: 70, far: b.driving ? 340 : b.atlas.big ? 170 : 220, avoid: b.taken };
  const forced = all.find((v) => v.id === b.variant);
  if (forced) {
    const place = b.atlas.find({ ...ask, far: ask.far * 1.2, like: forced.like, strict: true, ok }, b.rng) || (ok && b.atlas.find({ ...ask, like: forced.like, ok }, b.rng)) || b.atlas.find({ ...ask, like: forced.like }, b.rng);
    return place ? { v: forced, place } : null;
  }
  const order = all.map((v) => ({ v, k: b.rng() })).sort((x, y) => x.k - y.k).map((x) => x.v);
  for (const v of order) {
    const place = b.atlas.find({ ...ask, like: v.like, strict: true, ok }, b.rng);
    if (place) return { v, place };
  }
  const place = (ok && b.atlas.find({ ...ask, ok }, b.rng)) || b.atlas.find(ask, b.rng);
  return place ? { v: order.find((v) => v.like.includes(place.setting)) ?? order[0], place } : null;
}
