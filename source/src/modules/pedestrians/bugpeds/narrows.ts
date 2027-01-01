import type { Agent } from '../agent.ts';
import type { Band } from '../corridor.ts';
import { sweep } from '../footing/sweep.ts';
import { ease } from '../people-street/recover.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import { cellKey, type Sample } from '../util.ts';

export const TIGHT = 0.9;
const BRUSH = 0.42;

interface Pass { until: number; at: number; e: WEdge }
const passes = new WeakMap<Agent, Pass>();

const passing = (a: Agent, now: number) => { const p = passes.get(a); return p && p.until > now ? p : undefined; };

export function edgePast(sim: Sim, a: Agent, b: Band, c: Sample, hash: Map<number, Agent[]>, size: number) {
  const e = a.edge!;
  if (a.state !== 'walk' || e.deck || (e.through && !e.corridor!.solid)) return;
  const p = a.position, mx = p.x + c.dx * 1.2, mz = p.z + c.dz * 1.2;
  let met = false;
  for (let u = Math.floor((mx - 2) / size); u <= Math.floor((mx + 2) / size) && !met; u++) for (let v = Math.floor((mz - 2) / size); v <= Math.floor((mz + 2) / size) && !met; v++) {
    const list = hash.get(cellKey(u, v));
    if (list) for (const o of list) {
      if (o === a || o.state !== 'walk' || !o.alive || (a.group && o.group === a.group)) continue;
      const ox = o.position.x - p.x, oz = o.position.z - p.z, ahead = ox * c.dx + oz * c.dz;
      if (ahead < -0.4 || ahead > 3 || Math.abs(oz * c.dx - ox * c.dz) > 0.9 || Math.abs(o.position.y - p.y) > 1.5) continue;
      if (o.edge === e ? o.dir !== a.dir : -Math.sin(o.yaw) * c.dx - Math.cos(o.yaw) * c.dz < -0.5) { met = true; break; }
    }
  }
  if (!met) return;
  const mid = (b.min + b.max) / 2, o = sim.obs, lanes = sim.footing.lanes, x0 = c.x - c.dz * mid, z0 = c.z + c.dx * mid;
  let at = Math.max(mid, Math.min(b.max, mid + 0.35));
  for (let t = mid + 0.4; t > at; t -= 0.1) {
    const x = c.x - c.dz * t, z = c.z + c.dx * t, ax = x + c.dx * 1.2, az = z + c.dz * 1.2;
    if (o.free(x, z, 0.3) && o.free(ax, az, 0.3) && !lanes.on(x, z) && !lanes.on(ax, az) && !sweep(o, x0, z0, x, z, 0.25) && !sweep(o, x, z, ax, az, 0.25)) { at = t; break; }
  }
  passes.set(a, { until: sim.time + 1, at, e });
  a.yield = Math.max(a.yield, 0.8);
}

export function passAt(sim: Sim, a: Agent, e: WEdge, o: number) {
  const p = passing(a, sim.time);
  return p && p.e === e ? p.at : o;
}

export function gapBetween(sim: Sim, a: Agent, b: Agent, usual: number) {
  usual = ease(a, b, sim.time, usual);
  if (b.state !== 'walk' || !passing(a, sim.time)) return usual;
  return passing(b, sim.time) || (b.edge === a.edge && b.dir !== a.dir) ? BRUSH : usual;
}
