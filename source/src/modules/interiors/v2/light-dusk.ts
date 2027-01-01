import type { LitRoom } from '../lightmap.ts';
import type { PRoom } from '../plan.ts';

export const tended = new WeakSet<PRoom>();

export function afterDusk(r: PRoom, lit: LitRoom): LitRoom {
  if (!tended.has(r)) return lit;
  if (lit.skylit) return { ...lit, dusk: 1 / 0.75 };
  return r.windows.length ? { ...lit, dusk: 1.06 } : lit;
}
