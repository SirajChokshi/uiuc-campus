
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { inPoly } from '../geom.ts';
import type { Threshold } from './walkin-api.ts';

export const TURN = 10;
const SHALLOW = 0.38, SQUARE = 0.55;
const HOLD = 0.08, SURE = 2.5;
export const MARKED = 28;

export interface Front { x: number; z: number; nx: number; nz: number; half: number }

export function turnIn(g: Front, x: number, z: number, ux: number, uz: number): number {
  const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz);
  if (d > TURN) return Infinity;
  const front = -(dx * g.nx + dz * g.nz), side = dz * g.nx - dx * g.nz;
  if (front < -1) return Infinity;
  const into = -(ux * g.nx + uz * g.nz);
  if (into < SHALLOW + (SQUARE - SHALLOW) * Math.max(0, (d - 4) / (TURN - 4))) return Infinity;
  if (front < 0.4) return Math.abs(side) < g.half + 0.5 && into > SQUARE ? Math.abs(side) : Infinity;
  const run = front / into, miss = Math.abs(side - (uz * g.nx - ux * g.nz) * run);
  const room = g.half + 0.5 + run * (into > SQUARE ? 0.2 : 0.08);
  return miss <= room ? run + miss * 2 : Infinity;
}

export class Turn<T> {
  private next: T | null = null;
  private held = 0;
  step(best: T | null, score: number, dt: number): T | null {
    if (best === null) { this.next = null; this.held = 0; return null; }
    if (best !== this.next) { this.next = best; this.held = 0; }
    this.held += dt;
    return this.held >= HOLD || score < SURE ? best : null;
  }
  clear() { this.next = null; this.held = 0; }
}

interface Goal { building?: string; at: readonly (readonly number[])[] }

export function goalOf(ctx: Pick<Ctx, 'services' | 'state'>): Goal | null {
  const A = ctx.services.activities as { objective?: { target?: number[]; buildingId?: string; course?: unknown[] } | null; indoorGuide?: { place?: { near?: number[] } } | null } | undefined;
  const o = A?.objective && !A.objective.course?.length ? A.objective : null;
  const building = o?.buildingId, inner = A?.indoorGuide?.place?.near;
  const w = (ctx.state as { waypoint?: number[] | null } | undefined)?.waypoint, t = o?.target;
  if (!building && !w && !t && !inner) return null;
  const at: number[][] = [];
  for (const q of [t, inner, w]) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) at.push(q);
  return { building, at };
}

export function leadsTo(g: Goal, t: Pick<Threshold, 'b' | 'at'>): boolean {
  if (g.building === t.b.id) return true;
  for (const [x, z] of g.at) {
    const d = Math.hypot(t.at.x - x, t.at.z - z);
    if (d < 4 || (d < 80 && inPoly(t.b.polygon, x, z))) return true;
  }
  return false;
}

export function markedDoor<T extends Pick<Threshold, 'b' | 'at'>>(g: Goal, doors: Iterable<T>, p: V3, v: V3, far: number, ok: (t: T) => boolean): T | null {
  let best: T | null = null, low = Math.min(MARKED, far);
  const speed = Math.hypot(v.x, v.z);
  for (const t of doors) {
    const dx = t.at.x - p.x, dz = t.at.z - p.z, d = Math.hypot(dx, dz);
    if (d >= low || (speed > 1 && d > 6 && (dx * v.x + dz * v.z) / (d * speed) < -0.3)) continue;
    if (leadsTo(g, t) && ok(t)) { low = d; best = t; }
  }
  return best;
}
