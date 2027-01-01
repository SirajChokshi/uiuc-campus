import type { Lane } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';

const P = sample();

export function gapTaken(a: Agent, to: Lane, s: number, slack: number, bodies: Body[]) {
  if (!bodies.length || a.trip?.urgent) return false;
  to.path.at(s, P);
  const soft = slack > 1 ? 0.6 : 0;
  for (const b of bodies) {
    if (b.kind !== 'vehicle') continue;
    const rx = b.x - P.x, rz = b.z - P.z;
    if (rx > 80 || rx < -80 || rz > 80 || rz < -80) continue;
    const v = b.vx * P.dx + b.vz * P.dz;
    if (v < 1.5 || b.dx * P.dx + b.dz * P.dz < 0.8 || Math.abs((b.y ?? a.y) - a.y) > 4) continue;
    if (Math.abs(rz * P.dx - rx * P.dz) > b.hw + a.hw + 0.2) continue;
    const d = rx * P.dx + rz * P.dz, need = b.hl + a.hl + 2.5 * slack;
    if (d > 0 ? d < need + (Math.max(0, a.v - v) * 1.5 + a.v * soft) * slack : -d < need + (Math.max(0, v - a.v) * 2 + v * soft) * slack) return true;
  }
  return false;
}
