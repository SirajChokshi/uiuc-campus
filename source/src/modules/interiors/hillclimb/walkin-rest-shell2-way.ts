
import { wellOf } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { endOf, slopeAt } from '../ewperf/raised-steps-way.ts';
import type { Plan } from '../plan.ts';
import { Guide, type Lane } from './walkin-shells-way.ts';

const PACE = 3.6;

class Stepped extends Guide {
  private climb: (r: number) => number;
  constructor(out: Lane, inn: Lane, climb: (r: number) => number) {
    super(out, inn);
    this.climb = climb;
    this.way.b.y = inn.h.y + climb(inn.reach);
    this.way.pace = PACE;
  }
  override height(t: number) {
    const y = super.height(t);
    return t < 0 && this.climb ? y + this.climb(-t) : y;
  }
}

export function carryOver(d: Doorway, plan: Plan, y: number) {
  const g = d.way.across as Guide | undefined, w = g && wellOf(plan, d.exit);
  if (!g || !w || g instanceof Stepped) return;
  const end = endOf(w, { ...d.in, reach: 1.2 });
  if (!end) return;
  const sill = y - w.drop, half = Math.max(0.05, Math.min(g.in.half, end.half));
  const h = { x: g.in.h.x, y: sill, z: g.in.h.z, nx: g.in.h.nx, nz: g.in.h.nz, reach: end.reach };
  const n = new Stepped(g.out, { h, reach: end.reach, lean: 0, half, wide: half }, end.through ? (r) => w.drop + slopeAt(w, r) : () => 0);
  d.way = n.way; d.turn = n.turn; d.in = { ...h, y: n.way.b.y };
}
