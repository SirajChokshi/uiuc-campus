import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Sim } from '../sim.ts';
import type { Sample } from '../util.ts';
import { hurry, remaining, resume, type Leg } from './onward.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const RUN = 3.6;
const running = new WeakMap<Agent, number>();
const turned = new WeakSet<Agent>();

export function makeRoom(sim: Sim, a: Agent, x: number, z: number, mx: number, mz: number): boolean {
  const lead = a.group?.leader ?? a, e = lead.edge, p = a.position;
  if (lead.state !== 'cross' || lead.mind?.act) return false;
  if (e?.kind === 'crossing' && !lead.goal && !e.deck) {
    const lp = lead.position, here: Leg = { e, dir: lead.dir, s: lead.s };
    e.line.sample(lead.dir > 0 ? lead.s : e.len - lead.s, q);
    const ux = q.dx * lead.dir, uz = q.dz * lead.dir, across = uz * mx - ux * mz;
    if (Math.abs(across) > 0.4) {
      if (sim.time < (running.get(lead) ?? 0)) return true;
      const lat = (lp.z - z) * mx - (lp.x - x) * mz, room = 3;
      const on = Math.max(0, (room - lat * Math.sign(across)) / Math.abs(across)), back = Math.max(0, (room + lat * Math.sign(across)) / Math.abs(across));
      const left = remaining(here), behind: Leg = { e, dir: -lead.dir, s: e.len - lead.s }, gone = remaining(behind);
      const turn = Math.min(back, gone) + 1.5 < Math.min(on, left);
      if (turn) { resume(sim, lead, behind); turned.add(lead); }
      hurry(sim, lead, 5, RUN);
      running.set(lead, sim.time + 5);
      return true;
    }
  }
  if (lead !== a || lead.goal) return false;
  const lat = (p.z - z) * mx - (p.x - x) * mz, first = lat < 0 ? -1 : 1, c = sim.crowd;
  for (const s of [first, -first]) {
    const d = 7 - lat * s, tx = p.x - mz * s * d, tz = p.z + mx * s * d;
    if (!sim.obs.clearLine(p.x, p.z, tx, tz, 0.25)) continue;
    c.flee(a, x, z, 3);
    a.goal = { x: tx, z: tz, then: 'route' };
    return true;
  }
  return false;
}

export const gaveWay = (sim: Sim, a: Agent) => sim.time < (cleared.get(a) ?? 0);
const cleared = new WeakMap<Agent, number>();

export function regroup(sim: Sim, a: Agent, e: WEdge, n: WNode, queue: (a: Agent, c: WEdge, n: WNode) => void) {
  if (!turned.has(a) || e.kind !== 'crossing' || n.edges.every((o) => o.kind === 'crossing')) return false;
  turned.delete(a);
  if (sim.time > (running.get(a) ?? 0) + 4) return false;
  running.delete(a); hurry(sim, a, 0); cleared.set(a, sim.time + 6);
  const back = n.edges.find((o) => o.kind !== 'crossing' && !o.corridor?.closed);
  if (!back) return false;
  sim.crowd.host.setEdge(a, back, back.b === n ? 1 : -1, back.len);
  a.next = e;
  queue(a, e, n);
  return true;
}
