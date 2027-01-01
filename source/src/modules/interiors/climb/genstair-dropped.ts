import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { inPoly, rectOf, type Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { fittedOf, isHeld } from './beside-plan.ts';
import { tallOf } from './tall-plan.ts';
import { coredOf, coreHoles, endsOn, droppedUp, inCored } from './staircore-plan.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const replaced = (L: InteriorLayout, i: number, at: XZ) => droppedUp(L.floors[i], at);

export const heldAt = (f: InteriorFloor, at: XZ) => { const m = fittedOf(f); return (!!m && isHeld(m, at[0], at[1])) || inCored(f, at) || !!tallOf(f)?.rooms.some((q) => inPoly(q.poly, at[0], at[1])); };

export const keptSig = (L: InteriorLayout) => L.floors.map((f) => `${f.level}:${(f.links ?? []).filter((l) => l?.at).map((l) => `${l.kind === 'elevator' ? 'e' : 's'}${l.at[0].toFixed(1)},${l.at[1].toFixed(1)}`).sort().join(';')}:${(coredOf(f)?.rising ?? []).length}`).join('|');

export const listedUp = (L: InteriorLayout, i: number): XZ[] => (L.floors[i]?.links ?? []).filter((l) => l?.at && l.kind !== 'elevator').map((l) => l.at);

export const listedAt = (L: InteriorLayout, i: number, at: XZ) => listedUp(L, i).filter((q) => dist(q, at) < 3).sort((a, b) => dist(a, at) - dist(b, at))[0] ?? null;

export const stillListed = (L: InteriorLayout, i: number, at: XZ) => listedUp(L, i).some((q) => dist(q, at) < 0.1);

export function keptClear(p: Plan): Rect[] {
  const out: Rect[] = [...coreHoles(p, false), ...coreHoles(p, true)], c = coredOf(p.floor), m = fittedOf(p.floor);
  const spot = (q: XZ, r: number) => { const [x, z] = p.frame.toLocal(q[0], q[1]); out.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }); };
  for (const q of c?.held ?? []) if (q[0]?.length) out.push(rectOf(p.frame.polyToLocal(q)[0]));
  for (const d of c?.doors ?? []) { if (d.stair) continue; spot(d.stand, 0.8); spot([d.at[0] + d.n[0] * 1.5, d.at[1] + d.n[1] * 1.5], 0.8); }
  for (const e of endsOn(p.floor)) for (const q of [...e.wells, ...e.lands]) out.push(rectOf(p.frame.polyToLocal(q)[0]));
  for (const q of m?.landings ?? []) spot(q, 0.5);
  return out;
}
