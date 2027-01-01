import type { Agent } from '../agent.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { linked } from '../footing/mend.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Sim } from '../sim.ts';
import { dist, type Sample } from '../util.ts';

export interface Leg { e: WEdge; dir: number; s: number }

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const endOf = (e: WEdge, dir: number) => (dir > 0 ? e.b : e.a);
const shut = (e: WEdge) => !!(e.corridor?.closed || e.corridor?.cutOff);
const atCurb = (n: WNode) => n.edges.some((o) => o.kind !== 'crossing');

export function onward(e: WEdge, dir: number): Leg | null {
  const n = endOf(e, dir);
  if (atCurb(n)) return null;
  e.line.sample(dir > 0 ? e.len : 0, q);
  const hx = q.dx * dir, hz = q.dz * dir;
  let best: Leg | null = null, score = -2;
  for (const o of n.edges) {
    if (o === e || o.kind !== 'crossing' || shut(o)) continue;
    const d = o.a === n ? 1 : -1;
    o.line.sample(d > 0 ? 0 : o.len, q);
    const k = (q.dx * hx + q.dz * hz) * d;
    if (k > score) { score = k; best = { e: o, dir: d, s: 0 }; }
  }
  return best;
}

export function remaining(l: Leg) {
  let left = l.e.len - l.s, c: Leg | null = l;
  for (let i = 0; i < 8 && (c = onward(c.e, c.dir)); i++) left += c.e.len;
  return left;
}

export function locate(e: WEdge, dir: number, x: number, z: number): (Leg & { off: number }) | null {
  let best: (Leg & { off: number }) | null = null;
  const tryOn = (o: WEdge, d: number) => {
    const raw = o.line.project(x, z);
    o.line.sample(raw, q);
    const off = dist(q.x - x, q.z - z);
    if (!best || off < best.off - 0.05) best = { e: o, dir: d, s: d > 0 ? raw : o.len - raw, off };
  };
  tryOn(e, dir);
  for (const way of [1, -1]) {
    let c: Leg | null = { e, dir: dir * way, s: 0 };
    for (let i = 0; i < 4 && (c = onward(c.e, c.dir)); i++) tryOn(c.e, c.dir * way);
  }
  return best;
}

const hurrying = new WeakMap<Agent, { until: number; pace: number }>();
const HURRY = 2.4;

export function hurry(sim: Sim, a: Agent, seconds = 5, pace = HURRY) { hurrying.set(a, { until: sim.time + seconds, pace }); }

export function hurried(sim: Sim, a: Agent) {
  if (a.state !== 'cross') return 0;
  const h = hurrying.get(a);
  if (h === undefined) return 0;
  if (sim.time < h.until) return h.pace;
  hurrying.delete(a);
  return 0;
}

export function unfinished(sim: Sim, a: Agent): Leg | null {
  const e = a.edge, p = a.position;
  if (a.resume !== 'cross' || !e || e.kind !== 'crossing' || shut(e) || e.deck || a.dist > 90) return null;
  const l = locate(e, a.dir, p.x, p.z);
  if (!l || l.off > 6.5 || shut(l.e)) return null;
  const left = remaining(l);
  if (left < 1.5 || (left < 4 && !sim.footing.lanes.on(p.x, p.z))) return null;
  l.e.line.sample(l.dir > 0 ? l.s : l.e.len - l.s, q);
  return linked(sim.obs, p.x, p.z, q.x, q.z) ? l : null;
}

export function resume(sim: Sim, a: Agent, l: Leg) {
  sim.crowd.host.setEdge(a, l.e, l.dir, l.s);
  a.state = 'cross'; a.resume = 'walk'; a.stuck = 0; a.checkT = 0; a.adrift = 0;
  a.checkX = a.position.x; a.checkZ = a.position.z;
  if (a.timer < 5) a.timer = 20;
  hurry(sim, a);
}

export function traffic(sim: Sim, a: Agent, l: Leg) {
  const p = a.position;
  l.e.line.sample(l.dir > 0 ? l.s : l.e.len - l.s, q);
  const ux = q.dx * l.dir, uz = q.dz * l.dir;
  for (const c of sim.crowd.host.cars) {
    const sp = Math.abs(c.speed), ox = p.x - c.x, oz = p.z - c.z;
    if (sp < 1 || Math.abs(ox) > 60 || Math.abs(oz) > 60 || Math.abs(p.y - c.y) > 2.5) continue;
    const ahead = ox * c.mx + oz * c.mz;
    if (ahead < -c.hl - 0.5 || (ahead - c.hl) / sp > 2.5) continue;
    const now = oz * c.mx - ox * c.mz, then = now + (uz * c.mx - ux * c.mz) * 3, room = c.hw + 0.8;
    if (Math.max(now, then) > -room && Math.min(now, then) < room) return true;
  }
  return false;
}

const held = new WeakMap<Agent, number>();

export function carryOn(sim: Sim, a: Agent) {
  const l = unfinished(sim, a);
  if (!l) return false;
  const since = held.get(a) ?? sim.time;
  if (sim.time - since > 6 || !traffic(sim, a, l)) { held.delete(a); resume(sim, a, l); return true; }
  held.set(a, since);
  const c = sim.crowd;
  c.host.setEdge(a, l.e, l.dir, l.s);
  a.state = 'walk';
  const act = c.start(a, 'startle', 0.4, 'idle', { x: a.threatX, z: a.threatZ });
  if (!act) { resume(sim, a, l); return true; }
  act.loose = act.moved = true;
  return true;
}

export function honked(sim: Sim, a: Agent, speed: number) {
  if (a.state !== 'cross' || a.edge?.kind !== 'crossing' || a.goal || (Math.abs(speed) > 6 && !calmly())) return false;
  const lead = a.group?.leader ?? a;
  if (lead.state !== 'cross') return false;
  hurry(sim, lead, 6);
  return true;
}
