import type { Ctx } from '../../../core/types.ts';
import { openTerrain } from '../../player/body.ts';
import { sink, sunk } from '../../player/sunk-floor.ts';
import type { InteriorFloor } from '../api.ts';
import { carving, prisms, type Carve } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import type { Plan } from '../plan.ts';
import { coverOf } from './cause-seat-cover.ts';
import { seatedOf } from './cause-seat.ts';

const WALL = 0.2;
const UNDER = 0.5, PITS = 3.2;

export const crosses = (f: InteriorFloor) => !!seatedOf(f)?.low;

const spaces = new WeakMap<Plan, Carve | null>();

export function spaceOf(plan: Plan, y: number): Carve | null {
  const had = spaces.get(plan);
  if (had !== undefined) return had;
  let C: Carve | null = null;
  if (crosses(plan.floor)) {
    let h = Math.max(plan.height, 2.5);
    for (const r of plan.rooms) h = Math.max(h, r.h);
    const lo = y - (plan.floor.y >= 3 ? PITS : UNDER), hi = y + h + 0.3;
    const rooms = plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => r.poly);
    C = carving(coverOf(rooms).flatMap((ring) => prisms([plan.frame.polyToWorld([ring])[0]], lo, hi, WALL)));
  }
  spaces.set(plan, C);
  return C;
}

export function readyClearing(plan: Plan, y: number) {
  if (crosses(plan.floor)) try { spaceOf(plan, y); } catch {   }
}

export function clearSeated(ctx: Ctx, { plan, y, off }: { plan: Plan; y: number; off: (() => void)[] }) {
  if (!crosses(plan.floor)) return;
  try {
    const C = spaceOf(plan, y);
    if (!C) return;
    const ph = ctx.physics;
    if (ph) {
      const { x0, z0, x1, z1 } = C.all, end = sink(ph, { x0: x0 - 2, z0: z0 - 2, x1: x1 + 2, z1: z1 + 2, lo: C.lo - 1.5, hi: C.hi });
      const body = (ctx.services?.player as unknown as { body?: { underground: boolean } } | undefined)?.body;
      openTerrain.add(ph);
      if (body) body.underground = true;
      off.push(() => {
        end();
        if (sunk(ph)) return;
        openTerrain.delete(ph);
        if (body) body.underground = false;
      });
    }
    if (ctx.scene) off.push(clearGround(ctx, C));
  } catch (err) { console.warn('[interiors] could not clear the ground from a seated floor', err); }
}
