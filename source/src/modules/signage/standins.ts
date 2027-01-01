import type { AssetEntry } from '../../core/assets.ts';
import type { Frontage } from './layout.ts';

export function yieldPosts(entries: Iterable<AssetEntry>, fronts: Frontage[]) {
  const ids = new Set<string>();
  for (const e of entries) {
    const x = e.extra, r = x?.replaces_storefront_standin as { business_id?: unknown } | undefined;
    if (e.category === 'props' && !x?.storefront && typeof r?.business_id === 'string' && Array.isArray(x?.placements) && x.placements.length) ids.add(r.business_id);
  }
  if (ids.size) for (const f of fronts) if (ids.has(f.id)) f.replacedPost = true;
}
