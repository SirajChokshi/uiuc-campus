import type { Building, Business, Entrance } from '../../core/data.ts';

import { leadsElsewhere } from './fix/doorsigns-prompts.ts';
import { upDoorName } from './climb/uptenants-names.ts';

const key = (s: string | undefined) => (s ?? '').normalize('NFD').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));

export function shopName(b: Pick<Building, 'name'>, e: (Pick<Entrance, 'name'> & Partial<Pick<Entrance, 'at'>>) | undefined, tenants: readonly Business[] | undefined, shown: string | undefined): string | undefined {
  const t = shopOf(b, e, tenants, shown);
  const up = upDoorName(b, e, tenants, shown);
  if (up) return up;
  return t && !leadsElsewhere(t, e?.at) ? t.name : undefined;
}

export function shopOf(b: Pick<Building, 'name'>, e: Pick<Entrance, 'name'> | undefined, tenants: readonly Business[] | undefined, shown: string | undefined): Business | undefined {
  if (!e?.name || !tenants?.length) return undefined;
  const door = key(e.name.replace(/\s+(main\s+)?entrance$/i, '')), was = key(shown);
  if (!door || alike(door, was) || alike(door, key(b.name))) return undefined;
  const near = tenants.filter((t) => alike(door, key(t.name)));
  const t = near.find((q) => key(q.name) === door) ?? (near.length === 1 ? near[0] : undefined);
  return t && !alike(key(t.name), was) ? t : undefined;
}

export function shopNameOut(b: Pick<Building, 'name'>, doors: readonly Pick<Entrance, 'name'>[], tenants: readonly Business[] | undefined, shown: string | undefined, occupant?: Pick<Business, 'name'>): string | undefined {
  for (const d of doors) {
    const n = shopName(b, d, tenants, shown);
    if (n && (!occupant || n === occupant.name)) return n;
  }
  return undefined;
}
