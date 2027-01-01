import type { ShopKind } from '../goods.ts';

export function barKitchen(sub: string, cook: (s: string) => ShopKind | undefined): ShopKind | null {
  if (!sub || /gaming|casino|video|slot|liquor|bottle/.test(sub)) return null;
  const k = cook(sub);
  if (k && k !== 'dining' && k !== 'dessert' && k !== 'coffee' && k !== 'tea') return k;
  return /restaurant|eatery|kitchen|bistro|gastropub/.test(sub) ? 'restaurant' : null;
}
