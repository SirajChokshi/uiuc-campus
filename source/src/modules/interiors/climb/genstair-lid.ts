import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { linkAt } from '../fix/cores-climb-live.ts';
import { inPoly, overlaps, rPoly, type Rect } from '../geom.ts';
import type { PRoom, Plan } from '../plan.ts';
import { coredOf } from './staircore-plan.ts';
import { flightBlocked, holdLid, lidClear, lidOn, lidTop, lowOn } from './walkstair-lid.ts';
import { lowCuts, outCuts, sunkCuts } from './walkstair-plan.ts';

export const LID_BLOCKED = 'authored: this stair would run into an authored room beside the fitted floor';

export function lidBlocks(L: InteriorLayout, i: number, at: XZ, p: Plan, r: PRoom) {
  const f = L.floors[i], d = coredOf(f)?.doors.find((q) => q.stair && Math.hypot(q.stand[0] - at[0], q.stand[1] - at[1]) < 5);
  const own = d && f.rooms.find((q) => q.polygon?.[0]?.length > 2 && inPoly(q.polygon, ...d.stand));
  if (own) return flightBlocked(L, i, linkAt(L, i, at), 1.5, own.polygon, true);
  return flightBlocked(L, i, linkAt(L, i, at), 1.5, p.frame.polyToWorld(r.poly));
}

export const lidBlocksAt = (L: InteriorLayout, i: number, p: Plan, q: Rect) => flightBlocked(L, i, p.frame.toWorld((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2), 0.3, p.frame.polyToWorld(rPoly(q)), !!coredOf(L.floors[i])?.doors.some((d) => d.stair));

export const lidOf = (p: Plan, r: PRoom) => Math.min(lidClear(p.floor, r.h), ...lowCuts(p).filter((q) => overlaps(q.r, r.box)).map((q) => q.clear));

export const lidHead = (p: Plan, r: PRoom) => Math.min(lidOf(p, r), lidTop(p.floor));

export const lidCuts = (p: Plan) => [...outCuts(p), ...sunkCuts(p), ...lowCuts(p).map((q) => q.r)];

export const heldByLid = (f: InteriorFloor) => !!lidOn(f);

export const lidSig = (f: InteriorFloor) => `${lidOn(f)?.clear ?? ''}/${lowOn(f).length}`;
