import type { AssetEntry } from '../../core/assets.ts';
import type { WorldData, XZ } from '../../core/data.ts';

const GONE: { shop: string; building: string; by: string; sign: string; door: XZ }[] = [
  { shop: 'neutral-cycle', building: 'osm:way/556871071', by: 'brewlab', sign: 'BIKELAB', door: [-405.5, -353.8] },
];

export function retireShops(data: WorldData, entries: readonly AssetEntry[], skip: ReadonlySet<string>) {
  if (!data.businesses || !data.buildings) return;
  const has = (cat: string, id: string) => !skip.has(cat) && entries.some((e) => e?.category === cat && typeof e.id === 'string' && e.id.slice(e.id.lastIndexOf('/') + 1) === id && !!(cat === 'heroes' ? e.extra?.hero : e.extra?.interior));
  for (const g of GONE) {
    if (!has('heroes', `hero_${g.by}`) && !has('interiors', `int_${g.by}`)) continue;
    data.businesses = data.businesses.filter((q) => q?.id !== g.shop);
    const b = data.buildings.find((q) => q?.id === g.building);
    if (!b) continue;
    if (b.signs) b.signs = b.signs.filter((s) => s.text !== g.sign);
    const rest = (b.entrances ?? []).filter((e) => !(Math.hypot(e?.at?.[0] - g.door[0], e?.at?.[1] - g.door[1]) < 1));
    if (rest.length) b.entrances = rest.some((e) => e.main) ? rest : rest.map((e, i) => (i ? e : { ...e, main: true }));
  }
}

export function prepareGoneShops(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  const skip = new Set((params.get('skip') ?? '').split(','));
  if (params.has('raw') || skip.has('sites-biz') || data.manifest?.fixture) return;
  retireShops(data, [...(entries ?? [])], skip);
}
