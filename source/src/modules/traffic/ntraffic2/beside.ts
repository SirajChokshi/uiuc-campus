import { BIKE, type Edge, type Lane } from '../graph.ts';
import { clamp, Path, sample } from '../path.ts';
import type { Agent } from '../sim.ts';
import { onto } from '../taper.ts';

const P = sample();
const KEEP = 1.85;

function onward(e: Edge, fwd: boolean): Edge | null {
  let best: Edge | null = null, top = 0.8;
  for (const q of fwd ? e.to.outs : e.from.ins) {
    if (!q.lanes.length) continue;
    const d = fwd ? e.inX * q.outX + e.inZ * q.outZ : q.inX * e.outX + q.inZ * e.outZ;
    if (d > top) { top = d; best = q; }
  }
  return best;
}

export function keepBeside(edges: Edge[]) {
  noteMerges(edges);
  for (const e of edges) {
    const b = e.bike, car = e.lanes[e.lanes.length - 1];
    if (!b || !car || b.shared || b.len < 2) continue;
    const gap = Math.min(KEEP, b.lat - car.lat), p = b.path;
    const n = Math.ceil(p.len / 1.5), push = new Float32Array(n + 1);
    let any = false;
    const up = onward(e, false), down = onward(e, true);
    const limit = (q: Edge | null) => Math.max(e.width / 2 - 0.4, q?.bike ? q.bike.lat : 0, q ? q.width / 2 - 0.4 : 0);
    const lo = limit(up), hi = limit(down);
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * p.len;
      if (s > 46 && s < p.len - 46) continue;
      p.at(s, P);
      const h = car.path.project(P.x, P.z);
      if (h.lat >= gap - 0.05) continue;
      const room = (s < p.len / 2 ? lo : hi) - b.lat;
      push[i] = clamp(gap - h.lat, 0, Math.max(0, room));
      if (push[i] > 0.1) any = true;
    }
    if (!any) continue;
    const step = (p.len / n) * 0.25;
    for (let i = 1; i <= n; i++) push[i] = Math.max(push[i], push[i - 1] - step);
    for (let i = n - 1; i >= 0; i--) push[i] = Math.max(push[i], push[i + 1] - step);
    const at = Array.from(p.cum);
    for (let i = 1; i < n; i++) if (push[i - 1] > 0 || push[i] > 0 || push[i + 1] > 0) at.push((i / n) * p.len);
    at.sort((x, y) => x - y);
    const pts: number[] = [];
    let last = -1;
    for (const s of at) {
      if (s - last < 0.4 && s < p.len) continue;
      if (s >= p.len && s - last < 0.4 && pts.length > 2) pts.length -= 2;
      last = s;
      const f = (s / p.len) * n, i = Math.min(n - 1, Math.floor(f));
      p.at(s, P, push[i] + (push[i + 1] - push[i]) * (f - i));
      pts.push(P.x, P.z);
    }
    b.path = new Path(pts);
  }
}

interface Merge { car: Lane; ride: Lane; into: Lane }
const merges = new WeakMap<Lane, Merge>();
const WATCH = 25;

function noteMerges(edges: Edge[]) {
  for (const e of edges) {
    const ride = e.bike;
    if (!ride || ride.shared || !e.lanes.length || (e.to.junction && !e.to.minor)) continue;
    for (const m of e.moves) {
      const into = m.to.bike?.shared;
      if (m.turn !== 'straight' || !into) continue;
      const car = e.lanes.find((l) => onto(l, m.to, m.shift) === into);
      if (!car) continue;
      const g = { car, ride, into };
      merges.set(car, g); merges.set(ride, g);
      break;
    }
  }
}

const ahead = (o: Agent, g: Merge) => (o.lane.src ? o.lane.dst === g.into || o.lane.dst?.shared === g.into : o.plan[0]?.dst === g.into || o.plan[0]?.dst?.shared === g.into);
const left = (o: Agent, g: Merge) => (o.lane.src ? (1 - o.s / o.lane.len) * 2 : (1 - o.s / o.lane.len) * g.car.len + 2);

export const pullingIn = (o: Agent) => o.cls === BIKE && merges.has(o.lane.src ?? o.lane);

export function takeTurns(a: Agent, follow: (a: Agent, o: Agent, along: number) => void) {
  const l = a.lane, g = merges.get(l.src ?? l);
  if (!g || a.passing || (!l.src && l.len - a.s > WATCH) || !ahead(a, g)) return;
  const rider = a.cls === BIKE, other = rider ? g.car : g.ride;
  const link = other.links.get(g.into.edge);
  if (!other.agents.length && !link?.agents.length) return;
  const mine = left(a, g);
  for (let k = 0; k < 2; k++) {
    const q = k ? link?.agents : other.agents;
    if (!q) continue;
    for (const o of q) {
      if (!ahead(o, g) || o.parked) continue;
      const theirs = left(o, g), d = mine - theirs;
      if (d > 25 || d < -20) continue;
      if (rider ? d < -1.5 && !(o.passing && o.v > a.v) : d <= 1.5) continue;
      if (o.v < 0.5 && theirs > 8) continue;
      follow(a, o, Math.max(d, a.hl + o.hl + 0.5));
    }
  }
}
