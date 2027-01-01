import { allowedKinds } from '../../peaceful-missions/jobs/variants.ts';
import { steady } from '../../play-world/moving/plan.ts';
import { jobDef } from '../job.ts';
import { expose, forcedRound } from './debug.ts';
import { brief, planShift, type MovingPlan } from './plan.ts';
import { defOf, KINDS } from './registry.ts';
import { roundsAt } from './rules.ts';
import { HaulShift } from './shift.ts';

export function movingJob() {
  expose(() => allowedKinds('jobs-moving', Object.fromEntries(KINDS.map((k) => [k.id, k.variants ?? []]))));
  return jobDef<MovingPlan>({
    traffic: 0.45,
    blurb: 'Haul students’ most precious, least sensible cargo. Choose what rides together, which way to go and how hard to push.',
    goal: 'keep the cargo whole, keep moving and make smart calls',
    work: (n) => roundsAt(n) + n * 0.1,
    timeout: 'You missed the move-in deadline', brief,
    plan: steady(planShift, () => JSON.stringify(forcedRound((id) => !!defOf(id)))),
    open: (c) => { const r = c.plan.rounds[0]; return { text: 'Meet your customer', first: (r.items.find((i) => !i.hidden) ?? r.items[0]).from, time: r.time }; },
    make: (s, c, v, tales) => new HaulShift(s, c, v, c.level > 1 && tales?.length ? tales[c.level % tales.length] : undefined),
  });
}
