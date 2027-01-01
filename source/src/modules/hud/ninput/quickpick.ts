import type { InventoryItem } from '../../activities/api.ts';

export const HURT = 90;

const amount = (i: InventoryItem, what: 'health' | 'stamina') => Number(new RegExp(`\\+(\\d+) ${what}`).exec(i.effect ?? '')?.[1] ?? 0);
export const healing = (i: InventoryItem) => (i.usable && i.count > 0 ? amount(i, 'health') : 0);

function fit(items: readonly InventoryItem[], what: 'health' | 'stamina', missing: number) {
  let best: InventoryItem | null = null, low = Infinity;
  for (const i of items) {
    const v = i.usable && i.count > 0 ? amount(i, what) : 0;
    if (v <= 0) continue;
    const cost = (v >= missing ? v - missing : 100 + missing - v) + (/regen/.test(i.effect) && v >= missing ? 15 : 0);
    if (cost < low) { low = cost; best = i; }
  }
  return best;
}

export function quickPick(items: readonly InventoryItem[], health: number, stamina: number): InventoryItem | null {
  if (!(health > 0)) return null;
  if (health <= HURT) { const i = fit(items, 'health', 100 - health); if (i) return i; }
  return stamina <= 60 ? fit(items, 'stamina', 100 - stamina) : null;
}

export const healsCarried = (items: readonly InventoryItem[]) => items.reduce((n, i) => n + (healing(i) > 0 ? i.count : 0), 0);
