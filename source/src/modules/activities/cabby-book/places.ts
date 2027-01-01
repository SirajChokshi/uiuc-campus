import type { Building, WorldData, XZ } from '../../../core/data.ts';
import { centroid, ringArea } from '../../../core/geo.ts';
import { nicknamesOf } from '../../hud/authored.ts';
import { shopKinds, siteKinds } from '../../hud/lookup.ts';
import { isJunkName, isLotCode, isMinorName, isXZ, labelPoint, plainName, score, searchKey, shortAddress, tokens } from '../../hud/util.ts';
import { dist } from '../graph.ts';
import { SOLEMN } from '../landmarks.ts';
import type { BookingPlace } from '../cabby-core/api.ts';

const MOST = 12;
const KEPT = 4;
const RECENT = 'activities.cabby.recent';
const SHUNNED = /cemeter|graveyard|burial|yingying|infant|crisis nursery|daycare|day care/i;
const NO_BUILDING = /^(utility|canopy|greenhouse|parking)$/;
const GROUNDS = /^(park|plaza|garden|grass|wood|pitch|track)$/;
const BIAS: Record<string, number> = { library: 1.5, stadium: 1.5, arena: 1.5, academic: 1, dorm: 0.8, dining: 0.8, hotel: 0.5, hospital: 0.5, residential: -0.6, house: -1, religious: -0.3 };
const QUIET = /^(office|apartments|service|auto|health)$/;
const ALSO: Record<string, string[]> = {
  'Activities and Recreation Center': ['ARC'], 'State Farm Center': ['Assembly Hall'], 'Illinois Terminal': ['Amtrak', 'train station'],
  'Electrical and Computer Engineering Building': ['ECE'], 'National Center for Supercomputing Applications': ['NCSA'],
  'Literatures, Cultures & Linguistics Building': ['LCLB'], 'Main Quad': ['the quad'],
};

interface Entry { place: BookingPlace; key: ReturnType<typeof searchKey>; weight: number; address: string; chain: boolean; kinds: Set<string>; shelf: string; kind: string }
const SHELVES: [string, number][] = [['food', 6], ['coffee', 4], ['bar', 4], ['shop', 4], ['park', 3], ['fun', 3]];
const SHELF: Record<string, string> = { restaurant: 'food', fast_food: 'food', cafe: 'coffee', dessert: 'coffee', bar: 'bar', store: 'shop', grocery: 'shop', entertainment: 'fun', fitness: 'fun', park: 'park', garden: 'park', museum: 'fun', theatre: 'fun' };
const DULL = /wedding|banquet|stadium club|supply|supplies|vape|smoke|tobacco|cbd|wireless|mobile phone|cell phone|at&t|verizon|t-mobile|wholesale|industrial|equipment|rental|mattress|furniture|rug|jewel|pawn|dispensary|cannabis|head shop|smoke shop|adult|funeral|pet groom|flooring|appliance/i;
const shelfOf = (k: string | undefined) => (k && Object.hasOwn(SHELF, k) ? SHELF[k] : '');
const KIND: Record<string, string> = { restaurant: 'Restaurant', fast_food: 'Quick bite', cafe: 'Coffee', dessert: 'Dessert', bar: 'Bar', store: 'Shopping', grocery: 'Groceries', entertainment: 'Entertainment', fitness: 'Fitness', park: 'Park', garden: 'Garden', museum: 'Museum', theatre: 'Theater' };
const kindOf = (k: string | undefined) => (k && Object.hasOwn(KIND, k) ? KIND[k] : '');
interface Source { id: string; name: string; at: XZ; weight: number; also?: unknown; extra?: string; kinds?: Set<string>; address?: string; chain?: boolean; shelf?: string; kind?: string }

const strings = (l: unknown) => (Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string' && !!s.trim()) : []);
const slug = (n: string) => tokens(n).join('');
const also = (n: string, more?: unknown) => [...strings(more), ...nicknamesOf(n), ...(Object.hasOwn(ALSO, n) ? ALSO[n] : [])];
const usable = (n: unknown): n is string => typeof n === 'string' && n.trim().length > 1 && !SHUNNED.test(n) && !SOLEMN.test(n) && !isJunkName(n);

function doorOf(b: Building): XZ {
  const doors = (b.entrances ?? []).filter((e) => isXZ(e?.at));
  return (doors.find((e) => e.main) ?? doors[0])?.at ?? centroid(b.polygon[0]);
}

export class PlaceIndex {
  private data: Partial<WorldData> | undefined;
  private sights: () => readonly { id?: string; name: string; at: XZ }[];
  private entries?: Entry[];

  constructor(data: Partial<WorldData> | undefined, sights: () => readonly { id?: string; name: string; at: XZ }[]) { this.data = data; this.sights = sights; }

  private build() {
    const d = this.data ?? {}, b = d.manifest?.bounds, out: Entry[] = [], named = new Map<string, Entry[]>();
    const add = (s: Source) => {
      if (!usable(s.name) || !isXZ(s.at)) return;
      if (b && (s.at[0] < b.minX || s.at[0] > b.maxX || s.at[1] < b.minZ || s.at[1] > b.maxZ)) return;
      const name = s.name.trim(), k = slug(name), twins = named.get(k) ?? [];
      if (!k) return;
      const twin = twins.find((e) => dist(e.place.at, s.at) < (s.chain && e.chain ? 150 : 400));
      const aliases = also(name, s.also), kinds = s.kinds ?? new Set<string>(), extra = `${s.extra ?? ''} ${[...kinds].join(' ')}`;
      if (twin) {
        twin.address ||= shortAddress(s.address);
        twin.chain ||= !!s.chain;
        if (!twin.shelf && s.shelf) { twin.shelf = s.shelf; twin.kind = s.kind ?? ''; }
        const more = tokens(extra);
        for (const w of kinds) twin.kinds.add(w);
        if (aliases.length || more.length) twin.key = searchKey({ name: twin.place.name, extra: [...twin.key.extra, ...more].join(' '), aliases: [...new Set([...twin.key.aliasJoined, ...aliases])] });
        return;
      }
      const e: Entry = { place: { id: s.id, name, at: [s.at[0], s.at[1]] }, key: searchKey({ name, extra, aliases }), weight: s.weight, address: shortAddress(s.address), chain: !!s.chain, kinds, shelf: s.shelf ?? '', kind: s.kind ?? '' };
      twins.push(e); named.set(k, twins); out.push(e);
    };

    this.sights().forEach((l, i) => !isLotCode(l.name) && add({ id: l.id ?? `sight:${i}`, name: l.name, at: l.at, weight: 4 - i * 0.04, kinds: siteKinds('', l.name) }));
    for (const p of d.places ?? []) {
      if (!p || /memorial|station|spawn|bus|stop|bench|atm|parking/i.test(p.kind ?? '') || isMinorName(p.name ?? '')) continue;
      add({ id: p.id, name: p.name, at: p.at, weight: p.kind === 'district' ? 0.5 : 1.5, extra: p.kind, shelf: shelfOf(p.kind), kind: kindOf(p.kind), kinds: siteKinds(p.kind ?? '', p.name ?? '') });
    }
    for (const q of d.buildings ?? []) {
      if (!q?.name || NO_BUILDING.test(q.kind) || isMinorName(q.name) || (q.polygon?.[0]?.length ?? 0) < 3) continue;
      const size = Math.min(1, Math.sqrt(Math.abs(ringArea(q.polygon[0]))) / 80);
      add({ id: q.id, name: plainName(q.name), at: doorOf(q), weight: (BIAS[q.kind] ?? 0) + size + (q.landmark ? 1 : 0), also: q.otherNames, address: q.address, kinds: siteKinds(q.kind, q.name) });
    }
    for (const s of d.businesses ?? []) {
      if (!s?.name || s.storefront === 'mobile' || /concession/i.test(s.subcategory ?? '')) continue;
      const trade = (s.subcategory ?? '').replace(/_/g, ' ');
      add({ id: s.id, name: s.name, at: s.at, weight: QUIET.test(s.category) ? -1 : 0.5, also: s.brand && s.brand !== s.name ? [s.brand] : [], address: s.address, chain: true, shelf: /^(interior|upper_floor|basement)$/.test(s.storefront ?? '') || DULL.test(`${s.name} ${trade}`) ? '' : shelfOf(s.category), kind: kindOf(s.category),
        extra: `${s.category === 'office' ? '' : (s.category ?? '').replace(/_/g, ' ')} ${trade}`, kinds: shopKinds(s.category, trade, s.name) });
    }
    for (const a of d.areas ?? []) {
      if (!a?.name || !GROUNDS.test(a.kind) || isMinorName(a.name) || (a.polygon?.[0]?.length ?? 0) < 3 || Math.abs(ringArea(a.polygon[0])) < 800) continue;
      add({ id: a.id, name: a.name, at: labelPoint(a.polygon), weight: 0.5, extra: a.kind, shelf: shelfOf(a.kind), kind: kindOf(a.kind), kinds: siteKinds(a.kind, a.name) });
    }
    return out;
  }

  mixed(from: XZ, shelves: readonly (readonly [string, number])[] = SHELVES, apart = 60): BookingPlace[] {
    const all = (this.entries ??= this.build()), out: BookingPlace[] = [], names = new Set<string>();
    const near = all.filter((e) => e.shelf).map((e) => ({ e, d: dist(from, e.place.at) })).filter((x) => x.d > 350 && x.d < 2500)
      .sort((a, b) => Math.abs(a.d - 900) / 400 - a.e.weight - (Math.abs(b.d - 900) / 400 - b.e.weight));
    for (const [shelf, most] of shelves) {
      let n = 0;
      for (const { e } of near) {
        if (n >= most) break;
        if (e.shelf !== shelf || names.has(e.place.name) || out.some((o) => dist(o.at, e.place.at) < apart)) continue;
        names.add(e.place.name); n++;
        out.push({ ...e.place, at: [e.place.at[0], e.place.at[1]], ...(e.kind ? { note: e.kind } : {}) });
      }
    }
    return out;
  }

  shelved(shelf: string, from: XZ): BookingPlace[] | null {
    return SHELVES.some(([k]) => k === shelf) ? this.mixed(from, [[shelf, MOST]], 25) : null;
  }

  find(query: string, from: XZ, mine: readonly BookingPlace[]): BookingPlace[] {
    const q = tokens(query.slice(0, 60));
    if (!q.length) return [];
    const all = (this.entries ??= this.build());
    const hits: { place: BookingPlace; v: number; address: string }[] = [];
    const lean = (at: XZ) => Math.min(dist(from, at), 4000) / 1000;
    for (const p of mine) { const v = score(q, searchKey({ name: p.name, aliases: p.note === 'Home' ? ['home'] : [] })); if (v) hits.push({ place: p, v: v + 5, address: '' }); }
    const kind = q.join(' ').replace(/(?<=[a-z]{3})s$/, '');
    for (const e of all) {
      const v = score(q, e.key);
      if (!v) continue;
      const fit = e.kinds.has(kind) && v < 60 ? Math.max(v, 14) + 4 - lean(e.place.at) * 2 : v;
      hits.push({ place: e.place, v: fit + e.weight - lean(e.place.at), address: e.address });
    }
    if (hits.length < 3 && q.some((w) => w.length >= 5)) for (const e of all) {
      const v = score(q, e.key, true);
      if (v && !hits.some((h) => h.place === e.place)) hits.push({ place: e.place, v: v - 20 + e.weight - lean(e.place.at), address: e.address });
    }
    hits.sort((a, b) => b.v - a.v);
    const top: typeof hits = [], count = new Map<string, number>();
    for (const h of hits) {
      if (top.length >= MOST) break;
      const k = slug(h.place.name);
      if (top.some((o) => slug(o.place.name) === k && (o.place.note || dist(o.place.at, h.place.at) < 150))) continue;
      top.push(h); count.set(k, (count.get(k) ?? 0) + 1);
    }
    return top.map((h) => ({ ...h.place, at: [h.place.at[0], h.place.at[1]] as XZ, ...(count.get(slug(h.place.name))! > 1 && h.address ? { name: `${h.place.name} (${h.address})` } : {}) }));
  }
}

type Flags = Record<string, number | string | boolean>;

export function recent(flags: Flags): BookingPlace[] {
  const raw = flags[RECENT];
  if (typeof raw !== 'string') return [];
  try {
    const l: unknown = JSON.parse(raw);
    return (Array.isArray(l) ? l : []).filter((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string' && isXZ([p[2], p[3]])).slice(0, KEPT)
      .map(([id, name, x, z]) => ({ id, name, at: [x, z] as XZ, note: 'Recent' }));
  } catch { return []; }
}

export function remember(flags: Flags, p: BookingPlace) {
  if (p.note === 'Home' || /^((your )?waypoint|(dropped|custom|map) pin|pin|selected location|dropped location)$/i.test(p.name)) return;
  const id = p.id === 'waypoint' ? `pin:${Math.round(p.at[0])},${Math.round(p.at[1])}` : p.id;
  const l = [{ ...p, id }, ...recent(flags).filter((o) => o.id !== id && o.name !== p.name)].slice(0, KEPT);
  flags[RECENT] = JSON.stringify(l.map((o) => [o.id, o.name, Math.round(o.at[0]), Math.round(o.at[1])]));
}
