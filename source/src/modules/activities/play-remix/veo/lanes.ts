import type { Road, XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { dist, Path, RoadGraph } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { placeName, type Hub, type Network } from '../../packs/veo/hubs.ts';
import { ease, passable, toPath } from '../../packs/veo/route.ts';
import { segDist } from '../../packs/veo/rules.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';

const isWalk = (r: Road) => r.kind === 'cycleway' || r.kind === 'footway' || r.kind === 'path';
const crossing = (r: Road) => r.tags?.footway === 'crossing' || r.tags?.footway === 'traffic_island' || !!r.tags?.crossing;

function rideCost(r: Road) {
  const t = r.tags ?? {};
  if (r.tunnel || r.kind === 'steps' || r.kind === 'rail' || t.indoor === 'yes' || /private|no/.test(t.access ?? '') || t.footway === 'access_aisle') return 0;
  if (t.bicycle === 'dismount' || t.bicycle === 'no') return isWalk(r) ? 3 : 0;
  if (r.kind === 'cycleway') return crossing(r) ? 1.6 : 0.85;
  if (isWalk(r)) {
    if (crossing(r)) return 1.8;
    if (t.footway === 'sidewalk') return 1.15;
    return (r.width >= 3 ? 0.95 : r.width >= 2 ? 1.05 : 1.3) + (t.covered ? 1 : 0);
  }
  if (r.kind === 'residential') return r.bikeLane ? 1.5 : 1.9;
  if (r.kind === 'tertiary') return r.bikeLane ? 2.3 : 3;
  if (r.kind === 'secondary' || r.kind === 'primary') return r.bikeLane ? 3 : 4.5;
  if (r.kind === 'service') return 2.4;
  return 0;
}

export const waitingWay = (r: Road) => isWalk(r) && !crossing(r) && !r.bridge && !r.tunnel && !r.tags?.covered && rideCost(r) > 0 && rideCost(r) < 2;

export const rideTime = (path: Path, top = 11.5) => kit.paceProfile(path, top, 7).reduce((t, v) => t + 5 / v, 0);

interface Join { i: number; j: number; at: XZ; d: number; k: number }
interface Tree { cost: Map<number, number>; len: Map<number, number>; pathTo(n: number): number[]; from: Join | null }

function smooth(sites: Sites, pts: XZ[]) {
  const p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 0.5), whole = ease(sites, p, 2.5);
  if (whole.length < p.length || p.length < 12) return whole;
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i += 8) out.push(...ease(sites, p.slice(i, i + 9), 2.5).slice(1));
  return out;
}

class Lanes {
  readonly graph: RoadGraph;
  private sites: Sites;
  private main: number;

  constructor(sites: Sites, inside: (p: XZ) => boolean, centre: XZ = sites.spawn) {
    this.sites = sites;
    const cost = new Map<Road, number>();
    for (const r of sites.data.roads ?? []) {
      if (!r?.points || r.points.length < 2 || !inside(r.points[0])) continue;
      let c = rideCost(r);
      if (!c) continue;
      if (isWalk(r) && (!passable(sites, r.points) || r.points.some((q, i) => i > 0 && sites.fenced(r.points[i - 1], q)))) c *= 4;
      cost.set(r, c);
    }
    this.graph = new RoadGraph([...cost.keys()], (r) => cost.get(r) ?? 0, false);
    this.main = this.graph.empty ? -1 : this.graph.nodes[this.graph.nearest(centre)].comp;
  }

  get usable() { return this.main >= 0; }

  private node(p: XZ) {
    const g = this.graph, n = g.nearest(p);
    if (n < 0 || this.sites.clearLine(p, g.nodes[n].at)) return n;
    let best = n, d = Infinity;
    g.nodes.forEach((q, i) => {
      if (q.comp !== this.main || Math.abs(q.at[0] - p[0]) > 60 || Math.abs(q.at[1] - p[1]) > 60) return;
      const e = dist(p, q.at);
      if (e < d && this.sites.clearLine(p, q.at)) { d = e; best = i; }
    });
    return best;
  }

  private last?: { p: XZ; limit: number; t: Tree | null };
  private from(p: XZ, limit: number) {
    const l = this.last;
    if (l && l.limit >= limit && dist(l.p, p) < 0.01) return l.t;
    const wide = Math.max(limit, 1200), t = this.tree(p, wide);
    this.last = { p: [p[0], p[1]], limit: wide, t };
    return t;
  }

  private tree(p: XZ, limit: number): Tree | null {
    if (!this.usable) return null;
    const g = this.graph, from = this.join(p);
    if (!from) return { ...g.tree(this.node(p), limit), from };
    const cost = new Map<number, number>(), len = new Map<number, number>(), prev = new Map<number, number>();
    const heap: [number, number][] = [];
    const push = (c: number, n: number) => {
      let i = heap.length;
      heap.push([c, n]);
      while (i > 0) { const u = (i - 1) >> 1; if (heap[u][0] <= c) break; heap[i] = heap[u]; i = u; }
      heap[i] = [c, n];
    };
    const pop = () => {
      const top = heap[0], e = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= e[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = e;
      }
      return top;
    };
    for (const n of [from.i, from.j]) { const l = dist(from.at, g.nodes[n].at); len.set(n, l); cost.set(n, l * from.k); push(l * from.k, n); }
    while (heap.length) {
      const [c, i] = pop();
      if (c > cost.get(i)!) continue;
      const l = len.get(i)!;
      for (const e of g.nodes[i].edges) {
        const nc = c + e.cost;
        if (l + e.len > limit || nc >= (cost.get(e.to) ?? Infinity)) continue;
        cost.set(e.to, nc); len.set(e.to, l + e.len); prev.set(e.to, i); push(nc, e.to);
      }
    }
    const pathTo = (n: number) => {
      if (!cost.has(n)) return [];
      const out = [n];
      for (let k = prev.get(n); k !== undefined; k = prev.get(k)) out.push(k);
      return out.reverse();
    };
    return { cost, len, pathTo, from };
  }

  private join(p: XZ) {
    const g = this.graph;
    let best: Join | null = null;
    for (let i = 0; i < g.nodes.length; i++) {
      const n = g.nodes[i];
      if (n.comp !== this.main) continue;
      const ox = n.at[0] - p[0], oz = n.at[1] - p[1];
      if (Math.abs(ox) > 250 || Math.abs(oz) > 250) continue;
      for (const e of n.edges) {
        if (e.to < i) continue;
        const q = g.nodes[e.to].at, dx = q[0] - n.at[0], dz = q[1] - n.at[1];
        const t = Math.max(0, Math.min(1, -(ox * dx + oz * dz) / (e.len * e.len || 1)));
        const at: XZ = [n.at[0] + dx * t, n.at[1] + dz * t], d = dist(p, at);
        if (d < (best?.d ?? 80) && (d < 3 || this.sites.clearLine(p, at))) best = { i, j: e.to, at, d, k: e.cost / (e.len || 1) };
      }
    }
    return best;
  }

  route(a: XZ, b: XZ): Path {
    const g = this.graph, t = this.from(a, dist(a, b) * 2.5 + 150), end = t ? this.join(b) : null, start = t?.from;
    let n = t ? this.node(b) : -1;
    if (t && end) {
      const c = (k: number) => (t.cost.get(k) ?? Infinity) + dist(g.nodes[k].at, end.at) * end.k;
      if (Math.min(c(end.i), c(end.j)) < Infinity) n = c(end.i) <= c(end.j) ? end.i : end.j;
    }
    let mid: XZ[] = t ? t.pathTo(n).map((i) => g.nodes[i].at) : [];
    if (mid.length) {
      const onEnd = !!end && (end.i === n || end.j === n);
      if (start && end && start.i === end.i && start.j === end.j) mid = [start.at, end.at];
      else {
        if (start) mid.unshift(start.at);
        if (onEnd) mid.push(end.at);
      }
    }
    while (mid.length > 1 && segDist(a, mid[0], mid[1]) < 4) mid.shift();
    while (mid.length > 1 && segDist(b, mid[mid.length - 2], mid[mid.length - 1]) < 4) mid.pop();
    const pts = smooth(this.sites, [a, ...mid, b]);
    return toPath(pts.length > 1 ? pts : [a, [b[0] + 0.5, b[1]]]);
  }
}

const RACK = /^(bike_rack|bicycle_parking|bike_parking|bicycle_rack|scooter_rack)$/;
const dull = (n: string) => !n || n.length > 36 || UNSUITABLE.test(n) || SOLEMN.test(n) || /church|chapel|funeral|hospital|police|jail|school\b|cemetery|memorial|newman|health|clinic|(drive|street|avenue|road)$|^\d|&/i.test(n);

export class Rounds {
  private net: Network;
  private home: Hub;
  private made?: { lanes: Lanes; stops: Hub[] };

  constructor(net: Network, home: Hub) { this.net = net; this.home = home; }

  private build() {
    if (this.made) return this.made;
    const { net, home } = this, sites = net.sites, geo = sites.geo;
    const lanes = new Lanes(sites, (p) => dist(p, home.at) < 950 && net.zone.depth(p) > -150, home.at);
    const stops = net.hubs.filter((h) => h.fit && dist(h.at, home.at) < 700);
    const racks = (sites.data.props ?? []).filter((p) => p?.at && RACK.test(p.kind) && dist(p.at, home.at) < 560);
    for (const rack of racks) {
      if (net.zone.depth(rack.at) < 80 || stops.some((s) => dist(s.at, rack.at) < 120)) continue;
      const w = geo.nearestRoad(rack.at[0], rack.at[1], 15, waitingWay);
      if (!w) continue;
      const at: XZ = [w.x, w.z];
      if (sites.solidAt(at[0], at[1]) || sites.inVista(at) || geo.roadsNear(at[0], at[1], 20, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2 + 4)) continue;
      const name = placeName(sites, at);
      if (!dull(name) && !stops.some((s) => s.name === name)) stops.push({ id: `rack:${name}`, at, name, fit: true, mapped: false });
    }
    return (this.made = { lanes, stops });
  }
  get stops() { return this.build().stops; }

  way(a: XZ, b: XZ): Path | null {
    const { lanes } = this.build(), d = dist(a, b);
    if (!lanes.usable || d < 30) return null;
    const r = lanes.route(a, b), pts = r.points.map((q) => q.at);
    return pts.length > 2 && r.length < d * 1.8 + 60 && passable(this.net.sites, pts) ? r : null;
  }
}
