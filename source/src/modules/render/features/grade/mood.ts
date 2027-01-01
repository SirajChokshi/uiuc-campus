import type { Grade, V2 } from './model.ts';

export interface RoomMood { readonly bias: number; readonly adapt: number }

export function withMood(g: Grade, m: RoomMood | null | undefined): Grade {
  if (!m || !Number.isFinite(m.bias) || !Number.isFinite(m.adapt)) return g;
  const k = Math.min(1, Math.max(0.2, m.adapt)), b = Math.min(3, Math.max(-3, m.bias));
  const share: V2 = [k, k];
  return { ...g, prior: g.prior + b / k, adapt: share, far: share, range: [g.range[0] + Math.max(0, -b), g.range[1] + Math.max(0, b)] };
}
