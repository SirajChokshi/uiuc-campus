import type { XZ } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';
import { describeSpot, type Gazetteer } from '../../packs/explore/gazetteer.ts';
import { isWalkable } from '../../sites.ts';
import { along, bearing, gap, shuffle, turn } from '../../packs/explore/rules.ts';
import { homeTime, type Form, legTime, parPoints, RIVAL, SCORE, SHADOW, worth, type Mode, type Priced } from './rules.ts';

export interface Flag extends Priced { where: string; code: number }
export interface Leg { from: XZ; flag: Flag; way: number; alt?: Flag; decoy?: Flag; post?: XZ;   blunder?: boolean; form?: Form }
export interface Course { mode: Mode; start: XZ; flags: Flag[]; legs: Leg[]; clock: number; par: number; silver: number; gold: number; most: number }

const staged = new WeakMap<Gazetteer, ReturnType<typeof boundsOf>[]>();
function terraced(G: Gazetteer, [x, z]: XZ) {
  let l = staged.get(G);
  if (!l) staged.set(G, (l = G.sites.buildings.filter((b) => b.landmark).map((b) => boundsOf(b.polygon[0]))));
  return l.some((b) => x > b.minX - 10 && x < b.maxX + 10 && z > b.minZ - 10 && z < b.maxZ + 10);
}

class Ground {
  G: Gazetteer; start: XZ; rng: () => number;
  used: Flag[] = []; loose = false;
  reach: (p: XZ) => number;
  private codes = new Set<number>();
  constructor(G: Gazetteer, start: XZ, rng: () => number) { this.G = G; this.start = start; this.rng = rng; this.reach = G.sites.graph('walk').reachFrom(start, 900); }
  way(a: XZ, b: XZ, reach = a === this.start ? this.reach : this.G.sites.graph('walk').reachFrom(a, 700)) {
    const d = gap(a, b);
    if (this.G.walkable(a, b)) return d;
    const w = reach(b);
    return Number.isFinite(w) ? Math.max(d, (d + w) / 2) : d * 1.5;
  }
  ok(p: XZ) {
    const G = this.G, S = G.sites;
    if (this.loose) return G.free(p, 2) && !G.awkward(p) && G.reachable(p) && this.reach(p) < 800;
    if (!G.free(p, 4) || G.awkward(p) || this.reach(p) >= 800 || terraced(G, p) || S.fenceNear(p, 6) < 6 || S.geo.roadsNear(p[0], p[1], 15, (q) => !!q.layer || !!q.bridge).length) return false;
    if (S.graph('walk').empty) return true;
    const h = S.geo.nearestRoad(p[0], p[1], G.big ? 22 : 60, (r) => isWalkable(r) && r.kind !== 'service' && r.kind !== 'steps');
    return !!h && Math.abs(S.geo.height(p[0], p[1]) - S.geo.height(h.x, h.z)) < 1.5 && G.walkable(p, [h.x, h.z]);
  }
  code() { let c; do c = 31 + Math.floor(this.rng() * 160); while (this.codes.has(c)); this.codes.add(c); return c; }

  find(from: XZ, aim: number, spread: number, lo: number, hi: number, o: { range?: number; apart?: number; clear?: number; not?: (p: XZ) => boolean } = {}): Flag | null {
    let best: { at: XZ; where: string; s: number } | null = null;
    const apart = o.apart ?? 45;
    for (let k = 0; k < 80; k++) {
      const wide = k > 40 ? 180 : spread, at = along(from, aim + (this.rng() - 0.5) * 2 * wide, lo + this.rng() * (hi - lo));
      if (gap(at, this.start) > (o.range ?? 320) || this.used.some((u) => gap(u.at, at) < apart) || !this.ok(at) || (k < 60 && !this.loose && o.not?.(at))) continue;
      const where = describeSpot(this.G.sites, at) ?? (k > 60 ? 'Out in the open' : undefined);
      if (!where) continue;
      const s = (this.G.walkable(from, at) ? o.clear ?? 1 : 0) + (/ side of| corner of/.test(where) ? 1 : 0) - (this.used.some((u) => u.where === where) ? 3 : 0) + this.rng();
      if (!best || s > best.s) best = { at, where, s };
      if ((k > 8 && best.s > 2) || k > 40) break;
    }
    if (!best) return null;
    const f = { at: best.at, where: best.where, code: this.code(), points: 0 };
    this.used.push(f);
    return f;
  }
  extras: XZ[] = [];
  near(p: XZ, lo: number, hi: number, aim = this.rng() * 360, spread = 180, avoid: XZ[] = []): XZ | null {
    for (let k = 0; k < 32; k++) {
      const q = along(p, aim + (this.rng() - 0.5) * 2 * (k > 18 ? 180 : spread), lo + this.rng() * (hi - lo));
      if (avoid.every((a) => gap(a, q) > 18) && this.extras.every((a) => gap(a, q) > 30) && this.ok(q) && (this.loose || this.G.walkable(p, q))) return q;
    }
    return null;
  }
  decoy(f: Flag, from: XZ, lo = 22, hi = 38): Flag | undefined {
    const q = this.near(f.at, lo, hi, this.rng() * 360, 180, [from, ...this.used.map((u) => u.at)]);
    return q && gap(q, from) > 35 && this.used.every((u) => u === f || gap(u.at, q) > 32) ? { at: q, where: f.where, code: this.code(), points: 0 } : undefined;
  }
}

function scoreCourse(g: Ground): Course | null {
  const spin = g.rng() * 360, rings: [number, number][] = [[50, 75], [55, 80], [85, 115], [85, 115], [120, 150], [120, 150], [160, 200], [160, 200]];
  const order = [0, 4, 2, 6, 1, 5, 3, 7];
  order.forEach((r, i) => {
    const [lo, hi] = rings[r];
    const f = g.find(g.start, spin + i * 45, 26, lo, hi, { apart: 40, clear: 1.5, not: (p) => g.way(g.start, p) > hi * 1.5 + 20 });
    if (f) { f.back = g.way(g.start, f.at); f.points = worth(f.back); }
  });
  const flags = g.used;
  if (flags.length < 5) return null;
  const mid = flags.filter((f) => f.points === 20 || f.points === 30);
  const flash = mid[Math.floor(g.rng() * mid.length)] ?? flags[0];
  flash.extra = SCORE.flash; flash.until = Math.ceil(homeTime(flash, g.start) * 1.5 + 12);
  const most = flags.reduce((t, f) => t + f.points + (f.extra ?? 0), 0);
  const par = Math.max(40, parPoints(g.start, flags, SCORE.clock));
  const gold = Math.round((par * 0.72) / 5) * 5;
  return { mode: 'score', start: g.start, flags, legs: [], clock: SCORE.clock, par, gold, silver: Math.round((gold * 0.6) / 5) * 5, most };
}

const onward = (g: Ground, cur: XZ, heading: number, i: number, n: number) => (i === 0 ? heading : i >= n - 2 ? bearing(cur, g.start) : heading + 55);

function rivalCourse(g: Ground): Course | null {
  const legs: Leg[] = [], n = 4, blunder = 1 + Math.floor(g.rng() * 3);
  const forms = shuffle<Form>(['flying', 'winded', 'steady', 'steady'], g.rng);
  if (forms[0] === 'flying') [forms[0], forms[3]] = [forms[3], forms[0]];
  let cur = g.start, heading = g.rng() * 360, side = g.rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const aim = onward(g, cur, heading, i, n), from = cur, reach = g.G.sites.graph('walk').reachFrom(from, 500);
    const far = (k: number) => (p: XZ) => g.way(from, p, reach) > gap(from, p) * k + 15;
    const flag = g.find(from, aim + side * 30, 35, 90, 130, { clear: 1.5, not: far(1.4) });
    if (!flag) break;
    const b = bearing(from, flag.at), way = g.way(from, flag.at, reach);
    const alt = g.find(from, b - side * 75, 30, 60, 90, { clear: 1.5, not: (p) => Math.abs(turn(b, bearing(from, p))) < 40 || g.way(from, p, reach) > way });
    if (!alt) { g.used.pop(); break; }
    flag.points = RIVAL.rich; alt.points = RIVAL.safe;
    const decoy = i === blunder ? g.decoy(flag, from, 30, 45) : undefined;
    legs.push({ from, flag, alt, decoy, blunder: !!decoy, way, form: decoy ? 'flying' : forms[i] });
    heading = bearing(from, flag.at); cur = flag.at; side = -side;
  }
  if (legs.length < 3) return null;
  const par = legs.reduce((t, l) => t + legTime(l.way) * 1.15 + 6, 0), most = legs.length * RIVAL.rich;
  return { mode: 'rival', start: g.start, flags: legs.flatMap((l) => [l.flag, l.alt!]), legs, par, clock: Math.ceil(par * 2.2 + 20), most, gold: most - 10 * Math.ceil(legs.length / 2), silver: legs.length * 15 };
}

function lineCourse(g: Ground, mode: 'drift' | 'shadow'): Course | null {
  const legs: Leg[] = [], n = 4;
  let cur = g.start, heading = g.rng() * 360;
  for (let i = 0; i < n; i++) {
    const from = cur, reach = g.G.sites.graph('walk').reachFrom(from, 500);
    const flag = g.find(from, onward(g, cur, heading, i, n), 60, 90, 140, { clear: mode === 'drift' ? 1.5 : 0.3, not: (p) => g.extras.some((q) => gap(q, p) < 40) || g.way(from, p, reach) > gap(from, p) * 1.6 + 15 });
    if (!flag) break;
    const leg: Leg = { from, flag, way: g.way(from, flag.at, reach) }, b = bearing(from, flag.at), d = gap(from, flag.at);
    if (mode === 'shadow') {
      flag.points = SHADOW.full;
      const q = g.near(along(from, b, d * 0.6), 18, 32, b + (g.rng() < 0.5 ? 90 : -90), 50, [from, ...g.used.map((u) => u.at)]);
      if (q) leg.decoy = { at: q, where: flag.where, code: g.code(), points: 0 };
    } else {
      flag.points = 25;
      if (i > 0) leg.decoy = g.decoy(flag, from);
      if (i % 2 === 1 || i === 2) leg.post = g.near(along(from, b, d * 0.45), 25, 45, b + (g.rng() < 0.5 ? 90 : -90), 50, [from, ...g.used.map((u) => u.at)]) ?? undefined;
    }
    if (leg.decoy) g.extras.push(leg.decoy.at);
    if (leg.post) g.extras.push(leg.post);
    legs.push(leg); heading = b; cur = flag.at;
  }
  if (legs.length < 3) return null;
  const par = legs.reduce((t, l) => t + legTime(l.way) * (mode === 'drift' ? 1.05 : 1.35) + (mode === 'drift' ? 4 : 8), 0), most = legs.length * 25;
  return { mode, start: g.start, flags: legs.map((l) => l.flag), legs, par, clock: Math.ceil(par * (mode === 'drift' ? 2.8 : 2.1) + 20), most, gold: most - (SHADOW.full - SHADOW.shared), silver: Math.round(most * 0.6) };
}

export function layOut(G: Gazetteer, start: XZ, mode: Mode, rng: () => number): Course | null {
  const make = (loose: boolean) => {
    const g = new Ground(G, start, rng); g.loose = loose;
    switch (mode) {
      case 'score': return scoreCourse(g);
      case 'rival': return rivalCourse(g);
      case 'drift': case 'shadow': return lineCourse(g, mode);
      default: { const never: never = mode; return never; }
    }
  };
  const c = make(false);
  if (c && (mode === 'score' || c.legs.length >= 4)) return c;
  const d = make(true);
  return d && (!c || d.flags.length > c.flags.length) ? d : c;
}
