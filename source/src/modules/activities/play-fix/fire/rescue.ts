import { lower } from '../../play-jobs/fire/hard-play-firesweep/words.ts';
import type { Crew, Threat } from '../../play-jobs/fire/api.ts';
import type { After } from '../../play-jobs/fire/rescue/timing.ts';
import type { Sim, Victim } from '../../play-jobs/fire/sim/sim.ts';

export function switchAfter(sim: Sim, v: Victim, after?: After) {
  if (sim.victims.some((q) => q !== v && sim.active(q))) return true;
  const st = after && sim.stakes[after.stakes];
  return !!st && st.state === 'live' && !v.blockers.includes(st.at);
}

export const mayLure = (crew: Pick<Crew, 'picked'>) => !crew.picked;

export function feeding(crew: Pick<Crew, 'sim' | 'aim'>, t: Threat): string | undefined {
  const a = crew.aim?.i;
  if (t.what !== 'spread' || a === undefined || a === t.at) return undefined;
  const name = (i: number) => lower(crew.sim.cells[i]?.label ?? 'fire');
  return `Hold [E] · Finish this fire or soak the ${name(t.at)}`;
}
