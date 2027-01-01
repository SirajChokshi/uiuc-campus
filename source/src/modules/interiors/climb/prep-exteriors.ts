
import type { Road } from '../../../core/data.ts';
import { Geo } from '../../../core/geo.ts';

const perMap = new WeakMap<Geo, { roads: Road[]; found: unknown }>();

export function oncePerMap<T>(geo: Geo, find: (geo: Geo) => T): T {
  const roads = geo instanceof Geo ? geo.world?.roads : undefined;
  if (!roads) return find(geo);
  let had = perMap.get(geo);
  if (had?.roads !== roads) perMap.set(geo, (had = { roads, found: find(geo) }));
  return had.found as T;
}

interface Entry { extra?: unknown }
type Replacing = { replaces_building?: unknown; placements?: { replaces_building?: unknown }[] } | undefined;

const perLibrary = new WeakMap<Map<string, Entry>, { size: number; ids: Set<unknown> }>();

function gather(entries: Iterable<Entry>) {
  const ids = new Set<unknown>();
  for (const e of entries) {
    const x = e.extra as Replacing;
    if (!x) continue;
    for (const id of [x.replaces_building].flat()) ids.add(id);
    if (Array.isArray(x.placements)) for (const p of x.placements) for (const id of [p?.replaces_building].flat()) ids.add(id);
  }
  return ids;
}

export function modelled(entries: Map<string, Entry> | undefined, id: string) {
  if (!entries) return false;
  let had = perLibrary.get(entries);
  if (!had || had.size !== entries.size) perLibrary.set(entries, (had = { size: entries.size, ids: gather(entries.values()) }));
  return had.ids.has(id);
}
