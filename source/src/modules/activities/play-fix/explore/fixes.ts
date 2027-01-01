import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';

export const POSTS = '123';

export function solvedClock(s: { time: number | undefined; step: { progress?: string } }, i: number, n: number, pause = 5) {
  s.step.progress = `${i + 1}/${n}`;
  if (s.time !== undefined) s.time = i === n - 1 ? undefined : s.time + pause;
}

export const GATHER = 17;
export const tourGoal = (stray: string | undefined, place: string) => (stray ? `Call ${stray} back to the group` : `Lead your group to ${place}`);

export const escorted = (who: XZ, me: XZ, goal: XZ) => dist(who, me) < 18 || dist(who, goal) < 18;
