import type { Road, XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist, Path, type CoursePoint, type RoadGraph } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import { local, type Rng, type Roads } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { flowOf } from '../../../play-fix/chase/oneway.ts';
import { isCarRoad } from '../../../sites.ts';
import type { Routes } from '../contract.ts';

export interface Pose { at: XZ; yaw: number }
export interface Exit { s: number; node: number; ways: number[] }
export interface BlockSite { at: XZ; yaw: number; s: number; width: number; turns: number; where: string; path: Path }

const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';
const dot = (a: { dx: number; dz: number }, b: { dx: number; dz: number }) => a.dx * b.dx + a.dz * b.dz;
const unit = (a: XZ, b: XZ) => { const d = dist(a, b) || 1; return { dx: (b[0] - a[0]) / d, dz: (b[1] - a[1]) / d }; };

export function bends(path: Path, from: number, to: number) {
  let n = 0;
  for (let s = Math.max(12, from); s < Math.min(to, path.length - 12); s += 8) if (dot(path.sample(s - 12), path.sample(s + 12)) < 0.5) { n++; s += 30; }
  return n;
}

export const shortStreet = (n: string) => n.replace(/^(North|South|East|West) /, '').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd').replace(/ Boulevard$/, ' Blvd').replace(/ Parkway$/, ' Pkwy');

export function line(pts: XZ[], width = 9): Path {
  const out: CoursePoint[] = [];
  for (const at of pts) if (!out.length || dist(out[out.length - 1].at, at) > 1) out.push({ at, width });
  if (out.length < 2) out.push({ at: [pts[0][0], pts[0][1] - 2], width });
  return new Path(out);
}

export function slice(path: Path, a: number, b: number): XZ[] {
  const out: XZ[] = [path.sample(a).at];
  path.points.forEach((p, i) => { if (path.s[i] > a + 1 && path.s[i] < b - 1) out.push(p.at); });
  out.push(path.sample(b).at);
  return out;
}

export class Ground {
  readonly roads: Roads; readonly g: RoadGraph; readonly big: boolean;
  private junctions: number[];
  constructor(roads: Roads) {
    this.roads = roads; this.g = roads.sites.graph('car');
    const b = roads.sites.data.manifest.bounds;
    this.big = b.maxX - b.minX > 2000;
    this.junctions = this.g.nodes.flatMap((n, i) => (n.edges.length > 2 ? [i] : []));
  }

  exits(path: Path, a: number, b: number): Exit[] {
    const out: Exit[] = [];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let s = a; ; s = Math.min(b, s + 40)) {
      const [x, z] = path.sample(s).at;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      if (s >= b) break;
    }
    for (const i of this.junctions) {
      const n = this.g.nodes[i], [x, z] = n.at;
      if (x < x0 - 25 || x > x1 + 25 || z < z0 - 25 || z > z1 + 25) continue;
      const q = path.project(n.at, Math.max(0, a - 5), b + 5);
      if (q.d > 8 || q.s < a || q.s > b) continue;
      const ways = n.edges.map((e) => e.to).filter((to) => {
        const far = this.walk(i, to, 30);
        return far.len > 20 && path.project(far.end, Math.max(0, q.s - 60), q.s + 60).d > 12;
      });
      if (ways.length) out.push({ s: q.s, node: i, ways });
    }
    out.sort((m, n) => m.s - n.s);
    return out.filter((e, i) => !i || e.s - out[i - 1].s > 15);
  }

  walk(from: number, to: number, len: number) {
    const pts: XZ[] = [this.g.nodes[from].at];
    let a = from, b = to, gone = 0;
    for (let k = 0; k < 60; k++) {
      const A = this.g.nodes[a].at, B = this.g.nodes[b].at, l = dist(A, B);
      if (gone + l >= len) { const t = (len - gone) / (l || 1); pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); gone = len; break; }
      gone += l; pts.push(B);
      const h = unit(A, B);
      let next = -1, best = 0.6;
      for (const e of this.g.nodes[b].edges) {
        if (e.to === a) continue;
        const d = dot(h, unit(B, this.g.nodes[e.to].at));
        if (d > best) { best = d; next = e.to; }
      }
      if (next < 0) break;
      a = b; b = next;
    }
    return { pts, end: pts[pts.length - 1], len: gone };
  }

  private junctionNear(p: XZ, r: number) {
    for (const i of this.junctions) { const n = this.g.nodes[i].at; if (Math.abs(n[0] - p[0]) < r && Math.abs(n[1] - p[1]) < r && dist(n, p) < r) return true; }
    return false;
  }

  private hushed(p: XZ) {
    const sites = this.roads.sites;
    return sites.landmarks.some((l) => dist(l.center, p) < 60 && SOLEMN.test(l.name))
      || sites.geo.buildingsNear(p[0], p[1], 30).some((b) => b.kind === 'hospital' || /cemeter|funeral/i.test(b.name ?? ''));
  }

  name(p: XZ): string {
    const sites = this.roads.sites, raw = sites.geo.nearestRoad(p[0], p[1], 15, (r) => street(r) && !!r.name)?.road.name ?? sites.streetAt(p);
    const road = raw ? shortStreet(raw) : '';
    let mark = '', low = 170;
    for (const l of sites.landmarks) {
      const d = dist(l.center, p) - Math.min(40, l.size);
      if (d < low && l.name.length <= 26 && !SOLEMN.test(l.name) && !UNSUITABLE.test(l.name) && !/hospital|church|chapel|school|memorial|police|museum|red grange|morrow|observatory|carle|hillel|newman|chabad|catholic|jewish|health|medical|funeral|cemetery/i.test(l.name)) { low = d; mark = l.name; }
    }
    if (/^(Illini Union|Main Quad|Armory|Main Library|Beckman Institute)$/.test(mark)) mark = `the ${mark}`;
    return road && mark ? `${road} by ${mark}` : road || (mark ? `the road by ${mark}` : '');
  }

  blockSite(routes: Routes, path: Path, from: number, o: { seen: (p: XZ) => boolean; me: XZ; most: number; final: boolean; free?: (p: XZ) => boolean }): BlockSite | null {
    const lo = from + (this.big ? 140 : 110), hi = Math.min(from + (this.big ? 360 : 330), path.length - (o.final ? 40 : 20));
    if (hi < lo) return null;
    const sites = this.roads.sites, cands: { s: number; cost: number; turns: number; at: XZ; yaw: number; width: number }[] = [];
    const offered = routes.straightOn(path, lo, hi);
    const tries: number[] = offered === null ? [] : [offered];
    for (let s = lo; s <= hi; s += 15) tries.push(s);
    for (const s of tries) {
      if (s < lo || s > hi) continue;
      const turns = bends(path, from + 10, s);
      if (turns > o.most) { if (s === offered) continue; break; }
      const q = path.sample(s), a = path.sample(s - 30), b = path.sample(Math.min(path.length, s + 15));
      if (dot(a, q) < 0.95 || dot(b, q) < 0.93) continue;
      if (dist(q.at, o.me) < 100) continue;
      const h = sites.geo.nearestRoad(q.at[0], q.at[1], 6, street);
      if (!h || h.road.bridge || h.road.tunnel || h.road.width < 5.5 || h.dist > 4) continue;
      if (this.junctionNear(q.at, 18) || this.junctionNear(path.sample(s - 10).at, 14)) continue;
      const cost = (s - lo) * 0.2 + turns * 14 - Math.min(12, h.road.width) * 2 + (s === offered ? -4 : 0);
      cands.push({ s, cost, turns, at: [h.x, h.z], yaw: yawFromDir(q.dx, q.dz), width: h.road.width });
    }
    cands.sort((m, n) => m.cost - n.cost);
    for (const c of cands.slice(0, 14)) {
      if (o.seen(c.at) || o.seen(local(c.at, c.yaw, -18)) || (o.free && !o.free(c.at))) continue;
      if (this.hushed(c.at)) continue;
      return { at: c.at, yaw: c.yaw, s: c.s, width: c.width, turns: c.turns, where: this.name(c.at), path };
    }
    return null;
  }

  detour(path: Path, from: number, block: XZ, limit: number, rng: Rng, to?: XZ): Path | null {
    const g = this.g, near = new Set<number>();
    g.nodes.forEach((n, i) => { if (Math.abs(n.at[0] - block[0]) < 50 && dist(n.at, block) < 50) near.add(i); });
    for (let s = limit; s > limit - 60; s -= 10) { const n = g.nearest(path.sample(s).at); if (n >= 0 && dist(g.nodes[n].at, path.sample(s).at) < 8) near.add(n); }
    for (const e of this.exits(path, from + 15, limit - 15)) {
      const J = g.nodes[e.node].at, head = slice(path, from, e.s), ban = new Set(near).add(e.node);
      head[head.length - 1] = J;
      for (const w of [...e.ways].sort(() => rng() - 0.5)) {
        if (ban.has(w)) continue;
        let tail: XZ[] | null = null;
        if (to) {
          const ids = g.tree(w, dist(J, to) * 3 + 600, ban, 20).pathTo(g.nearest(to));
          if (ids.length > 1) tail = [...ids.map((i) => g.nodes[i].at), to];
        } else {
          const t = g.tree(w, 650, ban, 25);
          let best = -1, top = -Infinity;
          for (const [n, len] of t.len) {
            if (len < 150) continue;
            const q = g.nodes[n].at, score = len + dist(q, block) + dist(q, J) * 0.5 - (t.cost.get(n)! - len) * 2 + rng() * 150;
            if (score > top) { top = score; best = n; }
          }
          if (best >= 0) tail = t.pathTo(best).map((i) => g.nodes[i].at);
        }
        if (!tail) continue;
        const out = line([...head, ...tail], path.sample(e.s).width);
        if (out.length > 150 && out.project(block).d >= 30) return out;
      }
    }
    return null;
  }

  cruiserStart(path: Path | null, from: number, o: { seen: (p: XZ) => boolean; me: XZ; at: XZ; yaw: number; free?: (p: XZ) => boolean; sides?: boolean }): (Pose & { ahead: number | null }) | null {
    const ok = (p: XZ) => dist(p, o.me) > 90 && dist(p, o.at) > 70 && !o.seen(p) && (!o.free || o.free(p)) && this.roads.sites.inBounds(p, 30);
    const flow = flowOf(this.g, this.roads.sites.geo);
    if (path) {
      if (o.sides !== false) for (const e of this.exits(path, from + 80, Math.min(path.length - 60, from + 170))) {
        for (const w of e.ways) {
          const side = this.walk(e.node, w, 35);
          if (side.len < 28 || !ok(side.end) || !flow.allowsBack(side.pts)) continue;
          const back = side.pts[side.pts.length - 2], h = unit(side.end, back);
          return { at: side.end, yaw: yawFromDir(h.dx, h.dz), ahead: e.s };
        }
      }
      for (let s = from + 90; s < Math.min(path.length - 60, from + 240); s += 20) {
        const q = path.sample(s);
        if (ok(q.at) && !flow.against(q.at, q.dx, q.dz)) return { at: q.at, yaw: yawFromDir(q.dx, q.dz), ahead: s };
      }
    }
    const g = this.g;
    if (g.empty || o.sides === false) return null;
    const tree = flow.inbound(g.nearest(o.at), 420), fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
    let best: (Pose & { ahead: number | null }) | null = null, low = Infinity;
    for (const [i, len] of tree.len) {
      if (len < 110 || len > 400) continue;
      const n = g.nodes[i], to = tree.next.get(i);
      if (to === undefined) continue;
      const h = unit(n.at, g.nodes[to].at), front = (n.at[0] - o.at[0]) * fx + (n.at[1] - o.at[1]) * fz;
      const cost = len + (front > 40 ? 0 : 80);
      if (cost >= low || !ok(n.at)) continue;
      low = cost; best = { at: n.at, yaw: yawFromDir(h.dx, h.dz), ahead: null };
    }
    return best;
  }
}

const grounds = new WeakMap<Roads, Ground>();
export function groundOf(roads: Roads) { let g = grounds.get(roads); if (!g) grounds.set(roads, (g = new Ground(roads))); return g; }

export interface Piece extends Pose { kind: 'barricade' | 'cone' }
export interface Layout { cars: Pose[]; props: Piece[]; posts: Pose[] }

export const LANE = 3.8;

export function layout(c: XZ, yaw: number, width: number): Layout {
  const half = clamp(width / 2, 3, 8), cars: Pose[] = [], props: Piece[] = [];
  const L = 4.9, W = 1.9;
  const two = half * 2 >= 9.5;
  const lane = two ? 0.4 : Math.max(half - LANE / 2 - 0.2, -half + 2.4 + LANE / 2), left = lane - LANE / 2, right = lane + LANE / 2;
  const fill = (a: number, b: number, side: number, fwd: number) => {
    const room = b - a;
    let tilt = 1.15;
    const span = (t: number) => L * Math.sin(t) + W * Math.cos(t);
    while (tilt > 0.4 && span(tilt) > room + 0.8) tilt -= 0.05;
    const mid = side < 0 ? b - span(tilt) / 2 : a + span(tilt) / 2;
    cars.push({ at: local(c, yaw, fwd, mid), yaw: yaw + Math.PI + (side < 0 ? tilt : -tilt) });
    return span(tilt);
  };
  const row = (a: number, b: number, f: number) => {
    const n = Math.max(1, Math.round((b - a) / 2.6));
    for (let i = 0; i < n; i++) props.push({ kind: 'barricade', at: local(c, yaw, f, a + ((i + 0.5) * (b - a)) / n), yaw: yaw + Math.PI });
  };
  const l = fill(-half, left, -1, 0);
  if (left - l + half > 2) row(-half, left - l, 0);
  if (two) {
    const r = fill(right, half, 1, 1.5);
    if (half - right - r > 2) row(right + r, half, 1.5);
  }
  row(left, right, -1);
  for (let i = 0; i < 4; i++) {
    const f = -7 - i * 4, k = i / 3;
    props.push({ kind: 'cone', at: local(c, yaw, f, Math.max(-half + 0.3, left - 0.4 - k * 2.5)), yaw });
    if (two && i < 3) props.push({ kind: 'cone', at: local(c, yaw, f - 2, Math.min(half - 0.3, right + 0.4 + k * 2.5)), yaw });
  }
  const posts = [[4, -1], [7, -1], [5, 1], [9, 1]].flatMap(([f, k]) => [1.6, 2.6, 3.8].map((m) => ({ at: local(c, yaw, f, k * (half + m)), yaw: yaw + Math.PI })));
  return { cars, props, posts };
}
