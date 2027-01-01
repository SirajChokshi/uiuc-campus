import type { AssetEntry } from '../../../core/assets.ts';
import { readSpec } from '../../heroes/budget.ts';

export function expectedCovers(entries: readonly AssetEntry[], homes: ReadonlySet<string>, skip = ''): Set<string> {
  const out = new Set<string>();
  if (skip.split(',').includes('heroes')) return out;
  for (const e of entries) {
    const spec = e.maps?.collider ? readSpec(e.extra?.hero, () => {}) : null;
    if (!spec || spec.collision !== 'own' || spec.inset || spec.buildings!.some((id) => homes.has(id))) continue;
    if (spec.landmark) out.add(spec.landmark);
    for (const id of spec.buildings!) out.add(id);
  }
  return out;
}
