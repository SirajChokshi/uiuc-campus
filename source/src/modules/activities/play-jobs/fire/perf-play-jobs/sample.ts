import type { XZ } from '../../../../../core/data.ts';
import type { Rng, Roads } from '../../../packs/jobs/roads.ts';
import { driveTime } from '../../../packs/jobs/rules.ts';
import { wageFor, type Setup } from '../../../packs/jobs/shift.ts';
import { rngFrom } from '../../../sites.ts';
import type { Call, FirePlan } from '../api.ts';
import { band, callsAt, paidWork, planShift, rhythm } from '../chain/plan.ts';
import { bindLive, liveOf } from '../scout/ground.ts';

const WORK = 30;

interface Owed { from: XZ; level: number; rng: Rng }
const owed = new WeakMap<Roads, Owed[]>();

export function sampleShift(roads: Roads, from: XZ, level: number, rng: Rng): Setup<FirePlan> | null {
  const start = roads.origin(from);
  if (!start) return null;
  const list = owed.get(roads) ?? [];
  list.push({ from, level, rng });
  owed.set(roads, list);
  const legs = rhythm(callsAt(level), rngFrom('jobs-fire'));
  const scenes = legs.map((b): Call => {
    const [near, far] = band(b, level), leg = (near + far) / 2, stop = { ...start, leg };
    return {
      kind: 'car', variant: 'engine', place: { setting: 'kerb', name: stop.name, stop, center: stop.center }, stop,
      time: driveTime(leg, level, 10.5, 12, 8) + WORK, recipe: { spots: [] },
      lines: { title: 'Fire', call: '', go: 'Race to the fire', goal: '', advice: '', who: '', here: '', bye: '' },
      hydrant: { at: stop.curb, yaw: stop.yaw, hookup: stop.center },
    };
  });
  const priced = scenes.map((s) => ({ ...s, stop: { ...s.stop, leg: s.stop.leg + WORK * 11 } }));
  return { level, start, rng, roads, pay: wageFor(paidWork(priced, level, true), level), plan: { scenes, tank: 26, extra: { legs } } };
}

export function settleSamples(roads: Roads) {
  const list = owed.get(roads);
  if (!list) return;
  owed.delete(roads);
  const sites = roads.sites, live = liveOf(sites);
  if (live) bindLive(sites, undefined);
  try { for (const o of list) planShift(roads, o.from, o.level, o.rng, true); } finally { if (live) bindLive(sites, live); }
}
