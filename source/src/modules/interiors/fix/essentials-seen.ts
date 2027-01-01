
import type { XZ } from '../../../core/data.ts';
import type { FurnishOpts, Npc } from '../furnish.ts';
import type { Plan } from '../plan.ts';

export const furnished = new WeakMap<Plan, { o: FurnishOpts; npcs: Npc[][] }>();
export function rememberFurnishing(plan: Plan, o: FurnishOpts, npcs: Npc[]) {
  const s = furnished.get(plan);
  if (s && s.o === o) s.npcs.push(npcs); else furnished.set(plan, { o, npcs: [npcs] });
}

const mends: [number, (plan: Plan, keep: XZ[]) => void][] = [];
export function onSettled(order: number, mend: (plan: Plan, keep: XZ[]) => void) { mends.push([order, mend]); mends.sort((a, b) => a[0] - b[0]); }
export function mendSettled(plan: Plan, keep: XZ[]) { if (furnished.has(plan)) for (const [, mend] of mends) mend(plan, keep); }
