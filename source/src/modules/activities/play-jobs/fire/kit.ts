import type { XZ } from '../../../../core/data.ts';
import { local } from '../../packs/jobs/roads.ts';
import { driveTime } from '../../packs/jobs/rules.ts';
import type { Ask, Call, Kind, Lines, Place, PlanCtx, Recipe, Setting } from './api.ts';
import { settleCall } from './people.ts';
import { hydrantFor, scout, sideOf } from './scout/scout.ts';
import { Sim } from './sim/sim.ts';

export const ask = (c: PlanCtx, settings: readonly Setting[], more: Partial<Ask> = {}): Ask =>
  ({ from: c.from, near: c.near, far: c.far, settings, avoid: c.avoid, home: c.home, rng: c.rng, rough: c.rough, ...more });

export const find = (c: PlanCtx, settings: readonly Setting[], more: Partial<Ask> = {}) => scout(c.roads, ask(c, settings, more));

export function makeCall(c: PlanCtx, kind: Kind, variant: string, place: Place, recipe: Recipe, lines: Lines, more: Partial<Call> = {}): Call {
  const s = place.stop, side = -sideOf(s, place.center);
  const crowd: XZ[] = [];
  for (const u of [-6, 6, -10]) { const p = c.roads.verge(local(s.center, s.yaw, u), s.yaw, s.width, side, 0.6); if (p && crowd.length < 2) crowd.push(p); }
  const time = driveTime(s.leg, c.level, 10.5, 12, 8) + Math.ceil(10 + Sim.effort(recipe) * 1.3);
  return settleCall({ kind, variant, place, stop: s, time, recipe, lines, hydrant: hydrantFor(c.roads, s), crowd, ...more });
}
