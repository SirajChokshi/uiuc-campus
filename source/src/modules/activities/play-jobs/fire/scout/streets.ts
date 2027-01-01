import type { Road, XZ } from '../../../../../core/data.ts';
import { boundsOf, SpatialHash, yawFromDir, type RoadHit } from '../../../../../core/geo.ts';
import { dist, type RoadGraph } from '../../../graph.ts';
import { driveFrom } from '../../../njobs/oneway.ts';
import { local, type Stop } from '../../../packs/jobs/roads.ts';
import { isCarRoad, type Sites } from '../../../sites.ts';
import { pointBox, thingsNear, touches } from './ground.ts';

export const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service' && !r.bridge && r.points.length > 1 && r.width >= 6.4 && !/private|^no$/.test(r.tags?.access ?? '');
interface Seg { a: number; b: number; len: number }
interface Net { g: RoadGraph; segs: SpatialHash<Seg>; junctions: SpatialHash<number>; comp: number }
const nets = new WeakMap<Sites, Net>();

function netOf(sites: Sites): Net {
  let n = nets.get(sites);
  if (n) return n;
  const g = sites.graph('car'), first = g.empty ? -1 : g.nearest(sites.spawn);
  n = { g, segs: new SpatialHash(48), junctions: new SpatialHash(48), comp: first < 0 ? -2 : g.nodes[first].comp };
  const net = n;
  g.nodes.forEach((node, i) => {
    if (node.comp !== net.comp) return;
    if (node.edges.length > 2) net.junctions.insert(i, pointBox(node.at[0], node.at[1]));
    for (const e of node.edges) if (e.to > i) net.segs.insert({ a: i, b: e.to, len: e.len }, boundsOf([node.at, g.nodes[e.to].at]));
  });
  nets.set(sites, n);
  return n;
}

export function segAt(sites: Sites, p: XZ, r = 6) {
  const { g, segs } = netOf(sites);
  let best: { seg: Seg; t: number; d: number } | null = null;
  for (const seg of segs.query(p[0], p[1], r)) {
    const A = g.nodes[seg.a].at, B = g.nodes[seg.b].at;
    const t = Math.min(seg.len, Math.max(0, ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / seg.len));
    const d = Math.hypot(A[0] + ((B[0] - A[0]) * t) / seg.len - p[0], A[1] + ((B[1] - A[1]) * t) / seg.len - p[1]);
    if (d <= r && (!best || d < best.d)) best = { seg, t, d };
  }
  return best;
}

export function junctionGap(sites: Sites, p: XZ, r = 40) {
  const { g, junctions } = netOf(sites);
  let d = r;
  for (const i of junctions.query(p[0], p[1], r)) d = Math.min(d, dist(g.nodes[i].at, p));
  return d;
}

export function alongStreet(sites: Sites, h: RoadHit, u: number, filter: (r: Road) => boolean = isStreet): RoadHit | null {
  let road = h.road, seg = h.seg, x = h.x, z = h.z, sign = u < 0 ? -1 : 1, left = Math.abs(u);
  for (let guard = 0; guard < 40; guard++) {
    const end = road.points[sign > 0 ? seg + 1 : seg], d = Math.hypot(end[0] - x, end[1] - z);
    const A = road.points[seg], B = road.points[seg + 1], L = dist(A, B) || 1, dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L;
    if (d >= left) {
      const k = d ? left / d : 0;
      return { road, seg, x: x + (end[0] - x) * k, z: z + (end[1] - z) * k, dist: 0, dx: dx * sign * (u < 0 ? -1 : 1), dz: dz * sign * (u < 0 ? -1 : 1) };
    }
    left -= d; x = end[0]; z = end[1];
    const next = seg + sign;
    if (next >= 0 && next < road.points.length - 1) { seg = next; continue; }
    const hx = dx * sign, hz = dz * sign;
    let go: { road: Road; seg: number; sign: number } | null = null, top = 0.8;
    for (const o of sites.geo.roadsNear(x, z, 1.5, filter)) {
      if (o.road === road) continue;
      const P = o.road.points;
      for (const [i, j, s] of [[0, 1, 1], [P.length - 1, P.length - 2, -1]]) {
        if (dist(P[i], end) > 1.5) continue;
        const l = dist(P[i], P[j]) || 1, dot = ((P[j][0] - P[i][0]) * hx + (P[j][1] - P[i][1]) * hz) / l;
        if (dot > top) { top = dot; go = { road: o.road, seg: s > 0 ? 0 : P.length - 2, sign: s }; }
      }
    }
    if (!go) return null;
    ({ road, seg, sign } = go);
  }
  return null;
}

export interface Drive { from: XZ; limit: number; to(p: XZ): number; via(p: XZ): XZ }
const drives = new WeakMap<Sites, Drive>();

export function driveOf(sites: Sites, from: XZ, limit: number): Drive {
  const had = drives.get(sites);
  if (had && had.limit >= limit && dist(had.from, from) < 1) return had;
  const g = sites.graph('car'), legal = sites.graph('legal'), span = Math.ceil(limit / 250) * 250;
  const start = g.nearest(from), tree = g.tree(start, span), reach = driveFrom(legal, from, span);
  const here = segAt(sites, from, 8);
  const free = (p: XZ) => {
    const s = segAt(sites, p, 8);
    if (!s) { const n = g.nearest(p); return (tree.len.get(n) ?? Infinity) + dist(p, g.nodes[n].at); }
    if (here && here.seg === s.seg) return Math.abs(here.t - s.t);
    return Math.min((tree.len.get(s.seg.a) ?? Infinity) + s.t, (tree.len.get(s.seg.b) ?? Infinity) + s.seg.len - s.t);
  };
  const d: Drive = {
    from, limit: span,
    to(p) {
      const crow = dist(from, p), l = reach(p), f = free(p);
      const len = Number.isFinite(l) ? l : f;
      return Number.isFinite(len) ? Math.min(Math.max(crow * 1.2, len || crow * 1.35), crow * 3 + 100) : Infinity;
    },
    via(p) {
      const s = segAt(sites, p, 8);
      if (!s) return from;
      if (here && here.seg === s.seg) return from;
      const a = (tree.len.get(s.seg.a) ?? Infinity) + s.t, b = (tree.len.get(s.seg.b) ?? Infinity) + s.seg.len - s.t;
      const ids = tree.pathTo(a <= b ? s.seg.a : s.seg.b);
      for (let i = ids.length - 1; i >= 0; i--) if (dist(g.nodes[ids[i]].at, p) > 18) return g.nodes[ids[i]].at;
      return from;
    },
  };
  drives.set(sites, d);
  return d;
}

export function stopOn(sites: Sites, h: RoadHit, via: XZ, toward?: XZ): Stop {
  const c: XZ = [h.x, h.z], flip = !h.road.oneway && (c[0] - via[0]) * h.dx + (c[1] - via[1]) * h.dz < 0;
  const yaw = yawFromDir(flip ? -h.dx : h.dx, flip ? -h.dz : h.dz), width = h.road.width;
  let side = 1;
  if (toward) side = (toward[0] - c[0]) * Math.cos(yaw) - (toward[1] - c[1]) * Math.sin(yaw) >= 0 ? 1 : -1;
  const things = thingsNear(sites, c, width / 2 + 16);
  let curb: XZ | undefined;
  search: for (const s of [side, -side]) for (const [f, r] of [[0, 2], [4, 2], [-4, 2], [0, 3.5], [8, 2.5], [-8, 2.5], [0, 1.3]]) {
    const q = local(c, yaw, f, s * (width / 2 + r));
    if (!touches(things, q, 0.5) && !sites.blocked(q, 0.6) && !sites.onRoadway(q)) { curb = q; break search; }
  }
  return { lane: c, center: c, curb: curb ?? local(c, yaw, 0, side * (width / 2 - 0.6)), yaw, name: h.road.name || sites.streetAt(c) || 'the roadside', oneway: !!h.road.oneway, width, leg: 0 };
}

export function arrive(s: Stop, drive: Drive): Stop {
  const via = drive.via(s.center);
  const back = !s.oneway && (s.center[0] - via[0]) * -Math.sin(s.yaw) + (s.center[1] - via[1]) * -Math.cos(s.yaw) < 0;
  return { ...s, yaw: back ? s.yaw + Math.PI : s.yaw, leg: 0 };
}
