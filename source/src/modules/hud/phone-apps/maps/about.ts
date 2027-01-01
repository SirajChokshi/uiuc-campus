import type { Business, Flavor, WorldData } from '../../../../core/data.ts';
import { businessAbout, gist, lore, orderFlavor } from '../../flavor.ts';
import { blurb } from '../../nhome/blurbs.ts';

export interface Details { note: string; offerings: string[]; hours?: string }
interface Subject { id: string; name: string; cat: string; notes?: string; building?: { id: string; name?: string }; home?: { tagline?: string } }

const shops = new WeakMap<object, Map<string, Business>>();

export function details(d: Partial<WorldData>, s: Subject, shop?: string): Details {
  if (s.home) return { note: s.home.tagline ?? '', offerings: [] };
  if (s.cat === 'point') return { note: '', offerings: [] };
  let index = shops.get(d);
  if (!index) shops.set(d, (index = new Map((d.businesses ?? []).map((b) => [b.id, b]))));
  const a = businessAbout(shop ? index.get(shop) : undefined);
  let note = a.note;
  if (!note) {
    const name = s.name.toLowerCase(), b = s.cat !== 'business' ? s.building?.id : undefined;
    const mine = (Array.isArray(d.flavor) ? d.flavor : []).filter((f: Flavor) => f && typeof f === 'object'
      && ((shop && f.businessId === shop) || (!f.businessId && ((b && f.buildingId === b) || (typeof f.place === 'string' && f.place.toLowerCase() === name)))));
    for (const f of orderFlavor(mine)) { const l = lore(f, s.name); if (l) { note = l.text; break; } }
  }
  if (!note && s.id.startsWith('p:')) note = d.places?.find((p) => `p:${p.id}` === s.id)?.fact ?? '';
  note ||= blurb(s) ?? '';
  return { note: gist(note, 240), offerings: a.offerings, hours: a.hours };
}
