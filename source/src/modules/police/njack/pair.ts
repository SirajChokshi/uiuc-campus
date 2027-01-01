
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { pullOut } from '../bugenter/pullout.ts';
import type { View } from './frame.ts';
import { toWorld, type V3 } from './ground.ts';

export interface PairActs {
  arrestFromCar(ctx: Ctx, v: Vehicle, driver: Character, officer: Character): boolean;
  acting(): boolean;
  endArrest(): void;
}

export const PAIR = { grab: 0.65, cuff: 2.4, end: 3.9 };

export interface Pair {
  on(): boolean;
  start(v: Vehicle, officer: Character): boolean;
  drop(v: Vehicle): void;
}

function found(): PairActs | null {
  try {
    const [m] = Object.values(import.meta.glob<Partial<PairActs>>('../../characters/climb/jack/acts.ts', { eager: true }));
    return m?.arrestFromCar && m.acting && m.endArrest ? (m as PairActs) : null;
  } catch { return null; }
}

export function pairOf(ctx: Ctx, acts: PairActs | null = found()): Pair | undefined {
  if (!acts) return undefined;
  return {
    on: () => acts.acting(),
    start: (v, officer) => acts.arrestFromCar(ctx, v, ctx.services.player.character, officer),
    drop: (v) => { acts.endArrest(); pullOut(ctx, v); },
  };
}

export function kneelSpot(v: Vehicle, y: number): V3 {
  const sx = v.seat?.x || -0.4, side = Math.sign(sx);
  const [x, z] = toWorld(v, side * Math.max(Math.abs(sx) + 1.6, v.size.x / 2 + 1), (v.seat?.z ?? 0) + 0.3);
  return { x, y, z };
}

export function pairView(v: Vehicle, at: V3): View {
  const side = Math.sign(v.seat?.x || -0.4);
  const [x, z] = toWorld(v, side * (v.size.x / 2 + 0.8), (v.seat?.z ?? 0) + 0.5);
  return { at: { x, y: at.y, z }, yaw: v.yaw - side * (Math.PI / 2 + 0.35), range: 5, high: 1.6, mid: 0.85 };
}
