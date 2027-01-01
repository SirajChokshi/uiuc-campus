
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { polyArea } from '../geom.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind, type Use } from '../kinds.ts';
import { entryFloor, exitGap, groundFloor, isBackstage, type Door, type Exit, type PRoom, type Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';

export type Host = 'homes' | 'offices';
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

export const TRADE = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'clinic', 'fitness', 'laundry', 'game_room', 'studio']);
const FOOD = new Set<Kind>(['cafe', 'restaurant', 'dining', 'bar', 'counter']);
const VENUES = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon', 'bank', 'clinic', 'fitness', 'laundry']);
export const HOMES = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm']);
export const CORE = new Set<Kind>(['stairs', 'elevator']);
export const BACK = new Set<Kind>(['kitchen', 'kitchen_pro', 'storage', 'restroom', 'bathroom', 'mechanical', 'locker']);
const OTHERS = /universit|college|campus|school|department|resid|tenant|shared|common|public|community|building|leas|vacant|suite|clinic|church|city|county|state\b/i;
export const backOf = (r: PRoom) => !r.src.tenant && !r.src.unit && r.src.kind !== 'leasing_office' && !OTHERS.test(said(r.src))
  && (BACK.has(r.kind) || ((r.kind === 'office' || r.kind === 'workshop') && !r.src.name && !r.src.use && r.area <= 40));
const SHARED_USE = new Set<Use>(['academic', 'research', 'library', 'dining', 'union', 'dorm', 'hotel', 'gym', 'arena', 'stadium', 'worship', 'museum', 'theater', 'parking', 'industrial', 'medical', 'arts', 'civic']);

const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;
const INSIDE = /\b(in|inside|within|off|through|via|part of) (the |a )?(\w+ )?(lobby|atrium|arcade|foyer)\b|lobby (caf|coffee|shop|bar|kiosk)|\bkiosk\b|micro.?market|amenity|for residents|residents'? (only|dining|lounge)|food (hall|court)|shared (with|by) (the )?(lobby|building|tenants|residents)/i;
const ARCADE = /\b(arcade|galleria|mall|shopping (passage|court|hall)|food (hall|court)|market hall)\b|passage (serving|to|for) (the )?(shops|stores|tenants)/i;
export const COMMON_DOOR = /resid|apartment|\bapts\b|lobby|to (the )?offices|office (entrance|door)|tenant entrance|leasing/i;

const ARCADES = new Set(['osm:way/275862587']);

const strength = (label: string | undefined, t: Business) => (!label ? 0 : label === t.id || label === t.name ? 3 : Math.max(nameMatch(label, t.name), nameMatch(label, t.brand), nameMatch(label, t.id.replace(/-/g, ' '))));
export function namedFor(label: string | undefined, list: Business[], least = 2): Business | undefined {
  let best: Business | undefined, top = least - 1;
  for (const t of list) { const s = strength(label, t); if (s > top) { top = s; best = t; } }
  return best;
}

export function streetTrade(t: Business) {
  const k = tenantKind(t);
  return !!k && (VENUES.has(k) || (k === 'office' && /service/.test(t.category ?? ''))) && (!t.storefront || t.storefront === 'street') && !Math.round(Number(t.level) || 0) && t.category !== 'campus_dining';
}

export function hostOf(L: InteriorLayout, b: Building, tenants: Business[]): Host | null {
  if (L.provenance?.status === 'verified' || L.provenance?.status === 'fixture' || ARCADES.has(b.id)) return null;
  const kind = String(b.kind ?? '').toLowerCase(), lk = String(L.kind ?? '').toLowerCase();
  if (!/resid|apart|mixed|office|commercial/.test(`${kind} ${lk}`)) return null;
  if (tenants.some((t) => /hotel|motel/.test(t.category ?? ''))) return null;
  const use = useOf(b, tenants, polyArea(b.polygon));
  const homes = new Set<string>();
  let offices = 0;
  const g = groundFloor(L);
  for (const f of L.floors) for (const r of f.rooms) {
    if (r.home || r.kind === 'reserved') return null;
    const k = normKind(r.kind, L.kind);
    if (HOMES.has(k) && !r.tenant) homes.add(`${f.level}:${r.unit ?? r.id}`);
    else if ((k === 'office' || k === 'open_office') && f !== g && !f.basement) offices++;
  }
  const flats = /apart|mixed/.test(lk) || (/resid|apart|commercial/.test(kind) && /commercial/.test(lk));
  if (flats && homes.size >= 2 && (use === 'apartments' || use === 'house' || use === 'commercial' || use === 'office' || (use === 'union' && /resid/.test(kind)))) return 'homes';
  if (SHARED_USE.has(use)) return null;
  if (/office|mixed/.test(lk) && offices >= 4) return 'offices';
  return null;
}

export function exitFor(P: Plan, e: Entrance): Exit | undefined {
  const tied = seatedExit(P, e);
  if (tied) return tied;
  const far = P.exits.every((q) => exitGap(q, e) > 15);
  const rank = (q: Exit) => {
    const k = P.rooms[q.door.a].kind;
    return (far ? gap(e.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && isWayIn(e) ? 10 : 0) : exitGap(q, e)) + ((doorY(e) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
  };
  return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

export interface Way { e: Entrance; x: Exit;   room: number }
export interface Suite { id: string; name: string; t?: Business; rooms: number[]; ways: Way[] }
export interface Floor { host: Host; suites: Suite[];   of: Int32Array; ways: Way[] }
export type Pick = (P: Plan, e: Entrance) => Exit | undefined;

const roomUnder = (P: Plan, [x, z]: XZ) => P.cellRoom[P.grid.idx(x, z)] ?? -1;

export function readFloor(P: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[], generated: boolean, live: (e: Entrance) => boolean = () => true, pick: Pick = exitFor): Floor | null {
  if (!P.exits.length || !tenants.some(streetTrade)) return null;
  const host = hostOf(L, b, tenants);
  if (!host) return null;
  if (P.rooms.some((r) => isCirculation(r.kind) && ARCADE.test(said(r.src)))) return null;

  const ways: Way[] = [];
  for (const e of ents) {
    if ((generated ? groundFloor(L) : entryFloor(L, ents, e, b.entrances)) !== P.floor || !live(e)) continue;
    const x = pick(P, e) ?? exitFor(P, e);
    if (!x) continue;
    const at = x.land ? roomUnder(P, x.land) : -1;
    ways.push({ e, x, room: at >= 0 ? at : x.door.a });
  }

  const suites: Suite[] = [], byId = new Map<string, number>(), of = new Int32Array(P.rooms.length).fill(-1);
  const trade = tenants.filter(streetTrade);
  const suite = (id: string, name: string, t?: Business) => {
    let s = byId.get(id);
    if (s === undefined) { s = suites.push({ id, name, t, rooms: [], ways: [] }) - 1; byId.set(id, s); }
    return s;
  };
  const give = (i: number, s: number) => { of[i] = s; suites[s].rooms.push(i); };
  const free = (r: PRoom) => of[r.i] < 0 && !r.src.unit && !r.src.home && !CORE.has(r.kind) && r.kind !== 'reserved' && !HOMES.has(r.kind) && !P.links.some((l) => l.room === r.i);

  const inner = (r: PRoom, t: Business) => r.src.id.includes('~s') && !r.doors.some((d) => d.b < 0)
    && P.rooms.some((o) => o !== r && o.src.id === r.src.id.split('~s')[0] && !isCirculation(o.kind) && namedFor(o.src.tenant, tenants) === t);
  for (const r of P.rooms) {
    if (!free(r)) continue;
    const label = r.src.tenant ?? r.src.space?.tenant;
    const known = label ? namedFor(label, tenants) : namedFor(r.src.name, tenants, 3);
    if (known) {
      if (!trade.includes(known)) continue;
      if ((isCirculation(r.kind) && r.src.kind !== 'waiting_room' && r.src.kind !== 'vestibule' && !inner(r, known)) || r.kind === 'garage') continue;
      give(r.i, suite(known.id, known.name, known));
    } else if (label && TRADE.has(r.kind) && !INSIDE.test(said(r.src))) {
      const door = ways.some((w) => w.room === r.i && w.e.name && !COMMON_DOOR.test(w.e.name) && nameMatch(w.e.name, label) >= 2);
      if (door || /^(shop|cafe|restaurant|bar|salon|bank)$/.test(r.kind) || r.src.kind === 'dining_room') give(r.i, suite(`~${label.toLowerCase()}`, label));
    }
  }
  suites.forEach((s, i) => {
    if (s.t && tenantKind(s.t) === 'office' && !s.rooms.some((j) => TRADE.has(P.rooms[j].kind))) { for (const j of s.rooms) of[j] = -1; s.rooms = []; }
  });
  if (!suites.some((s) => s.rooms.length)) return null;

  const near = (i: number) => P.rooms[i].doors.filter((d) => d.b >= 0).map((d) => ({ d, o: across(d, i) }));
  const loose = (r: PRoom) => free(r) && !r.src.tenant;
  const only = (list: number[]) => { const s = new Set(list.filter((q) => q >= 0)); return s.size === 1 ? [...s][0] : -1; };
  const food = (s: number) => suites[s].rooms.some((i) => FOOD.has(P.rooms[i].kind));
  const entered = new Set(ways.map((w) => w.room));

  const own = (s: number) => suites[s].rooms.reduce((a, i) => a + P.rooms[i].area, 0), size = suites.map((_, i) => own(i));
  const offices = new Set<number>();
  for (let pass = 0; pass < 3; pass++) for (const r of P.rooms) {
    if (!loose(r) || INSIDE.test(said(r.src)) || /vacant|former|leas|unconfirmed|unknown|available/i.test(said(r.src))) continue;
    const nb = near(r.i), s = only(nb.map((q) => of[q.o]));
    if (s < 0) continue;
    const outside = nb.filter((q) => of[q.o] < 0);
    const named = namedFor(r.src.name, trade);
    if (named && named.id === suites[s].id) { give(r.i, s); continue; }
    if (named) continue;
    const mine = nb.filter((q) => of[q.o] === s);
    if (r.kind === 'kitchen' || r.kind === 'kitchen_pro') {
      if (food(s) && !outside.some((q) => FOOD.has(P.rooms[q.o].kind) || HOMES.has(P.rooms[q.o].kind)) && r.src.kind !== 'break_room') give(r.i, s);
    } else if (FOOD.has(r.kind) || r.kind === 'shop') {
      const open = mine.some((q) => q.d.kind === 'open' && TRADE.has(P.rooms[q.o].kind) && FOOD.has(P.rooms[q.o].kind) === FOOD.has(r.kind));
      if (!r.src.name && !entered.has(r.i) && (open || (!outside.length && mine.some((q) => TRADE.has(P.rooms[q.o].kind))))) give(r.i, s);
    } else if (!outside.length && !entered.has(r.i) && backOf(r)) {
      const desk = !BACK.has(r.kind);
      if (desk && (offices.has(s) || pass > 0)) continue;
      if (r.kind !== 'restroom' && own(s) - size[s] + r.area > Math.max(60, size[s])) continue;
      if (desk) offices.add(s);
      give(r.i, s);
    }
  }

  for (const w of ways) {
    const s = of[w.x.door.a];
    if (s >= 0 && of[w.room] === s) suites[s].ways.push(w);
  }
  return { host, suites, of, ways };
}

export function standsAlone(P: Plan, s: Suite, of: Int32Array, tenants: Business[], ways: Way[] = []) {
  const rooms = s.rooms.map((i) => P.rooms[i]);
  if (!rooms.some((r) => TRADE.has(r.kind)) || rooms.some((r) => INSIDE.test(said(r.src)) || r.faces)) return false;
  if (s.t && P.rooms.some((r) => of[r.i] < 0 && r.src.tenant && !isCirculation(r.kind) && namedFor(r.src.tenant, tenants) === s.t)) return false;
  if (s.t && ways.some((w) => isWayIn(w.e) && of[w.room] < 0 && w.e.name && namedFor(w.e.name, tenants) === s.t)) return false;
  return s.ways.some((w) => isWayIn(w.e) && !isBackstage(P.rooms[w.room].kind) && gap(w.e.at, P.frame.toWorld(...w.x.door.at)) < 12)
    && !s.ways.some((w) => COMMON_DOOR.test(w.e.name ?? '') && !(s.t && namedFor(w.e.name, tenants) === s.t));
}

const PREMISES = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'bar', 'salon', 'bank']);
const LET = /storefront|shopfront|retail|commercial|leasable|vacant|tenant (space|bay|unit)|restaurant space/i;
const SHARED = /resid|amenity|community|communal|clubhouse|lobby|lounge|common/i;

export function otherPremises(r: PRoom, tenants: Business[]) {
  if (r.src.unit || isCirculation(r.kind) || CORE.has(r.kind) || HOMES.has(r.kind) || r.src.kind === 'leasing_office') return false;
  const text = said(r.src), label = r.src.tenant ?? r.src.space?.tenant;
  if (label) {
    const t = namedFor(label, tenants), k = t && tenantKind(t);
    if (k ? VENUES.has(k) : !t && TRADE.has(r.kind)) return true;
  }
  if (LET.test(text)) return true;
  if (SHARED.test(text) || INSIDE.test(text)) return false;
  return PREMISES.has(r.kind) || r.kind === 'dining';
}

export function partyWalls(P: Plan, F: Floor, tenants: Business[]) {
  const who = Int32Array.from(P.rooms, (r) => (F.of[r.i] >= 0 ? F.of[r.i] : otherPremises(r, tenants) ? F.suites.length : -1));
  return { who, between: (a: number, b: number) => who[a] >= 0 && who[b] >= 0 && who[a] !== who[b] };
}

export function hostWay(P: Plan, F: Floor, w: Way, tenants: Business[]) {
  if (!isWayIn(w.e) || F.of[w.room] >= 0) return false;
  if (COMMON_DOOR.test(w.e.name ?? '')) return true;
  const r = P.rooms[w.room], named = w.e.name ? namedFor(w.e.name, tenants) : undefined;
  return !((named && streetTrade(named)) || TRADE.has(r.kind) || (w.e.kind === 'storefront' && !isCirculation(r.kind)));
}
