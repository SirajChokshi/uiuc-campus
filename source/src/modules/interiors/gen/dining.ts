import type { Business } from '../../../core/data.ts';
import { knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts } from '../furnish.ts';
import { rd, rw } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { branded } from './brands.ts';
import { zoneOf } from './spacing.ts';

export type Service = 'sit' | 'quick' | 'cafe' | 'sweets';
export type Part = 'whole' | 'serve' | 'dine';
export interface Eatery {
  service: Service;
  part: Part;
  text: string;
  owner: string;
  door?: Door;
}

export const EATING = new Set<Kind>(['cafe', 'restaurant', 'dining', 'counter']);
const FOOD = /^(restaurant|fast_food|cafe|dessert|campus_dining)$/;
const CANTEEN = /dining_hall|food_court|cafeteria|canteen/;
const FOOD_COUNTER = /^(order_counter|concession|servery|counter)$/;
const OUTDOORS = /outdoor|open.air|rooftop|patio|terrace|\bdeck\b/i;
const PRIVATE = /private|party room|executive/i;
const RESTAURANT = /restaurant|bistro|trattoria|tavern|\bpub\b/i;
const BACK = /kitchen|storage|restroom|bathroom|stairs|elevator|mechanical|office/;

const rawOf = (r: PRoom) => vocab(r.src.furnishingSet || r.src.kind || '');
const beside = (plan: Plan, r: PRoom, d: Door): PRoom | undefined => plan.rooms[d.a === r.i ? d.b : d.a];
const listed = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(f?.item ?? '')) : []);
const short = (r: PRoom) => Math.min(rw(r.inner), rd(r.inner));

export function isService(w: string) {
  const k = knownKind(w), v = vocab(w);
  if (/salad_bar|buffet|self_(serve|checkout)|kitchen/.test(v)) return false;
  return k === 'counter' || k === 'serving_counter' || k === 'reception' || /^(host_stand|sushi_counter|sushi_bar|boba_counter|poke_counter)$/.test(v);
}

export const curated = (plan: Plan, r: PRoom) => !!((r.src as { curated?: unknown }).curated || (r.src.space as { curated?: unknown } | undefined)?.curated || (r as { curated?: unknown }).curated || (plan.floor as { curated?: unknown }).curated);

function eligible(plan: Plan, r: PRoom) {
  const s = r.src, raw = rawOf(r), space = s.space;
  if (!EATING.has(r.kind) || !r.reached || branded(r) || r.look?.set || r.faces || s.unit || s.home || Array.isArray(s.furniture) || zoneOf(r) || curated(plan, r)) return false;
  if (space && (!space.derived || space.layout || space.ceilingShape === 'open_air')) return false;
  return !CANTEEN.test(raw) && (r.kind !== 'counter' || FOOD_COUNTER.test(raw)) && r.area <= 700 && short(r) >= 1.4 && !sportOf(s, r.kind);
}

export function serviceOf(t: Business | undefined, kind: Kind): Service | null {
  const cat = (t?.category ?? '').toLowerCase(), lay = (t?.layout ?? '').toLowerCase(), sub = (t?.subcategory ?? '').toLowerCase();
  if (/dining_hall|food_hall/.test(lay) || /cafeteria|dining hall|food hall/.test(sub)) return null;
  if (!FOOD.test(cat)) return kind === 'cafe' ? 'cafe' : kind === 'restaurant' ? 'sit' : null;
  const trade = cat === 'campus_dining' ? `${sub} ${kind === 'cafe' ? 'cafe' : ''}` : cat;
  if (lay === 'sit_down' || lay === 'pub' || lay === 'bar') return 'sit';
  if (/dessert/.test(trade) || (/bake|baker|patiss|donut|doughnut|ice cream|froyo|frozen yogurt|gelato/.test(sub) && !/pizza|sandwich/.test(sub))) return 'sweets';
  if (lay === 'coffee_shop' || /caf/.test(trade) || /^(coffee|bubble tea|milk tea|boba)/.test(sub)) return 'cafe';
  if (/counter_service|fast_casual|drive/.test(lay) || /fast.?food/.test(trade) || cat === 'campus_dining') return 'quick';
  return 'sit';
}

interface Seat { t?: Business; key: string; service: Service }

const cache = new WeakMap<Plan, { tenant: unknown; all: Map<number, Eatery> }>();

export function eateryOf(plan: Plan, r: PRoom, o: FurnishOpts): Eatery | undefined {
  if (!EATING.has(r.kind)) return undefined;
  let c = cache.get(plan);
  if (!c || c.tenant !== o.tenant) cache.set(plan, (c = { tenant: o.tenant, all: survey(plan, o) }));
  return c.all.get(r.i);
}

function survey(plan: Plan, o: FurnishOpts): Map<number, Eatery> {
  const seats = new Map<number, Seat>(), out = new Map<number, Eatery>();
  const rooms = plan.rooms.filter((r) => eligible(plan, r));
  if (!rooms.length) return out;
  const near = (r: PRoom) => r.doors.map((d) => beside(plan, r, d)).filter((q): q is PRoom => !!q);
  const find = (name: string | undefined, loose: boolean) => {
    const t = name ? o.tenant?.(name) : undefined;
    return t && loose && (t.name !== name || (t.buildingId && o.building && t.buildingId !== o.building)) ? undefined : t;
  };
  const free: PRoom[] = [];
  for (const r of rooms) {
    const named = r.src.tenant ?? '', t = named ? find(named, false) : find(r.src.name, true);
    if (!named && !t) { free.push(r); continue; }
    const service = serviceOf(t, r.kind) ?? (!t && r.kind === 'dining' && (RESTAURANT.test(named) || /\bcaf[eé]\b/i.test(named)) ? 'sit' : null);
    if (service) seats.set(r.i, { t, key: t?.id ?? named, service });
  }

  const hosts = [...new Map([...seats.values()].map((s) => [s.key, s])).values()];
  const others = plan.rooms.some((r) => EATING.has(r.kind) && r.src.tenant && !seats.has(r.i) && rawOf(r) !== 'nurse_station');
  const only = hosts.length === 1 && !others && hosts[0].t?.storefront !== 'interior' ? hosts[0] : undefined;
  for (const r of free) {
    const raw = rawOf(r), around = near(r);
    if (around.some((q) => branded(q))) continue;
    const by = [...new Set(around.map((q) => seats.get(q.i)?.key).filter(Boolean))];
    const host = by.length === 1 ? hosts.find((h) => h.key === by[0]) : by.length ? undefined : only;
    if (r.kind === 'counter') {
      if (raw !== 'order_counter') continue;
      if (host) seats.set(r.i, host);
      else if (!others) seats.set(r.i, { key: `room:${r.i}`, service: 'quick' });
    } else if (r.kind === 'dining') {
      if (host && host === only && (by.length || !/restaurant space/i.test(r.src.name ?? ''))) seats.set(r.i, host);
      else if (!host && RESTAURANT.test(r.src.use ?? '') && !/dining hall|cafeteria|breakfast/i.test(r.src.use ?? '')) seats.set(r.i, { key: 'house', service: 'sit' });
    } else if (host) seats.set(r.i, host);
    else seats.set(r.i, { key: 'house', service: r.kind === 'cafe' ? 'cafe' : 'sit' });
  }

  const groups = new Map<string, PRoom[]>();
  for (const [i, s] of seats) { const g = groups.get(s.key); if (g) g.push(plan.rooms[i]); else groups.set(s.key, [plan.rooms[i]]); }
  for (const [key, list] of groups) {
    const { t, service } = seats.get(list[0].i)!, mine = new Set(list.map((r) => r.i));
    const name = (r: PRoom) => r.src.name ?? '';
    const asks = (r: PRoom) => listed(r).some((w) => isService(w) || knownKind(w) === 'bar_counter');
    const rank = (r: PRoom) => (short(r) >= 2.6 ? 1000 : 0) - (PRIVATE.test(name(r)) ? 400 : 0) - (OUTDOORS.test(name(r)) ? 400 : 0) + (r.src.tenant ? 200 : 0) + (asks(r) ? 100 : 0) + Math.min(r.area, 240);
    const byRank = list.slice().sort((p, q) => rank(q) - rank(p));
    const halls = byRank.filter((r) => r.kind !== 'counter'), counters = byRank.filter((r) => r.kind === 'counter');
    const desk = counters.find((r) => r.src.tenant) ?? (halls.some((r) => r.src.tenant) ? undefined : counters[0]) ?? halls[0];
    const own = !!desk.src.tenant;
    for (const r of list) {
      const doors = r.doors.filter((d) => d.kind !== 'window'), away = doors.filter((d) => !mine.has(beside(plan, r, d)?.i ?? -1));
      const widest = (l: Door[]) => l.slice().sort((p, q) => q.w - p.w)[0];
      const kin = widest(doors.filter((d) => mine.has(beside(plan, r, d)?.i ?? -1)));
      const street = away.find((d) => d.kind === 'exit') ?? widest(away.filter((d) => { const q = beside(plan, r, d); return !!q && (isCirculation(q.kind) || EATING.has(q.kind)); }));
      const way = street ?? widest(away.filter((d) => !BACK.test(beside(plan, r, d)?.kind ?? ''))) ?? doors[0];
      let part: Part, door: Door | undefined = way ?? kin;
      if (r.kind === 'counter') {
        const alone = r === desk && !halls.length && rawOf(r) !== 'concession' && ((r.area > 60 && rawOf(r) !== 'servery' && !listed(r).includes('food_stall')) || (!listed(r).length && !!r.src.tenant && rawOf(r) === 'order_counter' && r.area > 25 && t?.category !== 'campus_dining'));
        part = alone ? 'whole' : 'serve';
        if (kin && (kin.kind === 'open' || kin.w > 2 || !street)) door = kin;
      } else if (r === desk) part = OUTDOORS.test(name(r)) || (key === 'house' && plan.floor.level > 0 && !asks(r)) ? 'dine' : 'whole';
      else {
        const linked = doors.some((d) => beside(plan, r, d) === desk);
        const served = linked && (own || (desk.kind === 'counter' && !r.src.tenant));
        part = !served && !PRIVATE.test(name(r)) && !OUTDOORS.test(name(r)) && short(r) >= 3 && r.area >= 30 && (r.src.tenant || key === 'house' || asks(r)) ? 'whole' : 'dine';
        if (!street && kin) door = kin;
      }
      const text = `${t?.name ?? r.src.tenant ?? ''} ${t?.subcategory ?? ''} ${t?.layout ?? ''} ${t?.category ?? ''} ${name(r)} ${r.src.use ?? ''}`.toLowerCase();
      if (part === 'dine' && r.area < 9) continue;
      out.set(r.i, { service, part, text, owner: key, door });
    }
  }
  return out;
}
