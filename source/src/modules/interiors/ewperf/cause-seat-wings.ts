
import type { Building, Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import { RISER, fitWell } from '../climb/sidegrade-fit.ts';
import { recallRoofs } from '../gen/contain-ceilings.ts';
import { edgeDist, inPoly } from '../geom.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, type Exit } from '../plan.ts';
import { freeHeadroom } from './cause-seat-stack.ts';
import { choose, moveFloors, seatedOf, sillsOf, type Sill } from './cause-seat.ts';

const SILL = 0.1;
const UNDER = 2.2;
const FURTHEST = 4, BESIDE = 4;

export const wingHeadroom = (L: InteriorLayout) => Math.max(0, Math.min(...L.floors.flatMap((f) => (f.stack?.wings ? [f.stack.wings.lid - f.y - UNDER] : []))));

export function gentlest(lead: number, held: number, most: number, free: number, fits: (drop: number) => boolean) {
  if (lead - held <= SILL || fits(held - lead)) return held;
  for (let n = Math.ceil((lead - held) / RISER - 1e-6) - 1; n >= 1; n--) {
    const y = lead - n * RISER + 0.01;
    if (y > Math.min(most, free)) break;
    if (y > held + 0.01 && fits(y - lead)) return y;
  }
  return free <= most ? free : held;
}

export function riseFor(b: Building, L: InteriorLayout, i: number, ents: Entrance[], generated: boolean, doors: Sill[], held: number, pick?: (p: Plan, e: Entrance) => Exit | undefined) {
  const f = L.floors[i], lead = doors.find((d) => d.e.main) ?? doors[0];
  if (!lead || lead.y - held <= SILL) return 0;
  const most = held + wingHeadroom(L);
  if (most <= held + 0.01) return 0;
  const rooms = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]);
  const sides = doors.filter((d) => d !== lead && rooms.some((r) => inPoly(r.polygon, d.e.at[0], d.e.at[1]) || edgeDist(r.polygon, d.e.at[0], d.e.at[1]) < BESIDE)).map((d) => d.y);
  const free = choose(lead.y, sides, held, held, held + Math.min(FURTHEST, freeHeadroom(L, generated)));
  if (free <= held + 0.01) return 0;
  let P: Plan | undefined, x: Exit | undefined, built = false;
  const fits = (drop: number) => {
    if (!built) {
      built = true;
      const M = structuredClone(L);
      recallRoofs(M, b);
      P = new Plan(M, i, b, frameFor(M.floors[i], footprintOf(b)), ents, generated);
      x = pick?.(P, lead.e) ?? P.exits.slice().sort((m, n) => exitGap(m, lead.e) - exitGap(n, lead.e))[0];
    }
    if (!P || !x) return false;
    return typeof fitWell(P, x, drop, [], [], [], () => true, Math.min(x.door.w, Math.max(0.9, lead.e.width ?? x.door.w))) !== 'string';
  };
  return gentlest(lead.y, held, most, free, fits) - held;
}

export function riseUnderWings(ctx: Ctx, L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, pick?: (p: Plan, e: Entrance) => Exit | undefined) {
  if (!L.floors?.some((f) => f.stack?.wings)) return;
  try {
    recallRoofs(L, b);
    const doors = sillsOf(L), lead = doors?.find((d) => d.e.main) ?? doors?.[0];
    if (!doors || !lead) return;
    const f = generated ? groundFloor(L) : entryFloor(L, ents, lead.e, b.entrances), s = seatedOf(f);
    if (!s || s.by < 0) return;
    const by = riseFor(b, L, L.floors.indexOf(f), ents, generated, doors, (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y, pick);
    if (by > 0.005) moveFloors(ctx, b, L, generated, by);
  } catch (err) { console.warn(`[interiors] could not raise the floors of ${b.id}`, err); }
}
