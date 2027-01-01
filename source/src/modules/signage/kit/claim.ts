import type { AssetEntry } from '../../../core/assets.ts';

interface Hero { id: string; spec: { ownsStorefronts?: string[] | true } }

const SHOP_HEROES = new Set(['hero_caffe_paradiso']);

export function claimsOutright(h: Hero | undefined, e: AssetEntry | undefined, tenant: string) {
  const o = h?.spec.ownsStorefronts;
  if (!h || !o) return false;
  if (o !== true) return o.includes(tenant);
  return SHOP_HEROES.has(h.id) || !!e?.path?.startsWith('swarm_storefronts/');
}
