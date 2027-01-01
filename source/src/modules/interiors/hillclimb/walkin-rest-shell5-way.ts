
import { wellOf } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Half, Walker } from '../ewperf/inwalk-way.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Plan } from '../plan.ts';
import { Guide, type Lane } from './walkin-shells-way.ts';

const OFF = 0.25;
const GUARD = 0.12;
const PACE = 3.6;

export class Stepped extends Guide {
  private climb: (r: number) => number;

  constructor(out: Lane, inn: Lane, climb: (r: number) => number) {
    super(out, inn);
    this.climb = climb;
    this.way.b.y = this.height(-inn.reach);
    this.way.pace = PACE;
  }
  override height(t: number) {
    const y = super.height(t);
    return t < 0 && this.climb ? y + this.climb(-t) : y;
  }
  override carry(b: Walker, dt: number) {
    const v = b.vel, s = Math.hypot(v.x, v.z);
    if (s > PACE && this.way.held) { v.x *= PACE / s; v.z *= PACE / s; }
    return super.carry(b, dt);
  }
}

export function overSteps(d: Doorway, plan: Plan, y: number) {
  const w = wellOf(plan, d.exit), was = d.way.across;
  if (!w || was instanceof Stepped) return;
  const sill = y - w.drop;
  if (Math.abs(d.out.y - sill) > OFF) return;
  const end = endOf(w, { ...d.in, reach: 1.2 });
  if (!end) return;
  const half = Math.max(0.05, end.half - GUARD), g = d.way.guide;
  if (g) {
    if (g.in.floor) { g.in.half = Math.min(g.in.half, half); d.way.m.y = sill; }
    return;
  }
  if (!was) return;
  const h: Half = { x: was.in.h.x, y: sill, z: was.in.h.z, nx: was.in.h.nx, nz: was.in.h.nz, reach: end.reach };
  const inn: Lane = { h, reach: end.reach, lean: 0, half: Math.min(was.in.half, half), wide: half };
  const s = new Stepped(was.out, inn, (r) => (end.through ? slopeAt(w, r) + w.drop : 0));
  d.in = { ...h, y: y + end.y };
  d.way = s.way; d.turn = s.turn;
}
