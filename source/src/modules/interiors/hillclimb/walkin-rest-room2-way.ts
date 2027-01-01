
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import { levels } from '../ewperf/inwalk-level.ts';
import { lay, middle, onWay, pointOn, turns } from '../ewperf/inwalk-way.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';
import { carryOf } from './walkin-rest-room2-fit.ts';

const EVERY = 0.2, PACE = 3.6, SEAM = 0.35;

export function carryOver(d: Doorway, plan: Plan, y: number, body?: Probe) {
  const w: Well | undefined = wellOf(plan, d.exit), c = w && carryOf(w);
  if (!w || !c) return;
  const sill = y - w.drop, inside = (r: number) => (c.through ? y + slopeAt(w, r) : sill), end = c.through ? y : sill;
  const g = d.way.guide;
  if (g) {
    if (g.in.floor && endOf(w, { ...d.in, reach: 1.2 })) return;
    const [ax, az] = d.exit.door.at, [ix, iz] = d.exit.door.n;
    const at = (s: number, r = 0): XZ => plan.frame.toWorld(ax + iz * s + ix * r, az - ix * s + iz * r);
    const [x, z] = at(c.off), [ox, oz] = at(c.off, 1);
    const len = c.reach, seam = Math.min(SEAM, len - 0.1);
    const leg: Leg = { x, y: sill, z, nx: ox - x, nz: oz - z, len, lean: c.off - c.lean, endY: end, seam, land: Math.min(len, seam + 0.25),
      half: Math.min(0.4, c.half), keep: 0.2, floor: Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => inside(i * STEP)) };
    if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
    g.in = leg;
    d.way.b = onLeg(leg, len); d.way.in = len;
    d.in = { ...d.in, reach: len };
    return;
  }
  if (d.way.across || d.way.floor || d.way.levels?.in) return;
  const was = d.way, inn = { ...d.in, y, reach: c.reach, lean: Math.abs(c.lean) > 0.05 ? c.lean : undefined };
  const way = lay({ ...d.out, y }, inn, d.half, y);
  way.halfIn = Math.max(0.05, Math.min(way.halfIn, c.half)); way.half = Math.min(way.half, way.halfIn, 0.15); way.pace = Math.min(way.pace, PACE);
  const on = (t: number) => pointOn(way, t, middle(way, t));
  const out = was.levels?.out ?? (body ? levels({ floorAt: (px, top, pz, deep) => body.floorAt(px, top, pz, deep, GROUP.ground | GROUP.static) }, on, Math.min(way.out - 0.2, onWay(way, d.out.x, d.out.z).t + 0.3), way.out, was.a.y) : { from: 0, y: [was.a.y, was.a.y] });
  const n = Math.max(1, Math.ceil((way.in - 0.2) / EVERY));
  way.levels = { out, in: { from: -way.in, y: Array.from({ length: n + 1 }, (_, i) => inside(way.in - i * EVERY)) } };
  way.a.y = was.a.y; way.m.y = sill; way.b.y = end;
  d.in = { ...inn, y: end };
  d.way = way; d.turn = turns(d.out, way);
}
