import type { Vehicle } from '../../vehicles/api.ts';
import { queueOf } from '../behavior/lane.ts';
import { CAR, type Edge, type Hit, type Lane } from '../graph.ts';
import { rejoin } from '../nstuck/bender.ts';
import { sample } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';

const REACH = 6;
const INSIDE = 2.5;
const YIELD = 6;

const P = sample();
const pushed = new WeakMap<Vehicle, { from: Lane; x: number; z: number; k: Hit | null }>();

export function notePushed(v: Vehicle, lane: Lane) { pushed.set(v, { from: lane.src ?? lane, x: NaN, z: NaN, k: null }); }

const onward = (e: Edge) => (e.roam & CAR) !== 0 && e.lanes.length > 0;

function taken(l: Lane, s: number) {
  for (const o of queueOf(l)) if (Math.abs(o.s - s) < 3 + o.hl) return true;
  if (l.src) for (const o of queueOf(l.src)) if (l.src.len - o.s + s < 3 + o.hl) return true;
  if (l.dst) for (const o of queueOf(l.dst)) if (l.len - s + o.s < 4 + o.hl) return true;
  return false;
}

function crossing(sim: Sim, l: Lane, s: number) {
  for (const o of l.group?.active ?? []) for (const ol of o.held) {
    if (ol === l || ol.group !== l.group) continue;
    const c = sim.g.conflict(l, ol);
    if (!c || c.o0 < 0 || c.s1 < s - 2 || o.still > 3) continue;
    if (o.lane !== ol || o.s - o.hl < (ol.conflicts.get(l)?.s1 ?? ol.len)) return true;
  }
  return false;
}

function through(sim: Sim, from: Lane, x: number, z: number, fx: number, fz: number): Hit | null {
  let best: Hit | null = null, low = Infinity;
  const tryEdge = (e: Edge, own: boolean) => {
    if (Math.hypot(e.to.x - x, e.to.z - z) > 60) return;
    for (const l of e.lanes) for (const m of e.moves) {
      if (m.turn === 'uturn' || !onward(m.to)) continue;
      const k = sim.g.link(l, m);
      if (!k.dst || k.dst.isBike || k.len < 1) continue;
      const h = k.path.project(x, z);
      if (h.dist > REACH || h.s < 0.2 || h.s > k.len - 0.2) continue;
      k.path.at(h.s, P);
      const c = P.dx * fx + P.dz * fz;
      if (c < 0.5) continue;
      const cost = h.dist + (1 - c) * 6 + (m.turn === 'straight' ? 0 : 1.5) + (k.legal ? 0 : 2) + (own ? (l === from ? 0 : 0.5) : 2);
      if (cost < low) { low = cost; best = { lane: k, s: h.s, dist: h.dist }; }
    }
  };
  tryEdge(from.edge, true);
  for (const e of sim.g.edgesNear(x, z, 40)) if (e !== from.edge && onward(e)) tryEdge(e, false);
  return best;
}

export function rejoinPushed(sim: Sim, v: Vehicle, waited: number): Hit | null {
  const w = pushed.get(v), h = rejoin(sim, v, waited);
  if (!w) return h;
  if (h && h.dist < INSIDE) return h;
  const { x, z } = v.position;
  if (!(Math.hypot(x - w.x, z - w.z) < 0.5)) { w.x = x; w.z = z; w.k = through(sim, w.from, x, z, -Math.sin(v.yaw), -Math.cos(v.yaw)); }
  const k = w.k;
  if (!k) return h;
  if (taken(k.lane, k.s)) return waited > YIELD ? h : null;
  if (waited < YIELD && crossing(sim, k.lane, k.s)) return null;
  return k;
}

export function claimPushed(v: Vehicle, a: Agent) {
  if (!pushed.delete(v)) return;
  const l = a.lane;
  if (!l.src || !l.group || a.held.includes(l)) return;
  a.held.push(l);
  if (!l.group.active.includes(a)) l.group.active.push(a);
}
