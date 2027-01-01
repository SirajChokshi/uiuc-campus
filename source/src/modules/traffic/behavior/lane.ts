import type { Edge, Lane, LaneGraph } from '../graph.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

export const queueOf = (l: Lane) => (l.shared ?? l).agents;
const P = sample(), Q = sample();
const room = new WeakMap<Lane, number>();

export function curbOffset(l: Lane, hw: number): number {
  const e = l.edge;
  if (l.src || l.isBike || l.index !== e.lanes.length - 1 || l.funnel || l.len < 30) return 0;
  if (l.turns && !l.turns.includes('through')) return 0;
  let edge = room.get(l);
  if (edge === undefined) room.set(l, (edge = parkable(e) ? e.width / 2 - l.lat : 0));
  if (!edge) return 0;
  const off = edge - hw - 0.2;
  const pass = e.bike && !e.bike.shared ? Math.max(1.4, e.bike.lat - l.lat + 0.6) : 1.4;
  return off - hw >= pass && off < 5 ? off : 0;
}

function parkable(e: Edge) {
  const r = e.layout ?? e.road, t = r.tags ?? {};
  if (e.rank < 2 || e.internal || e.roundabout || e.portal || e.private || r.bridge || r.tunnel || r.layer || t.junction || e.layout) return false;
  if (r.bikeLane || /dirt|gravel|unpaved|grass/.test(r.surface ?? '')) return false;
  const side = e.forward ? 'right' : 'left';
  const v = t[`parking:${side}`] ?? t['parking:both'] ?? t[`parking:lane:${side}`] ?? t['parking:lane:both'];
  if (/lane|track/.test(t[`cycleway:${side}`] ?? t['cycleway:both'] ?? t.cycleway ?? '')) return false;
  if (v !== undefined) return !/^(no|separate|fire_lane)|diagonal|perpendicular|street_side/.test(v);
  return e.rank <= 4 && (e.oneway || (r.lanes % 2 === 0 && !(Number(t['lanes:both_ways']) > 0))) && e.laneW >= 3;
}

export function runway(a: Agent, max = 120) {
  let d = a.lane.len - a.s;
  for (const l of a.plan) {
    if (d > max || (l.src && (l.move!.turn !== 'straight' || (l.group && !l.src.edge.to.minor)))) break;
    d += l.len;
  }
  return d;
}

export function leeway(a: Agent, sign: number, fright = false) {
  const l = a.lane, e = l.edge;
  if (l.src) return 0.3;
  const spare = Math.max(0.15, e.laneW / 2 - a.hw);
  if (sign > 0) {
    if (l.index < e.lanes.length - 1) return Math.min(spare, 0.8);
    if (e.bike && !e.bike.shared && !fright) return clamp(e.bike.lat - l.lat - a.hw - 0.6, 0.15, 0.8);
    return clamp(e.width / 2 - l.lat - a.hw - 0.3, 0.1, 2.2);
  }
  if (l.index > 0) return Math.min(spare, 0.8);
  if (e.oneway) return clamp(e.width / 2 + l.lat - a.hw - 0.3, 0.1, 2.2);
  return clamp(l.lat - a.hw + 0.1, 0.15, 1.6);
}

export function stripTaken(a: Agent, lat: number, agents: Agent[] | null, bodies: Body[], from = -6, to = 20, skip?: Body | null) {
  a.lane.path.at(a.s, P);
  const test = (x: number, z: number, hw: number, hl: number, dx: number, dz: number, v: number) => {
    const rx = x - P.x, rz = z - P.z;
    if (Math.abs(rx) > 150 || Math.abs(rz) > 150) return false;
    const c = dx * P.dx + dz * P.dz, w = Math.abs(c) * hw + Math.abs(dx * P.dz - dz * P.dx) * hl;
    if (Math.abs(rz * P.dx - rx * P.dz - lat) > w + a.hw + 0.3) return false;
    const lon = rx * P.dx + rz * P.dz;
    return lon > from - hl - (c > 0.5 ? v * 1.5 : 0) && lon < to + hl + (c < -0.5 ? v * 3 : 0);
  };
  if (agents) for (const o of agents) if (o !== a && !o.dead && !(Math.abs(o.y - a.y) > 4) && test(o.x, o.z, o.hw, o.hl, o.dx, o.dz, o.v)) return true;
  for (const b of bodies) if (b !== skip && !(Math.abs((b.y ?? a.y) - a.y) > 4) && test(b.x, b.z, b.hw, b.hl, b.dx, b.dz, Math.hypot(b.vx, b.vz))) return true;
  return false;
}

export const behind = { gap: Infinity };
export function follower(g: LaneGraph, a: Agent): Agent | null {
  behind.gap = Infinity;
  const q = queueOf(a.lane), o = q[q.indexOf(a) + 1];
  if (o) { behind.gap = a.s - o.s; return o; }
  let cur = a.lane, d = a.s;
  for (let n = 0; n < 3 && d < 80 && cur.back; n++) {
    const up = cur.back, m = up.edge.moves.find((k) => k.to === cur.edge);
    if (!m) break;
    for (const l of [g.link(up, m), up]) {
      const f = queueOf(l)[0];
      if (f) { behind.gap = d + l.len - f.s; return f; }
      d += l.len;
    }
    cur = up;
  }
  return null;
}

export function straight(l: Lane, s0: number, s1: number) {
  l.path.at(s0, P); l.path.at(s1, Q);
  const side = (Q.z - P.z) * P.dx - (Q.x - P.x) * P.dz;
  return P.dx * Q.dx + P.dz * Q.dz > 0.998 && Math.abs(side) < 0.3;
}
