
import type { XZ } from '../../../core/data.ts';
import { RISER, TREAD, cutOf, siteOf, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import type { Well } from '../climb/sidegrade-well.ts';
import { endOf } from '../ewperf/raised-steps-way.ts';
import { authoredAt, floorsAt } from '../far-doors.ts';
import { stairRect, type Stair } from '../furnish.ts';
import { inPoly, overlaps, rectOf, type Rect } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Exit, Plan } from '../plan.ts';

export type Taken = (x: number, z: number) => boolean;

const DEEP = [1.4, 1.25, 1.6], BEYOND = 0.8;
const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];

export function takenOn(plan: Plan, hosts: readonly HeroSpec[], y: number): Taken | null {
  const ls = floorsAt(hosts, y);
  return ls.length ? (x, z) => authoredAt(ls, plan.frame.toWorld(x, z)) : null;
}

const hits = (taken: Taken, r: Rect) => {
  const nx = Math.ceil((r.x1 - r.x0) / 0.3), nz = Math.ceil((r.z1 - r.z0) / 0.3);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (taken(r.x0 + ((r.x1 - r.x0) * i) / nx, r.z0 + ((r.z1 - r.z0) * j) / nz)) return true;
  return false;
};

export function intrudes(w: Well, taken: Taken) {
  const { at, n } = w.exit.door, end = endOf(w, { x: 0, y: 0, z: 0, nx: 0, nz: 1, reach: 1.2 });
  const on = (r: number) => taken(at[0] + n[0] * r, at[1] + n[1] * r);
  return taken(w.top[0], w.top[1]) || taken(w.stand[0], w.stand[1]) || (!!end && (on(end.reach) || on(Math.min(end.reach, 0.6))));
}

export function turnedWell(plan: Plan, exit: Exit, drop: number, width: number, taken: Taken, stairs: readonly Stair[] = [], others: readonly Well[] = []): Well | null {
  const S = siteOf(plan, exit, drop), cut = cutOf(exit), h = Math.abs(drop);
  if (!S || !cut || (drop < 0 && S.room.h - 0.06 - h < 1.95)) return null;
  const door = exit.door, { room, d } = S, n = Math.max(2, Math.ceil(h / RISER - 1e-6)), run = (n - 1) * TREAD;
  const half = Math.max(Math.min(width, door.w) / 2 + 0.1, door.w / 2);
  const P = (r: number, e: number, o: number): XZ => [door.at[0] + DX[d] * r + DX[e] * o, door.at[1] + DZ[d] * r + DZ[e] * o];
  const box = (r0: number, r1: number, e: number, o0: number, o1: number) => rectOf([P(r0, e, o0), P(r1, e, o1)]);
  const inside = (r: Rect) => [[r.x0 + 0.05, r.z0 + 0.05], [r.x1 - 0.05, r.z0 + 0.05], [r.x0 + 0.05, r.z1 - 0.05], [r.x1 - 0.05, r.z1 - 0.05], [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]].every(([x, z]) => inPoly(room.poly, x, z));
  const hard = [...stairs.map((q) => stairRect(q, 0.2)), ...others.flatMap((w) => w.legs)];
  const blocks = (r: Rect) => room.doors.some((q) => q !== door && q.at[0] > r.x0 - 0.3 && q.at[0] < r.x1 + 0.3 && q.at[1] > r.z0 - 0.3 && q.at[1] < r.z1 + 0.3);
  for (const deep of DEEP) for (const e of [(d + 1) & 3, (d + 3) & 3]) {
    const pad = box(0, deep, e, -half, half), flight = box(0, deep, e, half, half + run), past = box(0, deep, e, half + run, half + run + BEYOND), top = P(deep / 2, e, half + run + 0.6);
    if (deep < Math.min(width, door.w) - 0.05) continue;
    if (![pad, flight, past].every((r) => inside(r) && !hits(taken, r) && !hard.some((k) => overlaps(k, r))) || blocks(pad) || blocks(flight)) continue;
    const legs: WellLeg[] = [{ r: pad, d, n: 0 }, { r: flight, d: e, n }];
    return wellFrom(plan, exit, drop, legs, top, TREAD);
  }
  return null;
}
