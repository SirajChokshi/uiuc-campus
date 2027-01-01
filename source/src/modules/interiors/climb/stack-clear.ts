
import type { Polygon } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { intrusionOf } from '../../../core/intrusion.ts';
import { Free, type FreeVolume } from '../../../core/vacancy.ts';
import { crosses } from '../ewperf/cause-seat-clear.ts';
import { Outdoor } from '../fix/partywalls-basement.ts';
import type { Plan } from '../plan.ts';

const sweeps = new WeakMap<object, Set<() => number>>();

export function clearLowered(ctx: Ctx, l: { plan: Plan; y: number; off: (() => void)[] }) {
  const { plan, y } = l;
  if (!plan.floor.basement || !crosses(plan.floor) || !ctx.physics?.world) return;
  try {
    const V: FreeVolume[] = plan.rooms.filter((r) => r.poly?.[0]?.length > 2).map((r) => ({ polygon: plan.frame.polyToWorld(r.poly)[0], bottom: y - 0.3, top: y + Math.max(2.5, r.h), open: true }));
    if (!V.length) return;
    const solid = new Outdoor(ctx.physics, new Free(V)), sweep = () => solid.sweep();
    sweep();
    l.off.push(joined(ctx, sweep, () => solid.give()));
  } catch (err) { console.warn('[interiors] could not clear a lowered basement', err); }
}

class Sweeps {
  readonly set = new Set<() => number>();
  run = () => { let n = 0; for (const f of this.set) n += f(); return n; };
}

function joined(ctx: Ctx, sweep: () => number, give: () => void) {
  let set = sweeps.get(ctx);
  if (!set) { const all = new Sweeps(); sweeps.set(ctx, (set = all.set)); intrusionOf(ctx).join('lowered', all.run); }
  set.add(sweep);
  return () => { set.delete(sweep); give(); for (const f of set) f(); };
}

export function clearStairwells(ctx: Ctx, wells: { poly: Polygon; lo: number; hi: number }[]) {
  if (!wells.length || !ctx.physics?.world) return () => {};
  const V: FreeVolume[] = wells.map((w) => ({ polygon: w.poly[0], bottom: w.lo, top: w.hi, open: true }));
  const solid = new Outdoor(ctx.physics, new Free(V)), sweep = () => solid.sweep();
  sweep();
  return joined(ctx, sweep, () => solid.give());
}
