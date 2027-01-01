import type { Entrance } from '../../../core/data.ts';
import { routeOf } from '../door-routes.ts';
import { pinDoorstep } from '../gameplay/doorsteps.ts';
import type { HeroExit } from '../hero-spec.ts';
import type { Doorway, PartMaker } from './walkin-api.ts';
import { openingOf } from './walkin-leaf.ts';
import { astray, stepBefore, type Astray } from './walkin-lineup.ts';
import { surveyDoor } from './walkin-survey-doors.ts';

export const turnedAway = new WeakMap<HeroExit, Astray>();

function ownDoor(d: Doorway): Entrance {
  const x = d.exit, own = x.serves ?? x.door;
  if (own === d.door || !own?.at) return d.door;
  const r = routeOf(d.spec, own);
  return (r ? r.exit === x : x.matched) ? own : d.door;
}

const make: PartMaker = (w) => {
  const ctx = w.ctx;
  const judge = (d: Doorway, seen?: { at: [number, number]; width: number } | null) => {
    const e = ownDoor(d), q = surveyDoor(ctx, d.spec, d.exit, e), a = q.settled ? astray(ctx, d.spec, d.exit, e, q, seen) : null;
    if (!a) { turnedAway.delete(d.exit); return d; }
    turnedAway.set(d.exit, a);
    const step = stepBefore(e, a);
    if (step) {
      pinDoorstep(e, step);
      for (const t of w.owner?.shown?.keys() ?? []) if (t.e === e) { t.at.x = step.at[0]; t.at.z = step.at[1]; }
    }
    return a ? null : d;
  };
  return {
    judge(d) {
      try { const e = ownDoor(d), q = surveyDoor(ctx, d.spec, d.exit, e); return q.settled && Math.abs(astray(ctx, d.spec, d.exit, e, q)?.off ?? 0) > 1.2 ? judge(d) : d; } catch (err) { console.warn('[walkin] lineup', err); return d; }
    },
    fitted(d, load) {
      try {
        const e = ownDoor(d), q = surveyDoor(ctx, d.spec, d.exit, e);
        if (!q.settled || !astray(ctx, d.spec, d.exit, e, q)) return d;
        const o = q.inside.ways?.length ? null : openingOf(d, load);
        return judge(d, o && { at: [o.at.x, o.at.z], width: o.width });
      } catch (err) { console.warn('[walkin] lineup', err); return d; }
    },
  };
};
export default make;
