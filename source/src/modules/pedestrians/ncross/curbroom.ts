import type { Agent } from '../agent.ts';
import type { Focus } from '../sim.ts';
import { segT } from '../util.ts';

export function playerHolds(a: Agent, f: Focus, x: number, z: number) {
  const p = a.position;
  if (!f.onFoot || f.inside || Math.abs(f.x - x) > 10 || Math.abs(f.z - z) > 10 || Math.abs(f.y - p.y) > 2) return false;
  if (Math.hypot(x - f.x, z - f.z) < 1.2) return true;
  const t = segT(f.x, f.z, p.x, p.z, x, z);
  if (t <= 0) return false;
  const gap = Math.hypot(p.x + (x - p.x) * t - f.x, p.z + (z - p.z) * t - f.z);
  return gap < Math.min(1.0, Math.hypot(p.x - f.x, p.z - f.z) - 0.05);
}

export const stepsIn = (a: Agent, f: Focus) =>
  a.state === 'wait' && (!a.group || a.group.leader === a) && f.vx * f.vx + f.vz * f.vz < 0.25;
