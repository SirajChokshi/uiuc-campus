import type { AssetEntry } from '../../core/assets.ts';
import type { Area, WorldData, XZ } from '../../core/data.ts';

const paved = (id: string, surface: string, ring: XZ[]): Area => ({ id, kind: 'other', polygon: [ring], tags: { surface } });

const PAVING: { hero: string; building: string; areas: Area[] }[] = [
  {
    hero: 'hero_vinnys', building: 'osm:way/621489233',
    areas: [
      paved('biz:vinnys/mouth', 'concrete', [[-1111, -355], [-1101.3, -355], [-1101.3, -330.5], [-1095.3, -330.5], [-1095.3, -327.7], [-1103.4, -327.7], [-1103.8, -330.3], [-1109.3, -330.3], [-1111, -332]]),
      paved('biz:vinnys/lot', 'asphalt', [[-1102.2, -354.6], [-1085, -354.6], [-1085, -349.6], [-1066.8, -349.7], [-1066.8, -340.5], [-1069, -340.5], [-1069, -336.6], [-1082.9, -336.6], [-1082.9, -327], [-1085.9, -327], [-1085.9, -343.8], [-1095.7, -343.8], [-1095.7, -330.5], [-1096.3, -330.5], [-1096.3, -347.3], [-1102.2, -347.3]]),
      paved('biz:vinnys/stalls', 'asphalt', [[-1101.6, -330.5], [-1095.8, -330.5], [-1095.8, -347.6], [-1101.6, -347.6]]),
    ],
  },
];

export function prepareShopPaving(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  const skip = new Set((params.get('skip') ?? '').split(','));
  if (params.has('raw') || skip.has('sites-biz') || skip.has('heroes') || data.manifest?.fixture) return;
  const heroes = new Set<string>();
  for (const e of entries ?? []) if (e?.category === 'heroes' && typeof e.id === 'string' && e.extra?.hero) heroes.add(e.id.slice(e.id.lastIndexOf('/') + 1));
  const laid = PAVING.filter((p) => heroes.has(p.hero) && data.buildings?.some((b) => b?.id === p.building)).flatMap((p) => p.areas);
  if (laid.length) data.areas = [...(data.areas ?? []), ...laid];
}
