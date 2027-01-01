import type { Business, Entrance } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, polyArea } from '../geom.ts';
import { isCirculation, normKind, tenantKind, type Kind } from '../kinds.ts';

type Seat = { name?: string; tenant?: string; kind?: string; use?: string };
const FIELDS = ['name', 'tenant', 'kind', 'use'] as const;

const EATERY: Kind[] = ['cafe', 'restaurant', 'dining', 'bar', 'counter'];
const PREMISES: Partial<Record<Kind, Kind[]>> = {
  cafe: [...EATERY, 'shop'], restaurant: [...EATERY, 'lounge', 'ballroom'], bar: [...EATERY, 'lounge', 'ballroom', 'game_room', 'theater'],
  shop: ['shop', 'counter', 'gallery', 'game_room', 'cafe'], salon: ['salon', 'clinic'], bank: ['bank', 'office', 'open_office'],
  clinic: ['clinic', 'office', 'open_office', 'fitness', 'salon'], fitness: ['fitness', 'gym', 'studio', 'music'], laundry: ['laundry', 'counter'],
  theater: ['theater'], workshop: ['workshop', 'garage'],
};
const SUITES = new Set<Kind>(['clinic', 'bank', 'fitness', 'workshop']);

const LEFT = new Set(['osm:way/1212926933']);
const BACK = new Set<Kind>(['storage', 'kitchen', 'kitchen_pro']);

const fold = (s: string | undefined) => String(s ?? '').normalize('NFD').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const trade = (t: Business) => { const k = tenantKind(t); return k && k !== 'office' && t.name ? k : null; };

const recorded = new WeakMap<InteriorLayout, Map<InteriorRoom, Seat>>();

const seatOf = (r: InteriorRoom): Seat => ({ name: r.name, tenant: r.tenant, kind: r.kind, use: r.use });
const put = (r: InteriorRoom, s: Seat) => {
  for (const k of FIELDS) if (s[k] === undefined) delete r[k]; else r[k] = s[k];
};

export function noteSeats(L: InteriorLayout, tenants: Business[]) {
  try {
    if (!tenants.some(trade) || LEFT.has(L.buildingId)) return;
    const was = new Map<InteriorRoom, Seat>();
    for (const f of L.floors) for (const r of f.rooms) was.set(r, seatOf(r));
    recorded.set(L, was);
  } catch (err) { console.warn('[interiors] twice', err); }
}

function premises(L: InteriorLayout, t: Business, tenants: Business[]): { out: Set<InteriorRoom>; suite: boolean } {
  const out = new Set<InteriorRoom>(), kind = trade(t);
  let suite = true;
  if (!kind) return { out, suite };
  const name = fold(t.name), brand = fold(t.brand);
  const sole = brand && tenants.every((q) => q === t || (fold(q.brand) !== brand && fold(q.name) !== brand)) ? brand : '';
  const named = (s: string | undefined) => { const k = fold(s); return !!k && (k === name || k === sole); };
  for (const f of L.floors) for (const r of f.rooms) {
    if (!r.name || r.unit || r.home || r.kind === 'void') continue;
    const own = r.tenant ? r.tenant === t.id || named(r.tenant) : named(r.name);
    if (!own) continue;
    const k = normKind(r.kind, L.kind);
    const front = SUITES.has(kind) && k === 'lobby' && r.kind !== 'vestibule';
    if ((PREMISES[kind] ?? [kind]).includes(k) || (front && fold(r.name) === name)) { out.add(r); suite = false; }
    else if (front && r.tenant) out.add(r);
  }
  return { out, suite };
}

const beside = (f: InteriorFloor, r: InteriorRoom) => f.openings.flatMap((o) => {
  if (o.between?.length !== 2 || !o.between.includes(r.id)) return [];
  const q = f.rooms.find((x) => x.id === o.between!.find((id) => id !== r.id));
  return q ? [{ q, open: o.kind === 'open' }] : [];
});

function annex(L: InteriorLayout, f: InteriorFloor, r: InteriorRoom) {
  const kind = normKind(r.kind, L.kind), near = beside(f, r);
  if (polyArea(r.polygon) < 15 && kind !== 'clinic' && !r.furnishings && !Array.isArray(r.furniture) && near.length && near.every((n) => !n.open && BACK.has(normKind(n.q.kind, L.kind)))) r.kind = 'storage';
}

const family = (k: Kind) => (k === 'shop' ? 'shop' : EATERY.includes(k) && k !== 'bar' ? 'eat' : '');
const VAGUE = /^$|leas|vacan|suite|space|unit|retail|commercial|storefront/i;
const GOODS = ['gift shop', 'clothing boutique', 'home goods shop'];

function reuse(L: InteriorLayout, f: InteriorFloor, r: InteriorRoom, own: Business, tenants: Business[], ents: Entrance[]) {
  const kind = normKind(r.kind, L.kind), fam = family(kind);
  if (r.name || r.tenant || r.unit || r.furnishings || r.furnishingSet || Array.isArray(r.furniture) || /nurse|circulation|checkout|pharm/.test(r.kind)) return;
  if (!fam && kind !== 'salon' && kind !== 'bar') return;
  const area = polyArea(r.polygon);
  let street = f === (L.floors.find((q) => q.level >= 0) ?? L.floors[0]) && ents.some((e) => edgeDist(r.polygon, e.at[0], e.at[1]) < 1.5);
  let hall = false, wide = false;
  const hosts = new Set<Business>();
  for (const o of f.openings) {
    if (o.kind === 'exit' && edgeDist(r.polygon, o.at[0], o.at[1]) < 1) street = true;
    if (o.between?.length !== 2 || !o.between.includes(r.id)) continue;
    const q = f.rooms.find((x) => x.id === o.between!.find((id) => id !== r.id));
    if (!q) continue;
    const k = normKind(q.kind, L.kind);
    if (isCirculation(k)) hall = true;
    if (o.kind !== 'open') continue;
    wide = true;
    const t = fam && family(k) === fam && q.tenant ? tenants.find((x) => x.id === q.tenant || fold(x.name) === fold(q.tenant)) : undefined;
    if (t) hosts.add(t);
  }
  if (area < 10) { if (!wide && !street) r.kind = 'storage'; return; }
  const host = street || hall ? undefined : hosts.has(own) ? own : hosts.size === 1 ? [...hosts][0] : undefined;
  if (host) {
    r.tenant = host.id;
    if (kind === 'dining') r.kind = 'dining_room';
  }
  else if (kind === 'dining' && area >= 30 && VAGUE.test(r.use ?? '') && !/restaurant|bistro/i.test(r.use ?? '')) r.use = 'Restaurant dining room';
  else if (kind === 'shop' && VAGUE.test(r.use ?? '')) r.use = GOODS[[...`${Math.round(r.polygon[0][0][0])}:${r.id}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % GOODS.length];
}

export function seatOnce(L: InteriorLayout, tenants: Business[], ents: Entrance[] = []) {
  const was = recorded.get(L);
  if (!was) return;
  recorded.delete(L);
  const now = new Map<InteriorRoom, { f: InteriorFloor; s: Seat }>();
  try {
    for (const f of L.floors) for (const r of f.rooms) {
      const w = was.get(r);
      if (w && (w.name !== r.name || w.tenant !== r.tenant)) now.set(r, { f, s: seatOf(r) });
    }
    if (!now.size) return;
    for (const r of now.keys()) put(r, was.get(r)!);
    const housed = new Map<string | undefined, ReturnType<typeof premises>>();
    for (const { s } of now.values()) {
      const t = tenants.find((q) => q.id === s.tenant);
      if (t && !housed.has(t.id)) housed.set(t.id, premises(L, t, tenants));
    }
    const freed = [...now].filter(([r, { s }]) => { if (housed.get(s.tenant)?.out.size) return true; put(r, s); return false; });
    for (const [r, { f, s }] of freed) {
      const t = tenants.find((q) => q.id === s.tenant)!;
      if (t.storefront === 'whole_building' || housed.get(t.id)!.suite) annex(L, f, r);
      else reuse(L, f, r, t, tenants, ents);
    }
  } catch (err) {
    console.warn('[interiors] twice', err);
    for (const [r, { s }] of now) put(r, s);
  }
}
