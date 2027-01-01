
import type { XZ } from '../../../core/data.ts';
import { BODY } from '../climb/clear-b-body.ts';
import { keepWells, levelAt, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import { endOf, followSteps } from '../ewperf/raised-steps-way.ts';
import { guideSteps } from './walkin-fit-steps.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';
import { entryOf, type Entry } from './walkin-rest-room4-well.ts';

export function standIn(w: Well, e: Entry): Well {
  const { at, n } = w.exit.door, deep = Math.max(1.0, e.reach + 0.4), s = e.half + BODY;
  const P = (c: number): XZ => [at[0] + n[0] * deep - n[1] * c, at[1] + n[1] * deep + n[0] * c];
  const p = P(s), q = P(-s);
  return { ...w, run: 0, treads: [{ r: { x0: p[0], z0: p[1], x1: q[0], z1: q[1] }, y: -w.drop, up: n, flat: true }] };
}

export function follow(d: Doorway, st: Staged, body: Probe | undefined) {
  const plan = st.plan, w = wellOf(plan, d.exit), e = w && entryOf(w);
  if (!w || !e) return;
  const g = d.way.guide, usual = endOf(w, d.in);
  if (g && e.leg) {
    const { from, to } = e.leg, len = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / len, uz = (to[1] - from[1]) / len;
    const [x, z] = plan.frame.toWorld(...from), [ox, oz] = plan.frame.toWorld(from[0] + ux, from[1] + uz);
    const floor = Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => st.y + levelAt(plan, from[0] + ux * i * STEP, from[1] + uz * i * STEP));
    for (let i = 1; i < floor.length; i++) floor[i] = Math.max(floor[i], floor[i - 1] - 0.6 * STEP);
    for (let i = floor.length - 2; i >= 0; i--) floor[i] = Math.max(floor[i], floor[i + 1] - 0.6 * STEP);
    const leg: Leg = { x, y: floor[0], z, nx: ox - x, nz: oz - z, len, lean: 0, endY: floor[floor.length - 1], seam: 0.2, land: 0.45, half: 0.15, keep: 0.2, floor };
    if (Math.abs(turnOf(g.out, leg)) <= MOST_TURN) { g.in = leg; d.way.b = onLeg(leg, len); d.way.in = len; d.in = { ...d.in, reach: len }; return; }
  }
  const short = !!g?.in.floor && !e.through && !!usual && usual.reach > e.reach + 0.01;
  if (g ? !!g.in.floor && !short : !body || !!d.way.floor || !!d.way.levels?.in) return;
  const all = [...wellsOf(plan)];
  keepWells(plan, [usual && e.through ? w : standIn(w, e)]);
  try {
    if (g) guideSteps(d, plan, st.y);
    else followSteps(d, plan, body!);
  } finally { keepWells(plan, all); }
}
