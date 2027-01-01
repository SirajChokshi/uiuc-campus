import type { XZ } from '../../../core/data.ts';
import { queueOf } from '../behavior/lane.ts';
import { CAR, type Edge, type Lane, type LaneGraph } from '../graph.ts';
import { clamp, sample, wrap, yawOf } from '../path.ts';
import type { Agent, Body } from '../sim.ts';
import type { ChauffeurAsk, ChauffeurPlan } from './api.ts';
import { findTurn } from './about.ts';
import { behindBuses } from './buses.ts';
import { stoppable, type Berth, type Box, type Kerbs, type Size } from './kerb.ts';
import { COST, delay, span, TURN_SECS } from './pace.ts';
import { drivable, moveTo, Tree, upstream, type Found, type Goal, type Root } from './search.ts';

const P = sample(), Q = sample();
const WORTH = 8;
const TURNABLE = 7.5;

export interface Start { lane: Lane; s: number;   k: number; lead: number; v: number }
interface Way extends Root { lane: Lane; at: number; turn: boolean; lead: number;   on?: number }
interface Aim extends Goal { lane: Lane; at: number; side: 1 | -1 }
interface Quote { from: XZ; to: XZ; near?: XZ; trip: Trip; aim: Aim }

export interface Trip { plan: ChauffeurPlan; load?: number; edges: Edge[]; start: Lane; s: number; k: number; berth: Berth; on?: number;   marks: number[];   out?: boolean }

const frac = (l: Lane, s: number) => (s / l.len) * l.edge.lanes[0].len;
const unfrac = (l: Lane, s: number) => (s / l.edge.lanes[0].len) * l.len;

export function committed(a: Agent): Start {
  let k = a.lane.src ? 0 : -1;
  for (const l of a.held) k = Math.max(k, a.plan.indexOf(l.dst ?? l));
  k = a.lane.src || (a.held.length && a.v > 4) ? Math.min(k, a.plan.length - 1) : -1;
  if (k < 0) return { lane: a.lane, s: a.s, k, lead: 0, v: a.v };
  let lead = a.lane.len - a.s;
  for (let i = 0; i < k; i++) lead += a.plan[i].len;
  return { lane: a.plan[k], s: 0, k, lead, v: a.v };
}

export const turnable = (e: Edge) => !!e.rev && drivable(e.rev) && !e.internal && !e.roundabout && e.width >= TURNABLE && !e.road.bridge;

const heading = (l: Lane, s: number) => { l.path.at(s, Q); return yawOf(Q.dx, Q.dz); };
const apart = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function along(e: Edge, most: number) {
  const out = new Set<Edge>([e]);
  for (const fwd of [true, false]) {
    let cur = e, d = 0;
    while (d < most) {
      const c: Edge = cur;
      const next = fwd ? c.moves.find((m) => m.turn === 'straight' && drivable(m.to) && m.to.road.name === e.road.name)?.to
        : c.revMoves.find((u) => drivable(u) && u.road.name === e.road.name && moveTo(u, c)?.turn === 'straight');
      if (!next || out.has(next)) break;
      out.add(next); d += next.center.len; cur = next;
    }
  }
  return out;
}

export class Planner {
  private g: LaneGraph;
  readonly kerbs: Kerbs;
  private trees = new Map<string, Tree>();
  private aims = new Map<string, Aim[]>();
  private plans = new Map<string, { at: number; trip: Trip | null }>();
  private boxes: Box[] = [];
  private quotes: Quote[] = [];
  load = 1;

  constructor(g: LaneGraph, kerbs: Kerbs) { this.g = g; this.kerbs = kerbs; }

  origins(x: number, z: number, yaw: number | undefined): Start[] {
    for (const r of [25, 80, 250]) {
      const hits = this.g.near(x, z, r, CAR, (e) => drivable(e) && (r < 50 || (e.roam & CAR) !== 0));
      if (!hits.length) continue;
      const best = new Map<Edge, Start & { d: number }>();
      const street = hits.find((h) => h.lane.edge.rank >= 2);
      const skip = !!street && street.dist < hits[0].dist + 4;
      for (const h of hits) {
        if (h.dist > hits[0].dist + (yaw === undefined ? 8 : 14)) break;
        const e = h.lane.edge;
        if (skip && e.rank < 2) continue;
        if (!best.has(e)) best.set(e, { lane: h.lane, s: h.s, k: -1, lead: 0, v: 0, d: h.dist });
      }
      const out = [...best.values()];
      if (yaw === undefined) return out;
      const fit = (o: Start & { d: number }) => o.d + Math.abs(wrap(heading(o.lane, o.s) - yaw)) * 6;
      return [out.sort((a, b) => fit(a) - fit(b))[0]];
    }
    return [];
  }

  private meet(x: number, z: number): (Start & { cost: number })[] {
    const all = this.origins(x, z, undefined);
    const near = this.targets([x, z], undefined, undefined, 1);
    if (!near.length) return all.map((o) => ({ ...o, cost: 0 }));
    const low = Math.min(...near.map((q) => q.cost)), best = new Map<Edge, Aim>();
    for (const q of near) if (q.cost < low + 12 && q.cost < (best.get(q.e)?.cost ?? Infinity)) best.set(q.e, q);
    return [...best.values()].map((q) => ({ lane: q.lane, s: q.at, k: -1, lead: 0, v: 0, cost: Math.round((q.cost - low) * 1.5) }));
  }

  private recall(from: XZ, to: XZ | undefined, yaw: number | undefined) {
    for (let i = this.quotes.length - 1; i >= 0; i--) {
      const q = this.quotes[i];
      if (apart(q.from, from) > (to ? 100 : 15)) continue;
      if (to && apart(q.to, to) > 3) continue;
      if (yaw !== undefined && Math.abs(wrap(q.trip.plan.yaw - yaw)) > (to ? 1 : 0.05)) continue;
      return q;
    }
    return undefined;
  }

  private tree(ways: Way[], avoid?: Map<Edge, number>) {
    if (avoid) return new Tree(this.g, ways, avoid);
    const key = ways.map((w) => `${w.e.id}:${Math.round(w.s / 6)}:${w.cost}`).join();
    let t = this.trees.get(key);
    if (!t) {
      if (this.trees.size > 12) this.trees.delete(this.trees.keys().next().value!);
      this.trees.set(key, (t = new Tree(this.g, ways)));
    }
    return t;
  }

  private targets(to: XZ, near: XZ | undefined, arrive: number | undefined, wide: number): Aim[] {
    const quote = arrive !== undefined && wide === 1 ? this.recall(to, undefined, arrive) : undefined;
    const key = `${to[0].toFixed(0)},${to[1].toFixed(0)},${near ? near.map(Math.round) : ''},${arrive?.toFixed(1) ?? ''},${wide},${quote?.trip.start.edge.id ?? ''}`;
    let out = this.aims.get(key);
    if (out) return out;
    const K = this.kerbs, who = near ?? to;
    out = [];
    let streets = K.streets(to, wide);
    const kept = quote ? along(quote.trip.start.edge, 40) : null;
    if (kept) {
      const e = quote!.trip.start.edge;
      if (stoppable(e) && !streets.some((q) => q.e === e)) { const [s0, s1] = K.span(e); streets = [...streets, { e, s: clamp(frac(quote!.trip.start, quote!.trip.s), s0, s1), dist: 0 }]; }
    }
    for (const { e, s } of streets) for (const side of K.sides(e)) {
      const lane = K.laneFor(e, side), at = unfrac(lane, s);
      const off = K.offset(Math.max(1, e.width / 2 - side * lane.lat), { hw: 0.95, hl: 2.4 }, side);
      lane.path.at(at, P, off + side * 1.3);
      const walk = Math.hypot(P.x - who[0], P.z - who[1]);
      lane.path.at(at, P);
      const miss = Math.hypot(P.x - to[0], P.z - to[1]);
      const across = near && e.center.project(near[0], near[1]).lat * side < -1 ? 14 : 0;
      const cost = walk * 0.35 + miss * 0.25 + across + (e.road.bridge ? 10 : 0) + (e.rank < 2 ? 10 : 0) + (kept && !kept.has(e) ? 30 : 0);
      out.push({ e, s, cost, lane, at, side });
    }
    if (arrive !== undefined && Number.isFinite(arrive)) {
      const fit = out.filter((q) => Math.abs(wrap(heading(q.lane, q.at) - arrive)) < 1.3);
      if (fit.length) out = fit;
      else if (wide < 4) out = this.targets(to, near, arrive, wide * 2);
    }
    if (this.aims.size > 200) this.aims.clear();
    this.aims.set(key, out);
    return out;
  }

  private about(lane: Lane, x: number, z: number, yaw: number, c: Size, from: number, self?: unknown) {
    const key = `${lane.edge.id}:${Math.round(x / 2)},${Math.round(z / 2)}:${Math.round(from / 5)}`;
    let r = this.abouts.get(key);
    if (r === undefined) {
      if (this.abouts.size > 20) this.abouts.clear();
      const f = findTurn(this.kerbs, lane, x, z, yaw, c, from, self);
      this.abouts.set(key, (r = f && { lane: f.onto, s: f.onto.path.project(f.x, f.z).s, on: f.on }));
    }
    return r;
  }
  private abouts = new Map<string, { lane: Lane; s: number; on: number } | null>();

  plan(ask: ChauffeurAsk, c: Size, now: number, from?: Start, avoid?: Map<Edge, number>, noTurn = false): Trip | null {
    const [x, z] = ask.from;
    if (![x, z, ask.to?.[0], ask.to?.[1]].every(Number.isFinite)) return null;
    const key = `${Math.round(x / 3)},${Math.round(z / 3)},${ask.yaw?.toFixed(1) ?? ''},${ask.to[0].toFixed(0)},${ask.to[1].toFixed(0)},${ask.near ? ask.near.map(Math.round) : ''},${ask.arrive?.toFixed(1) ?? ''},${from ? `${from.lane.edge.id}.${from.lane.index}.${from.k}.${Math.round(from.v / 4)}` : ''},${c.hw.toFixed(1)}`;
    const had = avoid || noTurn ? undefined : this.plans.get(key);
    if (had && now - had.at < 4 && now >= had.at) return had.trip;
    const trip = this.make(ask, c, from, avoid, noTurn);
    if (trip && !from && !avoid && !noTurn && (ask.yaw === undefined || !Number.isFinite(ask.yaw)) && this.chosen) {
      this.quotes = this.quotes.filter((q) => apart(q.to, ask.to) > 3 || apart(q.from, ask.from) > 15);
      this.quotes.push({ from: [x, z], to: [ask.to[0], ask.to[1]], near: ask.near, trip, aim: this.chosen });
      if (this.quotes.length > 60) this.quotes.shift();
    }
    if (!avoid && !noTurn) {
      if (this.plans.size > 40) this.plans.clear();
      this.plans.set(key, { at: now, trip });
    }
    return trip;
  }

  private chosen: Aim | null = null;

  private make(ask: ChauffeurAsk, c: Size, from: Start | undefined, avoid: Map<Edge, number> | undefined, noTurn: boolean): Trip | null {
    const [x, z] = ask.from, yaw = ask.yaw !== undefined && Number.isFinite(ask.yaw) ? ask.yaw : undefined;
    this.chosen = null;
    const starts: (Start & { cost?: number })[] = from ? [from] : yaw === undefined ? this.meet(x, z) : this.origins(x, z, yaw);
    if (!starts.length) return null;
    const ways: Way[] = [];
    for (const o of starts) {
      const e = o.lane.edge;
      const wrong = !from && yaw !== undefined && Math.abs(wrap(heading(o.lane, o.s) - yaw)) > 2;
      ways.push({ e, s: frac(o.lane, o.s), cost: o.cost ?? 0, lane: o.lane, at: o.s, turn: wrong, lead: o.lead });
    }
    const out = ask.arrive !== undefined && Number.isFinite(ask.arrive);
    const quote = yaw !== undefined && !avoid && !noTurn && !out && !ways[0].turn ? this.recall(ask.from, ask.to, yaw) : undefined;
    if (quote) {
      const t = this.keep(quote, ways[0], c, from, x, z, ask.v);
      if (t) return t;
    }
    const brake = from ? (from.v * from.v) / 9 : 0;
    const o = starts[0], e0 = o.lane.edge;
    if ((from || yaw !== undefined) && !noTurn && !ways[0].turn && o.k < 0 && o.v < 12 && turnable(e0)) {
      const back = e0.rev!.lanes[0], s = back.path.project(x, z).s;
      const probe: Way = { e: e0.rev!, s: frac(back, s), cost: TURN_SECS + WORTH, lane: back, at: s, turn: true, lead: 0 };
      const aims = this.targets(ask.to, ask.near, ask.arrive, 1);
      const f = aims.length ? this.tree([...ways, probe], avoid).best(aims, 0) : null;
      if (f && f.root === ways.length) {
        const r = this.about(o.lane, x, z, yaw ?? heading(o.lane, o.s), c, from ? (from.v * from.v) / 10 : 0, ask.v);
        if (r) ways.push({ e: e0.rev!, s: frac(r.lane, r.s), cost: TURN_SECS + WORTH + Math.round(r.on / 6), lane: r.lane, at: r.s, turn: true, lead: 0, on: r.on });
      }
    }
    const tree = this.tree(ways, avoid);
    for (const wide of [1, 2, 4]) {
      let aims = this.targets(ask.to, ask.near, ask.arrive, wide);
      if (!aims.length) return null;
      aims = aims.map((q) => {
        const w = ways.find((o) => o.e === q.e);
        if (!w) return q;
        const least = w.s + (w.turn ? 12 : Math.max(brake, 0));
        if (q.s >= least || q.s < w.s - 25) return q;
        const top = this.kerbs.span(q.e)[1];
        return least <= top && least - q.s < 40 ? { ...q, s: least + 2, at: unfrac(q.lane, least + 2), cost: q.cost + (least - q.s) * 0.4 } : q;
      });
      const first = tree.best(aims, 0);
      if (!first) continue;
      const least = (f: Found<Aim>) => { const w = ways[f.root]; return f.edges.length === 1 ? w.at + (w.turn ? 10 : brake) : -Infinity; };
      let found = first, berth: Berth | null = null;
      for (const roomy of out ? [true, false] : [false]) {
        found = first;
        berth = this.settle(first.goal, least(first), c, ask.v, true, roomy);
        for (let i = 0, rest = aims, f: Found<Aim> | null = first; !berth && i < 4; i++) {
          const gone = f!.goal;
          rest = rest.filter((q) => q !== gone);
          f = rest.length ? tree.best(rest, 0) : null;
          if (!f || f.cost > first.cost + 25) break;
          berth = this.settle(f.goal, least(f), c, ask.v, true, roomy);
          if (berth) found = f;
        }
        if (berth) break;
      }
      berth ??= this.settle(found.goal, least(found), c, ask.v, false)!;
      this.chosen = found.goal;
      const t = this.finish(found.edges, ways[found.root], from?.k ?? -1, berth, x, z);
      t.out = out;
      const over = out && from ? this.beyond(ask, berth) : 0;
      if (over > 0) { t.plan.seconds += over; for (let i = 0; i < t.marks.length; i++) t.marks[i] += over; }
      return t;
    }
    return null;
  }

  private beyond(ask: ChauffeurAsk, b: Berth) {
    const q = this.recall(ask.to, undefined, ask.arrive);
    if (!q) return 0;
    q.trip.start.path.at(q.trip.s, P);
    const far = Math.hypot(P.x - b.stop.x, P.z - b.stop.z);
    return far > 30 ? 8 + (far - 30) * 0.6 : 0;
  }

  shun(t: Trip, ask: ChauffeurAsk, c: Size, bodies: readonly Body[], from?: Start, turn = false): Trip {
    if (t.plan.turns || t.plan.metres < 200) return t;
    const hit = behindBuses(bodies, t.edges, t.s, ask.from[0], ask.from[1]);
    if (!hit) return t;
    const free = ask.yaw === undefined && !from;
    const alt = free ? this.make(ask, c, undefined, hit.avoid, false) : this.make(ask, c, from ?? { lane: t.start, s: t.s, k: -1, lead: 0, v: 0 }, hit.avoid, !turn);
    const aim = this.chosen;
    if (!alt || alt.plan.metres > t.plan.metres * 1.3 + 80 || alt.plan.seconds > t.plan.seconds + hit.cost * 0.8) return t;
    const rest = behindBuses(bodies, alt.edges, alt.s, ask.from[0], ask.from[1]);
    if ((rest?.cost ?? 0) + alt.plan.seconds >= hit.cost + t.plan.seconds - 5) return t;
    if (free && aim) {
      const q = this.quotes.find((o) => o.trip === t);
      if (q) { q.trip = alt; q.aim = aim; }
    }
    return alt;
  }

  private keep(q: Quote, w: Way, c: Size, from: Start | undefined, x: number, z: number, self: unknown): Trip | null {
    const E = q.trip.edges;
    let edges: Edge[] | null = null;
    const i = E.indexOf(w.e);
    if (i >= 0 && i < 10) edges = E.slice(i);
    else {
      let path = [w.e], d = 0;
      while (d < 80 && !edges) {
        const cur = path[path.length - 1], m = cur.moves.find((n) => n.to === E[0]) ?? cur.moves.find((n) => n.turn === 'straight' && drivable(n.to));
        if (!m) break;
        if (m.to === E[0]) edges = [...path, ...E];
        else { path = [...path, m.to]; d += m.to.center.len; }
      }
    }
    if (!edges) return null;
    const least = edges.length === 1 ? w.at + (from ? (from.v * from.v) / 9 : 0) : -Infinity;
    if (q.aim.at < least) return null;
    const berth = this.settle(q.aim, least, c, self, true) ?? this.settle(q.aim, least, c, self, false)!;
    return this.finish(edges, w, from?.k ?? -1, berth, x, z);
  }

  private settle(q: Aim, least: number, c: Size, self: unknown, strict: boolean, out = false): Berth | null {
    const K = this.kerbs, [s0, s1] = K.span(q.e), lo = Math.max(unfrac(q.lane, s0), least), hi = Math.max(lo, unfrac(q.lane, s1));
    const at = clamp(q.at, lo, Math.min(hi, q.lane.len - 0.5));
    q.lane.path.at(at, P);
    K.look(P.x, P.z, 75, self);
    if (strict) return (K.afoot() ? K.nearest(q.lane, at, q.side, c, Math.min(lo, at), at, true, 40, out) : null) ?? K.nearest(q.lane, at, q.side, c, Math.min(lo, at), Math.max(hi, at), true, 50, out);
    return K.nearest(q.lane, at, q.side, c, Math.min(lo, at), Math.max(hi, at), false, 50) ?? K.berth(q.lane, at, q.side, c);
  }

  finish(edges: Edge[], w: { lane: Lane; at: number; turn: boolean; lead: number; on?: number }, k: number, berth: Berth, x: number, z: number): Trip {
    const path: XZ[] = [[x, z]], marks: number[] = [];
    const on = w.on ?? 0;
    const L = this.load;
    let metres = w.lead + on, secs = (w.lead / 10) * L + (w.turn ? TURN_SECS + on / 6 : 0) + COST.ends;
    const last = edges.length - 1;
    for (let i = 0; i <= last; i++) {
      const e = edges[i], l = i === last ? berth.lane : i === 0 ? w.lane : e.lanes[0];
      const s0 = i === 0 ? Math.min(w.at, l.len) : 0, s1 = i === last ? berth.s : l.len;
      const d = Math.max(0, s1 - s0);
      const pts = l.path.slice(s0, Math.max(s0, s1));
      for (let j = 0; j < pts.length; j += 2) path.push([pts[j], pts[j + 1]]);
      metres += d; secs += span(e, d) * L;
      if (i < last) {
        const m = moveTo(e, edges[i + 1]);
        l.path.at(l.len, P);
        const n = i + 1 === last ? berth.lane : edges[i + 1].lanes[0];
        n.path.at(0, Q);
        const gap = Math.hypot(Q.x - P.x, Q.z - P.z) * (m && m.turn !== 'straight' ? 1.15 : 1);
        metres += gap; secs += (span(e, gap) + (m ? delay(e, m) : 0)) * L;
      }
      marks.push(secs);
    }
    path.push([berth.stop.x, berth.stop.z]);
    const yaw = heading(w.lane, w.at);
    return { plan: { metres, seconds: secs, yaw, turns: w.turn, stop: berth.stop, path }, edges, start: w.lane, s: w.at, k, berth, marks, on, load: L };
  }

  ahead(a: Agent, least: number, c: Size, self?: unknown, most = 220): Trip | null {
    const st = committed(a), K = this.kerbs;
    const route = a.trip && a.trip.edges[a.trip.i + (st.k >= 0 ? a.plan.slice(0, st.k + 1).filter((l) => !l.src).length : 0)] === st.lane.edge
      ? a.trip.edges.slice(a.trip.i + (st.k >= 0 ? a.plan.slice(0, st.k + 1).filter((l) => !l.src).length : 0)) : [st.lane.edge];
    const edges: Edge[] = [];
    let d = st.lead - st.s, e: Edge | undefined = st.lane.edge, spare: { edges: Edge[]; b: Berth } | null = null;
    for (let i = 0; e && d < most && i < 30; i++) {
      edges.push(e);
      const side = 1, l = K.laneFor(e, side), [s0, s1] = K.span(e);
      const lo = Math.max(unfrac(l, s0), least - d), hi = Math.min(unfrac(l, s1), l.len - 0.5);
      if (!e.internal && !e.roundabout && lo <= hi) {
        l.path.at((lo + hi) / 2, P);
        K.look(P.x, P.z, (hi - lo) / 2 + 25, self);
        for (let s = lo; s <= hi; s += 2) {
          if (K.free(l, s, side, c, true)) return this.finish(edges, { lane: st.lane, at: st.s, turn: false, lead: st.lead }, st.k, K.berth(l, s, side, c), a.x, a.z);
          if (!spare && K.free(l, s, side, c, false)) spare = { edges: [...edges], b: K.berth(l, s, side, c) };
        }
      }
      d += l.len + 4;
      const cur: Edge = e;
      const m = (route[i + 1] && moveTo(cur, route[i + 1])) || cur.moves.find((q) => q.turn === 'straight' && drivable(q.to) && q.to.roam & CAR) || cur.moves.find((q) => q.turn !== 'uturn' && drivable(q.to));
      e = m?.to;
    }
    return spare && this.finish(spare.edges, { lane: st.lane, at: st.s, turn: false, lead: st.lead }, st.k, spare.b, a.x, a.z);
  }

  stopAt(to: XZ, near: XZ | undefined, c: Size, self?: unknown): Berth | null {
    const aims = [...this.targets(to, near, undefined, 1)].sort((a, b) => a.cost - b.cost);
    const K = this.kerbs;
    let spare: Berth | null = null;
    for (const q of aims.slice(0, 4)) {
      const [s0, s1] = K.span(q.e);
      q.lane.path.at(q.at, P);
      K.look(P.x, P.z, 75, self);
      const b = K.nearest(q.lane, q.at, q.side, c, unfrac(q.lane, s0), unfrac(q.lane, s1), true, 50);
      if (b) return b;
      spare ??= K.nearest(q.lane, q.at, q.side, c, unfrac(q.lane, s0), unfrac(q.lane, s1), false, 50);
    }
    return spare ?? (aims[0] ? K.berth(aims[0].lane, aims[0].at, aims[0].side, c) : null);
  }

  starts(to: XZ, o: { arrive?: number; near?: XZ; least?: number; most?: number }, seen: (x: number, z: number) => boolean) {
    const least = Math.max(10, o.least ?? 70), most = Math.max(least + 20, o.most ?? 220), ideal = least + (most - least) * 0.35;
    const aims = [...this.targets(to, o.near, o.arrive, 1)].sort((a, b) => a.cost - b.cost).slice(0, 3);
    const found: { x: number; z: number; yaw: number; seconds: number; score: number; lane: Lane; s: number }[] = [];
    const offer = (e: Edge, m: number, t: number) => {
      if (e.internal || e.roundabout || e.rank < 2 || !(e.roam & CAR) || e.portal > 0) return;
      const l = e.lanes[e.lanes.length - 1];
      if (l.len < 12 || (l.turns && !l.turns.includes('through'))) return;
      for (let want = least + 10; want <= most; want += 35) {
        const s = clamp(l.len - (want - m), 5, l.len - 6), d = m + l.len - s;
        if (d < least || d > most) continue;
        if (queueOf(l).some((q) => Math.abs(q.s - s) < 14)) continue;
        l.path.at(s, P);
        if (Math.hypot(P.x - to[0], P.z - to[1]) < Math.min(40, least * 0.6)) continue;
        const secs = t + span(e, l.len - s);
        found.push({ x: P.x, z: P.z, yaw: yawOf(P.dx, P.dz), seconds: secs + COST.ends, score: Math.abs(d - ideal) * 0.1 + (secs - d / 15) * 2, lane: l, s });
      }
    };
    for (const q of aims) offer(q.e, q.s - q.e.lanes[0].len, span(q.e, q.s - q.e.lanes[0].len) + q.cost);
    upstream(aims, most, (e, m, t) => offer(e, m, t));
    found.sort((a, b) => a.score - b.score);
    const out: typeof found = [];
    for (const f of found) {
      if (out.length >= 12) break;
      if (out.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 35)) continue;
      if (this.kerbs.ground.parked(f.x, f.z, 8, (this.boxes.length = 0, this.boxes)).some((b) => Math.hypot(b.x - f.x, b.z - f.z) < 6)) continue;
      if (seen(f.x, f.z)) f.score += 30;
      out.push(f);
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 8).map((f) => ({ x: f.x, y: this.kerbs.ground.height(f.lane, f.s, f.x, f.z), z: f.z, yaw: f.yaw, seconds: COST.ends + (f.seconds - COST.ends) * this.load }));
  }
}
