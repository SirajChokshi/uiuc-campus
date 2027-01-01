import type { AssetEntry } from '../../../core/assets.ts';
import { inShowcase } from '../../../core/showcase-areas.ts';
import type { Frontage } from '../layout.ts';

const SHOWCASE_ONLY: ReadonlySet<string> = new Set([
  'sf_kit_modern_bulkhead',
  'sf_kit_modern_bulkhead_low',
  'sf_kit_modern_cornice',
  'sf_kit_modern_door',
  'sf_kit_modern_double_door',
  'sf_kit_modern_fascia_band',
  'sf_kit_modern_transom',
  'sf_kit_modern_transom_filler',
  'sf_kit_modern_window_bay_multilight',
  'sf_kit_modern_window_bay_transom',
]);

const SUPERSEDED: ReadonlySet<string> = new Set(['bulkhead_tall', 'transom_short', 'transom_wide', 'window_bay_transom_short'].map((k) => `sf_kit_traditional_${k}`));

export const outsideShowcase = (id: string, f: Frontage) => SHOWCASE_ONLY.has(id) && !inShowcase(f.ox, f.oz);

export function withoutSuperseded(entries: Iterable<AssetEntry>): Iterable<AssetEntry> {
  const all = [...entries];
  const bay = all.find((e) => e?.id === 'sf_kit_traditional_window_bay_transom');
  const revised = (bay?.extra?.storefront as { transom_y_m?: unknown } | undefined)?.transom_y_m !== undefined;
  return revised ? all.filter((e) => !SUPERSEDED.has(e?.id)) : all;
}
