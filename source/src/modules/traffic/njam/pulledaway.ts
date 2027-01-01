import type { Agent, Body } from '../sim.ts';

export function pulledAway(a: Agent, p: Body, bodies: readonly Body[]) {
  if (a.trip?.urgent || p.ref === undefined || (p.kind !== 'vehicle' && p.kind !== 'crash')) return false;
  const lon = (p.x - a.x) * a.dx + (p.z - a.z) * a.dz, reach = a.hl + p.hl;
  if (lon < -reach) return false;
  if (!bodies.includes(p)) return true;
  const v = p.vx * a.dx + p.vz * a.dz;
  return lon > reach + 1 && (v > 1.5 || lon > reach + 30);
}
