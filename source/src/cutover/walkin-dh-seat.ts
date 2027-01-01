
import type { Cell } from '../core/intrusion.ts';
import type { Ctx } from '../core/types.ts';
import { spaceOf as entriesOf } from '../modules/interiors/climb/sidegrade-clear.ts';
import { wellsOf } from '../modules/interiors/climb/sidegrade-well.ts';
import { crosses, spaceOf } from '../modules/interiors/ewperf/cause-seat-clear.ts';
import { seatedOf } from '../modules/interiors/ewperf/cause-seat.ts';
import { laidAt, stepStats } from '../modules/interiors/ewperf/raised-steps.ts';
import { rPoly } from '../modules/interiors/geom.ts';
import type { Plan } from '../modules/interiors/plan.ts';
import { cut, type Any } from './api.ts';
import { alone } from './doorpatio.ts';

export function seatedCells(plan: Plan, y: number, cells: Cell[]): Cell[] {
  const out: Cell[] = crosses(plan.floor) ? plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => ({ polygon: plan.frame.polyToWorld(r.poly), bottom: y, top: y + Math.max(2, r.h) })) : cells;
  const low = wellsOf(plan).filter((w) => w.drop > 0);
  return low.length ? [...out, ...low.flatMap((w) => w.legs.map((l) => ({ polygon: plan.frame.polyToWorld(rPoly(l)), bottom: y - w.drop, top: y + 2 })))] : out;
}

export function seatedGround(ctx: Ctx, plan: Plan, y: number) {
  const out: Any[] = [];
  try {
    if (crosses(plan.floor)) out.push(...(spaceOf(plan, y)?.prisms ?? []));
    if (wellsOf(plan).some((w) => w.drop > 0)) out.push(...(entriesOf(plan, y, ctx.geo ? (x, z) => ctx.geo.height(x, z) : undefined)?.prisms ?? []));
  } catch {   }
  return alone(out);
}

cut.notes.walkinSeat = stepStats;
(globalThis as Any).__walkinSeat = { stats: stepStats, seatedOf, laidAt };
