
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';

export interface Hollow { outline: XZ[] | Polygon;   y: number;   top?: number }

export interface Keep {
  more?: Hollow[];
  only?: boolean;
  deep?: number;
}

export type Kept = HeroSpec | InteriorLayout | InteriorFloor | Plan | string;

export const kept = { of: new WeakMap<object, Keep[]>(), ids: new Map<string, Keep[]>(), version: 0, any: false };

export function keepClear(of: Kept, o: Keep = {}): () => void {
  const mine: Keep = { ...o };
  kept.any = true; kept.version++;
  if (typeof of === 'string') {
    kept.ids.set(of, [...(kept.ids.get(of) ?? []), mine]);
    return () => {
      const left = (kept.ids.get(of) ?? []).filter((k) => k !== mine);
      if (left.length) kept.ids.set(of, left); else kept.ids.delete(of);
      kept.version++;
    };
  }
  const keys: object[] = 'floors' in of && Array.isArray(of.floors) ? [of, ...of.floors] : [of];
  for (const k of keys) kept.of.set(k, [...(kept.of.get(k) ?? []), mine]);
  return () => {
    for (const k of keys) {
      const left = (kept.of.get(k) ?? []).filter((q) => q !== mine);
      if (left.length) kept.of.set(k, left); else kept.of.delete(k);
    }
    kept.version++;
  };
}

export function keptFor(...keys: (Kept | null | undefined)[]): Keep[] {
  if (!kept.any) return [];
  const out = new Set<Keep>();
  for (const k of keys) if (k) for (const q of (typeof k === 'string' ? kept.ids.get(k) : kept.of.get(k)) ?? []) out.add(q);
  return [...out];
}
