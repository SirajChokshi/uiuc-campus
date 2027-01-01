
import type { XZ } from '../../../../core/data.ts';
import { dist, edgePoint, isStreet, Path, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';
import { Reach } from './ground.ts';

export type Map2 = Pick<Obstacles, 'sees' | 'free' | 'clear' | 'crosses' | 'findPath' | 'inBounds' | 'inBuilding'>;

export const BLIND = 30;
export const LONGEST = 200;

export interface Approach {
  at: Snap;
  walk: Path;
  view: boolean;
  cost: number;
}

export class Ways {
  readonly at: XZ;
  private map: Map2;
  private reach: Reach | null = null;
  private pass: (ax: number, az: number, bx: number, bz: number) => boolean;
  constructor(map: Map2, x: number, z: number, pass: (ax: number, az: number, bx: number, bz: number) => boolean = () => true) { this.map = map; this.at = [x, z]; this.pass = pass; }
  private straight(x: number, z: number) { return this.map.clear(x, z, this.at[0], this.at[1], 0.7); }
  get ground() { return (this.reach ??= new Reach(this.map, this.at[0], this.at[1], LONGEST)); }
  far(x: number, z: number) {
    const [tx, tz] = this.at;
    return this.straight(x, z) ? dist(x, z, tx, tz) : this.ground.from(x, z);
  }
  from(x: number, z: number): Path | null {
    const [tx, tz] = this.at;
    if (dist(x, z, tx, tz) < 1) return null;
    return this.sound(this.straight(x, z) ? new Path([[x, z], [tx, tz]]) : this.ground.way(x, z));
  }
  sound(walk: Path | null) {
    if (walk) for (let i = 1; i < walk.pts.length; i++) if (!this.pass(walk.pts[i - 1][0], walk.pts[i - 1][1], walk.pts[i][0], walk.pts[i][1])) return null;
    return walk;
  }
}

export function kerbs(roads: RoadGraph, x: number, z: number, r: number, gap = 14): Snap[] {
  const all: Snap[] = [];
  for (const e of roads.edges) {
    const p = e.pts[0];
    if (Math.abs(p[0] - x) > r + e.len || Math.abs(p[1] - z) > r + e.len) continue;
    if (e.road.tunnel || e.road.bridge || roads.comp(e) !== roads.main) continue;
    const n = Math.max(1, Math.round(e.len / gap));
    for (let i = 0; i <= n * 2; i++) {
      const s = (e.len * i) / (n * 2), q = edgePoint(e, s), d = dist(q.x, q.z, x, z);
      if (d <= r) all.push({ edge: e, s, dist: d, ...q });
    }
  }
  const near = roads.snap(x, z, r, (e) => roads.comp(e) === roads.main && !e.road.tunnel && !e.road.bridge);
  if (near) all.push(near);
  all.sort((a, b) => a.dist - b.dist);
  const out: Snap[] = [];
  for (const s of all) if (!out.some((o) => dist(o.x, o.z, s.x, s.z) < gap)) out.push(s);
  return out;
}

export const costOf = (walk: number, view: boolean, e: Edge) => walk + (view ? 0 : BLIND) + (isStreet(e.road) ? 0 : 6);

export function approaches(roads: RoadGraph, ways: Ways, sees: (ax: number, az: number) => boolean, most = 4): Approach[] {
  const [x, z] = ways.at;
  const near = roads.snap(x, z, 400, (e) => roads.comp(e) === roads.main);
  if (!near) return [];
  const list = kerbs(roads, x, z, Math.min(LONGEST, near.dist + 90));
  const scored: { s: Snap; view: boolean; cost: number }[] = [];
  let best = Infinity, dud = 0;
  for (const s of list) {
    if (s.dist > best + 30) break;
    const far = ways.far(s.x, s.z);
    if (far > LONGEST || far > best) continue;
    const view = sees(s.x, s.z), cost = costOf(far, view, s.edge);
    if (cost < best && !ways.from(s.x, s.z)) { if (++dud > 6 && !scored.length) break; continue; }
    scored.push({ s, view, cost });
    best = Math.min(best, cost);
  }
  scored.sort((a, b) => a.cost - b.cost);
  const kept: Approach[] = [];
  for (const { s, view, cost } of scored) {
    if (kept.length >= most) break;
    if (kept.some((k) => dist(k.at.x, k.at.z, s.x, s.z) < 25)) continue;
    const walk = ways.from(s.x, s.z);
    if (walk) kept.push({ at: s, walk, view, cost });
  }
  return kept;
}

export interface Start { at: Snap; to: Approach; route: XZ[]; len: number }

export function startFor(roads: RoadGraph, list: Approach[], x: number, z: number, ok: (x: number, z: number) => boolean, avoid: XZ[] = [], least = 60): Start | null {
  let best: Start | null = null, top = Infinity, tried = 0;
  for (const to of list.slice(0, 3)) {
    for (const len of [70, 95, 125, 160]) {
      for (const fwd of [true, false]) {
        const q = roads.ahead(to.at, fwd, len, true);
        if (!q || q.edge.road.tunnel || q.edge.road.bridge || dist(q.x, q.z, x, z) < least || !ok(q.x, q.z)) continue;
        if (avoid.some((a) => dist(a[0], a[1], q.x, q.z) < 40)) continue;
        const route = roads.route(q, to.at);
        if (route.length < 2) continue;
        const way = new Path(route);
        if (way.len < 40 || avoid.some((a) => way.project(a[0], a[1], 0, way.len).d < 10)) continue;
        const cost = way.len / 3 + to.cost;
        if (cost < top) { top = cost; best = { at: q, to, route, len: way.len }; }
        tried++;
      }
      if (best && best.to === to && best.len < 140) break;
    }
    if (tried >= 4 && best) break;
  }
  return best;
}

export function drivable(map: Map2, walk: Path, most: number, open: (ax: number, az: number, bx: number, bz: number) => boolean = () => true) {
  let done = 0;
  for (let i = 1; i < walk.pts.length && done < most; i++) {
    const [ax, az] = walk.pts[i - 1], [bx, bz] = walk.pts[i], l = dist(ax, az, bx, bz);
    if (l < 0.5) continue;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    for (let s = 0; s < l && done + s < most; ) {
      const n = Math.min(l, s + 8, most - done), px = ax + ux * s, pz = az + uz * s, qx = ax + ux * n, qz = az + uz * n;
      if (!map.clear(px, pz, qx, qz, 1.5, true) || !open(px, pz, qx, qz)) return done + s;
      s = n;
    }
    done += l;
  }
  return Math.min(done, most);
}

export function crossing(map: Map2, ax: number, az: number, x: number, z: number, most: number, short: number, open?: (ax: number, az: number, bx: number, bz: number) => boolean): Path | null {
  const pts = map.findPath(ax, az, x, z, 1.8, 3, 2500);
  if (pts.length < 2) return null;
  const way = new Path(pts), e = way.end, left = dist(e[0], e[1], x, z);
  const len = drivable(map, way, Math.min(most, way.len - Math.max(0, short - left)), open);
  return len < 10 ? null : new Path(head(way, len));
}

export function head(p: Path, len: number): XZ[] {
  const out: XZ[] = [p.pts[0]];
  for (let i = 1; i < p.pts.length && p.cum[i] < len; i++) out.push(p.pts[i]);
  const e = p.at(len);
  out.push([e.x, e.z]);
  return out;
}

export function footStart(ways: Ways, hides: (x: number, z: number) => boolean, rnd: () => number, avoid: XZ[] = [], least = 28, most = 110): { at: XZ; walk: Path } | null {
  const G = ways.ground, [x, z] = ways.at, skip = Math.floor(rnd() * 4), seen = new Set<number>();
  let dud = 0;
  for (let i = skip; i < G.cells.length; i += 2) {
    const c = G.cells[i], far = G.walk(c);
    if (far < least + 6) continue;
    if (far > most + 10) break;
    const px = G.x(c), pz = G.z(c), key = Math.floor((px - x) / 9) * 1000 + Math.floor((pz - z) / 9);
    if (seen.has(key) || dist(px, pz, x, z) < least) continue;
    seen.add(key);
    if (avoid.some((q) => dist(q[0], q[1], px, pz) < 25) || !hides(px, pz)) continue;
    const walk = ways.sound(G.way(px, pz));
    if (walk && walk.len <= most) return { at: [px, pz], walk };
    if (!walk && ++dud > 6) break;
  }
  return null;
}
