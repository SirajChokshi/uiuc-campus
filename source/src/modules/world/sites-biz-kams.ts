import type { AssetEntry } from '../../core/assets.ts';
import type { WorldData } from '../../core/data.ts';

const HERO = 'hero_kams', BUILDING = 'osm:way/761913581';
const LANES = new Set(['osm:way/882003360#0', 'osm:way/882003360#1', 'osm:way/882003360#2', 'osm:way/478510163#0', 'osm:way/478510163#1']);

export function prepareKams(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  const skip = (params.get('skip') ?? '').split(',');
  if (params.has('raw') || skip.includes('sites-biz') || skip.includes('heroes') || !data.manifest || data.manifest.fixture) return;
  let here = false;
  for (const e of entries ?? []) if (e?.category === 'heroes' && typeof e.id === 'string' && e.id.slice(e.id.lastIndexOf('/') + 1) === HERO && e.extra?.hero) { here = true; break; }
  if (!here || !data.buildings?.some((b) => b?.id === BUILDING)) return;
  if (data.roads) data.roads = data.roads.map((r) => (LANES.has(r?.id) ? { ...r, tags: { ...r.tags, 'cycleway:surface:colour': 'none' } } : r));
}
