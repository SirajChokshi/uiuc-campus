
import type { AssetEntry } from '../../../../core/assets.ts';
import type { WorldData } from '../../../../core/data.ts';
import { claimsOf } from '../../../sitecampus/claims.ts';
import { withKnownSurfaces } from '../../grounds.ts';
import { replacedBy } from '../../models.ts';
import { carry } from '../../sitecampus.ts';
import { floorsUnder, type Floor, shelters, signature } from './floors.ts';
import { HOSTS } from './table.ts';
import { PREFIX } from './yield.ts';

export type Laid = Pick<Floor, 'surface' | 'polygon' | 'tier'>;
export interface Host { building: string; sig: number; floors: Laid[] }

const ORDER = -1;

export function authoredBy(data: Pick<WorldData, 'homes'>, entries: Iterable<AssetEntry> = [], skip: ReadonlySet<string> = new Set()) {
  const all = [...entries].filter(Boolean), { list, heroes } = claimsOf(all, skip);
  const ids = new Set<string>(heroes.keys());
  const take = (id: unknown) => { if (typeof id === 'string' && id) ids.add(id); };
  for (const h of data.homes ?? []) take(h?.buildingId);
  for (const e of all) {
    for (const id of replacedBy(e)) take(id);
    if (e.category === 'homes') take(e.extra?.buildingId);
    if (e.category === 'heroes') take((e.extra?.hero as { inset?: { building?: unknown } } | undefined)?.inset?.building);
  }
  return { ids, taken: list.map((c) => c.ring) };
}

export function paveBreezeways(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams, hosts: readonly Host[] = HOSTS) {
  const skip = new Set((params.get('skip') ?? '').split(','));
  if (!hosts.length || data.manifest?.fixture || params.has('raw') || skip.has('world') || skip.has('buildings')) return;
  const areas = data.areas ?? [], buildings = data.buildings ?? [], known = new Map(hosts.map((h) => [h.building, h]));
  if (areas.some((a) => a?.id?.startsWith(PREFIX))) return;
  const list = buildings.filter((b) => known.has(b?.id) && shelters(b));
  if (!list.length) return;
  const { ids, taken } = authoredBy(data, entries ?? [], skip);
  const floors: (Laid & { building: string })[] = [], redrawn: typeof list = [];
  for (const b of list) {
    if (ids.has(b.id)) continue;
    const h = known.get(b.id)!;
    if (signature(b) === h.sig) for (const f of h.floors) floors.push({ ...f, building: b.id });
    else redrawn.push(b);
  }
  if (redrawn.length) floors.push(...floorsUnder(redrawn, buildings, withKnownSurfaces(data.roads ?? []), areas, taken));
  if (floors.length) data.areas = [...areas, ...floors.map((f, i) => carry(`${PREFIX}${f.building}#${i}`, f.polygon, f.surface, ORDER - Math.min(f.tier, 2), true))];
}
