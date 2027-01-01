import type { XZ } from '../../../../core/data.ts';
import { legAt } from '../../bugtraffic/site.ts';
import { clamp, dist, isStreet, Path, type Edge, type RoadGraph, type Snap } from '../../nav.ts';
import { Field, type Wayin } from './approach.ts';
import { between, chanceAt, type Exit, type Route } from './routes.ts';
import { AIM, NOTICE, RUN_IN } from './tuning.ts';

export type Approach = 'headon' | 'side';

export interface Spot {
  R: Route; s: number; x: number; z: number; dx: number; dz: number;
  snap: Snap & { fwd: boolean };
  due: number;
  score: number;
  out: Exit | null;
  name?: string;
  reuse?: boolean;
}

export interface Runner<U> { u: U; snap: Snap; speed: number; face?: XZ }

export interface Plan<U> {
  spot: Spot; how: Approach;
  u: U | null;
  from: Snap; way: Wayin;
  pts: XZ[];
  join: number;
}

const ONWARD = 90;
export const MOUTH = 13;

const flat = (e: Edge) => isStreet(e.road) && !e.road.tunnel && !e.road.bridge;

export function waysOut(R: Route, s0: number, s: number, speed: number) {
  const lo = s0 + Math.max(30, speed * 1.8);
  return R.ways.filter((w) => w.s >= lo && w.s <= s - 25 && !(w.e.road.oneway && !w.fwd));
}

function spotAt(R: Route, s: number, due: number, score: number, out: Exit | null, name?: string): Spot {
  const q = R.path.at(Math.max(0, s - 6)), r = R.path.at(s), l = dist(q.x, q.z, r.x, r.z) || 1;
  return { R, s, x: r.x, z: r.z, dx: (r.x - q.x) / l, dz: (r.z - q.z) / l, snap: legAt(R, s), due, score, out, name };
}

export function spots(R: Route, s0: number, speed: number, taken: XZ[] = [], need = true, several = false): Spot[] {
  const v = Math.max(10, speed), lo = s0 + Math.max(95, v * (NOTICE + 0.5)), hi = Math.min(R.path.len - 5, s0 + clamp(v * (several ? 13 : 11), 220, several ? 300 : 280));
  const out: Spot[] = [];
  const consider = (s: number, junction: boolean) => {
    if (s < lo || s > hi) return;
    const q = R.path.at(s);
    if (taken.some((t) => dist(t[0], t[1], q.x, q.z) < 70)) return;
    const snap = legAt(R, Math.max(0, s - 2));
    if (!flat(snap.edge)) return;
    const ways = waysOut(R, s0, s, v);
    if (need && !ways.length) return;
    const due = (s - s0) / v, last = ways[ways.length - 1] ?? null;
    const here = R.ways.find((w) => Math.abs(w.s - s) < 20 && w.name && w.name !== snap.edge.road.name);
    const score = chanceAt(R, s) * 6 - Math.abs(due - AIM) * 0.4 + (junction ? 0.8 : 0) + (last ? 1 : 0) + (several && ways.length > 1 ? 3 : 0) + (snap.edge.road.width >= 8 ? 0.4 : 0);
    out.push(spotAt(R, s, due, score, last, here?.name ?? snap.edge.road.name));
  };
  for (const [, s] of R.nodes) consider(s, true);
  for (let s = lo + 10; s <= hi; s += 40) if (!R.nodes.some((n) => Math.abs(n[1] - s) < 30)) consider(s, false);
  out.sort((a, b) => b.score - a.score);
  const kept: Spot[] = [];
  for (const o of out) if (!kept.some((k) => Math.abs(k.s - o.s) < 35)) kept.push(o);
  return kept;
}

export function coverSpot(R: Route, s0: number, speed: number, taken: XZ[] = []): Spot | null {
  const v = Math.max(10, speed);
  let s = Math.max(R.fork + 70, s0 + Math.max(90, v * NOTICE));
  const j = R.nodes.find((n) => n[1] > s - 15 && n[1] < s + 60);
  if (j) s = j[1];
  if (s > R.path.len - 5) return null;
  const q = R.path.at(s);
  if (taken.some((t) => dist(t[0], t[1], q.x, q.z) < 90)) return null;
  const snap = legAt(R, s - 2);
  if (!flat(snap.edge)) return null;
  const here = R.ways.find((w) => Math.abs(w.s - s) < 20 && w.name);
  return spotAt(R, s, (s - s0) / v + 1.5, 0, null, here?.name ?? snap.edge.road.name);
}

export const eta = (len: number, speed: number) => len / RUN_IN + (speed < 6 ? 1.2 : 0.3);

export interface Offer {
  hidden?: (s: Snap) => boolean;
  headon: boolean;
}

export function plan<U>(G: RoadGraph, spot: Spot, s0: number, runners: Runner<U>[], o: Offer): Plan<U> | null {
  const R = spot.R, barred = new Set<Edge>();
  for (const L of R.legs) if (L.at < spot.s - 1 && L.e !== spot.snap.edge) barred.add(L.e);
  const goal = spot.snap, behind = goal.fwd ? goal.s : goal.edge.len - goal.s;
  const F = new Field(G, goal, Math.min(420, spot.due * RUN_IN + 20), barred);
  const fromBehind = (w: Wayin) => {
    if (behind < 3 || w.pts.length < 2) return false;
    const a = w.pts[w.pts.length - 2], b = w.pts[w.pts.length - 1], l = dist(a[0], a[1], b[0], b[1]) || 1;
    return ((b[0] - a[0]) * spot.dx + (b[1] - a[1]) * spot.dz) / l > 0.6;
  };
  const kind = (w: Wayin): Approach | null => {
    if (w.len < 25 || fromBehind(w)) return null;
    const P = new Path(w.pts), a = P.at(Math.max(0, P.len - 18)), d = a.dx * spot.dx + a.dz * spot.dz;
    if (d > 0.5) return null;
    if (d < -0.75) {
      if (legAt(R, Math.max(0, spot.s - 15)).edge.road.width < 7.5) return null;
      const q = R.path.project(a.x, a.z, spot.s, 40);
      return q.d < 8 ? 'headon' : 'side';
    }
    return 'side';
  };
  let best: { u: U | null; from: Snap; way: Wayin; how: Approach; k: number } | null = null;
  const weigh = (u: U | null, from: Snap, way: Wayin | null, speed: number, bonus: number) => {
    if (!way) return;
    const t = eta(way.len, speed), slack = spot.due - t;
    if (slack < 0.3) return;
    const how = kind(way);
    if (!how) return;
    const k = bonus - Math.abs(slack - 2) * 0.4 + ((how === 'headon') === o.headon ? 2 : 0);
    if (!best || k > best.k) best = { u, from, way, how, k };
  };
  for (const r of runners) {
    if (eta(F.far(r.snap, r.face), r.speed) > spot.due) continue;
    weigh(r.u, r.snap, F.way(r.snap, r.face), r.speed, 3);
  }
  if (!best && o.hidden) {
    const want = clamp((spot.due - 2.5) * 16, 45, 150);
    const list = F.spots(35, Math.min(220, spot.due * RUN_IN - 10)).map((s) => {
      const q = R.path.project(s.x, s.z, spot.s, 260), on = q.d < 10 && q.s > spot.s + 20;
      return { s, k: Math.abs(F.far(s) - want) / 30 - ((on === o.headon) ? 2 : 0) };
    }).sort((a, b) => a.k - b.k);
    let tried = 0, found = 0;
    for (const { s } of list) {
      if (++tried > 24 || found >= 3) break;
      if (!o.hidden(s)) continue;
      found++;
      weigh(null, s, F.way(s), 12, 0);
    }
  }
  if (!best) return null;
  const { u, from, way, how } = best as { u: U | null; from: Snap; way: Wayin; how: Approach };
  const on = between(R.path, spot.s, Math.max(s0, spot.s - ONWARD, R.fork ? R.fork + 10 : 0));
  const floor = spot.out ? spot.out.s + 15 : 0;
  const reachOn = how === 'headon' && floor > spot.s - ONWARD ? between(R.path, spot.s, Math.min(spot.s - 20, floor)) : on;
  return { spot, how, u, from, way, pts: [...way.pts, ...reachOn.slice(1)], join: way.len };
}
