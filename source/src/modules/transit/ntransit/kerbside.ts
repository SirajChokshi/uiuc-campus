import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const asked = new WeakMap<Vehicle, XZ>();

export const kerbside = (v: Vehicle): XZ | undefined => asked.get(v);

export function leaveAt(v: Vehicle, at: XZ, leave: () => void) {
  asked.set(v, at);
  try { leave(); } finally { asked.delete(v); }
}

export const landed = (p: { x: number; z: number }, x: number, z: number) => Math.hypot(p.x - x, p.z - z) < 0.3;
