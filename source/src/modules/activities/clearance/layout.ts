import type { XZ } from '../../../core/data.ts';
import type { Path } from '../graph.ts';

export interface GateSpot { at: XZ; s?: number; yaw?: number; width?: number; finish?: boolean }

export interface Laid { path: Path; gates: GateSpot[]; car: boolean }
const LAID: Laid[] = [];

export function laidOut<T extends GateSpot>(path: Path, gates: T[], car: boolean): T[] {
  LAID.push({ path, gates, car });
  if (LAID.length > 6) LAID.shift();
  return gates;
}

export function courseOf(x: number, z: number): Laid | undefined {
  for (let i = LAID.length - 1; i >= 0; i--) for (const g of LAID[i].gates) if (g.at[0] === x && g.at[1] === z) return LAID[i];
}

export const SELF_CLEARED = new WeakSet<object>();
