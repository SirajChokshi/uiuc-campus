import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Objective } from '../api.ts';
import { footpaths, GUIDE_SPAN } from '../footpath.ts';
import { dist, Path } from '../graph.ts';
import { stretch } from '../missions/course.ts';
import { dashOf } from '../missions/jobs.ts';
import type { Plan } from '../plan.ts';
import type { Sites } from '../sites.ts';
import { rideWay } from './classrun.ts';

interface Run { plan: Plan; guide?: Path; guideAt: number; drove?: boolean }
interface Lead { way?: Path; along: number; checked: number; next: number; busy?: () => void }

const leads = new WeakMap<Run, Lead>(), lost = new WeakSet<Run>();
const asPath = (pts: XZ[]) => new Path(pts.map((at) => ({ at, width: 2 })));

export function guideClassRide(r: Run, ctx: Ctx, sites: Sites, car: Vehicle | null, indoors: boolean, p: XZ, goal: XZ | undefined): boolean {
  if (!r.plan.vehicle || !dashOf(r.plan)?.ride || lost.has(r)) return false;
  let l = leads.get(r);
  if (!car || (car.kind !== 'bike' && car.kind !== 'scooter') || indoors || !goal) {
    if (l) { l.busy?.(); leads.delete(r); r.guide = undefined; r.guideAt = 0; }
    return false;
  }
  if (!l) leads.set(r, (l = { along: 0, checked: 0, next: 0 }));
  r.guideAt = ctx.time + 1;
  r.drove = true;
  if (ctx.time >= l.next) {
    l.next = ctx.time + 0.75;
    const on = l.way?.project(p, l.along - 30, l.along + 80);
    if (!l.way || on!.d > 14) {
      l.busy?.(); l.busy = undefined;
      const way = dist(p, goal) < 40 ? asPath([p, goal]) : rideWay(sites, p, goal);
      if (!way) { lost.add(r); leads.delete(r); r.guide = undefined; r.guideAt = 0; return false; }
      l.way = way; l.along = 0; l.checked = 0;
    } else l.along = on!.s;
    if (!l.busy && l.checked < l.way.length && l.along > l.checked - 40) mend(l, ctx, sites, goal);
  }
  r.guide = l.way;
  return true;
}

function mend(l: Lead, ctx: Ctx, sites: Sites, goal: XZ) {
  const way = l.way!, k = Math.max(0, l.along - 1), line = stretch(way, k, way.length), from = line[0];
  let done = false;
  const off = footpaths(ctx, sites).later(from, goal, 0, GUIDE_SPAN, (pts) => {
    done = true; l.busy = undefined;
    if (l.way !== way) return;
    l.way = asPath(k > 0.5 ? [...stretch(way, 0, k), ...pts.slice(1)] : pts);
    l.checked = k + GUIDE_SPAN >= way.length - 1 ? Infinity : k + GUIDE_SPAN;
  }, { line });
  if (!done) l.busy = off;
}

export function showClassRide(r: Run, o: Objective, p: XZ) {
  const l = leads.get(r);
  if (!l?.way || r.guide !== l.way || !o.target) return;
  l.along = l.way.project(p, l.along - 20, l.along + 40).s;
  o.path = stretch(l.way, l.along, l.way.length);
}
