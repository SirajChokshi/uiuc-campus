import type { Road, XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { dist, Path, type CoursePoint, type RoadGraph } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { kit } from '../../plan.ts';
import { onDoorstep } from '../../nprompt/offstep.ts';
import { isCarRoad, pick, type Site, type Sites } from '../../sites.ts';

export type Rng = () => number;
export type Mode = 'foot' | 'bike' | 'car';

export interface Around {
  sites: Sites;
  at: XZ;
  yaw: number;
  speed: number;
  mode: Mode;
  big: boolean;
  rng: Rng;
  taken?(p: XZ, r: number): boolean;
  stopped: number;
  light?: number;
  force?: boolean;
  spot?: XZ;
}

export const fwd = (yaw: number): XZ => [-Math.sin(yaw), -Math.cos(yaw)];
export const right = (yaw: number): XZ => [Math.cos(yaw), -Math.sin(yaw)];
export const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
export const line = (pts: XZ[], width = 3) => new Path(pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 0.05).map((at) => ({ at, width })));
export const yawAt = (path: Path, s: number) => { const q = path.sample(s); return yawFromDir(q.dx, q.dz); };

const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service';
const isFootpath = (r: Road) => /^(footway|path|cycleway)$/.test(r.kind) && !r.tunnel && !r.bridge && r.tags?.indoor !== 'yes'
  && r.tags?.footway !== 'crossing' && r.tags?.footway !== 'traffic_island' && r.tags?.footway !== 'access_aisle' && !/private/.test(r.tags?.access ?? '');


export function standable(c: Around, p: XZ, margin = 1) {
  return !c.sites.blocked(p, margin) && !c.sites.onRoadway(p) && !c.taken?.(p, margin + 0.6);
}

export function footSpot(c: Around, min: number, max: number, spread = 0.5): XZ | null {
  if (c.spot) return c.spot;
  const fallback: XZ[] = [];
  for (let i = 0; i < 24; i++) {
    const cone = i < 14 ? spread : spread * 2;
    const turn = (c.rng() * 2 - 1) * cone, d = between(c.rng, min, max);
    const guess = add(c.at, fwd(c.yaw + turn), d);
    const h = c.sites.geo.nearestRoad(guess[0], guess[1], 25, isFootpath);
    let q: XZ = guess;
    if (h) {
      const side = c.rng() < 0.5 ? 1 : -1;
      q = add([h.x, h.z], [-h.dz, h.dx], side * Math.min(1.2, h.road.width * 0.3));
    } else {
      const r = c.sites.geo.nearestRoad(guess[0], guess[1], 30, isStreet);
      if (r) {
        const side = (guess[0] - r.x) * -r.dz + (guess[1] - r.z) * r.dx >= 0 ? 1 : -1;
        q = add([r.x, r.z], [-r.dz, r.dx], side * (r.road.width / 2 + 2.2));
      }
    }
    const far = dist(q, c.at);
    if (far < min * 0.8 || far > max * 1.25 || Math.abs(wrapAngle(kit.yawTo(c.at, q) - c.yaw)) > cone + 0.15) continue;
    if (!standable(c, q) || c.sites.shops.some((s) => Math.abs(s.at[0] - q[0]) < 7 && Math.abs(s.at[1] - q[1]) < 7)) continue;
    if (!c.sites.clearLine(c.at, q) || onDoorstep(c.sites, q)) continue;
    if (reachable(c.sites, c.at, q)) return q;
    if (h) fallback.push(q);
  }
  return fallback[0] ?? null;
}

export const reachable = (sites: Sites, a: XZ, b: XZ) => sites.clearLine(a, b) && !sites.fenced(a, b);

export function beside(c: Around, p: XZ, want: XZ, margin = 0.6): XZ {
  if (standable(c, want, margin) && reachable(c.sites, p, want)) return want;
  const r = Math.max(1.2, dist(p, want)), a0 = kit.yawTo(p, want);
  for (let i = 1; i < 16; i++) {
    const q = add(p, fwd(a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4), r);
    if (standable(c, q, margin) && reachable(c.sites, p, q)) return q;
  }
  for (let i = 0; i < 8; i++) {
    const q = add(p, fwd(a0 + i * 0.8), 1.2);
    if (!c.sites.blocked(q, 0.3)) return q;
  }
  return p;
}


interface Snap { at: XZ; a: number; b: number; da: number; db: number; width: number }

export function snap(g: RoadGraph, p: XZ): Snap | null {
  if (g.empty) return null;
  const n0 = g.nearest(p);
  if (n0 < 0) return null;
  const { cost } = g.tree(n0, dist(p, g.nodes[n0].at) * 2 + 60);
  let best: Snap | null = null, bd = Infinity;
  for (const a of cost.keys()) for (const e of g.nodes[a].edges) {
    const A = g.nodes[a].at, B = g.nodes[e.to].at;
    const t = clamp(((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / (e.len * e.len || 1), 0, 1);
    const at: XZ = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], d = dist(at, p);
    if (d < bd) { bd = d; best = { at, a, b: e.to, da: t * e.len, db: (1 - t) * e.len, width: g.nodes[a].width }; }
  }
  return best;
}

const heading = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

export interface RunOpts { len: number; min: number; dir: XZ; rng: Rng;   strict?: boolean; wiggle?: number; away?: XZ;   centre?: boolean }

export function runOut(g: RoadGraph, from: XZ, o: RunOpts): Path | null {
  const s = snap(g, from);
  if (!s) return null;
  const starts = ([[s.b, s.db], [s.a, s.da]] as [number, number][])
    .filter(([n]) => n === s.b || g.nodes[s.b].edges.some((e) => e.to === s.a))
    .map(([n, d]) => {
      const other = n === s.b ? s.a : s.b, h = heading(g.nodes[other].at, g.nodes[n].at);
      return { n, d, other, dot: h[0] * o.dir[0] + h[1] * o.dir[1] };
    })
    .filter((q) => !o.strict || q.dot > 0.3)
    .sort((m, n) => n.dot - m.dot);
  for (const st of starts) {
    const head = o.centre ? s.at : from;
    const straight = () => join(head, [{ at: s.at, width: s.width }, { at: add(s.at, heading(s.at, g.nodes[st.n].at), Math.min(st.d, o.len)), width: s.width }]);
    if (st.d > o.len) return straight();
    const t = g.tree(st.n, Math.max((o.len - st.d) * 1.15, o.len - st.d + 200), new Set([st.other]), 25);
    let best = -1, top = -Infinity;
    const origin = o.away ?? from;
    for (const [n, l] of t.len) {
      const total = l + st.d;
      if (l < 10 || total < o.min) continue;
      const q = g.nodes[n].at;
      if (dist(q, s.at) < total * 0.45) continue;
      const h = heading(s.at, q), dot = h[0] * o.dir[0] + h[1] * o.dir[1];
      const straight = dist(q, s.at) / total;
      if (total > o.len * 1.3 && dot < 0.5) continue;
      const sc = -Math.abs(total - o.len) / o.len * 3 + dot * 0.8 - Math.abs(straight - (1 - (o.wiggle ?? 0.2))) * 1.5
        + dist(q, origin) / (total + dist(origin, s.at)) - (t.cost.get(n)! / l - 1) * 0.8 + o.rng() * 0.5;
      if (sc > top) { top = sc; best = n; }
    }
    if (best < 0) { if (st.d >= o.min) return straight(); continue; }
    const ids = t.pathTo(best);
    if (ids[1] === st.other || (st.d > 3 && ids.length > 1 && turnDot(s.at, g.nodes[st.n].at, g.nodes[ids[1]].at) < -0.5)) continue;
    const pts: CoursePoint[] = [{ at: s.at, width: s.width }, ...ids.map((i) => ({ at: g.nodes[i].at, width: g.nodes[i].width }))];
    let path = join(head, pts);
    if (path.length > o.len * 1.1) path = kit.trim(path, 0, o.len);
    return path;
  }
  return null;
}

function turnDot(a: XZ, b: XZ, c: XZ) { const u = heading(a, b), v = heading(b, c); return u[0] * v[0] + u[1] * v[1]; }

function join(from: XZ, pts: CoursePoint[]) {
  const out: CoursePoint[] = dist(from, pts[0].at) > 1.5 ? [{ at: from, width: pts[0].width }] : [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1].at, p.at) > 0.5) out.push(p);
  return new Path(out.length > 1 ? out : pts);
}

export function wander(g: RoadGraph, from: XZ, dir: XZ, legs: number, leg: number, rng: Rng): Path | null {
  const first = runOut(g, from, { len: leg, min: leg * 0.5, dir, rng, wiggle: 0.25, away: add(from, dir, -30) });
  if (!first) return null;
  let path = kit.cutBacktracks(first);
  for (let i = 1; i < legs; i++) {
    const end = path.sample(path.length), h: XZ = [end.dx, end.dz];
    const found = runOut(g, end.at, { len: leg, min: leg * 0.4, dir: h, rng, wiggle: 0.3, strict: true, away: from });
    if (!found) break;
    const next = kit.cutBacktracks(found);
    if (next.length < 35) break;
    const mid = next.sample(Math.min(25, next.length)).at;
    if (path.project(mid, 0, Math.max(0, path.length - 15)).d < 8) break;
    const lead = heading(end.at, mid);
    if (lead[0] * h[0] + lead[1] * h[1] < -0.2) break;
    path = new Path([...path.points, ...next.points.filter((q, j) => j > 0 || dist(q.at, end.at) > 1)]);
  }
  return path;
}

export function walkable(sites: Sites, path: Path): Path {
  const p = kit.cutBacktracks(path);
  for (let s = 2; s <= p.length; s += 2) {
    const [x, z] = p.sample(s).at;
    if (sites.solidAt(x, z)) return kit.trim(p, 0, Math.max(2, s - 8));
  }
  return p;
}

export function smooth(path: Path, step = 4, span = 2): Path {
  const n = Math.max(1, Math.ceil(path.length / step)), raw = Array.from({ length: n + 1 }, (_, i) => path.sample((i / n) * path.length));
  return new Path(raw.map((q, i) => {
    const k = Math.min(span, i, n - i);
    let x = 0, z = 0;
    for (let j = i - k; j <= i + k; j++) { x += raw[j].at[0]; z += raw[j].at[1]; }
    return { at: [x / (2 * k + 1), z / (2 * k + 1)] as XZ, width: q.width };
  }));
}

export function keepOff(sites: Sites, path: Path, from: XZ, to?: XZ): Path {
  const out: CoursePoint[] = [], n = Math.max(1, Math.ceil(path.length / 8));
  let side = 0;
  for (let i = 0; i <= n; i++) {
    const q = path.sample((i / n) * path.length), r: XZ = [-q.dz, q.dx];
    const h = sites.geo.nearestRoad(q.at[0], q.at[1], 2.5, isCarRoad);
    let at = q.at;
    if (h && Math.abs(h.dx * q.dx + h.dz * q.dz) > 0.8) {
      if (!side) side = (from[0] - h.x) * r[0] + (from[1] - h.z) * r[1] >= 0 ? 1 : -1;
      const off = h.road.width / 2 + 1.8 + (side > 0 ? -1 : 1) * ((q.at[0] - h.x) * r[0] + (q.at[1] - h.z) * r[1]);
      const a = add(q.at, r, side * off), b = add(q.at, r, -side * off);
      if (!sites.blocked(a, 0.3)) at = a; else if (!sites.blocked(b, 0.3)) at = b;
    } else side = 0;
    out.push({ at, width: q.width });
  }
  const pts = out.filter((p, i) => i === 0 || i === n || turnDot(out[i - 1].at, p.at, out[i + 1].at) > -0.3);
  if (dist(from, pts[0].at) > 0.5) pts.unshift({ at: from, width: 3 }); else pts[0] = { at: from, width: 3 };
  if (to && dist(to, pts[pts.length - 1].at) > 0.5) pts.push({ at: to, width: 3 });
  return new Path(pts);
}


export interface Kerb { park: XZ; lane: XZ; walk: XZ; yaw: number; road: Road; center: XZ }

function walkRoad(r: Road, seg: number, p: XZ, d: number): { at: XZ; dir: XZ } | null {
  let i = seg, cur = p, left = Math.abs(d);
  const sgn = d < 0 ? -1 : 1;
  for (;;) {
    const end = r.points[sgn > 0 ? i + 1 : i], l = dist(cur, end);
    if (l >= left) {
      const dir = heading(r.points[i], r.points[i + 1]);
      return { at: add(cur, dir, sgn * left), dir };
    }
    left -= l; cur = end; i += sgn;
    if (i < 0 || i >= r.points.length - 1) return null;
  }
}

function roadLength(r: Road) { let l = 0; for (let i = 1; i < r.points.length; i++) l += dist(r.points[i - 1], r.points[i]); return l; }

export function kerbAhead(c: Around, min: number, max: number, roomy = false): Kerb | null {
  const g = c.sites.graph('legal');
  const way = runOut(g, c.at, { len: max + 20, min: Math.min(min, max * 0.6), dir: fwd(c.yaw), rng: c.rng, strict: true, wiggle: 0 });
  if (!way) return null;
  for (let i = 0; i < 12; i++) {
    const s = between(c.rng, min, Math.min(max, way.length));
    if (kit.bendAt(way, s, 18) > 0.08) continue;
    const q = way.sample(s), k = kerbAt(c, q.at, [q.dx, q.dz], roomy);
    if (k) return k;
  }
  return null;
}

export function kerbNear(c: Around, min: number, max: number, roomy = false): Kerb | null {
  for (let i = 0; i < 16; i++) {
    const guess = add(c.at, fwd(c.yaw + (c.rng() * 2 - 1) * (i < 6 ? 0.7 : 1.6)), between(c.rng, min, max));
    const h = c.sites.geo.nearestRoad(guess[0], guess[1], 40, isStreet);
    if (!h) continue;
    const sgn = h.road.oneway || (c.at[0] - h.x) * -h.dz + (c.at[1] - h.z) * h.dx >= 0 ? 1 : -1;
    const k = kerbAt(c, [h.x, h.z], [h.dx * sgn, h.dz * sgn], roomy);
    if (k && dist(k.walk, c.at) > min * 0.7 && dist(k.walk, c.at) < max * 1.3 && Math.abs(wrapAngle(kit.yawTo(c.at, k.walk) - c.yaw)) < (i < 6 ? 0.9 : 1.8)) return k;
  }
  return null;
}

export function kerbAt(c: Around, p: XZ, dir: XZ, roomy = false): Kerb | null {
  const geo = c.sites.geo, hits = geo.roadsNear(p[0], p[1], 4, isStreet);
  const h = hits.find((q) => Math.abs(q.dx * dir[0] + q.dz * dir[1]) > 0.9);
  if (!h) return null;
  const r = h.road, sgn = h.dx * dir[0] + h.dz * dir[1] > 0 ? 1 : -1;
  if (r.bridge || (r.oneway && sgn < 0) || r.width < (roomy ? 6.5 : 5.5) || !c.sites.inBounds([h.x, h.z], 40)) return null;
  const at: XZ = [h.x, h.z], d: XZ = [h.dx * sgn, h.dz * sgn], rt: XZ = [-d[1], d[0]];
  if (roadLength(r) > 45 && (!walkRoad(r, h.seg, at, 16) || !walkRoad(r, h.seg, at, -16))) return null;
  if (geo.roadsNear(at[0], at[1], 16, isStreet).some((o) => o.road !== r && Math.abs(o.dx * d[0] + o.dz * d[1]) < 0.7 && o.dist < 14)) return null;
  const half = r.width / 2, park = add(at, rt, Math.max(0.5, half - 1.25));
  const lane = add(at, rt, r.oneway ? half * 0.4 : half / 2);
  if (c.taken?.(park, 7) || c.taken?.(add(park, d, 5), 5) || c.taken?.(add(park, d, -5), 5)) return null;
  for (const o of [1.6, 2.4, 1.1]) {
    const walk = add(at, rt, half + o);
    if (c.sites.blocked(walk, 0.5) || c.taken?.(walk, 1.2)) continue;
    if (geo.roadsNear(walk[0], walk[1], 15, isCarRoad).some((q) => q.dist < q.road.width / 2 + 0.4)) continue;
    return { park, lane, walk, yaw: yawFromDir(d[0], d[1]), road: r, center: at };
  }
  return null;
}


const decent = (s: Site) => !UNSUITABLE.test(s.name) && !SOLEMN.test(s.name) && !/child|elementary|daycare|preschool|funeral|hospital|wolfe school|academy$/i.test(s.name);

export function destination(c: Around, from: XZ, min: number, max: number, kinds: RegExp, sights = false): Site | null {
  const fits = (s: Site, k = 1) => { const d = dist(s.at, from); return d > min / k && d < max * k && decent(s); };
  if (sights) {
    for (const k of [1, 1.4]) {
      const l = c.sites.landmarks.filter((s) => fits(s, k));
      const known = l.filter((s) => s.known);
      if (known.length || l.length) return pick((known.length ? known : l).slice(0, 5), c.rng);
    }
  }
  for (const [k, re] of [[1, kinds], [1.5, kinds], [1.6, /./]] as [number, RegExp][]) {
    const l = c.sites.buildingsAround(from, min / k, max * k, re, 10).filter((s) => fits(s, k * 1.15));
    if (l.length) return pick(l, c.rng);
  }
  const l = c.sites.landmarks.filter((s) => fits(s, 2));
  return l.length ? pick(l, c.rng) : null;
}

export function footRoute(sites: Sites, from: XZ, to: XZ, route?: (a: XZ, b: XZ) => XZ[]): Path {
  const a: XZ = [from[0], from[1]], b: XZ = [to[0], to[1]];
  if (dist(a, b) < 220 && reachable(sites, a, b)) return line([a, b]);
  let pts = route?.(a, b) ?? [];
  if (pts.length < 2) {
    const p = sites.graph('bike').route(a, b);
    pts = p ? p.points.map((q) => q.at) : [];
  }
  return pts.length < 2 ? line([a, b]) : line([a, ...pts.filter((q, i) => (i === 0 ? dist(q, a) > 2 : true)), b]);
}
