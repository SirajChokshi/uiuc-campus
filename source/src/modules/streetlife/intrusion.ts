import { PROPS, roomsIn } from '../../core/intrusion.ts';
import type { Free } from '../../core/vacancy.ts';

export function clearOf<I extends { model: number; y: number; yaw: number }, V extends { w: number; h: number; d: number }>(free: Free | null, items: I[], list: readonly V[], foot: (it: I, v: V) => { x: number; z: number }): I[] {
  const R = roomsIn(free);
  if (!R) return items;
  return items.filter((it) => {
    const v = list[it.model], f = foot(it, v);
    return !R.intrudes(PROPS, f.x, it.y, f.z, v.w, Math.max(0.5, v.h), v.d, it.yaw);
  });
}
