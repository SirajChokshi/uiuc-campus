import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { liftStops } from '../fix/cores-lifts.ts';
import type { PLink, Plan } from '../plan.ts';
import { fitNow } from './beside-plan.ts';
import { endOf, runsOn, runTo } from './genstair-plan.ts';
import { legAt } from './genstair-shape.ts';

const cellAt = (p: Plan, at: XZ, part?: Uint8Array) => {
  if (part) return p.nearest(at[0], at[1], 2, (q) => !!part[q]);
  const r = p.roomAt(at[0], at[1]), c = r < 0 ? -1 : p.nearest(at[0], at[1], 1.5, (q) => p.free(q) && p.cellRoom[q] === r);
  return c >= 0 ? c : p.nearest(at[0], at[1], 2, (q) => p.free(q));
};
function partAt(p: Plan, here: XZ) {
  const [x, z] = p.frame.toLocal(...here), ends = runsOn(p).filter((q) => legAt(q.s, x, z) >= 0).map(endOf);
  const c = (ends.length ? ends : [[x, z] as XZ]).map((q) => cellAt(p, q)).filter((q) => q >= 0);
  return c.length ? p.flood(c) : null;
}

export function walksTo(p: Plan, here: XZ, spots: readonly XZ[]) {
  const part = partAt(p, here);
  if (!part) return false;
  return spots.some((s) => cellAt(p, p.frame.toLocal(...s), part) >= 0);
}

export interface LiftWay { levels: readonly number[]; inside: boolean }
const lifts = new WeakMap<PLink, () => LiftWay>();
export const noteLift = (k: PLink, way: () => LiftWay) => { lifts.set(k, way); };

export function ridesHome(p: Plan, L: InteriorLayout, here: XZ, home: ReadonlySet<number>, inside: (k: PLink, level: number) => boolean = () => false) {
  const F = L.floors, i = p.index, seen = new Set([i]), todo = [i];
  const part = partAt(p, here);
  if (!part) return false;
  const g = F.findIndex((f) => !f.basement);
  for (const { f } of F.map((f, j) => ({ f, j })).sort((m, n) => Math.abs(m.j - g) - Math.abs(n.j - g) || n.j - m.j)) fitNow(f);
  const go = (j: number) => { if (F[j] && !seen.has(j)) { seen.add(j); todo.push(j); } };
  for (const k of p.links) {
    const spots = k.kind === 'elevator' ? [k.spot] : [true, false].filter((u) => (u ? k.up : k.down)).map((u) => { const r = runTo(p, k, u); return r ? endOf(r) : k.spot; });
    if (!spots.some((s) => cellAt(p, s, part) >= 0)) continue;
    const way = lifts.get(k)?.();
    if (way?.inside) return true;
    if (way) for (const n of way.levels) go(F.findIndex((f) => f.level === n));
    else if (k.kind === 'elevator') for (const j of liftStops(L, p, k)) go(j);
    else for (const j of [k.up ? i + 1 : -1, k.down ? i - 1 : -1]) {
      if (!F[j]) continue;
      if (!runTo(p, k, j > i) && inside(k, F[j].level)) return true;
      go(j);
    }
  }
  for (let n = 1; n < todo.length; n++) {
    const j = todo[n];
    if (home.has(F[j].level)) return true;
    if (F[j].links?.some((k) => k?.at)) go(j + 1);
    if (F[j - 1]?.links?.some((k) => k?.at)) go(j - 1);
  }
  return false;
}
