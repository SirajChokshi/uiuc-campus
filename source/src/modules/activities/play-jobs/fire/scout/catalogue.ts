import type { Area, Bounds, Building, Business, XZ } from '../../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, ringArea, SpatialHash } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { isClassroom, type Sites } from '../../../sites.ts';
import type { Setting } from '../api.ts';
import { liveOf, pointBox } from './ground.ts';
import { barredBuilding, barredTenant, dull, HOME, isHall, known, offLimits, shortStreet, tidy } from './names.ts';
import { isStreet } from './streets.ts';

export interface Cand {
  setting: Setting;
  name: string;
  at: XZ;
  weight: number;
  b?: Building;
  shop?: { id: string; yaw?: number };
  area?: Area;
  size: number;
  venue?: string;
}

export interface Catalogue {
  cands: Cand[];
  marks: SpatialHash<{ name: string; at: XZ; weight: number; size: number }>;
  barred: Set<string>;
  graves: Bounds[];
}

const KITCHENS = /^(asian|burrito|restaurant|fast|noodles|bakery|pizza|sandwich|dining|mediterranean|chicken|bbq|fresh)$/;
const LIGHT = /^(coffee|tea|bar)$/;
const COOKS = /grill|kitchen|diner|crepe|breakfast|brunch|bistro|bakehouse|eatery/i;
const HOSTS = /^(commercial|residential|mixed_use|retail|restaurant|office|other|dorm|dining|hotel)$/;
const VENUES: [RegExp, string, number][] = [[/memorial stadium/i, 'Memorial Stadium', 520], [/state farm cent(er|re)|assembly hall/i, 'State Farm Center', 420]];
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const cache = new WeakMap<Sites, Catalogue>();

export function lotName(a: Area): string {
  const code = a.tags?.lot, n = (a.name ?? '').trim();
  if (code) return /^lot\b/i.test(code) ? code : `Lot ${code}`;
  if (!n) return '';
  if (/^[A-Z]{0,3}\d+[A-Z]?$/.test(n)) return `Lot ${n}`;
  if (/garage|deck/i.test(n) || offLimits(n)) return '';
  return /\blot\b|parking/i.test(n) ? n : `the lot at ${n}`;
}

export function catalogue(sites: Sites): Catalogue {
  const had = cache.get(sites);
  if (had) return had;
  const d = sites.data, fixture = !!d.manifest.fixture;
  const cands: Cand[] = [], marks: Catalogue['marks'] = new SpatialHash(64), barred = new Set<string>();
  const tenants = new Map<string, Business[]>();
  for (const s of d.businesses ?? []) {
    if (!s?.name || !s.at) continue;
    const b = sites.buildingOf(s);
    if (!b) continue;
    const l = tenants.get(b.id);
    if (l) l.push(s); else tenants.set(b.id, [s]);
    if (barredTenant(s)) barred.add(b.id);
  }
  const homes: XZ[] = [];
  for (const h of d.homes ?? []) { barred.add(h.buildingId); if (h.spawn?.at) homes.push(h.spawn.at); }
  const works = (d.areas ?? []).filter((a) => a.kind === 'construction' && a.polygon?.[0]?.length > 2);
  const mid = new Map<Building, XZ>();
  for (const b of sites.buildings) {
    const c = centroid(b.polygon[0]);
    mid.set(b, c);
    if (barredBuilding(b) || HOME.test(b.name ?? '') || HOME.test(b.address ?? '')) barred.add(b.id);
  }
  for (const p of d.places ?? []) if (p?.buildingId && (/memorial|hospital/.test(p.kind) || (offLimits(p.name) && !/memorial stadium/i.test(p.name)))) barred.add(p.buildingId);
  const heroes = new Set((liveOf(sites)?.landmarks?.list ?? []).flatMap((l) => (l.buildingId ? [l.buildingId] : [])));
  const mark = (name: string, at: XZ, weight: number, size: number) => marks.insert({ name, at, weight, size }, pointBox(at[0], at[1]));
  const fame = (name: string) => (known(name) ? 3 : 1);
  const tall = (b: Building) => (b.height > 45 ? 0.35 : b.height > 28 ? 0.7 : 1);

  const halls = new Set<string>(), perHost = new Map<string, number>();
  const shops = [...sites.shops].sort((p, q) => fame(q.business.name) - fame(p.business.name));
  for (const s of shops) {
    const b = s.building, biz = s.business;
    if (!b || barred.has(b.id) || !mid.has(b) || offLimits(biz.name, true) || biz.name.length > 34) continue;
    const hall = s.kind === 'dining' || /dining hall/i.test(biz.subcategory ?? '');
    const light = LIGHT.test(s.kind) && COOKS.test(`${biz.name} ${biz.subcategory ?? ''}`) && !/coffee|tea|boba|cocktail/i.test(biz.subcategory ?? '');
    if (!KITCHENS.test(s.kind) && !light) continue;
    if (/\b(truck|cart|stand)\b/i.test(biz.name) || /cat caf|cat cafe|cat café/i.test(biz.subcategory ?? '')) continue;
    const name = tidy(biz.name);
    if (hall) {
      if (halls.has(name) || /hospital|medical/.test(b.kind)) continue;
      const own = sites.buildings.find((o) => o.kind === 'dining' && o.name && tidy(o.name) === name && !barred.has(o.id));
      const host = own ?? b, at = own ? mid.get(own)! : biz.at;
      halls.add(name); halls.add(host.id);
      cands.push({ setting: 'kitchen', name, at, b: host, weight: 3.5, size: 20 });
      mark(name, at, 3, 20);
      continue;
    }
    if (/interior|upper|basement|mobile|kiosk/.test(biz.storefront ?? '') || (biz.level ?? 0) !== 0 || !HOSTS.test(b.kind) || b.landmark) continue;
    const n = perHost.get(b.id) ?? 0;
    if (n >= 3) continue;
    perHost.set(b.id, n + 1);
    const weight = fame(name) * (light ? 0.4 : 1) * (biz.storefront === 'whole_building' ? 1.3 : 1) / (1 + n * 0.5);
    cands.push({ setting: 'kitchen', name, at: biz.at, b, weight, shop: { id: biz.id, yaw: biz.yaw }, size: 8 });
    if (!n) mark(name, biz.at, fame(name), 8);
  }

  const twins = new Map<string, number>();
  for (const b of sites.buildings) if (b.name) { const k = tidy(b.name); twins.set(k, (twins.get(k) ?? 0) + 1); }
  const anyHall = sites.buildings.some((b) => b.name && isHall(b.name));
  for (const b of sites.buildings) {
    if (barred.has(b.id) || halls.has(b.id) || b.height < 2.8) continue;
    const at = mid.get(b)!, area = Math.abs(ringArea(b.polygon[0])), size = Math.sqrt(area) / 2;
    if (works.some((w) => inPolygon(w.polygon, at[0], at[1]))) continue;
    if (b.kind === 'house') {
      if (b.name || area < 70 || area > 400 || (b.levels ?? 1) < 2 || b.height < 4.5) continue;
      if (homes.some((h) => dist(h, at) < 60) || tenants.has(b.id)) continue;
      cands.push({ setting: 'house', name: '', at, b, weight: 1, size });
      continue;
    }
    const inside = tenants.get(b.id) ?? [];
    const listed = inside.find((s) => s.category === 'apartments' && !/leasing|management|brokerage|study/i.test(s.subcategory ?? ''));
    const raw = b.name || listed?.name || '';
    if (!raw || offLimits(raw)) continue;
    const name = tidy(raw);
    if (dull(name)) continue;
    let setting: Setting | null = null, weight = fame(name) * tall(b);
    if (b.kind === 'dorm') {
      if (!/food service|lounge|residence halls$/i.test(name) && (b.levels ?? 2) > 1) { setting = 'dorm'; weight = Math.max(weight, 1.5 * tall(b)) * 1.3; }
    } else if (b.kind === 'dining') {
      if (!halls.has(name)) setting = 'kitchen';
    } else if (b.kind === 'residential' || b.kind === 'apartments') {
      const branded = /apartments|lofts|flats|residences|townhomes|tower|suites|living|commons/i.test(name);
      const shopNamed = inside.some((s) => s.category !== 'apartments' && (key(s.name).includes(key(name)) || key(name).includes(key(s.name))));
      const numbered = /^\d/.test(name);
      if (numbered && /\b[NSEW]\.? \w/.test(name)) continue;
      if (!shopNamed && !/^(gateway|fireside|the avenue)$|media|bookstore|yoga|collective|realty|theater|theatre|distillery/i.test(name)
        && (listed || branded || (!numbered && (b.units ?? 0) >= 8) || (!numbered && !inside.length && (b.levels ?? 1) >= 2 && area > 250))) {
        setting = 'apartments';
        if (listed) weight *= 1.3;
        if (numbered && !known(name)) weight *= 0.6;
      }
    } else if (b.kind === 'academic' && !b.landmark && !heroes.has(b.id)) {
      if (fixture || (anyHall ? isHall(raw) : isClassroom(b))) setting = 'campus';
    }
    if (!setting) continue;
    weight /= Math.sqrt(twins.get(name) ?? 1);
    cands.push({ setting, name, at, b, weight, size });
    mark(name, at, fame(name) + (setting === 'apartments' ? 0 : 1), size);
  }
  for (const b of sites.buildings) if (b.name && (b.landmark || /^(library|arena|stadium)$/.test(b.kind)) && !dull(b.name) && !offLimits(b.name)) {
    const size = Math.sqrt(Math.abs(ringArea(b.polygon[0]))) / 2;
    mark(tidy(b.name), mid.get(b)!, 3, size);
  }
  for (const a of d.areas ?? []) if (a.name && /^(park|plaza)$/.test(a.kind) && a.polygon?.[0]?.length > 2 && !offLimits(a.name) && !dull(a.name) && !/&/.test(a.name)) {
    const area = Math.abs(ringArea(a.polygon[0]));
    if (area > 4000 && area < 120000 && !/greenway|plaza/i.test(a.name)) mark(a.name, centroid(a.polygon[0]), 1, Math.sqrt(area) / 2);
  }

  const venues = VENUES.flatMap(([re, name, r]) => {
    const b = sites.buildings.find((q) => /stadium|arena/.test(q.kind) && re.test(q.name ?? ''));
    return b ? [{ name, r, at: mid.get(b)! }] : [];
  });
  const graves = (d.areas ?? []).filter((a) => a.polygon?.[0]?.length > 2 && /cemeter|graveyard/i.test(`${a.name ?? ''} ${a.tags?.landuse ?? ''}`)).map((a) => boundsOf(a.polygon[0]));
  const cat: Catalogue = { cands, marks, barred, graves };
  for (const a of d.areas ?? []) {
    if (a.kind !== 'parking' || !(a.polygon?.[0]?.length > 2)) continue;
    const t = a.tags ?? {};
    if (/multi|underground|rooftop|street|lane/.test(t.parking ?? '') || t.access === 'no' || /gravel/.test(t.surface ?? '')) continue;
    if (offLimits(a.name) || HOME.test(a.name ?? '') || /garage|deck|outpatient|visitor|employee/i.test(a.name ?? '')) continue;
    const area = Math.abs(ringArea(a.polygon[0]));
    if (area < 700) continue;
    const at = centroid(a.polygon[0]), size = Math.sqrt(area) / 2;
    if (!sites.inBounds(at, 40) || homes.some((h) => dist(h, at) < 50) || graves.some((g) => boxGap(g, at) < 80)) continue;
    const own = lotName(a);
    const venue = area > 4000 ? venues.filter((v) => dist(v.at, at) < v.r).sort((p, q) => dist(p.at, at) - dist(q.at, at))[0] : undefined;
    if (venue) {
      const name = !own ? `the lot by ${venue.name}` : /^(north|south)/i.test(own) ? `${venue.name} ${own}` : own;
      cands.push({ setting: 'tailgate', name, at, area: a, weight: (own ? 2 : 1) * (area > 12000 ? 3 : 1), size, venue: venue.name });
      continue;
    }
    cands.push({ setting: 'lot', name: own, at, area: a, weight: (own ? 2.5 : t.access === 'private' ? 0.6 : 1) * (area > 3000 ? 1.3 : 1), size });
  }
  cache.set(sites, cat);
  return cat;
}

export function markNear(sites: Sites, p: XZ, r = 45) {
  let best: string | undefined, top = -Infinity;
  for (const m of catalogue(sites).marks.query(p[0], p[1], r + 60)) {
    const gap = Math.max(0, dist(m.at, p) - m.size);
    if (gap > r || m.name.length > 28) continue;
    const k = m.weight * 8 - gap;
    if (k > top) { top = k; best = m.name; }
  }
  return best;
}

const boxGap = (bb: Bounds, p: XZ) => Math.hypot(Math.max(bb.minX - p[0], 0, p[0] - bb.maxX), Math.max(bb.minZ - p[1], 0, p[1] - bb.maxZ));

export const nearGraves = (sites: Sites, p: XZ) => catalogue(sites).graves.some((g) => boxGap(g, p) < 60);

export function nearBarred(sites: Sites, p: XZ, r = 25) {
  if (nearGraves(sites, p)) return true;
  const { barred } = catalogue(sites);
  for (const b of sites.geo.buildingsNear(p[0], p[1], r)) if (barred.has(b.id) && boxGap(boundsOf(b.polygon[0]), p) < r) return true;
  return false;
}

export function streetName(sites: Sites, p: XZ) {
  const n = sites.geo.nearestRoad(p[0], p[1], 150, (r) => isStreet(r) && (r.name?.length ?? 0) > 3)?.road.name;
  return n ? shortStreet(n) : undefined;
}
