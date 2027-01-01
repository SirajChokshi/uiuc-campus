import type { WorldData } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';

const LISTS = ['areas', 'places', 'businesses', 'roads', 'buildings', 'props'] as const;
type Make<T> = new (data: WorldData, geo: Geo) => T;
interface Held { data: WorldData; geo: Geo; stamp: unknown[]; made: object }
const held = new Map<Make<object>, Held>();

const stampOf = (data: WorldData) => LISTS.flatMap((k) => [data[k], data[k]?.length]);

export function holdMap<T extends object>(make: Make<T>, data: WorldData, geo: Geo): T {
  const made = new make(data, geo);
  held.set(make, { data, geo, stamp: stampOf(data), made });
  return made;
}

export function takeMap<T extends object>(make: Make<T>, data: WorldData, geo: Geo): T {
  const h = held.get(make);
  if (h) {
    held.delete(make);
    if (h.data === data && h.geo === geo && stampOf(data).every((v, i) => v === h.stamp[i])) return h.made as T;
  }
  return new make(data, geo);
}
