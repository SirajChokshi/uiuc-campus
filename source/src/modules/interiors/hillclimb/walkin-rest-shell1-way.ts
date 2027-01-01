import { wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Plan } from '../plan.ts';
import { Guide, type Lane } from './walkin-shells-way.ts';

class Over extends Guide {
  private readonly well: Well | undefined;
  private readonly floor: number;
  private readonly through: boolean;
  constructor(out: Lane, inn: Lane, well: Well, floor: number, through: boolean) {
    super(out, inn);
    this.well = well; this.floor = floor; this.through = through;
    this.way.b.y = this.height(-inn.reach);
  }
  override height(t: number) {
    if (!this.well || !this.through || t >= 0) return super.height(t);
    return this.floor + slopeAt(this.well, -t);
  }
}

export function carryOver(d: Doorway, plan: Plan, y: number) {
  const g = d.way.across, w = g && wellOf(plan, d.exit);
  if (!g || !w || g instanceof Over) return;
  const end = endOf(w, { ...g.in.h, reach: g.in.reach });
  if (!end) return;
  const h = { ...g.in.h, y: y - w.drop, reach: end.reach };
  delete h.lean;
  const half = Math.max(0.05, Math.min(g.in.half, end.half));
  const n = new Over(g.out, { h, reach: end.reach, lean: 0, half, wide: Math.max(0.05, Math.min(g.in.wide, end.half)) }, w, y, end.through);
  d.way = n.way; d.turn = n.turn; d.in = { ...h, y: y + end.y };
}
