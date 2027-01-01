import type { Agent } from '../agent.ts';
import type { Through } from '../bugpeds/through.ts';

const OVERDUE = 1.5;

export function overdue(a: Agent, t: Through) {
  if (!t.out || t.t < t.len + OVERDUE) return false;
  const p = a.position;
  t.endX = p.x; t.endZ = p.z; t.endY = p.y;
  a.velocity.x = a.velocity.z = a.speed = 0; a.anim = 'idle';
  return true;
}
