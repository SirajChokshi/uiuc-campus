import type { Doorway } from './inwalk-door.ts';

export interface Flight { n: number; riser: number; tread: number }
export interface DoorHeight { outY: number; inY: number; steps: Flight;   ramp?: { length: number; grade?: number; width?: number } }

const NONE: Flight = { n: 0, riser: 0, tread: 0 };
const told = new WeakMap<object, Partial<DoorHeight>>();

export function tellDoorHeight(at: object, h: Partial<DoorHeight>) { told.set(at, { ...told.get(at), ...h }); }

export function doorHeight(d: Pick<Doorway, 'out' | 'in' | 'exit'> & { sill?: number }): DoorHeight {
  const t = { ...told.get(d.exit), ...told.get(d) };
  return { ...t, outY: t.outY ?? d.sill ?? d.out.y, inY: t.inY ?? d.in.y, steps: t.steps ?? NONE };
}
