import type { AssetEntry } from '../../../core/assets.ts';
import { texelsHeld } from '../../../core/hifi.ts';
import type { Quality } from '../../../core/types.ts';

export type Step = [number, number, number];

export interface Budget {
  close: Step[];
  promote: number;
  resident: number;
  mass: Step[];
  rows: number; layers: number;
  color: number; surface: number;
  sharp?: boolean;
  bands: Step[];
  shadows: number; casters: number; contact: number;
  models: number;
  earned?: number;
}

export const SEAT_MP = 0.1;
const NEAR = { texels: 5, edge: 2048 };
export function savedMP(e: AssetEntry | undefined, level: number): number {
  const l = Number(e?.extra?.character_spec) >= 1 && e!.lods?.find((q) => q.level === level), held = l ? texelsHeld(l, NEAR.edge) : 0;
  return held ? NEAR.texels - held / 1e6 : 0;
}

export const MIDDLE = 30000;

export const BUDGETS: Record<Quality, Budget | null> = {
  low: null,
  medium: { close: [[8, 4, 15000]], promote: 1, resident: 6, mass: [[16, 20, 2600], [36, 70, 1000], [1e9, 1e9, 450]], rows: 384, layers: 24, color: 256, surface: 128,
    bands: [[6, 3, 3], [14, 16, 1], [140, 1e9, 2]], shadows: 26, casters: 40, contact: 80, models: 20 },
  high: { close: [[7, 3, 120000], [13, 7, 15000]], promote: 3, resident: 13, mass: [[26, 32, 3200], [48, 100, 1100], [1e9, 1e9, 520]], rows: 640, layers: 36, color: 512, sharp: true, surface: 256,
    bands: [[8, 6, 3], [20, 30, 1], [190, 1e9, 2]], shadows: 45, casters: 80, contact: 130, models: 36 },
  ultra: { close: [[12, 8, 120000], [20, 16, 30000]], promote: 6, resident: 28, mass: [[40, 100, 3600], [80, 260, 1400], [1e9, 1e9, 700]], rows: 896, layers: 58, color: 512, surface: 256,
    bands: [[12, 12, 3], [30, 100, 1], [260, 1e9, 2]], shadows: 70, casters: 160, contact: 180, models: 44, earned: 10 },
};
