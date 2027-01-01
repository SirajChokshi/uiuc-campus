import type { Ctx } from '../../../../core/types.ts';
import { draft, type Env, type Kind } from '../../packs/encounters/common.ts';
import { earlyOf, hostOf } from '../../play-world/road/scene.ts';
import { standing } from '../../play-world/road/stranded.ts';
import { due } from '../../play-world/stranded/early.ts';
import { occupied, waitingNear } from '../../play-world/stranded/keep.ts';
import { forced, layOut, payFor, say, switches, type Breakdown } from './plan.ts';
import { stageBreakdown } from './scene.ts';
import { breakdownAllowed } from '../../peaceful-encounters/stranded.ts';

let world: Ctx | null = null;

function again(e: Env): Breakdown | null {
  world = hostOf(e.sites)?.ctx ?? world;
  if (!world || earlyOf(e)) return null;
  const sw = switches(), want = forced(e, sw), drive = e.mode === 'car';
  const b = due<Breakdown>(e.sites, e.at, e.yaw, drive) ?? waitingNear<Breakdown>(world, e.at, drive ? 160 : 90, (q) => !!q.c.drive === drive && breakdownAllowed(q.c) && (!want || q.c === want));
  if (b && !breakdownAllowed(b.c)) return null;
  if (b) { const i = b.c.ways.findIndex((w) => w.id === sw.way); if (i >= 0) b.first = i; }
  return b;
}

function fresh(e: Env): Breakdown | null {
  const ctx = world;
  if (!ctx) return layOut(e);
  return layOut({ ...e, taken: (p, r) => (r >= 5 && occupied(ctx, p)) || !!e.taken?.(p, r) });
}

export function breakdowns<L extends object>(old: Kind<L>): Kind<L | Breakdown> {
  const mine = (l: L | Breakdown): l is Breakdown => 'spots' in l;
  return {
    ...old,
    description: 'A car has broken down at the curb. Find out what’s wrong and choose how to help the driver.',
    layout: (e) => again(e) ?? (!forced(e) && standing(e) ? old.layout(e) : null) ?? fresh(e) ?? (forced(e) ? null : old.layout(e)),
    draft: (l) => (mine(l) ? draft(payFor(l.c.ways[l.first], l.spots[l.first]), [say(l, l.first, l.c.ways[l.first].title), l.spots[l.first]?.at ?? l.k.park]) : old.draft(l)),
    stage: (l, st, e) => { world = st?.ctx ?? world; return mine(l) ? stageBreakdown(l, st, e) : old.stage(l, st, e); },
  };
}
