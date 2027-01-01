import { queueOf } from '../behavior/lane.ts';
import { CAR, type Edge, type Group, type Lane } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

const LINE = 14;
const LINK = 9;
const BRIEF = 2.5;
const PATIENCE = 25;
const GRACE = 1.5;
const LONGEST = 90;

type Why = 'none' | 'light' | 'yield' | 'brief';
interface Wait { at: number; from: number; until: number; x: number; z: number }

const P = sample();
const waits = new WeakMap<Body, Wait>();
const near: Agent[] = [];
const grab = (o: Agent) => { near.push(o); };

function laneOf(sim: Sim, b: Body) {
  for (const h of sim.g.near(b.x, b.z, 2.2, CAR)) {
    h.lane.path.at(h.s, P);
    if (P.dx * b.dx + P.dz * b.dz > 0.8) return h;
  }
  return null;
}

function crossing(sim: Sim, g: Group, e: Edge) {
  for (const o of g.active) {
    if (o.dead || o.v < 1) continue;
    const from = o.held[0]?.src?.edge;
    if (from && from !== e && from.outX * e.outX + from.outZ * e.outZ < 0.7) return true;
  }
  near.length = 0;
  sim.around(g.x, g.z, 45, grab);
  for (const o of near) {
    if (o.dead || o.v < 3 || o.cls !== CAR) continue;
    const q = o.lane.edge;
    if (q === e || o.dx * e.outX + o.dz * e.outZ > 0.7) continue;
    if ((g.x - o.x) * o.dx + (g.z - o.z) * o.dz < -5) continue;
    if (q.to.group === g || o.lane.group === g) return true;
  }
  return false;
}

function walker(sim: Sim, x: number, z: number, dx: number, dz: number, reach: number, half: number) {
  for (const o of sim.bodies) {
    if (o.kind !== 'ped') continue;
    const rx = o.x - x, rz = o.z - z, d = rx * dx + rz * dz;
    if (d < 0 || d > reach || Math.abs(rz * dx - rx * dz) > half) continue;
    if (o.crossing || Math.abs(o.vz * dx - o.vx * dz) > 0.5) return true;
  }
  return false;
}

function reason(sim: Sim, b: Body): Why {
  const h = laneOf(sim, b);
  if (!h) return 'none';
  let l: Lane = h.lane, s = h.s + b.hl;
  if (l.edge.internal) return 'none';
  for (let hops = 0; hops < 12; hops++) {
    const e = l.edge;
    let head: Agent | null = null;
    const q = queueOf(l);
    for (let i = q.length - 1; i >= 0; i--) {
      const o = q[i];
      if (o.dead || o.v > 3 || o.s < s - 1) continue;
      if (o.s - o.hl - s < LINK) { head = o; s = o.s + o.hl; }
    }
    if (head) {
      if (head.atLight || head.wait === 'red') return 'light';
      if (head.wait === 'yield' || head.wait === 'ped' || head.wait === 'stop') return 'yield';
      if (head.parked || head.wait === 'blocked') return 'none';
    }
    l.path.at(Math.min(Math.max(s, 0), l.len), P);
    if (walker(sim, P.x, P.z, P.dx, P.dz, 10, 3)) return 'yield';
    const left = l.len - s;
    if (left > LINE) return 'none';
    const g = e.to.group;
    if (g && !e.to.minor) {
      const sig = sim.signalFor(e);
      if (sig === 'red' || sig === 'yellow') return 'light';
      if (walker(sim, P.x, P.z, P.dx, P.dz, Math.max(0, left) + 8, 5)) return 'yield';
      if (e.control === 'stop' || e.control === 'yield') return crossing(sim, g, e) ? 'yield' : 'brief';
      const turns = l.turns ? l.turns.includes('left') : !e.oneway && l.index === 0 && e.moves.some((m) => m.turn === 'left');
      if (turns && crossing(sim, g, e)) return l.turns && !l.turns.includes('through') ? 'yield' : 'brief';
      return 'none';
    }
    const on = e.moves.find((m) => m.turn === 'straight' && m.to.lanes.length);
    if (!on) return 'none';
    const k = sim.g.link(l, on);
    s = -left - k.len;
    l = k.dst!;
  }
  return 'none';
}

export function waiting(sim: Sim, b: Body) {
  if (!b.player || b.kind !== 'vehicle' || b.vx * b.vx + b.vz * b.vz > 1) return false;
  const now = sim.time;
  let w = waits.get(b);
  if (!w || Math.abs(w.x - b.x) + Math.abs(w.z - b.z) > 3 || now < w.at) waits.set(b, (w = { at: -9, from: now, until: -9, x: b.x, z: b.z }));
  if (now - w.at > 0.3) {
    w.at = now;
    const why = reason(sim, b);
    if (now - w.from < allowance(why)) w.until = now + (why === 'brief' ? 0.5 : GRACE);
  }
  return now < w.until;
}

function allowance(why: Why) {
  switch (why) {
    case 'light': return LONGEST;
    case 'yield': return PATIENCE;
    case 'brief': return BRIEF;
    case 'none': return 0;
    default: { const never: never = why; return never; }
  }
}

export function queueing(sim: Sim, a: Agent) {
  const b = a.blocker;
  if (!b?.player || !a.ambient || a.passing || a.pull > sim.time || a.push > 0 || a.halt > sim.time) return false;
  if (a.mood && (a.mood.act !== 'none' || a.mood.curb || a.mood.sweepLen > 0)) return false;
  if (!waiting(sim, b)) return false;
  a.still = Math.min(a.still, 0.6);
  a.stuck = 0;
  return true;
}
