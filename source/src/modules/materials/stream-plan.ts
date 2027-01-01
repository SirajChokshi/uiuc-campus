import type { Quality } from '../../core/types.ts';
import { ormSize } from './budget.ts';

export const STREAM: Record<Quality, { mib: number; min: number; max: number; reach: number; upgrade: boolean; loads: number; parallax: number }> = {
  low: { mib: 8, min: 128, max: 256, reach: 0.5, upgrade: false, loads: 1, parallax: 0 },
  medium: { mib: 48, min: 128, max: 1024, reach: 0.7, upgrade: false, loads: 2, parallax: 8 },
  high: { mib: 128, min: 256, max: 2048, reach: 1, upgrade: true, loads: 2, parallax: 12 },
  ultra: { mib: 256, min: 256, max: 2048, reach: 1.4, upgrade: true, loads: 3, parallax: 16 },
};

export const gpuBytes = (n: number) => (n ? Math.ceil(((4 * (2 * n * n + ormSize(n) ** 2)) * 4) / 3) : 0);
export const pot = (n: number) => 2 ** Math.floor(Math.log2(Math.max(1, n)));

export function wanted(distance: number, tile: number, reach = 1) {
  if (!(distance < Infinity)) return 0;
  return pot((1600 * reach * tile) / Math.max(distance, 0.5));
}

export interface Bid {
  floor: number;
  min: number;
  max: number;
  want: number;
  now: number;
  priority: number;
}

const cost = (b: Bid, n: number) => (n > b.floor ? gpuBytes(n) : 0);

export function allocate(bids: readonly Bid[], limit: number): number[] {
  const target = bids.map((b) => (b.want ? Math.max(b.floor || b.min, Math.min(b.want, b.max)) : b.floor));
  const out = bids.map((b) => b.floor);
  let used = 0;
  const order = bids.map((_, i) => i).filter((i) => target[i] > 0 && !out[i]).sort((a, b) => bids[b].priority * target[b] - bids[a].priority * target[a]);
  for (const i of order) {
    const n = Math.min(target[i], bids[i].max), first = Math.min(n, bids[i].min);
    if (used + cost(bids[i], first) <= limit) { out[i] = first; used += cost(bids[i], first); }
  }
  for (;;) {
    let pick = -1, top = 0;
    for (let i = 0; i < bids.length; i++) {
      if (!out[i] || out[i] * 2 > target[i]) continue;
      const next = out[i] * 2, extra = cost(bids[i], next) - cost(bids[i], out[i]);
      if (used + extra > limit) continue;
      const v = ((bids[i].priority * bids[i].want) / next) * (bids[i].now >= next ? 1.5 : 1);
      if (v > top) { top = v; pick = i; }
    }
    if (pick < 0) return out;
    used += cost(bids[pick], out[pick] * 2) - cost(bids[pick], out[pick]);
    out[pick] *= 2;
  }
}
