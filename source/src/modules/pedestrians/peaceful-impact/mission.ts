import { asides } from '../../vehicles/peaceful-impact/people.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';
import { actorWay } from './actor.ts';
import { claim } from './claim.ts';
import { calmly, drawnWay, isDrawn } from './drawn.ts';
import { makeWay } from './way.ts';

type Way = (sim: Sim, ped: unknown, x: number, z: number, x2: number, z2: number, clear: () => boolean, by?: object) => boolean;

export function makeWayAll(sim: Sim, ped: unknown, x: number, z: number, x2: number, z2: number, clear: () => boolean, by: object = asides.by ?? {}) {
  if (isDrawn(ped)) return drawnWay(sim, ped, x, z, x2, z2, clear, by);
  const a = ((ped as { ped?: Agent } | null)?.ped ?? ped) as Agent;
  if (!a.position || !('npc' in a) || a.passage || a.mind?.rider === 'on') return false;
  if (a.npc?.actor && calmly()) return actorWay(sim, a.npc.actor, x, z, x2, z2, clear, by);
  if (!(makeWay as Way)(sim, a, x, z, x2, z2, clear, by)) return false;
  claim([a.position], () => a.alive && a.mind?.act?.kind === 'aside');
  return true;
}
