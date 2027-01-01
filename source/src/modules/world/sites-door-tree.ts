import type { AssetEntry } from '../../core/assets.ts';
import type { WorldData, XZ } from '../../core/data.ts';

const TREE = 't23791', AT: XZ = [-283.8, -321.5];

export function clearDoorTree(data: WorldData, entries: Iterable<AssetEntry>, params: URLSearchParams) {
  if (params.has('raw') || data.manifest?.fixture || (params.get('skip') ?? '').split(',').includes('interiors') || !data.props) return;
  for (const e of entries) {
    if (e?.category !== 'interiors' || e.id !== 'int_noodles' || !e.extra?.interior) continue;
    data.props = data.props.filter((p) => !(p?.id === TREE && Math.hypot(p.at?.[0] - AT[0], p.at?.[1] - AT[1]) < 1));
    return;
  }
}
