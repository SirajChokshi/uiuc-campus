
import { wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import { inRect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

const SEAM = 0.35, PAST = 0.25;

export function guideSteps(d: Doorway, plan: Plan, y: number) {
  const g = d.way.guide, w = g && wellOf(plan, d.exit);
  if (!g || !w) return;
  const end = endOf(w, { ...d.in, reach: 1.2 });
  g.landing = end?.through ? null : landingOf(w, plan);
  if (!end) return;
  const [ax, az] = d.exit.door.at, [ix, iz] = d.exit.door.n, [x, z] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax + ix, az + iz);
  const sill = y - w.drop, len = end.reach, seam = Math.min(SEAM, len - 0.1);
  const at = (r: number) => (end.through ? y + slopeAt(w, r) : sill);
  const leg: Leg = { x, y: sill, z, nx: ox - x, nz: oz - z, len, lean: 0, endY: y + end.y, seam, land: Math.min(len, seam + PAST),
    half: Math.max(0.05, Math.min(0.4, end.half)), keep: 0.2, floor: Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => at(i * STEP)) };
  if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
  g.in = leg;
  d.way.b = onLeg(leg, len); d.way.in = len;
  d.in = { ...d.in, reach: len };
}

export function carrySteps(d: Doorway, plan: Plan, y: number) {
  const g = d.way.across, w = g && wellOf(plan, d.exit);
  if (!g || !w) return;
  const sill = y - w.drop;
  g.landing = Math.abs(g.in.h.y - sill) < 0.05 && Math.abs(g.way.b.y - sill) < 0.1 ? landingOf(w, plan) : null;
}

function landingOf(w: Well, plan: Plan) {
  const pads = w.treads.filter((t, i) => !i || (t.flat && Math.abs(t.y + w.drop) < 1e-3)).map((t) => t.r);
  return (x: number, z: number) => { const [a, b] = plan.frame.toLocal(x, z); return pads.some((r) => inRect(r, a, b, 0.1)); };
}
