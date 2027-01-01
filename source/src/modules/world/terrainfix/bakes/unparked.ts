import type { Stall, Zone } from '../../areas.ts';
import type { Model } from '../../model.ts';

export type DroppedStalls = [string, ...number[]];

export function dropStalls(M: Model, list: readonly DroppedStalls[]) {
  if (!list.length) return;
  M.input.unparked = list;
  const by = new Map(list.map((l) => [l[0], l])), lay = M.F.stalls.bind(M.F);
  M.F.stalls = (z: Zone): Stall[] => {
    const l = by.get(z.a.id);
    if (!l) return lay(z);
    by.delete(z.a.id);
    return (z.stalls = lay(z).filter((s) => {
      for (let i = 1; i + 1 < l.length; i += 2) if (Math.abs(s.x - (l[i] as number)) < 0.02 && Math.abs(s.z - (l[i + 1] as number)) < 0.02) return false;
      return true;
    }));
  };
}
