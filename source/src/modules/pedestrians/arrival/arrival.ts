import type { Agent } from '../agent.ts';

type Goal = NonNullable<Agent['goal']>;
const began = new WeakMap<Goal, number>();

export function lastStep(a: Agent, dt: number, now: number) {
  const g = a.goal, q = a.slot;
  if (!g || g.then !== 'spot' || !q || a.dist > 40 || a.state !== 'walk' || a.mind?.act || (a.group && a.group.leader !== a)) return false;
  const p = a.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
  if (d >= 0.35 || d < 0.03) return false;
  let t = began.get(g);
  if (t === undefined) began.set(g, (t = now));
  if (now - t > 0.8) return false;
  const v = 0.9, k = Math.min(1, (v * dt) / d);
  p.x += dx * k; p.z += dz * k;
  a.velocity.x = (dx / d) * v; a.velocity.z = (dz / d) * v; a.speed = v;
  a.anim = 'walk';
  a.face = q.yaw;
  return true;
}
