
import type { InteriorFloor } from '../api.ts';

export const LEAST_CLEAR = 2.5, LEAST_PITCH = 2.6;

export interface Stacked {
  lid: number;
  fitted?: boolean;
  depth?: number;
  wings?: { of: string; low: number; lid: number };
}

export const leastPitch = (f: InteriorFloor) => (f.stack ? LEAST_PITCH - 0.02 : 2.8);
export const leastHeight = (f: InteriorFloor) => (f.stack ? LEAST_CLEAR : 2.8);
export const stoodOn = (floors: InteriorFloor[]) => (floors.some((f) => f.stack?.depth !== undefined) ? floors.find((f) => f.stack && f.stack.depth === undefined) : undefined);

export function underLid(f: InteriorFloor, h: number, clear: number) {
  if (!f.stack || h <= clear) return h;
  return Math.max(clear, Math.min(h, f.stack.lid - f.y));
}
