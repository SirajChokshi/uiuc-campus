
import type { XZ } from '../../../core/data.ts';
import { BODY } from '../climb/clear-b-body.ts';
import { keepWells, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import { lay, turns, type Half } from '../ewperf/inwalk-way.ts';
import { endOf, followSteps, slopeAt } from '../ewperf/raised-steps-way.ts';
import { rectOf, type Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';
import { endFor, type End } from './walkin-rest-room1-well.ts';

const OFF = 0.6;

export function follow(d: Doorway, plan: Plan, y: number, body: Probe | undefined) {
  const w = wellOf(plan, d.exit), end = w && endFor(w);
  if (!w || !end || d.way.across) return;
  const sill = y - w.drop;
  if (d.way.guide) { guide(d, plan, y, w, end); return; }
  if (!body || Math.abs(d.out.y - sill) > OFF) return;
  const done = Math.abs(d.way.m.y - sill) < 1e-6;
  const usual = endOf(w, d.in);
  if (done && usual && usual.through === end.through && !end.lean && (end.through || Math.abs(usual.reach - end.reach) < 0.05)) return;

  const door = w.exit.door, [nx, nz] = door.n, h = end.half + BODY + 0.01, deep = end.through ? w.run : end.reach + 0.4;
  const P = (r: number, o: number): XZ => [door.at[0] + nx * r - nz * o, door.at[1] + nz * r + nx * o];
  const r: Rect = rectOf([P(0, -h), P(deep, h)]);
  const stand: Well = { ...w, treads: [{ ...w.treads[0], r }], run: end.through ? w.run : 0 };
  const all = [...wellsOf(plan)], was = { ...d.out };
  keepWells(plan, all.map((q) => (q === w ? stand : q)));
  try {
    d.in = { ...d.in, y };
    d.out = { ...was, y: sill };
    followSteps(d, plan, body);
  } finally { keepWells(plan, all); d.out = was; }
  if (Math.abs(d.way.m.y - sill) > 1e-6) return;
  const reach = end.through ? Math.max(end.reach, 0.6) : end.reach;
  if (!end.lean && Math.abs(reach - d.way.in) < 0.01) return;
  const inn: Half = { ...d.in, reach, ...(end.lean ? { lean: end.lean } : {}) }, bent = lay(d.out, inn, d.half, y), way = d.way;
  way.b = { ...bent.b, y: way.b.y }; way.in = bent.in; way.half = Math.min(way.half, bent.half); way.halfIn = Math.min(way.halfIn, bent.halfIn); way.pace = Math.min(way.pace, bent.pace);
  if (way.levels?.in) {
    const n = Math.max(1, Math.ceil((way.in - 0.2) / 0.2));
    way.levels.in = { from: -way.in, y: Array.from({ length: n + 1 }, (_, i) => y + (end.through ? slopeAt(w, way.in - i * 0.2) : -w.drop)) };
  }
  d.in = inn; d.turn = turns(d.out, way);
}

function guide(d: Doorway, plan: Plan, y: number, w: Well, end: End) {
  const g = d.way.guide!, [ax, az] = d.exit.door.at, [ix, iz] = d.exit.door.n, [x, z] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax + ix, az + iz);
  const sill = y - w.drop, len = end.reach, seam = Math.min(0.35, len - 0.1), at = (r: number) => (end.through ? y + slopeAt(w, r) : sill);
  const leg: Leg = { x, y: sill, z, nx: ox - x, nz: oz - z, len, lean: -end.lean, endY: end.through ? y : sill, seam, land: Math.min(len, seam + 0.25),
    half: Math.max(0.05, Math.min(0.4, end.half)), keep: 0.2, floor: Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => at(i * STEP)) };
  if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
  g.in = leg;
  d.way.b = onLeg(leg, len); d.way.in = len;
  d.in = { ...d.in, reach: len };
}
