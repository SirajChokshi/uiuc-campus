import type { AssetEntry } from '../../core/assets.ts';
import type { WorldData } from '../../core/data.ts';

export interface CurbSite {
  key: string;
  building: string;
  side: -1 | 1;
  drop?: string[];
  plain?: [west: number, east: number];
  rails?: [west: number, east: number][];
  pots?: number[];
}

export const CURB_SITES: CurbSite[] = [
  { key: 'dunkin', building: 'osm:way/229944487', side: 1, drop: ['uiuc-lamp:-232.2_-300.8', 'uiuc-lamp:-210.5_-301.9'], plain: [-242, -223], pots: [-235.2, -229.4] },
  { key: 'target', building: 'osm:way/275389712', side: 1, drop: ['uiuc-lamp:-255.1_-300.8'], plain: [-256, -243] },
  { key: 'mcdonalds', building: 'osm:way/265508784', side: -1, rails: [[-229.8, -213]] },
  { key: 'taco_bell', building: 'osm:way/621872387', side: -1, plain: [-371, -355], rails: [[-369.6, -364.6], [-357.7, -355.5]] },
  { key: 'murphys', building: 'osm:way/265508785', side: -1, plain: [-263.3, -233.4] },
];

interface Hero { buildings?: unknown; inset?: { building?: unknown } }
const kept = new WeakMap<object, CurbSite[]>();

export const curbSites = (data: object): readonly CurbSite[] => kept.get(data) ?? [];
export const plainCurbAt = (data: object, x: number, side: number) => curbSites(data).some((s) => s.side === side && !!s.plain && x >= s.plain[0] && x <= s.plain[1]);

export function prepareCurbs(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  const skip = (params.get('skip') ?? '').split(',');
  if (params.has('raw') || skip.includes('sites-biz') || skip.includes('heroes') || !data.manifest || data.manifest.fixture) return;
  const all = [...(entries ?? [])], heroes = new Map<string, Hero>();
  for (const e of all) if (e?.category === 'heroes' && typeof e.id === 'string' && e.extra?.hero) heroes.set(e.id.slice(e.id.lastIndexOf('/') + 1), e.extra.hero as Hero);
  const here = CURB_SITES.filter((s) => {
    const h = heroes.get(`hero_${s.key}`);
    return !!h && (h.inset?.building === s.building || [h.buildings].flat().includes(s.building)) && !!data.buildings?.some((b) => b?.id === s.building);
  });
  if (!here.length) return;
  kept.set(data, here);
  const drop = new Set(here.flatMap((s) => s.drop ?? []));
  if (!drop.size || !data.props) return;
  for (const e of all) for (const p of [e?.extra?.placements ?? []].flat() as { prop_id?: unknown }[]) if (typeof p?.prop_id === 'string') drop.delete(p.prop_id);
  data.props = data.props.filter((p) => !drop.has(p?.id));
}
