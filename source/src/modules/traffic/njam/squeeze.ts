import { queueOf, runway } from '../behavior/lane.ts';
import { BIKE } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

const P = sample();
type Ahead = (a: Agent, d: number, out: typeof P) => unknown;

export function edgePast(a: Agent, agents: readonly Agent[], bodies: readonly Body[], ahead: Ahead) {
  const b = a.blocker, l = a.lane, e = l.edge;
  if (!b || a.cls === BIKE || a.passing || a.trip?.urgent || l.src || a.held.length || e.internal || e.roundabout) return false;
  if ((b.kind !== 'vehicle' && b.kind !== 'crash') || b.ai || b.vx !== 0 || b.vz !== 0 || a.stuck < 6 || a.still < 3) return false;
  const lon = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz, reach = a.hl + b.hl;
  if (lon < 0 || lon > reach + 12 || runway(a, 60) < lon + reach + 4) return false;
  ahead(a, 0, P);
  const x0 = P.x, z0 = P.z, fx = P.dx, fz = P.dz;
  let left = 0, right = 0;
  for (let d = Math.max(0, lon - b.hl - 1); d <= lon + b.hl + 1; d += 1) {
    ahead(a, d, P);
    if (P.dx * fx + P.dz * fz < 0.95) return false;
    const lat = (b.z - P.z) * P.dx - (b.x - P.x) * P.dz;
    const w = Math.abs(b.dx * P.dz - b.dz * P.dx) * b.hl + Math.abs(b.dx * P.dx + b.dz * P.dz) * b.hw + a.hw + 0.4;
    left = Math.min(left, lat - w); right = Math.max(right, lat + w);
  }
  const sft = -left <= right ? left : right;
  if (!sft || Math.abs(sft) > 2.6 || Math.abs(l.lat + sft) > e.width / 2 - a.hw + 0.1) return false;
  const own = queueOf(l), end = lon + reach + 3;
  const inWay = (x: number, z: number, hw: number, hl: number, more: number, back: number) => {
    const rx = x - x0, rz = z - z0, d = rx * fx + rz * fz;
    return d > -back - hl && d < end + hl + more && Math.abs(rz * fx - rx * fz - sft) < hw + a.hw + 0.3;
  };
  for (const o of agents) {
    if (o === a || o.dead || Math.abs(o.x - x0) > 120 || Math.abs(o.z - z0) > 120) continue;
    if (queueOf(o.lane) === own && o.s < a.s) continue;
    if (o.leader === a && (o.x - x0) * fx + (o.z - z0) * fz < 0) continue;
    const c = o.dx * fx + o.dz * fz;
    if (inWay(o.x, o.z, o.hw, o.hl, c < -0.5 ? o.v * 6 + 6 : 0, c > 0.5 ? a.hl + o.v * 2 : a.hl)) return false;
  }
  for (const o of bodies) {
    if (o === b || Math.abs(o.x - x0) > 120 || Math.abs(o.z - z0) > 120 || Math.abs((o.y ?? a.y) - a.y) > 4) continue;
    const v = o.vx * fx + o.vz * fz;
    if (inWay(o.x, o.z, o.hw, o.hl, v < -0.5 ? -v * 6 : 0, v > 0.5 ? a.hl + v * 2 : a.hl * 0.5)) return false;
  }
  if (a.glide !== 0 || a.ox !== 0 || a.oz !== 0) return false;
  a.passing = b; a.shiftGoal = sft; a.intend = null;
  return true;
}
