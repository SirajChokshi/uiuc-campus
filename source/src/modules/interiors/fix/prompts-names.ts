import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { Interaction, Interactions } from '../../../core/interactions.ts';
import type { InsideState, InteriorLayout } from '../api.ts';
import { isService } from '../far-doors.ts';
import type { Visit } from '../far-doors-floor.ts';
import { frontKind, frontsOf, nameMatch, sharesDoor } from '../gen/storefronts.ts';
import { polyArea } from '../geom.ts';
import { covers, type HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind, useOf, type Kind, type Use } from '../kinds.ts';
import { shopName } from '../shop-names.ts';
import { entryFloor, groundFloor, isBackstage, type Exit, type Plan, type PRoom } from '../plan.ts';

interface Ready { b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[] }
interface Hosted { spec: HeroSpec; broken: boolean }
export interface Host {
  tenants: Map<string, Business[]>;
  homes: Map<string, unknown>;
  doors(b: Building): Entrance[];
  site: { pick(id: string, o: object, door?: Entrance): Hosted | null; beside(id: string, d: Entrance): HeroSpec | undefined; closed(id: string, d: Entrance): boolean };
  exitFor(P: Plan, d: Entrance): Exit | undefined;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const key = (e: Entrance) => `${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
const hasAt = (t: Business) => Array.isArray(t?.at) && Number.isFinite(t.at[0] + t.at[1]);

const INSTITUTION = /^(academic|research|dorm|library|dining|stadium|arena|hospital|union|parking|religious)$/;
const SHARED_USE = new Set<Use>(['academic', 'research', 'dorm', 'library', 'dining', 'stadium', 'arena', 'union', 'parking', 'worship']);
const LIVING = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm']);
const FRONT = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'laundry', 'fitness', 'clinic', 'open_office', 'office', 'studio', 'game_room', 'workshop', 'lounge', 'gallery', 'gym', 'theater']);
const COMMON = /\b(resid\w*|apartments?|apts|flats|tenants?|lobby|offices|suites|stairs?|stairwell|upstairs|garage|parking|courtyard|skybridge|tunnel|passage)\b/i;
const ADDRESS = /^\d+[a-z]?(\s+1\/2)?\s+([nsew]\.?|north|south|east|west)\s/i;
const VAGUE = /\b(entrance|entry|doors?|units?|suite|storefront|retail|commercial|vacant|former|closed|street|avenue|st|ave)\b|[([,]|^\d+(\s+[nsew]\b|$)/i;
const TAIL = /\s+((main|front|side|rear|back|customer)\s+)?(entrance|entry|doors?)$/i;

function strength(label: string | undefined, t: Business) {
  if (!label || !t.name) return 0;
  if (label === t.id || label === t.name) return 3;
  return Math.max(nameMatch(label, t.name), nameMatch(label, t.id.replace(/-\d+$/, '').replace(/-/g, ' ')), Math.min(2, nameMatch(label, t.brand)));
}
function tenantNamed(label: string | undefined, tenants: Business[], at?: XZ, least = 2) {
  if (!label) return undefined;
  let best: Business | undefined, top = 0;
  for (const t of tenants) {
    const s = strength(label, t), v = s - (at && hasAt(t) ? Math.min(gap(at, t.at), 900) / 1000 : 0);
    if (s >= least && v > top) { top = v; best = t; }
  }
  return best;
}

const onStreet = (t: Business) => !!frontKind(t) && t.category !== 'campus_dining' && !Math.round(Number(t.level) || 0) && !/interior|upper|basement|kiosk|mobile/.test(t.storefront ?? '');
const isPublic = (e: Entrance) => (!e.kind || e.kind === 'storefront') && !isService(e) && !/\b(rear|back)\b/i.test(e.name ?? '');

type Choice = string | null;
interface Block {
  b: Building; tenants: Business[]; doors: Entrance[]; use: Use;
  common: string;
  told: Map<string, Choice>;
  claim: Map<string, string>;
  guess: Map<string, Choice>;
  seen: Map<string, Choice>;
  open: boolean;
  shared: boolean;
}

function isHost(b: Building, t: Business, e?: Entrance) {
  if (!b.name) return false;
  if (nameMatch(b.name, t.name) >= 1 || nameMatch(b.name, t.brand) >= 2 || (e?.name && nameMatch(b.name, e.name) >= 2)) return true;
  return !frontKind(t) && (t.storefront === 'whole_building' || e?.kind !== 'storefront');
}

function blockOf(b: Building, tenants: Business[], doors: Entrance[]): Block | null {
  const list = tenants.filter((t) => t?.name && hasAt(t));
  if (!list.length) return null;
  const area = polyArea(b.polygon), use = useOf(b, list, area);
  const B: Block = { b, tenants: list, doors, use, common: b.name || b.address || '', told: new Map(), claim: new Map(), guess: new Map(), seen: new Map(), open: false, shared: false };
  const ways = doors.filter(isPublic), shops = list.filter(onStreet);
  const served = new Set<string>();
  for (const e of doors) {
    if (!e.name) continue;
    const known = shopName(b, e, tenants, b.name || tenants[0]?.name || b.address);
    if (known) { B.told.set(key(e), known); served.add(known); continue; }
    const t = tenantNamed(e.name, list, e.at, e.kind === 'storefront' ? 1 : 2);
    if (t) {
      if (isHost(b, t, e) || (b.name && /kiosk|mobile/.test(t.storefront ?? ''))) B.told.set(key(e), null);
      else { B.claim.set(key(e), t.name); served.add(t.name); }
      continue;
    }
    if (b.name && nameMatch(b.name, e.name) >= 2) { B.told.set(key(e), null); continue; }
    const bare = e.name.replace(TAIL, '').trim();
    if (e.kind === 'storefront' && !VAGUE.test(bare) && !COMMON.test(bare) && /\s/.test(bare) && doors.length > 1 && (!b.name || shops.length > 1)) { B.claim.set(key(e), bare); served.add(bare); }
  }
  const flats = /resid|apart/.test(b.kind ?? '') || use === 'apartments' || list.some((t) => !frontKind(t));
  const several = new Set([...shops.map((t) => t.name), ...served]).size > 1;
  B.shared = !b.name && !!b.address && ways.length > 1 && (served.size > 0 ? flats || several : flats && several);
  for (const e of doors) {
    if (!e.name || B.told.has(key(e)) || B.claim.has(key(e))) continue;
    if (COMMON.test(e.name) || ADDRESS.test(e.name)) {
      if (b.name || (b.address && ways.length > 1 && (served.size > 0 || /resid|apart|apts|flats/i.test(e.name)))) { B.told.set(key(e), null); if (!b.name) B.shared = true; }
    }
  }
  const institution = INSTITUTION.test(b.kind ?? '') || SHARED_USE.has(use);
  B.open = b.name ? !institution && ways.length > 1 && shops.some((t) => !isHost(b, t) && t.storefront !== 'whole_building') : several || B.shared;
  if (!B.open && !B.claim.size && [...B.told.values()].every((c) => c === null)) return null;

  if (B.open) {
    const shared = sharesDoor(use, area, (b.levels || 1) > 1);
    const fronts = frontsOf(list, doors, shared);
    for (const e of doors) {
      const k = key(e);
      if (B.told.has(k) || B.claim.has(k)) continue;
      const f = fronts.find((q) => q.door === e)?.tenant;
      if (b.name) {
        if (f && e.kind === 'storefront' && !isHost(b, f) && f.storefront !== 'whole_building' && gap(f.at, e.at) < 8) B.guess.set(k, f.name);
        continue;
      }
      if (f) B.guess.set(k, f.name);
      else if (B.shared && isPublic(e) && e.kind !== 'storefront') B.guess.set(k, null);
      else if (several && shops.length && ways.length > 1) B.guess.set(k, shops.reduce((m, t) => (gap(t.at, e.at) < gap(m.at, e.at) ? t : m)).name);
    }
  }
  return B;
}


interface Read { B: Block; R: Ready; who: (Business | string | undefined)[]; doors: Map<Exit, Entrance[]> }
const reads = new WeakMap<Plan, Read>();
const nameOf = (w: Business | string | undefined) => (typeof w === 'string' ? w : w?.name);

function holders(B: Block, P: Plan) {
  const loose = [...B.claim.values()].filter((c) => !B.tenants.some((t) => t.name === c));
  const memo = new Map<string, Business | string | undefined>();
  const of = (s: string | undefined, at: XZ) => {
    if (!s) return undefined;
    if (!memo.has(s)) memo.set(s, tenantNamed(s, B.tenants, at) ?? loose.find((n) => nameMatch(n, s) >= 2));
    return memo.get(s);
  };
  return P.rooms.map((r) => {
    const s = r.src, at = s.polygon[0][0];
    if (s.home || LIVING.has(r.kind) || r.kind === 'stairs' || r.kind === 'elevator' || r.kind === 'reserved') return undefined;
    if (s.tenant) return of(s.tenant, at);
    return FRONT.has(r.kind) && !/former|vacant/i.test(s.name ?? '') ? of(s.name, at) : undefined;
  });
}

const roomAt = (P: Plan, p: XZ): PRoom | undefined => P.rooms[P.cellRoom[P.grid.idx(p[0], p[1])] ?? P.roomAt(p[0], p[1])];
const landing = (P: Plan, x: Exit) => roomAt(P, x.land ?? x.spot) ?? P.rooms[x.door.a];

function beyond(P: Plan, r: PRoom, who: Read['who']) {
  if (r.area > 40 || !(isCirculation(r.kind) || isBackstage(r.kind) || r.kind === 'lounge')) return undefined;
  const seen = new Set([r.i]), next = new Set<Business | string>();
  for (const i of seen) for (const d of P.rooms[i].doors) {
    if (d.b < 0) continue;
    const o = d.a === i ? d.b : d.a, q = P.rooms[o];
    if (who[o]) next.add(who[o]!);
    else if (q.kind === 'stairs' || q.kind === 'elevator' || LIVING.has(q.kind) || q.area > 40) return undefined;
    else if (!isBackstage(q.kind)) seen.add(o);
  }
  return next.size === 1 ? [...next][0] : undefined;
}

function judge({ B, R, who }: Read, P: Plan, r: PRoom, e: Entrance | undefined, off: number): Choice | undefined {
  if (!B.open) return undefined;
  const w = who[r.i] ?? (B.b.name ? undefined : beyond(P, r, who));
  if (B.b.name) {
    if (!w || typeof w === 'string' || !FRONT.has(r.kind) || off > 6 || (e && (!isPublic(e) || (e.main && e.kind !== 'storefront')))) return undefined;
    return onStreet(w) && w.storefront !== 'whole_building' && !isHost(B.b, w) ? w.name : undefined;
  }
  if (w) return nameOf(w);
  if (!B.shared || (e && !isPublic(e))) return undefined;
  const many = new Set(who.filter(Boolean).map(nameOf)).size > 1;
  return many || R.L.floors.some((f) => f.rooms.some((q) => LIVING.has(normKind(q.kind, R.L.kind)))) ? null : undefined;
}

const floorOf = (R: Ready, e: Entrance) => (R.generated ? groundFloor(R.L) : entryFloor(R.L, R.ents, e, R.b.entrances));

function read(H: Host, B: Block, R: Ready, P: Plan): Read {
  const had = reads.get(P);
  if (had) return had;
  const Q: Read = { B, R, who: holders(B, P), doors: new Map() };
  reads.set(P, Q);
  for (const e of R.ents) {
    if (floorOf(R, e) !== P.floor) continue;
    const x = H.exitFor(P, e);
    if (!x) continue;
    Q.doors.set(x, [...(Q.doors.get(x) ?? []), e]);
    const k = key(e), claim = B.claim.get(k);
    if (claim) {
      const r = landing(P, x);
      if (nameOf(Q.who[r.i] ?? beyond(P, r, Q.who)) === claim) B.seen.set(k, claim); else B.seen.delete(k);
      continue;
    }
    if (B.told.has(k) || !B.open) continue;
    const c = judge(Q, P, landing(P, x), e, gap(e.at, P.frame.toWorld(x.door.at[0], x.door.at[1])));
    if (c !== undefined) B.seen.set(k, c);
    else { B.seen.delete(k); if (B.b.name || B.guess.get(k) === null) B.guess.delete(k); }
  }
  return Q;
}

function choice(B: Block, e: Entrance): Choice | undefined {
  const k = key(e);
  return B.told.has(k) ? B.told.get(k) : B.seen.has(k) ? B.seen.get(k) : B.guess.get(k);
}


interface Coming { L: InteriorLayout; door?: Entrance; side: Visit | null; at?: XZ }
interface Here { title: string; exit?: Exit }
interface Floor { R: Ready; plan: Plan }

let host: Host | null = null, coming: Coming | null = null;
const blocks = new Map<string, Block | null>();
const visits = new WeakMap<Plan, Here>();
const waiting = new Map<string, Set<() => void>>();

export function hostPrompts(h: Host) { host = h; blocks.clear(); waiting.clear(); coming = null; }

function block(b: Building) {
  if (!host || !host.tenants.has(b.id) || host.homes.has(b.id)) return null;
  let B = blocks.get(b.id);
  if (B === undefined) {
    try { B = blockOf(b, host.tenants.get(b.id)!, host.doors(b)); } catch (err) { console.warn(`[interiors] could not name the doors of ${b.id}`, err); B = null; }
    blocks.set(b.id, B);
  }
  return B;
}

function generated({ site }: Host, b: Building, e: Entrance) {
  if (site.beside(b.id, e)) return true;
  if (site.closed(b.id, e)) return false;
  const h = site.pick(b.id, {}, e);
  return !h || !covers(h.spec, {});
}

const shown = (B: Block, c: Choice | undefined, was: string) => c || (c === null && !B.b.name && B.common) || was;

export function doorName({ b, e }: { b: Building; e: Entrance }, was: string) {
  const B = block(b);
  if (!B) return was;
  const c = choice(B, e);
  return c !== undefined && generated(host!, b, e) ? shown(B, c, was) : was;
}

export function addDoor(I: Pick<Interactions, 'add'>, t: { b: Building; e: Entrance }, was: string, item: Interaction, tidy: (name: string) => string = (n) => n) {
  const B = block(t.b);
  if (!B || !generated(host!, t.b, t.e)) return I.add(item);
  const name = () => { item.label = `Enter ${tidy(shown(B, choice(B, t.e), was))}`; };
  name();
  const off = I.add(item);
  if (B.told.has(key(t.e)) || !(B.open || B.claim.has(key(t.e)))) return off;
  const set = waiting.get(t.b.id) ?? waiting.set(t.b.id, new Set()).get(t.b.id)!;
  set.add(name);
  return () => { off(); set.delete(name); };
}

function ready(R: Ready, P: Plan) {
  const B = block(R.b);
  if (!B) return null;
  try {
    const fresh = !reads.has(P), Q = read(host!, B, R, P);
    if (fresh) waiting.get(R.b.id)?.forEach((f) => f());
    return Q;
  } catch (err) { console.warn(`[interiors] could not read the doors of ${R.b.id}`, err); return null; }
}

export function learnDoors(R: Ready, P: Plan) { ready(R, P); }

export function beginVisit(R: Ready, door: Entrance | undefined, side: Visit | null, at?: XZ) { coming = { L: R.L, door, side, at }; }

function settle(Q: Read, P: Plan, { door, side, at }: Coming): Here {
  const { B, R } = Q;
  let c: Choice | undefined, exit: Exit | undefined;
  if (side && side.floor === P.floor) {
    const e = side.route.door, k = key(e), r = roomAt(P, side.at);
    exit = side.exit ? P.exits.find((x) => gap(x.door.at, side.exit!) < 0.2) : undefined;
    c = B.told.has(k) || !r ? choice(B, e) : B.claim.has(k) ? (nameOf(Q.who[r.i]) === B.claim.get(k) ? B.claim.get(k) : undefined) : judge(Q, P, r, e, 0) ?? choice(B, e);
    if (c !== undefined && !B.told.has(k)) { B.seen.set(k, c); waiting.get(B.b.id)?.forEach((f) => f()); }
  } else if (door && floorOf(R, door) === P.floor) {
    exit = host!.exitFor(P, door);
    c = choice(B, door);
  } else if (at && !door) {
    const r = roomAt(P, P.frame.toLocal(at[0], at[1])), w = r && Q.who[r.i], n = nameOf(w);
    if (n && (typeof w === 'string' || !isHost(B.b, w!)) && [...B.told.values(), ...B.seen.values()].includes(n)) c = n;
  }
  const v = { title: shown(B, c, R.L.name || 'building'), exit };
  visits.set(P, v);
  return v;
}

function visit(Q: Read, P: Plan) {
  if (coming?.L === Q.R.L) { const c = coming; coming = null; return settle(Q, P, c); }
  return visits.get(P);
}

export function exitName({ R, plan: P }: Floor, x: Exit, was = R.L.name || 'building'): string {
  const Q = ready(R, P);
  if (!Q) return was;
  try {
    const v = visit(Q, P);
    if (v?.exit === x) return v.title;
    const { B } = Q, r = landing(P, x), mine = nameOf(Q.who[r.i]);
    if (mine && was !== (R.L.name || 'building')) return was;
    const all = (Q.doors.get(x) ?? []).filter((e) => generated(host!, R.b, e));
    const fits = all.filter((q) => !mine || !choice(B, q) || choice(B, q) === mine);
    const e = fits.find((q) => mine && choice(B, q) === mine) ?? fits.find((q) => same(q, x.out)) ?? fits[0];
    if (e) return shown(B, choice(B, e), was);
    const c = judge(Q, P, r, undefined, 0);
    return shown(B, c === null && !isCirculation(r.kind) ? undefined : c, was);
  } catch { return was; }
}

export function titleVisit(st: InsideState, { R, plan: P }: Floor) {
  const Q = ready(R, P);
  if (!Q) { coming = null; return; }
  try {
    const v = visit(Q, P);
    if (v && v.title !== (R.L.name || 'building')) st.interior = { ...R.L, name: v.title };
  } catch (err) { console.warn(`[interiors] could not title ${R.b.id}`, err); }
  coming = null;
}

export const visitName = ({ R, plan }: Floor, was = R.L.name) => visits.get(plan)?.title || was;

export const forgetVisit = (P: Plan) => { visits.delete(P); };
