import type { Area, Bounds, Building, Prop, Road, XZ } from '../../core/data.ts';
import { retraces } from './people-cruiser/foldback.ts';
import { boundsOf, inPolygon, isDrivable, SpatialHash } from '../../core/geo.ts';
import { Ground, type Solid, type Wall } from './people-pnav/ground.ts';
import type { GridView } from './people-pnav/grid.ts';
import { buildGraph, Search, Segments, type GNode } from './people-pnav/roads.ts';
import { gridPath } from './people-pnav/walk.ts';

export const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Heap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, k: number) {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id); keys.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      ids[i] = ids[p]; keys[i] = keys[p]; i = p;
    }
    ids[i] = id; keys[i] = k;
  }
  pop() {
    const { ids, keys } = this, top = ids[0], id = ids.pop()!, k = keys.pop()!, n = ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= k) break;
        ids[i] = ids[c]; keys[i] = keys[c]; i = c;
      }
      ids[i] = id; keys[i] = k;
    }
    return top;
  }
}


export interface Edge { id: number; a: number; b: number; pts: XZ[]; cum: number[]; len: number; road: Road; cost: number }
export interface Snap { edge: Edge; s: number; x: number; z: number; dist: number; dx: number; dz: number }

const COST: Partial<Record<Road['kind'], number>> = { primary: 0.8, secondary: 0.85, tertiary: 0.9, residential: 1, busway: 1.6, service: 2.2 };

export interface RouteOpts {
  heading?: XZ;
  avoid?: Set<Edge>;
  wrongWay?: number;
}

export const isStreet = (r: Road) => r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary' || r.kind === 'residential';

export function isPatrolRoad(r: Road) {
  if (!isDrivable(r)) return false;
  const t = r.tags;
  if (!t || isStreet(r)) return true;
  if (r.tunnel || t.covered === 'yes' || t.service === 'driveway' || t.service === 'drive-through') return false;
  return !/^(no|private|permit)$/.test(t.access ?? '') && !/^(no|private)$/.test(t.motor_vehicle ?? '');
}

export function laneOf(r: Road, i = 0) {
  const total = Math.max(1, Math.round(r.lanes || 2)), half = r.width / 2;
  if (r.oneway) {
    const n = clamp(total, 1, Math.max(1, Math.floor((r.width + 0.4) / 2.6))), w = clamp(r.width / n, 2.6, 3.5);
    return (i === 0 ? Math.floor((n - 1) / 2) : n - 1) * w - ((n - 1) / 2) * w;
  }
  if (r.width < 5) return 0;
  const n = clamp(Math.floor(total / 2), 1, Math.max(1, Math.floor((half + 0.4) / 2.6))), w = Math.max(2.6, Math.min((half - (r.bikeLane ? 1.5 : 0)) / n, half / n + 0.3, 3.5));
  return clamp((Math.min(i, n - 1) + 0.5) * w, 0.6, half - 1);
}

export function edgePoint(e: Edge, s: number): { x: number; z: number; dx: number; dz: number } {
  s = clamp(s, 0, e.len);
  let i = 0;
  while (i < e.pts.length - 2 && e.cum[i + 1] < s) i++;
  const A = e.pts[i], B = e.pts[i + 1], ax = A[0], az = A[1], bx = B[0], bz = B[1], l = e.cum[i + 1] - e.cum[i] || 1e-6, t = (s - e.cum[i]) / l;
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / l, dz: (bz - az) / l };
}

function slice(e: Edge, s0: number, s1: number): XZ[] {
  const a = edgePoint(e, s0), b = edgePoint(e, s1), out: XZ[] = [[a.x, a.z]];
  if (s1 >= s0) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0 && e.cum[i] < s1) out.push(e.pts[i]); }
  else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < s0 && e.cum[i] > s1) out.push(e.pts[i]);
  out.push([b.x, b.z]);
  return out;
}

export class RoadGraph {
  readonly nodes: GNode[] = [];
  readonly edges: Edge[] = [];
  readonly compLen: number[] = [];
  main = -1;
  private hash: Segments;
  private search: Search | null = null;

  constructor(roads: Road[], filter: (r: Road) => boolean = isPatrolRoad, join = 2.5) {
    buildGraph(roads, filter, join, this.nodes, this.edges, COST);
    this.hash = new Segments(this.edges);

    for (let n = 0; n < this.nodes.length; n++) {
      if (this.nodes[n].comp >= 0) continue;
      const c = this.compLen.length, stack = [n];
      let len = 0;
      this.nodes[n].comp = c;
      while (stack.length) {
        const u = stack.pop()!;
        for (const e of this.nodes[u].edges) {
          const v = e.a === u ? e.b : e.a;
          len += e.len / 2;
          if (this.nodes[v].comp < 0) { this.nodes[v].comp = c; stack.push(v); }
        }
      }
      this.compLen.push(len);
      if (this.main < 0 || len > this.compLen[this.main]) this.main = c;
    }
  }

  comp(e: Edge) { return this.nodes[e.a].comp; }

  snap(x: number, z: number, r = 150, accept?: (e: Edge) => boolean): Snap | null {
    return this.hash.snap(x, z, r, accept);
  }

  snapMain(x: number, z: number, r = 400): Snap | null {
    return this.snap(x, z, r, (e) => this.comp(e) === this.main) ?? this.snap(x, z, r);
  }

  route(from: Snap, to: Snap, { heading, avoid, wrongWay = 1 }: RouteOpts = {}): XZ[] {
    const fe = from.edge, te = to.edge;
    if (this.comp(fe) !== this.comp(te)) return [];
    const cost = (e: Edge, fwd: boolean) => e.cost * (!fwd && e.road.oneway ? wrongWay : 1);
    const turn = (fwd: boolean) => (heading && (from.dx * heading[0] + from.dz * heading[1]) * (fwd ? 1 : -1) < -0.3 ? 120 : 0);
    let bestCost = Infinity, bestEnd = -1;
    if (fe === te) bestCost = Math.abs(to.s - from.s) * cost(fe, to.s >= from.s) + turn(to.s >= from.s);

    const S = (this.search ??= new Search(this.nodes, this.edges)).begin(to.x, to.z), g = S.g, via = S.prev, prev = S.came, heap = S.heap, h = S.h;
    const seed = (n: number, c: number) => { if (c < g[n]) S.reach(n, c, -1); };
    seed(fe.b, (fe.len - from.s) * cost(fe, true) + turn(true));
    seed(fe.a, from.s * cost(fe, false) + turn(false));
    const endCost = (n: number) => (n === te.a ? to.s * cost(te, true) : n === te.b ? (te.len - to.s) * cost(te, false) : Infinity);
    const done = S.done;
    while (heap.size) {
      const u = heap.pop();
      if (done.has(u)) continue;
      done.add(u);
      const gu = g[u];
      if (gu + h(u) >= bestCost) break;
      const ec = retraces(fe, te, prev.get(u)) ? Infinity : gu + endCost(u);
      if (ec < bestCost) { bestCost = ec; bestEnd = u; }
      const out = this.nodes[u].edges, junction = out.length > 2 ? 3 : 0;
      for (const e of out) {
        if (retraces(fe, e, prev.get(u))) continue;
        const fwd = e.a === u, v = fwd ? e.b : e.a, c = gu + e.len * cost(e, fwd) + junction + (avoid?.has(e) ? 400 : 0);
        if (c < g[v]) S.reach(v, c, e.id);
      }
    }
    if (bestCost === Infinity) return [];
    if (bestEnd < 0) return slice(fe, from.s, to.s);
    const chain: number[] = [];
    let n = bestEnd;
    for (let k = via[n]; k >= 0; k = via[n]) {
      const e = this.edges[k];
      chain.push(k);
      n = e.b === n ? e.a : e.b;
    }
    const out: XZ[] = [];
    const put = (p: XZ) => {
      const l = out[out.length - 1];
      if (!l || dist(l[0], l[1], p[0], p[1]) > 0.5) out.push(p);
    };
    for (const p of slice(fe, from.s, n === fe.b ? fe.len : 0)) put(p);
    for (let c = chain.length - 1; c >= 0; c--) {
      const e = this.edges[chain[c]], pts = e.pts;
      if (e.a === n) { for (let i = 0; i < pts.length; i++) put(pts[i]); n = e.b; }
      else { for (let i = pts.length - 1; i >= 0; i--) put(pts[i]); n = e.a; }
    }
    for (const p of slice(te, bestEnd === te.a ? 0 : te.len, to.s)) put(p);
    if (out.length === 1) out.push([to.x, to.z]);
    return out;
  }

  ahead(from: Snap, fwd: boolean, len: number, loose = false): (Snap & { fwd: boolean }) | null {
    let e = from.edge, s = from.s;
    for (let i = 0; i < 200; i++) {
      const rem = fwd ? e.len - s : s;
      if (rem >= len) { s += fwd ? len : -len; return { edge: e, s, dist: 0, fwd, ...edgePoint(e, s) }; }
      len -= rem;
      const n = fwd ? e.b : e.a, end = edgePoint(e, fwd ? e.len : 0), k = fwd ? 1 : -1;
      let best: Edge | null = null, bd = loose ? -0.5 : 0.6;
      for (const o of this.nodes[n].edges) {
        if (o === e || (!isStreet(o.road) && isStreet(e.road))) continue;
        const q = edgePoint(o, o.a === n ? 0 : o.len), m = o.a === n ? 1 : -1;
        const d = (q.dx * end.dx + q.dz * end.dz) * k * m + (o.road.name && o.road.name === e.road.name ? 0.2 : 0);
        if (d > bd) { bd = d; best = o; }
      }
      if (!best) return loose ? { edge: e, s: fwd ? e.len : 0, dist: 0, fwd, ...edgePoint(e, fwd ? e.len : 0) } : null;
      e = best; fwd = e.a === n; s = fwd ? 0 : e.len;
    }
    return null;
  }

  atJunction(e: Edge, s: number, r: number) {
    const real = (n: number) => this.nodes[n].edges.filter((o) => isStreet(o.road)).length > 2;
    return (s < r && real(e.a)) || (e.len - s < r && real(e.b));
  }

  wander(e: Edge, n: number, rng: () => number): Edge {
    const opts = this.nodes[n].edges.filter((o) => o !== e && (!o.road.oneway || o.a === n));
    const streets = opts.filter((o) => isStreet(o.road));
    const pick = streets.length ? streets : opts;
    return pick.length ? pick[Math.floor(rng() * pick.length)] : e;
  }
}


export class Path {
  readonly pts: XZ[];
  readonly cum: number[] = [0];
  readonly len: number;
  constructor(pts: XZ[]) {
    this.pts = pts;
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    this.len = this.cum[this.cum.length - 1];
  }
  get end(): XZ { return this.pts[this.pts.length - 1]; }
  at(s: number): { x: number; z: number; dx: number; dz: number } {
    const { pts, cum } = this;
    if (pts.length < 2) return { x: pts[0]?.[0] ?? 0, z: pts[0]?.[1] ?? 0, dx: 0, dz: -1 };
    s = clamp(s, 0, this.len);
    let lo = 0, hi = pts.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; }
    const A = pts[lo], B = pts[lo + 1], ax = A[0], az = A[1], bx = B[0], bz = B[1], l = cum[lo + 1] - cum[lo] || 1e-6, t = (s - cum[lo]) / l;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / l, dz: (bz - az) / l };
  }
  project(x: number, z: number, from = 0, window = 60): { s: number; d: number } {
    const { pts, cum } = this, n = pts.length - 1, lo = from - 5, hi = from + window;
    let bs = from, bd = Infinity, far = Infinity, i = 0;
    if (n > 16) { let e = n; while (i < e) { const m = (i + e) >> 1; if (cum[m + 1] < lo) i = m + 1; else e = m; } }
    for (; i < n; i++) {
      if (cum[i + 1] < lo) continue;
      if (cum[i] > hi) break;
      const A = pts[i], B = pts[i + 1], ax = A[0], az = A[1], l = cum[i + 1] - cum[i] || 1e-6;
      const dx = (B[0] - ax) / l, dz = (B[1] - az) / l, t = clamp((x - ax) * dx + (z - az) * dz, 0, l);
      const ux = x - (ax + dx * t), uz = z - (az + dz * t);
      if (ux * ux + uz * uz > far) continue;
      const d = Math.hypot(ux, uz);
      if (d < bd - 1e-6) { bd = d; bs = cum[i] + t; far = (d + 1e-6) * (d + 1e-6); }
    }
    return { s: bs, d: bd };
  }
}

export function laneOffset(pts: XZ[], off: number): XZ[] {
  if (!off || pts.length < 2) return pts;
  return pts.map(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = dist(a[0], a[1], b[0], b[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    return [x - dz * off, z + dx * off];
  });
}

export function smooth(pts: XZ[], r = 7): XZ[] {
  if (pts.length < 3) return pts;
  const straight: XZ[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = straight[straight.length - 1], p = pts[i - 1], b = pts[i], c = pts[i + 1];
    const l1 = dist(p[0], p[1], b[0], b[1]) || 1e-6, l2 = dist(b[0], b[1], c[0], c[1]) || 1e-6, l = dist(a[0], a[1], c[0], c[1]) || 1e-6;
    const off = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l;
    if (off > 0.25 || ((b[0] - p[0]) * (c[0] - b[0]) + (b[1] - p[1]) * (c[1] - b[1])) / (l1 * l2) < 0.99) straight.push(b);
  }
  straight.push(pts[pts.length - 1]);
  pts = straight;
  const out: XZ[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
    const l1 = dist(ax, az, bx, bz), l2 = dist(bx, bz, cx, cz);
    if (l1 < 0.1 || l2 < 0.1) continue;
    const ux = (bx - ax) / l1, uz = (bz - az) / l1, vx = (cx - bx) / l2, vz = (cz - bz) / l2;
    if (ux * vx + uz * vz > 0.97) { out.push(pts[i]); continue; }
    const k = Math.min(r, l1 / 2, l2 / 2), p0x = bx - ux * k, p0z = bz - uz * k, p1x = bx + vx * k, p1z = bz + vz * k;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, m = 1 - t;
      out.push([m * m * p0x + 2 * m * t * bx + t * t * p1x, m * m * p0z + 2 * m * t * bz + t * t * p1z]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}


interface Footing { on(x: number, z: number): boolean; cuts(ax: number, az: number, bx: number, bz: number): boolean; hold(x: number, z: number, nx: number, nz: number): XZ; findPath(ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number): XZ[] }
const POSTS: Record<string, number> = { tree: 0.45, lamp: 0.2, signal: 0.25, flagpole: 0.25, bollard: 0.2, emergency_phone: 0.25, bench: 0.7, picnic_table: 1.1, bike_rack: 0.8, dumpster: 1.2, planter: 0.7, shelter: 1.5 };

export class Obstacles {
  private ground: Ground;
  private walls: GridView<Wall>;
  private solids: GridView<Solid>;
  readonly bounds: Bounds;
  decks?: Footing | null;

  constructor(data: { buildings: Building[]; areas: Area[]; props: Prop[]; bounds: Bounds }) {
    this.bounds = data.bounds;
    this.ground = new Ground(data, POSTS);
    this.walls = this.ground.wallView;
    this.solids = this.ground.solidView;
  }

  private solidAt(x: number, z: number, water = true): Solid | undefined {
    const k = this.ground.solidAt(x, z, water, this.decks);
    return k < 0 ? undefined : this.ground.solids[k];
  }

  inBuilding(x: number, z: number) { return this.ground.solidAt(x, z, false, this.decks) >= 0; }
  get layout() { return { walls: this.walls, solids: this.solids }; }
  walledOff(ax: number, az: number, bx: number, bz: number) {
    const s = this.solidAt(bx, bz), l = dist(ax, az, bx, bz);
    return !!s && l > 3 && s !== this.solidAt(ax, az) && this.solidAt(bx + ((ax - bx) * 2.5) / l, bz + ((az - bz) * 2.5) / l) === s;
  }
  inBounds(x: number, z: number, m = 5) { const b = this.bounds; return x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m; }

  free(x: number, z: number, r = 0.4, posts = true) {
    const G = this.ground;
    if (!this.inBounds(x, z, 2) || G.solidAt(x, z, true, this.decks) >= 0) return false;
    return !G.blocked(x, z, r, posts, this.decks);
  }

  crosses(ax: number, az: number, bx: number, bz: number, sight: boolean): boolean {
    if (this.ground.crosses(ax, az, bx, bz, sight, this.decks)) return true;
    return !sight && !!this.decks?.cuts(ax, az, bx, bz);
  }

  roofNear(x: number, z: number, r: number) {
    return this.ground.roofNear(x, z, r);
  }

  seesFromAir(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    return this.ground.seesFromAir(ax, ay, az, bx, by, bz);
  }

  sees(ax: number, az: number, bx: number, bz: number) { return !this.crosses(ax, az, bx, bz, true); }

  clear(ax: number, az: number, bx: number, bz: number, r = 0.4, posts = false) {
    if (this.crosses(ax, az, bx, bz, false)) return false;
    const l = dist(ax, az, bx, bz);
    if (l < 0.01) return true;
    const nx = (-(bz - az) / l) * r, nz = ((bx - ax) / l) * r;
    if (r > 0.6 && (this.crosses(ax + nx, az + nz, bx + nx, bz + nz, false) || this.crosses(ax - nx, az - nz, bx - nx, bz - nz, false))) return false;
    return !(posts && this.ground.postBetween(ax, az, bx, bz, r, l));
  }

  nearestFree(x: number, z: number, r = 0.5, max = 60): XZ {
    if (this.free(x, z, r)) return [x, z];
    for (let d = 1; d <= max; d += Math.max(1, d * 0.25)) {
      const n = Math.max(8, Math.round(d * 2));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (this.free(px, pz, r)) return [px, pz];
      }
    }
    return [x, z];
  }

  resolve(x: number, z: number, r: number): XZ {
    return this.ground.resolve(x, z, r, this.decks);
  }

  findPath(ax: number, az: number, bx: number, bz: number, r = 0.5, cell = 2, budget = 5000): XZ[] {
    if (this.decks) return this.decks.findPath(ax, az, bx, bz, r, cell, budget);
    if (this.clear(ax, az, bx, bz, r, r > 1)) return [[ax, az], [bx, bz]];
    const p = this.gridPath(ax, az, bx, bz, r, cell, budget, 40), e = p[p.length - 1];
    return dist(e[0], e[1], bx, bz) < 3 ? p : this.gridPath(ax, az, bx, bz, r, Math.max(cell, 3), budget * 2, 140);
  }

  private gridPath(ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number, pad: number): XZ[] {
    return gridPath(this, ax, az, bx, bz, r, cell, budget, pad);
  }
}
