import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';

export const GETTING_UP = 0.9;

const up = new WeakSet<Agent>();

export function lying(a: Agent): Anim {
  if (a.anim === 'idle' && up.has(a)) return 'idle';
  up.delete(a);
  return 'down';
}

export function riseFor(a: Agent) {
  if (up.delete(a) || a.anim !== 'down') return 0;
  up.add(a);
  a.anim = 'idle'; a.face = a.yaw;
  a.velocity.x = a.velocity.z = 0;
  return GETTING_UP;
}

export function rising(a: Agent) {
  const t = riseFor(a);
  if (t) a.timer = t;
  return t > 0;
}
