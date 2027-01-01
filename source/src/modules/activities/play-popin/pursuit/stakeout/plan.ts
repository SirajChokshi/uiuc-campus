import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist, Path, type CoursePoint, type RoadGraph } from '../../../graph.ts';
import { runOut, snap } from '../../../packs/encounters/layout.ts';
import { local, type Rng, type Roads } from '../../../packs/jobs/roads.ts';
import { kit } from '../../../plan.ts';
import { isCarRoad } from '../../../sites.ts';
import type { Atlas, Place, Routes } from '../contract.ts';
import type { TailRules } from './rules.ts';

export interface Spot { at: XZ; yaw: number }
export interface StakePlan {
    start: Spot;
    post: Spot;
    street: string;
  route: Path;
    meet: string;
    partner: Spot | null;
}

const dot = (a: XZ, b: XZ, c: XZ) => ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / ((dist(a, b) * dist(b, c)) || 1);
const short = (n: string) => n.replace(/^(North|South|East|West) /, '').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd');

export function tidy(p: Path): Path {
  const pts: CoursePoint[] = [];
  for (const q of p.points) if (!pts.length || dist(pts[pts.length - 1].at, q.at) > 1) pts.push(q);
  while (pts.length > 2 && dot(pts[0].at, pts[1].at, pts[2].at) < -0.7) pts.splice(1, 1);
  while (pts.length > 2 && dot(pts[pts.length - 3].at, pts[pts.length - 2].at, pts[pts.length - 1].at) < -0.7) pts.splice(pts.length - 2, 1);
  return pts.length > 1 ? new Path(pts) : p;
}

export function drive(g: RoadGraph, a: XZ, b: XZ): Path | null {
  const s = snap(g, a), e = snap(g, b);
  if (!s || !e) return null;
  const limit = dist(a, b) * 1.8 + 250;
  let best: CoursePoint[] | null = null, low = Infinity;
  const open = (from: number, to: number) => g.nodes[from].edges.some((x) => x.to === to);
  for (const [n, d0, other] of [[s.b, s.db, s.a], [s.a, s.da, s.b]] as const) {
    if (!open(other, n)) continue;
    const t = g.tree(n, limit, undefined, 20);
    for (const [m, d1, next] of [[e.a, e.da, e.b], [e.b, e.db, e.a]] as const) {
      const c = t.cost.get(m);
      if (c === undefined || !open(m, next) || c + d0 + d1 >= low) continue;
      const ids = t.pathTo(m);
      if (ids[1] === other || ids[ids.length - 2] === next) continue;
      low = c + d0 + d1;
      best = [{ at: s.at, width: s.width }, ...ids.map((i) => ({ at: g.nodes[i].at, width: g.nodes[i].width })), { at: e.at, width: e.width }];
    }
  }
  return best ? tidy(new Path(best)) : null;
}

function walled(roads: Roads, p: Path, to = p.length) {
  for (let s = 0; s <= to; s += 5) { const q = p.sample(s).at; if (roads.sites.solidAt(q[0], q[1])) return true; }
  return false;
}

function shape(p: Path) {
  let turns = 0, hairpin = false;
  for (let s = 15; s < p.length - 15; s += 8) {
    const b = kit.bendAt(p, s, 14);
    if (b > 1.7) hairpin = true;
    if (b > 0.6) { turns++; s += 30; }
  }
  return { turns, hairpin };
}

function wayIn(roads: Roads, a: XZ, b: XZ): Path | null {
  let pts: XZ[] = [];
  try { pts = roads.router?.(a, b) ?? []; } catch { pts = []; }
  return pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 8 }))) : drive(roads.sites.graph('legal'), a, b);
}

function lane(roads: Roads, routes: Routes, p: Path, s: number): Spot {
  const q = routes.laneOn(p, s), c = p.sample(s);
  return dist(q.at, c.at) < 8 && !roads.sites.blocked(q.at, 0.5) ? q : { at: c.at, yaw: yawFromDir(c.dx, c.dz) };
}

function posts(roads: Roads, routes: Routes, route: Path, r: TailRules): { spot: Spot; score: number }[] {
  const sites = roads.sites, g = sites.graph('car'), a = route.sample(0).at, b = route.sample(25).at, l = dist(a, b) || 1;
  const back: XZ = [(a[0] - b[0]) / l, (a[1] - b[1]) / l], out: { spot: Spot; score: number }[] = [];
  for (const turn of [0, 1.2, -1.2]) {
    const c = Math.cos(turn), s = Math.sin(turn), dir: XZ = [back[0] * c - back[1] * s, back[0] * s + back[1] * c];
    const tail = runOut(g, a, { len: r.post + 50, min: 40, dir, rng: () => 0.5, wiggle: 0, away: b, centre: true });
    if (!tail) continue;
    const fwd = new Path([...tail.points].reverse());
    for (const m of [0, -10, 12, 26]) {
      const q = tail.length - (r.post + m);
      if (q < 0) continue;
      const at = fwd.sample(q).at, gap = dist(at, a);
      if (gap < r.near + 24 || gap > r.far - 25 || route.project(at).d < gap - 2 || walled(roads, tail, r.post + m)) continue;
      const hit = sites.geo.nearestRoad(at[0], at[1], 8, isCarRoad);
      if (!hit || hit.road.bridge || hit.road.kind === 'service') continue;
      const spot = lane(roads, routes, fwd, q);
      if (hit.road.oneway && -Math.sin(spot.yaw) * hit.dx - Math.cos(spot.yaw) * hit.dz < 0) { spot.yaw += Math.PI; spot.at = [at[0] * 2 - spot.at[0], at[1] * 2 - spot.at[1]]; }
      const score = (sites.clearLine(spot.at, a) ? 3 : 0) - Math.abs(m) / 20 - Math.abs(turn) - (kit.bendAt(fwd, q, 12) > 0.3 ? 2 : 0) - (hit.road.oneway ? 0.5 : 0);
      out.push({ spot, score });
    }
    if (out.some((o) => o.score > 2)) break;
  }
  return out.sort((x, y) => y.score - x.score);
}

function partnerSpot(roads: Roads, routes: Routes, route: Path): Spot | null {
  const end = route.sample(route.length), g = roads.sites.graph('legal');
  const on = runOut(g, end.at, { len: 40, min: 30, dir: [end.dx, end.dz], rng: () => 0.5, strict: true, centre: true });
  if (!on || on.length < 32 || kit.bendAt(on, 15, 12) > 0.3) return null;
  const spot = lane(roads, routes, on, 28);
  return dist(spot.at, end.at) > 22 ? spot : null;
}

export function planStakeout(atlas: Atlas, routes: Routes, place: Place, from: XZ, home: XZ, r: TailRules, rng: Rng): StakePlan | null {
  const roads = atlas.roads, sites = roads.sites, g = sites.graph('legal'), a = place.stop.center;
  if (g.empty) return null;
  const [lo, hi] = r.trip, mid = (lo + hi) / 2;
  let approach = wayIn(roads, from, a);
  if (approach) approach = tidy(new Path([{ at: from, width: 8 }, ...approach.points, { at: a, width: 8 }]));
  const tried: Place[] = [place], found: { plan: StakePlan; score: number }[] = [];
  const reach: [number, number] = atlas.big ? [lo * 0.9, hi * 1.05] : [lo * 2, hi * 2.4];
  const wayTo = (x: XZ, y: XZ, spare: boolean) => {
    const way = routes.way(x, y, 'direct'), own = !way || (spare && way.length > hi * 1.15) ? drive(g, x, y) : null;
    return way && (!own || own.length > way.length * 0.85) ? way : own;
  };
  const rate = (route: Path, liked: number) => {
    const L = route.length, { turns, hairpin } = shape(route), end = route.sample(L).at;
    return liked + rng() * 2.2 - (L < lo ? (lo - L) / 60 : L > hi ? (L - hi) / 35 : 0) - Math.abs(L - mid) / mid - Math.max(0, turns - 4) * 0.7 - (hairpin ? 8 : 0)
      - Math.max(0, dist(home, end) - 1000) / 150 - (dist(route.sample(0).at, end) < L * 0.4 ? 3 : 0);
  };
  const add = (route: Path, meet: string, post: Spot, score: number) => found.push({ score, plan: { start: lane(roads, routes, route, 0), post, street: short(sites.streetAt(post.at) ?? ''), route, meet, partner: null } });
  const usable = (p: Path, x: XZ) => p.length >= Math.min(150, lo * 0.5) && dist(p.sample(0).at, x) <= 40 && !walled(roads, p);

  const consider = (raw: Path | null, meet: string, liked: number) => {
    if (!raw) return;
    const route = tidy(raw);
    if (!usable(route, a)) return;
    const score = rate(route, liked);
    let best: Spot | null = null, top = -Infinity;
    for (const o of posts(roads, routes, route, r).slice(0, 3)) {
      const s = o.score + (approach ? (approach.project(o.spot.at).d < 15 ? 4 : -4) : 0);
      if (s > top) { top = s; best = o.spot; }
    }
    if (best) add(route, meet, best, score + top * 0.8);
    if (approach && approach.length > 30 && route.length > lo + r.post) {
      const cut = kit.trim(route, r.post + 5, route.length), post = lane(roads, routes, route, 0), c = cut.sample(0).at;
      if (dist(post.at, c) > r.near + 24 && cut.project(post.at).d > r.near + 20) add(cut, meet, post, rate(cut, liked) + (sites.clearLine(post.at, c) ? 4.5 : 2) - 0.8);
    }
  };
  const onward = () => {
    if (!approach) return;
    const head = approach.sample(Math.max(0, approach.length - 40)).at, l = dist(head, a) || 1;
    for (const turn of [0, 1.6, -1.6]) {
      const dx = (a[0] - head[0]) / l, dz = (a[1] - head[1]) / l, c = Math.cos(turn), s = Math.sin(turn);
      const p = runOut(g, a, { len: mid + 40, min: lo * 0.7, dir: [dx * c - dz * s, dx * s + dz * c], rng, wiggle: 0.15, away: head, centre: true });
      if (!p) continue;
      const end = p.sample(p.length).at;
      const near = atlas.places.filter((q) => q.name !== place.name && dist(q.stop.center, end) < 160).sort((x, y) => dist(x.stop.center, end) - dist(y.stop.center, end))[0];
      const street = sites.streetAt(end);
      consider(p, near ? near.name : street ? short(street) : 'the meetup', 0);
    }
  };

  for (let i = 0; i < 6; i++) {
    const m = atlas.pick('meetup', a, reach, rng, tried, home);
    if (!m) break;
    tried.push(m);
    if (m.name === place.name || dist(m.stop.center, a) < 120) continue;
    consider(wayTo(a, m.stop.center, i < 3), m.name, 1.5);
  }
  const best = () => found.sort((x, y) => y.score - x.score)[0];
  if (!best() || best().score < 3) onward();
  best();
  let plan = found[0]?.plan;
  for (const f of found.slice(0, 4)) {
    const w = wayIn(roads, from, f.plan.post.at);
    if (!w || w.project(f.plan.start.at).d > r.near + 15) { plan = f.plan; break; }
  }
  if (!plan) return null;
  plan.partner = partnerSpot(roads, routes, plan.route);
  return plan;
}

export function kerbside(roads: Roads, car: Spot, half: number): XZ | null {
  const s = roads.sites;
  for (const [f, side] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const door = local(car.at, car.yaw, 0.3, side * (half + 0.7)), p = local(car.at, car.yaw, f * 3.2, side * (half + 2.2));
    if (!s.blocked(p, 0.5) && !s.blocked(door, 0.3) && s.clearLine(door, p) && !s.fenced(door, p)) return p;
  }
  return null;
}
