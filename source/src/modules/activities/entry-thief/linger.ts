import type { XZ } from '../../../core/data.ts';
import { missionAllowed } from '../peaceful-missions/index.ts';

interface Keeper<F> { linger(p: () => XZ, clear: () => void): void; drop(f: F | null | undefined): void }

export function lingerApart<F extends { p: XZ }>(k: Keeper<F>, q: { readonly at: XZ; fig: F | null }, clearCar: () => void) {
  if (!missionAllowed('entry-thief-linger')) { k.drop(q.fig); q.fig = null; clearCar(); return; }
  const f = q.fig;
  if (f) k.linger(() => f.p, () => k.drop(f));
  k.linger(() => q.at, () => { if (q.fig !== f) k.drop(q.fig); clearCar(); });
}
