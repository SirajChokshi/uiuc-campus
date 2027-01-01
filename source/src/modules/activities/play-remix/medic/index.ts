import { wageFor } from '../../packs/jobs/shift.ts';
import { again, mark, remember } from '../../play-world/medic/memory.ts';
import { acquaint } from '../../play-world/medic/scene.ts';
import { jobDef } from '../job.ts';
import { expose, pageCtx } from './debug.ts';
import { Host } from './host.ts';
import { callsAt } from './model.ts';
import { brief, planRounds } from './plan.ts';
import { DEFS } from './registry.ts';
import type { Plan } from './rounds.ts';
import { allowedKinds, peacefulJobs } from '../../peaceful-missions/jobs/variants.ts';

type Laid = NonNullable<ReturnType<typeof planRounds>>;
const fresh = (p: Laid): Laid => ({ ...p, start: { ...p.start }, plan: { ...p.plan, care: p.plan.care.map((d) => ({ ...d })), calls: p.plan.calls.map((c): Plan['calls'][number] => ({ ...c, fig: undefined, stop: { ...c.stop } })) } });

export function medicJob() {
  expose(allowedKinds('jobs-medic', Object.fromEntries(Object.values(DEFS).map((d) => [d.kind, d.variants]))));
  return jobDef({
    blurb: `Answer a chain of silly emergencies for Nurse Odessa. ${peacefulJobs() ? 'Coax over' : 'Chase down'} wandering joggers, sort out skater pile-ups and decide who rides where.`,
    timeout: 'Another crew scooped up your patients',
    goal: 'keep patients comfortable, drive gently and choose well',
    brief, work: callsAt,
    plan: (roads, from, level, rng, rough) => {
      const ctx = rough ? undefined : pageCtx();
      let p: Laid | null;
      if (ctx?.services.questWorld) {
        acquaint(ctx, roads);
        const m = mark(rng), was = again<Laid>(roads, m.id, from, level);
        rng = m.rng;
        p = was ? fresh(was) : planRounds(roads, from, level, rng, rough);
        if (p) remember(roads, m.id, from, level, fresh(p), p.plan);
      } else p = planRounds(roads, from, level, rng, rough);
      return p && { level: p.level, start: p.start, rng, roads, pay: wageFor(p.work, p.level), plan: p.plan };
    },
    open: (c) => ({ text: 'Answer the first call', first: c.plan.calls[0].stop, time: c.plan.time }),
    make: (s, c, v) => new Host(s, c, v),
  });
}
