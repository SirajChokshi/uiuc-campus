import type { Road, XZ } from '../../../../core/data.ts';
import type { Way } from '../../bugtraffic/site.ts';
import { clamp, dist, edgePoint, isStreet, Path, type Edge, type RoadGraph, type Snap } from '../../nav.ts';

export interface Exit {
  s: number; node: number; x: number; z: number;
  e: Edge; fwd: boolean;
  side: number;
  p: number;
  name?: string;
}

export interface Route extends Way {
  weight: number;
  keep: [number, number][];
  ways: Exit[];
  fork: number;
  nodes: [number, number][];
}

export interface Habit {
  held: number;
  restless: number;
  last: number;
  avoid: XZ[];
  lean?: number;
  straight?: boolean;
}

export const PLAIN: Habit = { held: 0, restless: 0, last: 0, avoid: [] };

interface Leg { e: Edge; fwd: boolean; s0: number; at: number; len: number }
interface Arm { e: Edge; fwd: boolean; dot: number; side: number; reach: number }

const RANK: Partial<Record<Road['kind'], number>> = { primary: 1.5, secondary: 1.35, tertiary: 1.15, residential: 0.7 };
const rank = (r: Road) => RANK[r.kind] ?? 0.5;
const usable = (e: Edge) => isStreet(e.road) && !e.road.tunnel;

function heading(e: Edge, fwd: boolean, atEnd: boolean, d = 10): XZ {
  const k = Math.min(d, e.len), s = atEnd === fwd ? e.len : 0, o = s ? e.len - k : k;
  const A = edgePoint(e, atEnd ? o : s), B = edgePoint(e, atEnd ? s : o), l = dist(A.x, A.z, B.x, B.z) || 1;
  return [(B.x - A.x) / l, (B.z - A.z) / l];
}

const reaches = new WeakMap<RoadGraph, Map<number, number>>();

function reach(G: RoadGraph, e0: Edge, fwd0: boolean) {
  let memo = reaches.get(G);
  if (!memo) reaches.set(G, (memo = new Map()));
  const key = e0.id * 2 + (fwd0 ? 1 : 0), had = memo.get(key);
  if (had !== undefined) return had;
  let e = e0, fwd = fwd0, len = e.len;
  for (let i = 0; i < 12 && len < 120; i++) {
    const n = fwd ? e.b : e.a;
    let next: Edge | null = null, count = 0;
    for (const o of G.nodes[n].edges) if (o !== e && usable(o)) { count++; next = o; }
    if (!next) break;
    if (count > 1) { len = 120; break; }
    e = next; fwd = e.a === n; len += e.len;
  }
  memo.set(key, len);
  return len;
}

function arms(G: RoadGraph, e: Edge, fwd: boolean): Arm[] {
  const n = fwd ? e.b : e.a, [hx, hz] = heading(e, fwd, true), out: Arm[] = [];
  for (const o of G.nodes[n].edges) {
    if (o === e || !usable(o)) continue;
    const f = o.a === n, [ux, uz] = heading(o, f, false), dot = hx * ux + hz * uz;
    if (dot < -0.45) continue;
    out.push({ e: o, fwd: f, dot, side: -ux * hz + uz * hx > 0 ? 1 : -1, reach: reach(G, o, f) });
  }
  return out;
}

function chances(G: RoadGraph, e: Edge, n: number, list: Arm[], s: number, H: Habit, first: boolean): number[] {
  if (list.length === 1) return [1];
  const steady = 1 + clamp(H.held / 6, 0, 1.5), itchy = 1 + H.restless * 2.5, N = G.nodes[n];
  let sum = 0;
  const w = list.map((a) => {
    const r = a.e.road, turn = a.dot < 0.7;
    let k = turn ? 0.12 * itchy : (0.5 + a.dot) * steady;
    if (r.name && r.name === e.road.name) k *= turn ? 2 : 1.4;
    k *= rank(r);
    if (r.oneway && !a.fwd) k *= 0.35;
    if (a.reach < 70) k *= 0.1;
    if (turn && first) {
      if (H.last && a.side !== H.last) k *= 1 + H.restless * 0.6;
      if (H.lean && s < 45 && Math.sign(H.lean) === a.side) k *= 1 + Math.abs(H.lean) * 8;
    }
    if (H.avoid.length && s < 250) {
      const [ux, uz] = heading(a.e, a.fwd, false), x = N.x + ux * 60, z = N.z + uz * 60;
      for (const [ax, az] of H.avoid) if (dist(ax, az, x, z) < 45) { k *= 0.6; break; }
    }
    sum += k;
    return k;
  });
  return w.map((k) => k / sum);
}

interface Draft { legs: Leg[]; pts: XZ[]; keep: [number, number][]; ways: Exit[]; nodes: [number, number][]; mass: number; fork: number; at: number }

function extend(D: Draft, e: Edge, fwd: boolean, s0: number) {
  const len = fwd ? e.len - s0 : s0;
  D.legs.push({ e, fwd, s0, at: D.at, len });
  const n = e.pts.length;
  for (let i = 0; i < n; i++) {
    const j = fwd ? i : n - 1 - i;
    if (fwd ? e.cum[j] > s0 + 0.01 : e.cum[j] < s0 - 0.01) D.pts.push(e.pts[j]);
  }
  D.at += len;
}

const copy = (D: Draft, fork: number, mass: number): Draft => ({ legs: D.legs.slice(), pts: D.pts.slice(), keep: [...D.keep, [fork, mass]], ways: D.ways.slice(), nodes: D.nodes.slice(), mass, fork, at: D.at });

function walk(G: RoadGraph, D: Draft, e: Edge, fwd: boolean, s0: number, max: number, H: Habit, sprouts: Draft[] | null) {
  let first = true;
  const seen = new Set<number>(D.nodes.map((q) => q[0]));
  for (let i = 0; i < 90; i++) {
    extend(D, e, fwd, s0);
    if (D.at >= max) break;
    const n = fwd ? e.b : e.a;
    if (seen.has(n)) break;
    seen.add(n);
    const list = arms(G, e, fwd);
    if (!list.length) break;
    const p = chances(G, e, n, list, D.at, H, first && !!sprouts);
    let b = 0;
    for (let k = 1; k < list.length; k++) if (H.straight ? list[k].dot > list[b].dot : p[k] > p[b]) b = k;
    if (H.straight && list[b].dot < 0.6) break;
    if (list.length > 1) {
      const N = G.nodes[n];
      D.nodes.push([n, D.at]);
      for (let k = 0; k < list.length; k++) {
        const a = list[k];
        if (k === b || a.reach < 70) continue;
        if (sprouts && D.at < max * 0.6 && D.mass * p[k] > 0.02) {
          const S = copy(D, D.at, D.mass * p[k]);
          const m = list[b];
          S.ways.push({ s: D.at, node: n, x: N.x, z: N.z, e: m.e, fwd: m.fwd, side: -a.side, p: p[b], name: m.e.road.name });
          walk(G, S, a.e, a.fwd, a.fwd ? 0 : a.e.len, Math.min(max, D.at + 260), H, null);
          if (S.at - S.fork > 80) sprouts.push(S);
        }
        D.ways.push({ s: D.at, node: n, x: N.x, z: N.z, e: a.e, fwd: a.fwd, side: a.side, p: p[k], name: a.e.road.name });
      }
      D.mass *= p[b];
      D.keep.push([D.at, D.mass]);
      first = false;
    }
    e = list[b].e; fwd = list[b].fwd; s0 = fwd ? 0 : e.len;
  }
}

function finish(D: Draft): Route {
  const exits: number[] = [];
  for (const w of D.ways) if (!exits.length || w.s - exits[exits.length - 1] > 25) exits.push(w.s);
  return { path: new Path(D.pts), legs: D.legs, exits, weight: 0, keep: D.keep, ways: D.ways, fork: D.fork, nodes: D.nodes };
}

export function chanceAt(R: Route, s: number) {
  let k = R.keep[0][1];
  for (const [at, c] of R.keep) { if (at > s) break; k = c; }
  return k;
}

export function predict(G: RoadGraph, from: Snap, fwd: boolean, max: number, H: Habit = PLAIN, most = 3, after = 0): Route[] {
  const D: Draft = { legs: [], pts: [[from.x, from.z]], keep: [[0, 1]], ways: [], nodes: [], mass: 1, fork: 0, at: 0 };
  const sprouts: Draft[] = [];
  walk(G, D, from.edge, fwd, from.s, max, H, sprouts);
  if (D.pts.length < 2) return [];
  const main = finish(D), out = [main], look = Math.min(main.path.len, 200);
  const scores = [chanceAt(main, look)];
  const cands = sprouts.map(finish).map((R) => ({ R, k: chanceAt(R, Math.min(R.path.len, look)) })).sort((a, b) => b.k - a.k);
  const ends: XZ[] = [];
  const tip = (R: Route): XZ => { const q = R.path.at(Math.min(R.path.len, Math.max(R.fork + 100, 0))); return [q.x, q.z]; };
  for (const { R, k } of cands) {
    if (out.length >= most) break;
    if (R.fork < after) continue;
    const t = tip(R);
    if (main.path.project(t[0], t[1], 0, main.path.len).d < 50 || ends.some((o) => dist(o[0], o[1], t[0], t[1]) < 80)) continue;
    out.push(R); scores.push(k); ends.push(t);
  }
  const sum = scores.reduce((a, b) => a + b, 0) || 1;
  out.forEach((R, i) => { R.weight = scores[i] / sum; });
  return out;
}

export function between(P: Path, a: number, b: number): XZ[] {
  a = clamp(a, 0, P.len); b = clamp(b, 0, P.len);
  const A = P.at(a), B = P.at(b), out: XZ[] = [[A.x, A.z]], lo = Math.min(a, b), hi = Math.max(a, b), mid: XZ[] = [];
  for (let i = 0; i < P.pts.length; i++) if (P.cum[i] > lo + 0.5 && P.cum[i] < hi - 0.5) mid.push(P.pts[i]);
  if (b < a) mid.reverse();
  out.push(...mid, [B.x, B.z]);
  return out;
}

export class Habits {
  readonly now: Habit = { held: 0, restless: 0, last: 0, avoid: [], lean: 0 };
  before = 0;
  private dir: XZ | null = null;
  get prior() { return this.now.held < 3 ? this.before : this.now.restless; }
  reset() { this.before = 0; Object.assign(this.now, { held: 0, restless: 0, last: 0, lean: 0 }); this.now.avoid = []; this.dir = null; }

  see(dt: number, dx: number, dz: number, fx: number, fz: number) {
    const H = this.now;
    H.lean = clamp((-fx * dz + fz * dx) * 4, -1, 1);
    H.restless = Math.max(0, H.restless - dt / 40);
    if (!this.dir) this.dir = [dx, dz];
    const [ax, az] = this.dir;
    if (ax * dx + az * dz < 0.6) {
      H.last = -dx * az + dz * ax > 0 ? 1 : -1;
      this.before = H.restless;
      H.restless = Math.min(1, H.restless + (H.held < 10 ? 0.45 : 0.1));
      H.held = 0;
      this.dir = [dx, dz];
    } else {
      H.held += dt;
      const x = ax + (dx - ax) * Math.min(1, dt), z = az + (dz - az) * Math.min(1, dt), l = Math.hypot(x, z) || 1;
      this.dir = [x / l, z / l];
    }
  }
}
