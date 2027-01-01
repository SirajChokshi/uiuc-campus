import { queueOf } from '../behavior/lane.ts';
import { CAR, type Edge, type Hit, type Lane, type LaneGraph } from '../graph.ts';
import { sample } from '../path.ts';
import type { Route } from '../route.ts';

const P = sample();

export const REACH = 22;

export interface Approach { route: Route; x: number; z: number; yaw: number; length: number }

export interface Ask {
  hl: number; hw: number; gap: number;
  wreck: { dx: number; dz: number; hl: number; hw: number };
  run: number; most: number;
  hidden(x: number, z: number): boolean;
  free(x: number, z: number, dx: number, dz: number, moving: boolean): boolean;
  level(h: Hit): boolean;
}

const usable = (e: Edge) => (e.roam & CAR) !== 0 && e.lanes.length > 0;

function feeder(e: Edge, avoid: Set<Edge>): Edge | null {
  let best: Edge | null = null, top = -Infinity;
  for (const f of e.revMoves) {
    if (!usable(f) || f === e.rev || avoid.has(f)) continue;
    const m = f.moves.find((q) => q.to === e);
    if (!m || m.turn === 'uturn') continue;
    const w = (m.turn === 'straight' ? 10 : m.turn === 'right' ? 3 : 2) + f.rank + (f.road.name && f.road.name === e.road.name ? 3 : 0);
    if (w > top) { top = w; best = f; }
  }
  return best;
}

function laneInto(g: LaneGraph, f: Edge, l: Lane): Lane {
  const m = f.moves.find((q) => q.to === l.edge)!;
  const guess = Math.max(0, Math.min(f.lanes.length - 1, f.lanes.length - (l.edge.lanes.length - l.index)));
  if (f.lanes.length === 1 || g.link(f.lanes[guess], m).dst === l) return f.lanes[guess];
  return f.lanes.find((q) => { const k = g.link(q, m); return k.dst === l && k.legal; }) ?? f.lanes[guess];
}

const boxed = (e: Edge, s: number, len: number, hl: number) =>
  e.internal || e.roundabout || (s < hl * 0.6 && !!e.from.group && !e.from.minor) || (s > len - hl * 0.6 && !!e.to.group && !e.to.minor);

interface Way { h: Hit;   on: number; open: boolean; len: number }

export function approach(g: LaneGraph, x: number, z: number, ask: Ask): Approach | null {
  const hits = g.near(x, z, REACH, CAR, usable).filter(ask.level);
  if (!hits.length) return null;
  const w = ask.wreck, ways: Way[] = [], past: Way[] = [];
  for (const h of hits) {
    if (h.dist > hits[0].dist + 10) break;
    h.lane.path.at(h.s, P);
    const on = (x - P.x) * P.dx + (z - P.z) * P.dz, lat = Math.abs((z - P.z) * P.dx - (x - P.x) * P.dz);
    const c = Math.abs(w.dx * P.dx + w.dz * P.dz), sn = Math.abs(w.dx * P.dz - w.dz * P.dx);
    const way = { h, on: on > 0.5 ? on : 0, open: lat > ask.hw + sn * w.hl + c * w.hw + 0.25, len: c * w.hl + sn * w.hw };
    (on < -1 ? past : ways).push(way);
  }
  const tried = new Map<Edge, number>();
  let best: Approach | null = null, low = Infinity;
  for (const way of ways.length ? ways : past) {
    const e = way.h.lane.edge, n = tried.get(e) ?? 0;
    if ((!n && tried.size >= 4) || n >= 2 || (n && !way.open)) continue;
    tried.set(e, way.open ? 2 : 1);
    const r = upstream(g, way, ask);
    if (!r) continue;
    const cost = r.cost + (way.h.dist - hits[0].dist) * 2 + (4 - Math.min(4, e.rank)) * 4 + (way.open ? 0 : 30);
    if (cost < low) { low = cost; best = r.a; }
  }
  return best;
}

function queued(lane: Lane, s: number) {
  let n = 0, l: Lane | null = lane, left = 70;
  for (let i = 0; l && i < 4 && left > 0; i++, l = l.back) {
    for (const o of queueOf(l)) if (o.v < 1 && o.s < s + 15 && o.s > s - left) n++;
    left -= s; s = l.back?.len ?? 0;
  }
  return n;
}

function upstream(g: LaneGraph, { h, on, open, len }: Way, ask: Ask): { a: Approach; cost: number } | null {
  const avoid = new Set<Edge>([h.lane.edge]);
  const into = (l: Lane) => {
    const f = feeder(l.edge, avoid);
    if (!f) return null;
    avoid.add(f);
    return laneInto(g, f, l);
  };
  const clear = (l: Lane, s: number) => {
    l.path.at(s, P);
    return !boxed(l.edge, s, l.len, ask.hl) && ask.free(P.x, P.z, P.dx, P.dz, false);
  };
  let lane = h.lane, s = h.s + on - (open ? ask.hl + 1 : ask.hl + ask.gap + len + 0.5), extra = 0;
  const from = lane.edge.from;
  if (open && !on && s < ask.hl * 0.6 && from.group && !from.minor) {
    for (const d of [ask.hl, ask.hl + 3, ask.hl + 6]) if (h.s + d < lane.len && clear(lane, h.s + d)) { s = h.s + d; break; }
  }
  const back = (d: number) => {
    s -= d;
    while (s < 0) {
      const f = into(lane);
      if (!f) return false;
      lane = f;
      s = Math.min(lane.len, s + lane.len);
    }
    return true;
  };
  if (!back(0)) return null;
  s = Math.min(s, lane.len);
  while (!clear(lane, s)) {
    if ((extra += 3) > 18) break;
    if (!back(3)) return null;
  }
  const goal: Hit = { lane, s, dist: 0 }, jam = queued(lane, s);
  const edges = [lane.edge];
  let length = 0, turns = 0;
  const step = (d: number) => {
    let left = d;
    while (left > s) {
      left -= s;
      const f = into(lane);
      if (!f) return false;
      if (f.edge.moves.find((q) => q.to === lane.edge)!.turn !== 'straight') turns++;
      edges.unshift(f.edge);
      lane = f; s = lane.len;
    }
    s -= left; length += d;
    return true;
  };
  if (!step(ask.run)) return null;
  for (; length <= ask.most; ) {
    lane.path.at(s, P);
    if (!boxed(lane.edge, s, lane.len, ask.hl) && ask.hidden(P.x, P.z) && ask.free(P.x, P.z, P.dx, P.dz, true)) {
      return { a: { route: { edges, start: { lane, s, dist: 0 }, goal, cost: length / 15 }, x: P.x, z: P.z, yaw: Math.atan2(-P.dx, -P.dz), length }, cost: length * 0.4 + turns * 15 + extra * 4 + Math.min(jam, 5) * 10 };
    }
    if (!step(15)) return null;
  }
  return null;
}
