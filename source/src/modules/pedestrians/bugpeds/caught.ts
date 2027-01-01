import type { Agent } from '../agent.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import type { Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export function carryOn(sim: Sim, a: Agent, e: WEdge, look: number, tx: number, tz: number) {
  const p = a.position, dx = tx - p.x, dz = tz - p.z;
  if (dx * dx + dz * dz > 2.25 || look > e.len || e.deck) return a.s;
  e.line.sample(a.dir > 0 ? a.s : e.len - a.s, q);
  if ((dx * q.dx + dz * q.dz) * a.dir > 0.5) return a.s;
  e.line.sample(a.dir > 0 ? look : e.len - look, q);
  if (!e.through && (!sim.obs.clearLine(p.x, p.z, tx, tz, 0.25) || (e.kind !== 'crossing' && sim.net.roadAt(tx, tz) && !sim.net.roadAt(p.x, p.z) && !sim.net.roadAt(q.x, q.z)))) return a.s;
  const raw = a.dir > 0 ? look : e.len - look, along = e.line.project(p.x, p.z, Math.max(0, raw - 1.5), Math.min(e.len, raw + 1.5));
  const s = a.dir > 0 ? along : e.len - along;
  return Math.min(e.len, Math.max(s, a.s + Math.min(1, look - a.s)));
}
