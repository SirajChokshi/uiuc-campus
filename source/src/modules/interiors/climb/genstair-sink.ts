import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { seatedOf, type Seated } from '../ewperf/cause-seat.ts';
import { heldByLid } from './genstair-lid.ts';
import { wellsOn } from './walkstair-plan.ts';

const SLAB = 0.3, MOST = 4.2, LEAST = 2.8;

const sunk = new WeakSet<InteriorFloor>();
export const sunkFor = (f: InteriorFloor) => sunk.has(f);

const held = (f: InteriorFloor, pinned: (f: InteriorFloor) => boolean) => wellsOn(f).length > 0 || !!f.under?.length || heldByLid(f) || pinned(f);

export function sinkBasements(L: InteriorLayout, top: number, pinned: (f: InteriorFloor) => boolean = () => false, beside: (f: InteriorFloor) => number | undefined = () => undefined) {
  const F = L.floors;
  for (let i = F.length - 2; i >= 0; i--) {
    const f = F[i] as InteriorFloor & { seated?: Seated }, up = F[i + 1];
    if (!f.basement || up.y - f.y >= 2.2) continue;
    if (held(f, pinned) || F.slice(0, i).some((q) => held(q, pinned))) return;
    const meet = beside(f), fits = meet !== undefined && up.y - meet >= LEAST && up.y - meet <= 8;
    const y = fits ? meet : up.y - Math.min(f.height, MOST) - SLAB, h = Math.min(f.height, MOST, up.y - y - SLAB), was = seatedOf(f);
    f.seated = { by: (was?.by ?? 0) + y - f.y, top: Math.max(top, was?.top ?? -Infinity), low: true };
    f.y = y; f.height = h; sunk.add(f);
    if (f.stack) f.stack = { ...f.stack, lid: y + h };
  }
}
