import type { Wayfinding } from '../gen/wayfinding.ts';
import type { Plan } from '../plan.ts';

const quiet = new WeakMap<Plan, Set<number>>();
export const keepQuiet = (plan: Plan, rooms: Set<number>) => { quiet.set(plan, rooms); };

export function withoutHouseSigns(wf: Wayfinding | null): Wayfinding | null {
  const q = wf && quiet.get(wf.plan);
  if (!wf || !q?.size) return wf;
  return { ...wf, directions: wf.directions.filter((d) => !q.has(d.room)), marks: wf.marks.filter((m) => m.kind === 'exit' || !q.has(m.room)), directory: wf.directory && q.has(wf.directory.room) ? null : wf.directory };
}
