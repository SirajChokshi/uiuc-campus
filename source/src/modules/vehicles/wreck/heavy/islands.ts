import type { P3 } from '../../mesh.ts';

export interface Box { lo: P3; hi: P3 }
export interface Island extends Box {
  part: number;
  tris: number[];
  leaf: number;
  glass: boolean; lamp: boolean;
  taken: boolean;
}

export const size = (b: Box, k: number) => b.hi[k] - b.lo[k];
export const mid = (b: Box, k: number) => (b.lo[k] + b.hi[k]) / 2;
export const empty = (): Box => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
export function join(a: Box, b: Box) { for (let k = 0; k < 3; k++) { if (b.lo[k] < a.lo[k]) a.lo[k] = b.lo[k]; if (b.hi[k] > a.hi[k]) a.hi[k] = b.hi[k]; } return a; }
export const copy = (b: Box): Box => ({ lo: [...b.lo], hi: [...b.hi] });
export const touch = (a: Box, b: Box, e: number) => a.lo[0] <= b.hi[0] + e && b.lo[0] <= a.hi[0] + e && a.lo[1] <= b.hi[1] + e && b.lo[1] <= a.hi[1] + e && a.lo[2] <= b.hi[2] + e && b.lo[2] <= a.hi[2] + e;
export const within = (a: Box, b: Box, e: number) => a.lo[0] >= b.lo[0] - e && a.hi[0] <= b.hi[0] + e && a.lo[1] >= b.lo[1] - e && a.hi[1] <= b.hi[1] + e && a.lo[2] >= b.lo[2] - e && a.hi[2] <= b.hi[2] + e;
