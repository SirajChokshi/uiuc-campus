import type { Prop, Road, XZ } from '../../../../core/data.ts';
import { SpatialHash, yawFromDir } from '../../../../core/geo.ts';
import type { WorldService } from '../../../world/api.ts';
import { dist, Path, RoadGraph } from '../../graph.ts';
import { kit } from '../../plan.ts';
import { isCarRoad, rngFrom, type Sites } from '../../sites.ts';

export type Rng = () => number;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];

export function local(p: XZ, yaw: number, fwd: number, right = 0): XZ {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [p[0] - s * fwd + c * right, p[1] - c * fwd - s * right];
}
export function relative(p: XZ, yaw: number, q: XZ): [number, number] {
  const s = Math.sin(yaw), c = Math.cos(yaw), dx = q[0] - p[0], dz = q[1] - p[1];
  return [-s * dx - c * dz, c * dx - s * dz];
}
export function shuffled<T>(a: readonly T[], rng: Rng) {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
export const short = (street: string) => street.replace(/^(North|South|East|West) (?=\S+ \S)/, '').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd').replace(/ Boulevard$/, ' Blvd');

export const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service' && r.points.length > 1;
const closed = (r: Road) => /private|no/.test(r.tags?.access ?? '') || r.tags?.motor_vehicle === 'no';

export function streetUnder(sites: Pick<Sites, 'geo'>, p: XZ, dx: number, dz: number, reach = 4): { road: Road; dir: number } | undefined {
  let best: { road: Road; dir: number } | undefined, low = Infinity;
  for (const h of sites.geo.roadsNear(p[0], p[1], reach, isStreet)) {
    const dot = h.dx * dx + h.dz * dz, a = Math.abs(dot);
    if (a < 0.7) continue;
    const c = h.dist + (1 - a) * 8 + (h.road.oneway && dot < 0 ? 3 : 0);
    if (c < low) { low = c; best = { road: h.road, dir: dot > 0 ? 1 : -1 }; }
  }
  return best;
}

export function laneOffset(r: Pick<Road, 'width' | 'lanes' | 'oneway'>) {
  const lanes = Math.max(1, Math.round(r.lanes || 2)), half = (r.width || 8) / 2;
  if (r.oneway) return lanes > 1 ? clamp((lanes - 1) * 1.6, 0, Math.max(0, Math.min(half - 2.2, half * 0.45))) : 0;
  const k = Math.max(1, Math.floor(lanes / 2)), shared = lanes % 2 && lanes > 1 ? 1.6 : 0;
  return clamp(shared + 1.65 * (2 * k - 1), 1.2, Math.max(1.2, Math.min(half - 1.8, half * 0.5 + 0.8)));
}

export interface Turn { s: number; side: 'left' | 'right'; onto?: string }
export interface Control { kind: 'stop' | 'signal'; line: number; node: string; road: Road; at: XZ }
export interface Stretch { s: number; width: number; offset: number; limit: number; name?: string; oneway: boolean }
export type Controls = Pick<WorldService, 'control'> | undefined;

const STEP = 5;

export class Route {
  readonly path: Path;
  readonly length: number;
  readonly turns: Turn[];
  controls: Control[];
  private plan: Stretch[] = [];
  private lane: XZ[] | null = null;

  constructor(sites: Sites, path: Path) {
    this.path = path; this.length = path.length;
    const n = Math.max(2, Math.ceil(path.length / STEP) + 1);
    let prev: Stretch = { s: 0, width: 8, offset: 1.8, limit: 11.2, oneway: false };
    for (let i = 0; i < n; i++) {
      const s = Math.min(path.length, i * STEP);
      const q = i % 2 ? null : path.sample(clamp(s, 0.5, Math.max(0.5, path.length - 0.5)));
      const hit = q && streetUnder(sites, q.at, q.dx, q.dz);
      prev = hit ? { s, width: hit.road.width, offset: laneOffset(hit.road), limit: hit.road.speedLimit || 11.2, name: hit.road.name, oneway: !!hit.road.oneway } : { ...prev, s };
      this.plan.push(prev);
    }
    this.turns = findTurns(path).map((t) => ({ ...t, onto: this.at(t.s + 25).name }));
    this.controls = findControls(sites, this);
  }

  at(s: number) { return this.plan[clamp(Math.round(s / STEP), 0, this.plan.length - 1)]; }

  inLane(s: number): XZ {
    const L = (this.lane ??= smoothLane(this.path, (d) => this.at(d).offset, (d) => clamp(this.at(d).width / 2 - 1.5, 1.5, 4)));
    const n = L.length - 1, u = (clamp(s, 0, this.length) / (this.length || 1)) * n, i = Math.min(n - 1, Math.floor(u)), t = u - i;
    const x = L[i][0] + (L[i + 1][0] - L[i][0]) * t, z = L[i][1] + (L[i + 1][1] - L[i][1]) * t;
    const over = s - clamp(s, 0, this.length);
    if (!over) return [x, z];
    const q = this.path.sample(s <= 0 ? 0.5 : this.length - 0.5);
    return [x + q.dx * over, z + q.dz * over];
  }
  yawAt(s: number) { const a = this.inLane(s - 1.5), b = this.inLane(s + 1.5); return yawFromDir(b[0] - a[0], b[1] - a[1]); }

}

function bend(path: Path, s: number, w: number) {
  const a = path.sample(s - w), m = path.sample(s), b = path.sample(s + w);
  const ux = m.at[0] - a.at[0], uz = m.at[1] - a.at[1], vx = b.at[0] - m.at[0], vz = b.at[1] - m.at[1];
  return Math.atan2(uz * vx - ux * vz, ux * vx + uz * vz);
}

export function findTurns(path: Path): Turn[] {
  const found: { s: number; a: number }[] = [];
  let open: { s: number; a: number } | null = null;
  for (let s = 8; s < path.length - 8; s += 3) {
    const a = bend(path, s, 16), sharp = Math.abs(a) >= 0.75;
    if (open && (!sharp || Math.sign(a) !== Math.sign(open.a))) { found.push(open); open = null; }
    if (sharp && (!open || Math.abs(a) > Math.abs(open.a))) open = { s, a };
  }
  if (open) found.push(open);
  const out: { s: number; a: number }[] = [];
  for (const t of found) {
    const last = out[out.length - 1];
    if (last && t.s - last.s < 30) { if (Math.sign(t.a) !== Math.sign(last.a)) out.pop(); continue; }
    out.push(t);
  }
  return out.map((t) => ({ s: t.s, side: t.a > 0 ? 'left' : 'right' }));
}

function smoothLane(path: Path, offset: (s: number) => number, slack: (s: number) => number): XZ[] {
  const n = Math.max(3, Math.round(path.length / 2) + 1), gap = path.length / (n - 1);
  const mean = (a: number[], w: number) => a.map((_v, i) => { let t = 0; for (let j = -w; j <= w; j++) t += a[clamp(i + j, 0, n - 1)]; return t / (2 * w + 1); });
  const offs = mean(Array.from({ length: n }, (_, i) => offset(i * gap)), 8);
  const raw: XZ[] = offs.map((o, i) => {
    const s = i * gap, m = path.sample(s).at, a = path.sample(s - 1.5).at, b = path.sample(s + 1.5).at, l = dist(a, b) || 1;
    return [m[0] - ((b[1] - a[1]) / l) * o, m[1] + ((b[0] - a[0]) / l) * o];
  });
  let xs = raw.map((p) => p[0]), zs = raw.map((p) => p[1]);
  for (let k = 0; k < 3; k++) { xs = mean(xs, 3); zs = mean(zs, 3); }
  return raw.map((p, i): XZ => {
    const dx = xs[i] - p[0], dz = zs[i] - p[1], l = Math.hypot(dx, dz) || 1, lim = slack(i * gap) * Math.min(1, i / 6, (n - 1 - i) / 6), k = Math.min(1, lim / l);
    return [p[0] + dx * k, p[1] + dz * k];
  });
}

const mapped = new WeakMap<Sites, SpatialHash<Prop>>();
function dataControl(sites: Sites, road: Road, fwd: boolean): { kind: 'none' | 'stop' | 'signal'; stopDistance: number } {
  let h = mapped.get(sites);
  if (!h) {
    mapped.set(sites, (h = new SpatialHash<Prop>(40)));
    for (const p of sites.data.props ?? []) if (p.at && (p.kind === 'signal' || p.kind === 'stop_sign')) h.insert(p, { minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] });
  }
  const end = fwd ? road.points[road.points.length - 1] : road.points[0], before = fwd ? road.points[road.points.length - 2] : road.points[1];
  const l = dist(end, before) || 1, dx = (end[0] - before[0]) / l, dz = (end[1] - before[1]) / l;
  for (const p of h.query(end[0], end[1], 25)) {
    if (p.kind === 'signal') { if (dist(p.at, end) < 4) return { kind: 'signal', stopDistance: 11 }; continue; }
    const back = (end[0] - p.at[0]) * dx + (end[1] - p.at[1]) * dz, side = Math.abs((p.at[1] - end[1]) * dx - (p.at[0] - end[0]) * dz), d = p.tags?.direction;
    if ((d === 'forward' && !fwd) || (d === 'backward' && fwd)) continue;
    if (back > -2 && back < 22 && side < road.width / 2 + 1) return { kind: 'stop', stopDistance: 9 };
  }
  return { kind: 'none', stopDistance: 0 };
}

export function findControls(sites: Sites, r: Pick<Route, 'path' | 'length'>, world?: Controls): Control[] {
  const out: Control[] = [];
  let prev = -100;
  for (let i = 1; i < r.path.points.length - 1; i++) {
    const P = r.path.points[i].at, A = r.path.points[i - 1].at, s = r.path.s[i];
    if (s < 30 || s - prev < 30 || s > r.length - 15) continue;
    for (const h of sites.geo.roadsNear(P[0], P[1], 2, isStreet)) {
      const road = h.road, fwd = dist(road.points[road.points.length - 1], P) < 1.5;
      if (!fwd && (road.oneway || dist(road.points[0], P) >= 1.5)) continue;
      const end = fwd ? road.points[road.points.length - 1] : road.points[0], b = fwd ? road.points[road.points.length - 2] : road.points[1];
      const l1 = dist(end, b) || 1, l2 = dist(P, A) || 1;
      if (((end[0] - b[0]) * (P[0] - A[0]) + (end[1] - b[1]) * (P[1] - A[1])) / (l1 * l2) < 0.8) continue;
      const node = (fwd ? road.to : road.from) ?? '';
      const c = world?.control && node ? world.control(node, road) : dataControl(sites, road, fwd);
      if (c.kind === 'none') continue;
      const line = s - clamp(c.stopDistance || 9, 4, 35);
      if (line < 15) break;
      out.push({ kind: c.kind, line, node, road, at: P }); prev = s;
      break;
    }
  }
  return out;
}

 
export function streets(sites: Sites, weigh: (r: Road) => number) {
  const b = sites.data.manifest.bounds, edge = Math.min(120, (b.maxX - b.minX) / 12);
  const ok = (r: Road) => isStreet(r) && r.width >= 6 && !r.tags?.junction && !closed(r) && sites.inBounds(r.points[0], edge) && sites.inBounds(r.points[r.points.length - 1], edge);
  const g = new RoadGraph(sites.data.roads ?? [], (r) => (ok(r) ? weigh(r) : 0), true);
  return g.empty || g.extent < 1500 ? sites.graph('legal') : g;
}

export function tidy(g: RoadGraph, ids: number[], lead: number, tail: number): Path | null {
  if (ids.length < 2) return null;
  const raw = g.toPath(ids);
  if (raw.length < 200 || kit.cutBacktracks(raw).length < raw.length - 1) return null;
  const path = kit.trim(raw, 24, raw.length - 22), turns = findTurns(path);
  let from = 0, to = path.length;
  for (const t of turns) {
    if (Math.abs(bend(path, t.s, 22)) > 2.3) return null;
    if (t.s - from < lead) { if (from > 0) return null; from = t.s + 20; }
  }
  for (let k = turns.length - 1; k >= 0; k--) if (to - turns[k].s < tail) to = turns[k].s - 20;
  return to - from > 150 ? (from || to < path.length ? kit.trim(path, from, to) : path) : null;
}

export interface Wanted {
  from: XZ; near: number; far: number; key: string; count: number; tries?: number; lead?: number; tail?: number;
  wrapUp?: number;
}

export function chooseRoutes(sites: Sites, g: RoadGraph, w: Wanted, rate: (r: Route) => number): Route[] {
  if (g.empty) return [];
  const rng = rngFrom(w.key), start = g.nearest(w.from), tree = g.tree(start, w.far * 1.1, undefined, 90);
  let pool = [...tree.len].filter(([, l]) => l > w.near && l < w.far);
  if (!pool.length) pool = [...tree.len].filter(([, l]) => l > 200);
  const ends = shuffled(pool, rng);
  const found: { r: Route; k: number }[] = [];
  let used = 0;
  const end = (p: Path) => p.points[p.points.length - 1].at;
  const tryOne = (path: Path) => {
    used++;
    const r = new Route(sites, path), k = rate(r);
    if (k > -Infinity) found.push({ r, k });
  };
  if (w.wrapUp) {
    const ways: { path: Path; k: number }[] = [];
    for (const [e] of ends.slice(0, 100)) {
      const raw = tidy(g, tree.pathTo(e), w.lead ?? 50, w.tail ?? 35);
      if (!raw) continue;
      const turns = findTurns(raw), last = turns[turns.length - 1];
      if (!last) continue;
      const to = Math.max(Math.min(raw.length, 380), last.s + w.wrapUp), path = to < raw.length - 10 ? kit.trim(raw, 0, to) : raw;
      if (ways.some((o) => dist(end(o.path), end(path)) < 80)) continue;
      const marks = [0, ...turns.map((t) => t.s), path.length], longest = Math.max(...marks.slice(1).map((m, i) => m - marks[i]));
      ways.push({ path, k: -Math.abs(turns.length - 3) - longest / 200 });
    }
    for (const o of ways.sort((a, b) => b.k - a.k).slice(0, w.tries ?? 12)) tryOne(o.path);
  } else for (const [e] of ends.slice(0, 60)) {
    if (used >= (w.tries ?? 12) || found.some(({ r }) => dist(end(r.path), g.nodes[e].at) < 80)) continue;
    const path = tidy(g, tree.pathTo(e), w.lead ?? 50, w.tail ?? 35);
    if (path) tryOne(path);
  }
  found.sort((a, b) => b.k - a.k);
  const out: Route[] = [];
  for (const { r, k } of found) {
    if (w.wrapUp && k < found[0].k - 4) break;
    const mid = r.path.sample(r.length / 2).at;
    if (out.some((o) => o.path.project(mid).d < 80 || dist(o.path.points[0].at, r.path.points[0].at) > 200)) continue;
    out.push(r);
    if (out.length >= w.count) break;
  }
  return out;
}

export function verge(sites: Sites, r: Route, s: number, extra = 2.5): XZ | null {
  const q = r.path.sample(s), w = r.at(s).width / 2;
  for (const k of [1, -1]) for (const e of [extra, extra + 1.5, extra + 3.5]) {
    const p: XZ = [q.at[0] - q.dz * k * (w + e), q.at[1] + q.dx * k * (w + e)];
    if (!sites.blocked(p, 1) && !sites.onRoadway(p) && !sites.fenced(q.at, p)) return p;
  }
  return null;
}

export interface PullUp { at: XZ; curb: XZ; yaw: number; street?: string; oneway: boolean; center: XZ }

function junction(sites: Sites, road: Road, p: XZ, dx: number, dz: number, r: number) {
  if (sites.geo.roadsNear(p[0], p[1], r, isStreet).some((h) => Math.abs(h.dx * dx + h.dz * dz) < 0.8)) return true;
  const g = sites.graph('car');
  return [road.points[0], road.points[road.points.length - 1]].some((e) => dist(e, p) < r && (g.nodes[g.nearest(e)]?.edges.length ?? 0) > 2);
}

export function pullUp(sites: Sites, p: XZ, reach = 140, avoid: XZ[] = [], see?: (from: XZ) => boolean | number): PullUp | null {
  const priced: { k: number; c: PullUp }[] = [];
  const stops = sites.data.transit?.stops ?? [], b = sites.data.manifest.bounds, edge = Math.min(130, (b.maxX - b.minX) / 12);
  const ok = (r: Road) => isStreet(r) && !r.bridge && !r.tags?.junction && r.width >= 5.8 && !closed(r);
  const cost = (h: { dist: number; road: Road }) => h.dist + (h.road.kind === 'primary' ? 35 : h.road.width < 7 ? 15 : 0) + (h.road.name ? 0 : 15);
  const hits = sites.geo.roadsNear(p[0], p[1], reach, ok).sort((m, n) => cost(m) - cost(n));
  const g = sites.graph('car');
  let checks = 0;
  for (const h of hits.slice(0, 12)) {
    if (checks > 24 || priced.length >= 4) break;
    if (!sites.inBounds([h.x, h.z], edge)) continue;
    const n = g.nearest(h.road.points[0]);
    if (n < 0 || dist(g.nodes[n].at, h.road.points[0]) > 8) continue;
    const path = new Path(h.road.points.map((at) => ({ at, width: h.road.width })));
    const m = Math.min(2, path.length / 4), base = clamp(path.project([h.x, h.z]).s, m, path.length - m);
    for (const d of [0, 14, -14, 26, -26]) {
      const s = base + d;
      if (s < m - 0.01 || s > path.length - m + 0.01) continue;
      const q = path.sample(s);
      if (avoid.some((a) => dist(a, q.at) < 60) || stops.some((t) => t.at && Math.abs(t.at[0] - q.at[0]) < 22 && dist(t.at, q.at) < 22)) continue;
      if (junction(sites, h.road, q.at, q.dx, q.dz, 20)) continue;
      const price = see ? (++checks > 24 ? false : see(q.at)) : true;
      if (price === false) continue;
      const right = (p[0] - q.at[0]) * -q.dz + (p[1] - q.at[1]) * q.dx >= 0 ? 1 : -1, dir = h.road.oneway ? 1 : right;
      const yaw = yawFromDir(q.dx * dir, q.dz * dir), at = local(q.at, yaw, 0, laneOffset(h.road));
      for (const e of [2.2, 3.5, 5, 7]) {
        const curb = local(q.at, yaw, 0, (h.road.oneway ? right : 1) * (h.road.width / 2 + e));
        if (sites.blocked(curb, 0.8) || sites.onRoadway(curb)) continue;
        const c: PullUp = { at, curb, yaw, street: h.road.name, oneway: !!h.road.oneway, center: q.at };
        if (price === true) return c;
        priced.push({ k: price, c });
        break;
      }
    }
  }
  if (see) return priced.sort((m, n) => m.k - n.k)[0]?.c ?? null;
  const c = sites.curb(p, reach);
  return c && avoid.every((a) => dist(a, c.center) >= 40) ? { at: c.lane, curb: c.curb, yaw: c.yaw, street: c.street, oneway: c.oneway, center: c.center } : null;
}
