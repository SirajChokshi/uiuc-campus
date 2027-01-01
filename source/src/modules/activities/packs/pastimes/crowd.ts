import type { Area, QuestSet } from '../../play-world/api.ts';
import { clearGround } from '../../play-world/pastimes/venue.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { toWorld, type Frame } from './venues.ts';

export type Grounds = { r: number } | { x: number; z0: number; z1: number };

export function cover(frame: Frame, g: Grounds): { at: XZ; r: number }[] {
  if ('r' in g) return [{ at: frame.at, r: g.r }];
  const len = g.z1 - g.z0, r = Math.hypot(g.x, g.x * 0.6), step = g.x * 1.2, n = Math.max(1, Math.ceil((len - step) / step) + 1);
  if (len <= step) return [{ at: toWorld(frame, 0, (g.z0 + g.z1) / 2), r: Math.hypot(g.x, len / 2) }];
  return Array.from({ length: n }, (_, i) => ({ at: toWorld(frame, 0, g.z0 + step / 2 + ((len - step) * i) / (n - 1)), r }));
}

export const canKeepClear = (ctx: Ctx) => !!ctx.services.pedestrians?.keepOut;

export function keepClear(ctx: Ctx, frame: Frame, g: Grounds) {
  const k = ctx.services.pedestrians, offs = k?.keepOut ? cover(frame, g).map(({ at, r }) => k.keepOut!(at[0], at[1], r)) : [];
  return () => { for (const off of offs.splice(0)) off(); };
}

export function areaOf(frame: Frame, g: Grounds): Area {
  if ('r' in g) return { at: frame.at, r: g.r };
  const len = g.z1 - g.z0, inset = Math.min(g.x * 0.5, len / 2);
  return { path: [toWorld(frame, 0, g.z0 + inset), toWorld(frame, 0, g.z1 - inset)], r: Math.hypot(g.x, inset) };
}

export function guardGround(set: QuestSet, frame: Frame, g: Grounds) { clearGround(set, areaOf(frame, g)); }
