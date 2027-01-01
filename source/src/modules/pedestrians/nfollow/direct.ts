import type { V3 } from '../../../core/physics.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Actor } from '../actors/api.ts';
import type { Agent } from '../agent.ts';

interface Gaze { at: V3; until: number }
const gazes = new WeakMap<object, Gaze>();
const drawn = (a: Agent) => (a.view as { full?: Character | null } | null)?.full ?? null;

export function directable<T extends Actor | null>(actor: T, now: () => number): T {
  const a = actor?.ped as Agent | undefined;
  if (!actor || !a) return actor;
  actor.lookAt = (at: V3 | null, seconds = 3) => { if (at) gazes.set(a, { at, until: now() + seconds }); else gazes.delete(a); };
  actor.emote = (anim: Anim | null, seconds?: number, upper = true) => {
    if (actor.vehicle) return 0;
    return drawn(a)?.oneShot?.(anim, { seconds, upper }) || 0;
  };
  return actor;
}

export function directed(a: Agent, now: number): V3 | null {
  const g = gazes.get(a);
  if (!g) return null;
  if (g.until > now) return g.at;
  gazes.delete(a);
  return null;
}
