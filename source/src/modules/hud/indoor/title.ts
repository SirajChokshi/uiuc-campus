import type { Building, Business, XZ } from '../../../core/data.ts';
import { centroid, inPolygon } from '../../../core/geo.ts';
import type { InteriorLayout } from '../../interiors/api.ts';
import { fold } from './names.ts';
import { isPoly, polyArea } from './plan.ts';

type Tenant = Pick<Business, 'id' | 'name' | 'category'> & Partial<Pick<Business, 'storefront'>>;
type Site = Pick<Building, 'id'> & Partial<Pick<Building, 'name' | 'address' | 'polygon' | 'signs'>>;

export interface Premises {
  building: Site;
  layout: Pick<InteriorLayout, 'name'> & Partial<Pick<InteriorLayout, 'floors'>>;
  tenants?: readonly Tenant[];
  unit?: boolean;
  around?: Iterable<Site>;
}

const norm = (s: string | undefined) => fold(s).replace(/ and /g, ' ');
const same = (a: string | undefined, b: string | undefined) => {
  const x = norm(a), y = norm(b);
  return !!x && !!y && (x === y || Math.min(x.length, y.length) > 4 && (`${x} `.startsWith(`${y} `) || `${y} `.startsWith(`${x} `)));
};
const tidyTitle = (s: string | undefined) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim().replace(/\s*\((?:\d+[A-Z]?(?:,\s*|\)$))+$/, '');
  return /^(?:building|unknown|unnamed|osm:.*)$/i.test(t) ? '' : t;
};

const NEUTRAL = /corr|stair|elev|void|restroom|mech|stor|stock|^hall|vestib|chase|utility/;
const LIVING = /apart|bed|living|dorm|hotel_room|reserved/;
const COMPLEX = /\s(?:center|centre|plaza|commons|mall|square|shops|crossing|marketplace)$/i;
const cased = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : s);

function complexOf(b: Site, tenants: readonly Tenant[], around: Iterable<Site>) {
  for (const s of b.signs ?? []) {
    const t = tidyTitle(s.text);
    if (/monument|pylon/.test(s.style ?? '') && COMPLEX.test(t) && !/\d/.test(t) && !tenants.some((q) => same(q.name, t))) return cased(t);
  }
  if (!b.address || !isPoly(b.polygon)) return '';
  const c = centroid(b.polygon[0]);
  for (const o of around) {
    if (o.id === b.id || o.address !== b.address || !o.name || !isPoly(o.polygon)) continue;
    const d = centroid(o.polygon[0]);
    if (Math.hypot(c[0] - d[0], c[1] - d[1]) < 150) return tidyTitle(o.name);
  }
  return '';
}

export function mapTitle({ building: b, layout: L, tenants = [], unit, around = [] }: Premises): string {
  const inner = tidyTitle(L.name), outer = tidyTitle(b.name), address = (b.address ?? '').trim(), fallback = address || 'Indoors';
  if (unit) return inner || outer || fallback;
  const isAddress = (s: string) => /^\d/.test(s) && fold(s).split(' ')[0] === fold(address).split(' ')[0];
  if (outer) return inner && !(isAddress(inner) && !isAddress(outer)) ? inner : outer;
  if (address && inner && !isAddress(inner)) {
    const shops = tenants.filter((t) => t.storefront !== 'mobile'), own = shops.find((t) => same(t.name, inner));
    const byId = new Map(tenants.map((t) => [t.id, t.name]));
    let held = !!own, shared = shops.some((t) => !same(t.name, inner)), all = 0, homes = 0;
    for (const f of L.floors ?? []) for (const r of f?.rooms ?? []) {
      if (!r || !isPoly(r.polygon) || NEUTRAL.test(r.kind ?? '')) continue;
      const a = polyArea(r.polygon), who = r.tenant ? byId.get(r.tenant) ?? (/[A-Z ]/.test(r.tenant) ? r.tenant : '') : '';
      all += a;
      if (who) { if (same(who, inner) || own && same(who, own.name)) held = true; else shared = true; }
      else if (LIVING.test(r.kind ?? '')) homes += a;
    }
    if (!held || /^(?:apartments|hotel)$/.test(own?.category ?? '')) return inner;
    const complex = complexOf(b, tenants, around);
    if (complex) return complex;
    return shared || homes > all * 0.2 ? fallback : inner;
  }
  if (!address && inner) return inner;
  return complexOf(b, tenants, around) || inner || fallback;
}

export interface Hold { level: number; at: XZ }
export interface Occupant { id: string; name: string; category: string;   floors: Hold[] }

export function tenantsIn(L: Pick<InteriorLayout, 'floors'>, shops: readonly Tenant[], title: string): Occupant[] {
  const traders = shops.filter((t) => t.category !== 'apartments'), by = new Map<string, Tenant>();
  if (!traders.length) return [];
  for (const t of traders) { by.set(t.id, t); by.set(fold(t.name), t); }
  const held = new Map<Tenant, Hold[]>();
  let shared = false;
  for (const f of L.floors ?? []) {
    const best = new Map<Tenant, { at: XZ; score: number }>();
    for (const r of f?.rooms ?? []) {
      if (!r || !isPoly(r.polygon) || NEUTRAL.test(r.kind ?? '')) continue;
      const t = (r.tenant ? by.get(r.tenant) ?? by.get(fold(r.tenant)) : undefined) ?? (r.name ? by.get(fold(r.name)) : undefined);
      if (!t) { if (r.tenant && /[A-Z ]/.test(r.tenant)) shared = true; continue; }
      if (/bath|kitchen|apart|dorm|bed/.test(r.kind ?? '')) continue;
      const score = polyArea(r.polygon) * (!r.name || fold(r.name) === fold(t.name) ? 100 : 1);
      if (score <= (best.get(t)?.score ?? 0)) continue;
      const ring = r.polygon[0], c = centroid(ring);
      best.set(t, { score, at: inPolygon(r.polygon, c[0], c[1]) ? [c[0], c[1]] : [(c[0] + ring[0][0]) / 2, (c[1] + ring[0][1]) / 2] });
    }
    for (const [t, o] of best) held.set(t, [...(held.get(t) ?? []), { level: f.level, at: o.at }]);
  }
  for (const t of held.keys()) if (!same(t.name, title)) shared = true;
  return [...held].filter(([t]) => shared || !same(t.name, title)).map(([t, floors]) => ({ id: t.id, name: t.name, category: t.category, floors: floors.sort((m, n) => m.level - n.level) }));
}
