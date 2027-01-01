import type { XZ } from '../../core/data.ts';
import type { Plan } from './plan.ts';

export interface Mark { at: XZ; n: XZ; w: number; h: number; wood?: boolean; leaves: 1 | 2 }
const marks = new WeakMap<object, Mark>();
export const markOf = (k: object) => marks.get(k);
export function markExit(plan: Plan, at: XZ, n: XZ, w: number, h: number, leaves: number, wood: boolean) {
  for (const e of plan.exits) if (Math.hypot(e.door.at[0] - at[0], e.door.at[1] - at[1]) < 0.5) marks.set(e, { at, n, w, h, leaves: leaves > 1 ? 2 : 1, wood });
}
export const markLink = (k: object, at: XZ, n: XZ, w: number, h: number) => { marks.set(k, { at, n, w, h, leaves: w > 1.15 ? 2 : 1 }); };
