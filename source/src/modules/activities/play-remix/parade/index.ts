import { jobDef } from '../job.ts';
import type { Slice } from './api.ts';
import { slice as clear } from './clear/index.ts';
import { expose } from './debug.ts';
import { Escort } from './escort.ts';
import { slice as fork } from './fork/index.ts';
import { slice as mischief } from './mischief/index.ts';
import { slice as hazards } from './hazards/index.ts';
import { slice as raiders } from './raiders/index.ts';
import { slice as rival } from './rival/index.ts';
import { slice as showdown } from './showdown/index.ts';
import { planRun } from './plan.ts';
import { tuning } from './rules.ts';
import { PARADE_WORDS, paradeFights, peacefulSlices, peacefulTuning } from '../../peaceful-missions/jobs/parade.ts';

const kept = (s: Slice, drop: string[]): Slice => ({ ...s, kinds: s.kinds?.filter((k) => !drop.includes(k.id)) });
export const SLICES: Slice[] = [kept(clear, ['errand', 'spill', 'block']), kept(mischief, ['late', 'lure', 'ambush', 'prank', 'stray']), hazards, raiders, rival, { ...fork, finales: [] }, showdown];

const FRIENDLY: Slice[] = [clear, kept(mischief, ['lure', 'ambush', 'prank']), hazards, fork];

export function paradeJob() {
  const slices = paradeFights() ? SLICES : peacefulSlices(FRIENDLY);
  const kinds: Record<string, readonly string[]> = { fork: [] };
  for (const s of slices) for (const k of [...(s.kinds ?? []), ...(s.finales ?? [])]) kinds[k.id] = k.variants;
  expose(kinds);
  return jobDef({
    traffic: 0, crowd: 0.5, lineup: true,
    blurb: paradeFights() ? 'Defend the club floats with a confetti cannon. Drive off raiders, beat back the rival kazoo parade and win over the judges at the finish.' : PARADE_WORDS.blurb,
    goal: paradeFights() ? 'keep the floats intact, fend off trouble and win the showdown' : PARADE_WORDS.goal,
    work: (n) => tuning(n).length / tuning(n).speed + tuning(n).incidents * 15 + tuning(n).raids * 5,
    timeout: 'The parade ran way behind schedule',
    brief: (n) => (paradeFights() ? `${tuning(n).floats} floats to defend from ${tuning(n).raids} raids and ${tuning(n).incidents} hazards.` : PARADE_WORDS.brief(peacefulTuning(tuning(n)))),
    plan: (r, f, n, rng, rough) => planRun(slices, r, f, n, rng, rough),
    open: (c) => ({ text: 'Take the lead of the parade', first: c.start, time: c.plan.time }),
    make: (s, c, v) => new Escort(s, c, v, slices.find((q) => q.fork)?.fork, slices.flatMap((q) => q.models ?? []), ['barrier', 'cone', 'barrel', 'supplies', 'chair', 'sign', 'detour', 'waterBalloons', ...slices.flatMap((q) => q.looks ?? [])]),
  });
}
