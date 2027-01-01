
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Detail } from '../model.ts';

export interface ServedDoor { src: Entrance; at: XZ; yaw: number; main: boolean; mass: number }
const served = new WeakMap<Detail[], ServedDoor[]>();

export function noteServed(detail: Detail[], d: ServedDoor) {
  const l = served.get(detail);
  if (!l) served.set(detail, [d]); else if (!l.some((o) => o.src === d.src)) l.push(d);
}
export const servedDoors = (detail: Detail[] | undefined): readonly ServedDoor[] => (detail && served.get(detail)) || [];
