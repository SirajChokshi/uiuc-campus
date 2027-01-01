import type { Bounds } from '../core/data.ts';

export const fence: {
  reach: Bounds | null;
  hidden?: string[];
} = { reach: null };

export const inside = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX + m && x <= b.maxX - m && z >= b.minZ + m && z <= b.maxZ - m;
