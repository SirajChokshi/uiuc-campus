import type { V3 } from '../../../core/physics.ts';
import type { Prober, Rules, Traversal } from '../moves/parkour.ts';

const REACH = 0.8, LATE = 1.3;
const LOW = 1.25;

interface Flier { feet: V3; vel: V3; floorAt(x: number, top: number, z: number, depth: number): { y: number } | null }

export function followThrough(prober: Prober, rules: Rules, b: Flier, from: number, dx: number, dz: number, speed: number): Traversal | null {
  const f = b.feet, up = f.y - from;
  if (up < 0.05 || up > LOW) return null;
  const g = b.floorAt(f.x, f.y + 0.05, f.z, up + 0.5);
  if (!g || Math.abs(g.y - from) > 0.4) return null;
  const at = { x: f.x, y: g.y, z: f.z };
  const reach = b.vel.y < -2.5 && up < 0.4 ? LATE : REACH;
  if (!prober.ahead(at, dx, dz, reach)) return null;
  const m = prober.plan(at, dx, dz, Math.max(speed, 1.6), false, rules);
  if (!m || m.near > reach + 0.15 || m.top - g.y > LOW) return null;
  if (m.kind === 'mantle') m.duration = Math.max(0.28, m.duration - 0.12 * Math.min(1, up / (m.top - g.y)));
  m.from = { x: f.x, y: f.y, z: f.z };
  return m;
}
