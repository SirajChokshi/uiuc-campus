import type { Building } from '../../core/data.ts';

export type Columns = NonNullable<Building['columns']>[number];
export type BuildingSign = NonNullable<Building['signs']>[number];

export const absent = (b: Building, what: string) => Array.isArray(b.absent) && b.absent.includes(what);

export function trusted(b: Building, path: string, ...inferredAs: string[]) {
  const p = b.provenance;
  if (p?.overridden?.some((k) => k === path || k.startsWith(`${path}.`))) return true;
  if (!p || p.status === 'fixture') return false;
  return p.status === 'verified' || (Array.isArray(p.inferred) && p.inferred.length > 0 && !inferredAs.some((k) => p.inferred!.includes(k)));
}
