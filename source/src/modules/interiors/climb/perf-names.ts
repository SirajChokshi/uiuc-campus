import type { Business } from '../../../core/data.ts';
import { nameMatch as compare } from '../gen/storefronts.ts';
import { MOST, keptTable, rememberedPair } from './perf-cache.ts';

const pair = rememberedPair((a: string, b: string) => compare(a, b));

export const nameMatch = (a: string | undefined, b: string | undefined) => (a && b ? pair(a, b) : 0);

export function perList(find: (label: string, list: Business[], least: number) => Business | undefined) {
  let held: Business[] = [], said: unknown[] = [], found = keptTable<string, number>();
  const same = (list: Business[]) => {
    if (list.length !== held.length) return false;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t !== held[i] || t.id !== said[i * 3] || t.name !== said[i * 3 + 1] || t.brand !== said[i * 3 + 2]) return false;
    }
    return true;
  };
  return (label: string | undefined, list: Business[], least = 2): Business | undefined => {
    if (!label || least !== 2) return find(label as string, list, least);
    if (!same(list)) {
      held = list.slice(); said = list.flatMap((t) => [t.id, t.name, t.brand]); found.clear();
    }
    let i = found.get(label);
    if (i === undefined) { if (found.size >= MOST) found.clear(); const t = find(label, list, least); found.set(label, (i = t ? list.indexOf(t) : -1)); }
    return i < 0 ? undefined : list[i];
  };
}
