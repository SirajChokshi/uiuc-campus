import type { Fronts } from '../../fronts.ts';
import type { Model } from '../../model.ts';

type Stood = { x: number; y: number; z: number; fixed?: boolean };

export function beneath(M: Model, paved: Fronts, bare: Fronts): [Stood, number][] {
  const on: Stood[] = [];
  for (const list of [M.F.items, M.F.poles, M.F.peds] as Stood[][]) for (const it of list) if (!it.fixed && paved.lift(it.x, it.z) >= 0) on.push(it);
  const held = M.fronts;
  M.fronts = bare;
  try { return on.map((it) => [it, M.ground(it.x, it.z, -1e9).y]); } finally { M.fronts = held; }
}
