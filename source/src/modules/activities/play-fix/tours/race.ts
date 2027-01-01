import type { XZ } from '../../../../core/data.ts';
import type { Objective } from '../../api.ts';
import type { LiveRun } from '../../missions/flow.ts';
import type { Director } from '../../session.ts';

interface Day { now: string; finishLine?: XZ }

export function raceTarget(day: Day | undefined, o: Objective) {
  if (day?.now === 'race' && day.finishLine && o.target) o.target = day.finishLine;
}

export const FETCH = 8;

export const metCasey = (gap: number, radius: number, riding: boolean) => gap < (riding ? Math.max(10, radius + 12) : 10);

export function mendObjective(d: Director, r: LiveRun, o: Objective) {
  if (r.session && !d.indoors()) raceTarget(r.session.data.firstDay, o);
}
