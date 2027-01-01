
import type { Quality } from '../../../core/types.ts';

export const TOTAL: Record<Quality, number> = { low: 6, medium: 12, high: 24, ultra: 36 };
const FULL = 0.6;
const SMALL = 0.25, LEAST = 0.12;

export interface Bid {   full: number; d: number;   had?: number }

export function share<B extends Bid>(bids: readonly B[], total: number): Map<B, number> {
  const out = new Map<B, number>();
  const all = bids.reduce((s, b) => s + b.full, 0);
  if (all <= total) { for (const b of bids) out.set(b, b.full); return out; }
  const rank = (b: B) => (b.d + 50) * (b.had !== undefined && b.had >= b.full ? 0.75 : 1);
  const order = [...bids].sort((a, b) => rank(a) - rank(b));
  let used = 0, i = 0;
  for (; i < order.length; i++) {
    const b = order[i];
    if (i > 0 && used + b.full > total * FULL) break;
    out.set(b, b.full); used += b.full;
  }
  const rest = order.slice(i), want = rest.reduce((s, b) => s + b.full * SMALL, 0), k = Math.min(1, Math.max(0, total - used) / (want || 1));
  for (const b of rest) out.set(b, Math.min(b.full, Math.max(LEAST, b.full * SMALL * k)));
  return out;
}

export const worth = (had: number, want: number) => want > had * 1.5 || want < had / 1.5;

export function stillRoom(full: number, held: number, q: Quality) {
  const total = TOTAL[q] ?? TOTAL.high;
  return held === 0 || held + full <= total * FULL ? full : Math.min(full, Math.max(LEAST, full * SMALL));
}
