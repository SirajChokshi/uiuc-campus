
import { wellOf } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { depth, type Half } from '../ewperf/inwalk-way.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Plan } from '../plan.ts';
import { guideSteps } from './walkin-fit-steps.ts';
import type { Leg } from './walkin-fit-way.ts';
import { Guide, type Lane } from './walkin-shells-way.ts';

const OFF = 0.25;
const CLEAR = 0.6;

class Stepped extends Guide {
  private over: (t: number) => number;
  constructor(out: Lane, inn: Lane, over: (t: number) => number) { super(out, inn); this.over = over; }
  override height(t: number) {
    if (!this.over || t >= 0) return super.height(t);
    return this.over(t);
  }
}

export function carryOver(d: Doorway, plan: Plan, y: number) {
  const w = wellOf(plan, d.exit);
  if (!w) return;
  const sill = y - w.drop;
  if (Math.abs(d.out.y - sill) > OFF) return;
  if (d.way.guide) { if (!d.way.guide.in.floor) guideSteps(d, plan, y); return; }
  const was = d.way.across;
  if (!was || was instanceof Stepped) return;
  const back = Math.max(0, -depth(was.in.h, was.out.h.x, was.out.h.z)), end = endOf(w, { ...was.in.h, reach: was.in.reach });
  if (!end) return;
  if (!end.through && end.reach < back + CLEAR) return;
  const reach = Math.max(end.reach, back + CLEAR);
  const h: Half = { ...was.in.h, y: sill, reach };
  delete h.lean;
  const half = Math.max(0.05, Math.min(was.in.half, end.half));
  const g = new Stepped(was.out, { h, reach, lean: 0, half, wide: half }, (t) => y + (end.through ? slopeAt(w, -t) : end.y));
  g.way.m.y = sill; g.way.b.y = y + end.y;
  d.in = { ...h, y: y + end.y };
  d.way = g.way; d.turn = g.turn;
}

export function mendSill(l: Leg, y: number) {
  if (!l.floor || l.floor.length < 2 || Math.abs(l.floor[1] - y) > 0.1 || l.floor[1] - l.floor[0] < 0.1) return;
  l.floor[0] = l.y = l.floor[1];
  if (l.floor.every((v) => Math.abs(v - l.endY) <= 0.03)) { l.y = l.endY; delete l.floor; }
}
