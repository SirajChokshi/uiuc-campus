import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';

const left = new WeakMap<Agent, number>();

export function keepSeated(a: Agent, c: Crowd): Anim {
  const n = a.npc!, was = left.get(a) ?? 0;
  left.set(a, n.react);
  if (n.react <= was || n.anim === 'down') return n.anim;
  const struck = n.reactAnim === 'hit';
  if (!struck && c.now - a.lastHit < 1) return n.anim;
  if (n.anim === 'sit' || n.anim === 'sit_ground') c.cue(a, struck ? 'duck' : 'flinch', struck ? 2.4 : 1.2);
  c.gaze(a, c.f, 5);
  return n.anim;
}

const LOWER = 0.45;

export function lounge(a: Agent, c: Crowd, dt: number) {
  const n = a.npc!, g = n.opts.gestures;
  if (!g?.length || n.react > 0 || a.dist > 20 || !(a.view as { full?: unknown } | null)?.full) return;
  n.shift = (n.shift ?? 0.3 + (a.id % 3) * 0.3) - dt;
  if (n.shift > 0) return;
  const k = n.gesture ?? 0, [anim, seconds, looks] = g[k % g.length];
  n.gesture = k + 1;
  n.shift = seconds + 0.8 + ((a.id * 7 + k * 3) % 3);
  c.cue(a, anim, seconds);
  const at = n.opts.company;
  if (at && looks) c.gaze(a, { x: at.x, y: at.y - LOWER, z: at.z }, seconds + 0.5);
}
