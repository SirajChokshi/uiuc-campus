
import type { Building, Business, Entrance } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { remembered } from './perf-cache.ts';
import { nameMatch, perList } from './perf-names.ts';
import { polyArea } from '../geom.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind, type Use } from '../kinds.ts';
import { entryFloor, exitGap, groundFloor, isBackstage, type Door, type Exit, type PRoom, type Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { across, gap } from './closedoff-edit.ts';

export type Host = 'hotel' | 'campus' | 'office';
const CAMPUS = new Set<Use>(['academic', 'research', 'library', 'dining', 'union', 'dorm', 'gym', 'arena', 'museum', 'theater', 'arts', 'civic', 'medical', 'worship']);

export const CORE = new Set<Kind>(['stairs', 'elevator']);
export const BEDS = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm', 'dining_room']);
export const BACK = new Set<Kind>(['kitchen', 'kitchen_pro', 'storage', 'restroom', 'bathroom', 'mechanical']);
const FOOD = new Set<Kind>(['cafe', 'restaurant', 'dining', 'bar', 'counter']);
const TRADES = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon']);
const FRONTS = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon', 'counter', 'dining']);

export const said = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`;
export const fixed = (r: PRoom) => !!r.faces || !!r.src.home || r.kind === 'reserved' || r.src.kind === 'stage' || r.src.kind === 'pool';
const tag = (r: InteriorRoom) => r.tenant ?? r.space?.tenant;

const LET = /\b(tenant|leasable|leased|for lease|vacant|available|unfinished shell|unconfirmed)\b|(office|commercial|retail|restaurant|tenant) (suite|unit|space|bay|workspace)|\bsuite \d+|(occupant|tenant) unknown/i;
const COMMON = /\bshared\b|\bcommon\b|communal|cowork|co-work|building (amenit|conference)|for (all )?tenants|by tenants|hot.?desk|incubator/i;
const INSIDE = /\b(in|inside|within|part of) (the |a )?(\w+ )?(lobby|atrium|arcade|foyer|store|shop|market)\b|in-store|lobby (caf|coffee|shop|bar|kiosk)|\bkiosk\b|micro.?market|amenity|food (hall|court)|shared (with|by|kitchen)/i;
const AMENITY = /resident|donor|donat|staff|employee|break|fuel|nutrition|breakfast (area|room)|clubhouse|amenity|refreshment|simulat|mock|research|teaching|lab\b|kitchenette|coffee (station|nook)/i;
const TRADE_WORDS = /caf[eé]|coffee|espresso|restaurant|eatery|grill|bistro|diner|tavern|\bpub\b|pizzeria|bakery|deli\b|shop|store|boutique|market|concession|snack|salon|barber/i;
const BODY = /universit|college|department|dept\b|school of|office of|institute|program|campus|library|division|faculty|laborator|student|illinois\b|uiuc/i;

export const isCommon = (r: PRoom) => COMMON.test(said(r));
export const isLet = (r: PRoom) => !tag(r.src) && !r.src.unit && LET.test(said(r)) && !COMMON.test(said(r)) && !isCirculation(r.kind) && !CORE.has(r.kind) && !BACK.has(r.kind);

const spoken = remembered((t: string) => (/^[a-z0-9-]+$/.test(t) ? t.replace(/-\d+$/, '').replace(/-/g, ' ') : t));
const keyOf = remembered((t: string) => spoken(t).normalize('NFD').toLowerCase().replace(/&/g, ' and ').replace(/[\u0300-\u036f'’]/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]/g, ''));
const strength = (label: string | undefined, t: Business) => (!label ? 0 : label === t.id || label === t.name ? 3 : Math.max(nameMatch(spoken(label), t.name), nameMatch(label, t.brand), nameMatch(spoken(label), spoken(t.id))));
export const namedFor = perList(surest);
function surest(label: string | undefined, list: Business[], least: number): Business | undefined {
  if (!label && least > 0) return undefined;
  let best: Business | undefined, top = least - 1;
  for (const t of list) { const s = strength(label, t); if (s > top) { top = s; best = t; if (s >= 3) break; } }
  return best;
}
const alike = (a: string, b: string) => {
  const A = keyOf(a), B = keyOf(b);
  return A === B || (Math.min(A.length, B.length) >= 6 && (A.startsWith(B) || B.startsWith(A))) || nameMatch(spoken(a), spoken(b)) >= 2;
};

const hosts = new WeakMap<InteriorLayout, { host: Host | null; lets: boolean }>();
export function hostOf(L: InteriorLayout, b: Building, tenants: Business[]) {
  let h = hosts.get(L);
  if (!h) hosts.set(L, (h = readHost(L, b, tenants)));
  return h;
}
function readHost(L: InteriorLayout, b: Building, tenants: Business[]): { host: Host | null; lets: boolean } {
  const none = { host: null, lets: false };
  if (L.provenance?.status === 'verified' || L.provenance?.status === 'fixture') return none;
  const kind = String(b.kind ?? '').toLowerCase(), lk = String(L.kind ?? '').toLowerCase();
  if (/resid|apart|^house/.test(kind) || /resid|apart|mixed|^house$|greek|retail|restaurant|fast_food|^cafe$|^bar$|salon|convenience|grocery|kiosk|warehouse|workshop|auto|event_venue|bank/.test(lk)) return none;
  const use = useOf(b, tenants, polyArea(b.polygon));
  const host: Host | null = use === 'hotel' ? 'hotel' : use === 'office' ? 'office' : CAMPUS.has(use) ? 'campus' : null;
  if (!host) return none;
  if (tenants.some((t) => t.storefront === 'whole_building' && TRADES.has(tenantKind(t)!) && !/theat|cinema/.test(t.category ?? ''))) return none;
  for (const f of L.floors) for (const r of f.rooms) if (r.home || r.kind === 'reserved') return none;
  const firms = tenants.filter((t) => tenantKind(t) && t.storefront !== 'whole_building');
  const lets = (host === 'office' || use === 'medical' || use === 'civic' || lk === 'office' || lk === 'transit') && firms.length >= 2;
  return { host, lets };
}

export interface Way { e: Entrance; x: Exit; room: number }
export interface Unit {
  key: string; name: string; t?: Business;
  venue: boolean;
  rooms: number[];
  ways: Way[];
  street: boolean;
}
export interface Floor { host: Host; units: Unit[]; of: Int32Array; ways: Way[]; lets: boolean }
export type Pick = (P: Plan, e: Entrance) => Exit | undefined;

function exitFor(P: Plan, e: Entrance): Exit | undefined {
  const tied = seatedExit(P, e);
  if (tied) return tied;
  const far = P.exits.every((q) => exitGap(q, e) > 15);
  const rank = (q: Exit) => {
    const k = P.rooms[q.door.a].kind;
    return (far ? gap(e.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && isWayIn(e) ? 10 : 0) : exitGap(q, e)) + ((doorY(e) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

function front(r: PRoom) {
  if (!FRONTS.has(r.kind)) return false;
  const raw = r.src.kind;
  if (raw === 'circulation_desk' || raw === 'nurse_station' || raw === 'dance_floor' || raw === 'food_court') return false;
  return true;
}

export function mayHold(P: Plan, lets: boolean) {
  return P.rooms.some((r) => FRONTS.has(r.kind) || (lets && !!r.src.tenant));
}

export function readFloor(P: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[], generated: boolean, live: (e: Entrance) => boolean = () => true, pick: Pick = exitFor): Floor | null {
  const { host, lets } = hostOf(L, b, tenants);
  if (!host || !mayHold(P, lets)) return null;
  const rooms = P.rooms, units: Unit[] = [], of = new Int32Array(rooms.length).fill(-1);
  const linked = new Set(P.links.map((l) => l.room));
  const free = (r: PRoom) => of[r.i] < 0 && !r.src.unit && !r.src.home && !CORE.has(r.kind) && !BEDS.has(r.kind) && r.kind !== 'reserved' && r.kind !== 'garage';
  const near = (i: number) => rooms[i].doors.filter((d) => d.b >= 0 && d.kind !== 'window').map((d) => ({ d, o: across(d, i) }));
  const give = (i: number, u: number) => { of[i] = u; units[u].rooms.push(i); };
  const campus = host === 'campus';
  const firm = (t: Business) => !!tenantKind(t) && t.storefront !== 'whole_building' && !(campus && /government|education/.test(t.category ?? ''));
  const desks = tenants.filter((t) => firm(t) && !TRADES.has(tenantKind(t)!));

  const groups = new Map<string, { label: string; t?: Business; rooms: number[] }>();
  const known: { label: string; key: string }[] = [];
  for (const r of rooms) {
    const label = tag(r.src);
    if (!label || !free(r)) continue;
    const t = namedFor(label, tenants);
    let key = t ? t.id : known.find((q) => alike(q.label, label))?.key;
    if (!key) { key = `~${keyOf(label)}`; known.push({ label, key }); }
    const g = groups.get(key) ?? groups.set(key, { label: spoken(label), t, rooms: [] }).get(key)!;
    g.rooms.push(r.i);
  }
  const tagged = [...groups.values()].filter((g) => (g.t ? firm(g.t) : true));
  const several = lets || (host === 'office' && tagged.length >= 2) || (campus && tagged.length >= 2 && tagged.some((g) => g.t && desks.includes(g.t)));

  for (const [key, g] of groups) {
    const mine = g.rooms.map((i) => rooms[i]), k = g.t ? tenantKind(g.t) : null;
    const fronts = mine.filter(front);
    const name = g.t?.name ?? g.label;
    const hostly = g.t ? g.t.storefront === 'whole_building' || !k : [b.name, L.name].some((n) => n && alike(n, g.label));
    let venue = false;
    if (g.t) venue = !!k && TRADES.has(k) && !hostly && fronts.length > 0;
    else venue = !hostly && fronts.some((r) => (r.kind !== 'dining' && r.kind !== 'counter') || (TRADE_WORDS.test(`${name} ${said(r)}`) && !/^(dining|dining room|dining hall)$/i.test(r.src.name ?? '')));
    if (venue && mine.some((r) => /simulat|mock|research lab/i.test(said(r)))) venue = false;
    if (venue && mine.some((r) => r.src.kind === 'dining_hall')) venue = false;
    if (venue && !g.t && BODY.test(g.label) && !TRADE_WORDS.test(g.label)) venue = false;
    if (!venue) {
      if (hostly || !several || COMMON.test(name)) continue;
      if (g.t && !firm(g.t)) continue;
      if (!g.t && host === 'hotel') continue;
    }
    const street = !!g.t && (!g.t.storefront || g.t.storefront === 'street') && !Math.round(Number(g.t.level) || 0) && g.t.category !== 'campus_dining';
    const u = units.push({ key, name, t: g.t, venue, rooms: [], ways: [], street }) - 1;
    for (const r of mine) {
      if (isCirculation(r.kind) && r.src.kind !== 'waiting_room') {
        const out = near(r.i).map((q) => rooms[q.o]).filter((o) => !g.rooms.includes(o.i));
        if (linked.has(r.i) || mine.every((q) => isCirculation(q.kind)) || /resid|hotel|building lobby|main lobby/i.test(said(r)) || out.some((o) => CORE.has(o.kind) || (isCirculation(o.kind) && !tag(o.src)))) continue;
      }
      give(r.i, u);
    }
  }

  const total = rooms.reduce((s, r) => s + r.area, 0);
  const canteen = /dining/.test(String(L.kind)) || rooms.some((r) => r.src.kind === 'dining_hall' || r.src.kind === 'food_court');
  for (const r of rooms) {
    if (!free(r) || tag(r.src) || !front(r) || !r.src.name || AMENITY.test(said(r)) || isLet(r) || r.area > total * 0.4) continue;
    const raw = r.src.kind;
    const plain = r.kind === 'cafe' || r.kind === 'restaurant' || r.kind === 'shop' || r.kind === 'salon' || (r.kind === 'bar' && host === 'hotel');
    const stand = raw === 'concession' || raw === 'order_counter' || (raw === 'servery' && !canteen && /snack|lunch|caf|coffee|grill|eatery/i.test(r.src.name));
    if (!plain && !stand) continue;
    if (host === 'office' && !tenants.length && !rooms.some((q) => q.kind === 'office' || q.kind === 'open_office')) continue;
    give(r.i, units.push({ key: `#${r.src.id}`, name: r.src.name, venue: true, rooms: [], ways: [], street: false }) - 1);
  }
  if (!units.some((u) => u.rooms.length)) return null;

  const ways: Way[] = [];
  if (P.exits.length) {
    const all = [...ents];
    for (const x of P.exits) for (const e of [x.out, ...(x.also ?? [])]) if (e?.kind === 'storefront' && e.name && !all.some((q) => q === e || gap(q.at, e.at) < 0.05)) all.push(e);
    for (const e of all) {
      if (!e?.at || (generated ? groundFloor(L) : entryFloor(L, ents, e, b.entrances)) !== P.floor || !live(e)) continue;
      const x = pick(P, e) ?? exitFor(P, e);
      if (!x) continue;
      const at = x.land ? P.cellRoom[P.grid.idx(x.land[0], x.land[1])] ?? -1 : -1;
      ways.push({ e, x, room: at >= 0 ? at : x.door.a });
    }
  }
  const entered = new Set(ways.map((w) => w.room));
  const only = (list: number[]) => { const s = new Set(list.filter((q) => q >= 0)); return s.size === 1 ? [...s][0] : -1; };
  const loose = (r: PRoom) => free(r) && !tag(r.src) && !linked.has(r.i);
  const size = units.map((u) => u.rooms.reduce((s, i) => s + rooms[i].area, 0)), taken = units.map(() => 0);
  const food = (u: number) => units[u].rooms.some((i) => FOOD.has(rooms[i].kind));

  for (let pass = 0; pass < 3; pass++) for (const r of rooms) {
    if (!loose(r) || isCirculation(r.kind) || isLet(r) || COMMON.test(said(r)) || fixed(r)) continue;
    const nb = near(r.i), u = only(nb.map((q) => of[q.o]));
    if (r.src.name) {
      const hit = units.findIndex((q) => q.rooms.length && !q.key.startsWith('#') && (alike(q.name, r.src.name!) || (keyOf(q.name).length >= 6 && keyOf(r.src.name!).startsWith(keyOf(q.name)))));
      if (hit >= 0) { give(r.i, hit); continue; }
    }
    if (u < 0) continue;
    const U = units[u], out = nb.filter((q) => of[q.o] < 0), mine = nb.filter((q) => of[q.o] === u);
    const stem = r.src.id.split('~')[0];
    if (mine.some((q) => rooms[q.o].src.id.split('~')[0] === stem)) { give(r.i, u); continue; }
    if (U.venue) {
      if ((r.kind === 'kitchen' || r.kind === 'kitchen_pro') && r.src.kind !== 'break_room') {
        const serves = !out.some((q) => FOOD.has(rooms[q.o].kind) || rooms[q.o].kind === 'ballroom');
        const own = !out.length || /restaurant|caf[eé]/i.test(said(r)) || (U.street && host !== 'hotel' && r.area <= Math.max(80, size[u]));
        if (food(u) && serves && own) give(r.i, u);
        continue;
      }
      if (front(r) && (!r.src.name || /counter|station|seating|dining|checkout|register/i.test(r.src.name) || canteen)) {
        const kin = mine.some((q) => front(rooms[q.o]) && (FOOD.has(rooms[q.o].kind) === FOOD.has(r.kind) || r.kind === 'counter'));
        if (kin && !entered.has(r.i) && (r.src.kind !== 'dining_hall' || canteen)) { give(r.i, u); continue; }
      }
    }
    if (out.length || entered.has(r.i)) continue;
    if (r.kind === 'storage' || r.kind === 'restroom' || r.kind === 'bathroom') {
      if (r.src.kind !== 'loading_dock' && (r.kind !== 'storage' || taken[u] + r.area <= Math.max(60, size[u]))) { taken[u] += r.area; give(r.i, u); }
    } else if (U.venue) {
      if (r.kind === 'office' && r.area <= 30 && ((!r.src.name && !r.src.use) || /manager|back office|food|chef|kitchen/i.test(said(r)))) give(r.i, u);
      else if (r.kind === 'clinic' && mine.some((q) => rooms[q.o].kind === 'salon')) give(r.i, u);
    } else if (!r.src.name && r.area <= Math.max(40, size[u] * 0.6) && (r.kind === 'office' || r.kind === 'meeting' || r.kind === 'clinic' || r.kind === 'open_office' || r.src.kind === 'break_room')) {
      give(r.i, u);
    }
  }
  for (const r of rooms) if (loose(r) && BACK.has(r.kind) && !entered.has(r.i) && r.kind !== 'mechanical') {
    const nb = near(r.i), u = only(nb.map((q) => of[q.o]));
    if (u >= 0 && nb.every((q) => of[q.o] === u) && (r.kind === 'restroom' || r.area <= 60)) give(r.i, u);
  }
  for (const w of ways) {
    const u = of[w.x.door.a];
    if (u < 0 || of[w.room] !== u) continue;
    units[u].ways.push(w);
    if (w.e.kind === 'storefront' && units[u].t && namedFor(w.e.name, tenants) === units[u].t) units[u].street = true;
  }
  return { host, units, of, ways, lets: several };
}

export const isHall = (F: Floor, r: PRoom) => F.of[r.i] < 0 && isCirculation(r.kind) && !r.src.unit;
export const isCommons = (F: Floor, r: PRoom) => F.of[r.i] < 0 && !r.src.unit && !isLet(r)
  && ((r.kind === 'lounge' && r.src.kind !== 'other' && r.src.kind !== 'suite') || r.src.kind === 'study_lounge' || r.kind === 'ballroom' || r.kind === 'dining' || r.kind === 'game_room' || r.kind === 'gallery');

const belongsInside = (P: Plan, u: Unit) => u.rooms.some((i) => INSIDE.test(said(P.rooms[i])));

export type Fault = 'stray' | 'between' | 'front' | 'spare';
export interface Edge { d: Door; u: number; s: number; o: number; fault: Fault }

export function groups(P: Plan, ok: (i: number) => boolean, skip?: (d: Door) => boolean) {
  const up = Int32Array.from(P.rooms, (r) => r.i);
  const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (const d of P.doors) if (d.b >= 0 && d.kind !== 'window' && !skip?.(d) && ok(d.a) && ok(d.b)) up[find(d.a)] = find(d.b);
  return find;
}

export function standsApart(P: Plan, L: InteriorLayout, F: Floor, u: Unit, tenants: Business[], away: Away = elsewhere) {
  if (!u.street || belongsInside(P, u)) return false;
  if (P.links.some((l) => u.rooms.includes(l.room))) return false;
  const own = u.ways.filter((w) => isWayIn(w.e) && !isBackstage(P.rooms[w.room].kind) && gap(w.e.at, P.frame.toWorld(...w.x.door.at)) < 15);
  if (!own.length) return false;
  if (u.t && F.ways.some((w) => isWayIn(w.e) && !u.ways.includes(w) && namedFor(w.e.name, tenants) === u.t)) return false;
  return !away(L, P, u, tenants);
}
type Away = (L: InteriorLayout, P: Plan, u: Unit, tenants: Business[]) => boolean;
const held = (L: InteriorLayout, r: InteriorRoom) => r.kind !== 'void' && !isCirculation(normKind(r.kind, L.kind));
function elsewhere(L: InteriorLayout, P: Plan, u: Unit, tenants: Business[]) {
  if (u.key.startsWith('#')) return false;
  return L.floors.some((f) => f !== P.floor && f.rooms.some((r) => {
    const l = tag(r);
    return !!l && held(L, r) && (u.t ? namedFor(l, tenants) === u.t : alike(l, u.name));
  }));
}
function awayFrom(): Away {
  let labels: Set<string> | null = null, firms: Set<Business | undefined> | null = null;
  return (L, P, u, tenants) => {
    if (u.key.startsWith('#')) return false;
    if (!labels) {
      labels = new Set();
      for (const f of L.floors) if (f !== P.floor) for (const r of f.rooms) { const l = tag(r); if (l && !labels.has(l) && held(L, r)) labels.add(l); }
    }
    if (u.t) return (firms ??= new Set([...labels].map((l) => namedFor(l, tenants)))).has(u.t);
    for (const l of labels) if (alike(l, u.name)) return true;
    return false;
  };
}

export const mayFront = (P: Plan, L: InteriorLayout, F: Floor, u: Unit, tenants: Business[]) => u.venue && u.rooms.length > 0 && standsApart(P, L, F, u, tenants);

export function faults(P: Plan, L: InteriorLayout, F: Floor, tenants: Business[]): Edge[] {
  const out: Edge[] = [], { of, units } = F, R = P.rooms, far = awayFrom();
  const apart = units.map((u) => u.rooms.length > 0 && standsApart(P, L, F, u, tenants, far));
  const inner = groups(P, () => true, (d) => of[d.a] !== of[d.b]);
  const hosted = groups(P, (i) => of[i] < 0);
  const borders = units.map(() => [] as Edge[]);
  for (const d of P.doors) {
    if (d.b < 0 || d.kind === 'window' || of[d.a] === of[d.b]) continue;
    if (of[d.a] >= 0 && of[d.b] >= 0) {
      const A = units[of[d.a]], B = units[of[d.b]];
      if ([d.a, d.b].some((i) => INSIDE.test(said(R[i])) || fixed(R[i]))) continue;
      if (!A.venue && !B.venue && !A.t && !B.t && F.host === 'campus') continue;
      if (A.venue && B.venue && !apart[of[d.a]] && !apart[of[d.b]] && F.host !== 'office' && (A.key.startsWith('#') || B.key.startsWith('#') || [d.a, d.b].every((i) => FOOD.has(R[i].kind)))) continue;
      const [s, o] = A.venue || !B.venue ? [d.a, d.b] : [d.b, d.a];
      out.push({ d, u: of[s], s, o, fault: 'between' });
      continue;
    }
    const [s, o] = of[d.a] >= 0 ? [d.a, d.b] : [d.b, d.a];
    borders[of[s]].push({ d, u: of[s], s, o, fault: 'stray' });
  }
  units.forEach((u, k) => {
    const list = borders[k];
    if (!list.length || u.rooms.some((i) => fixed(R[i]))) return;
    const fronts: Edge[] = [];
    for (const e of list) {
      const S = R[e.s], O = R[e.o];
      if (fixed(O) || O.kind === 'garage') continue;
      if (isHall(F, O)) { fronts.push(e); continue; }
      if (CORE.has(O.kind)) {
        if (u.venue && !far(L, P, u, tenants)) out.push(e);
        continue;
      }
      if (u.venue) {
        if (isCommons(F, O)) { if (!isBackstage(S.kind)) fronts.push(e); else if (apart[k]) out.push(e); continue; }
        if (BACK.has(O.kind) && !apart[k]) continue;
        if (BACK.has(O.kind) && !R.some((r) => r.i !== O.i && of[r.i] < 0 && hosted(r.i) === hosted(O.i) && !BACK.has(r.kind))) continue;
        if (O.kind === 'theater' || O.kind === 'worship' || O.kind === 'stands' || (O.kind === 'library' && F.host === 'campus' && !isBackstage(S.kind))) continue;
        if (O.kind === 'counter' || (O.kind === 'gym' && S.src.kind === 'concession')) continue;
        out.push(e);
      } else if (isLet(O) || COMMON.test(said(O))) out.push(e);
    }
    if (!u.venue || !apart[k]) return;
    const worth = (e: Edge) => (isBackstage(R[e.s].kind) ? -20 : 0) + (isHall(F, R[e.o]) ? 10 : 0) + (/private/i.test(said(R[e.s])) ? -8 : 0) + (u.ways.some((w) => w.room === e.s) ? 3 : 0) + Math.min(R[e.s].area, 300) / 100;
    const kept: Edge[] = [];
    for (const e of fronts.sort((p, q) => worth(q) - worth(p))) {
      const spare = kept.some((q) => inner(q.s) === inner(e.s) && hosted(q.o) === hosted(e.o));
      if (!spare) kept.push(e);
      out.push({ ...e, fault: spare ? 'spare' : 'front' });
    }
  });
  return out;
}
