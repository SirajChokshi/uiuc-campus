import type { Business, Interior, XZ } from '../../../core/data.ts';
import { isOpen, parseHours, type Hours } from '../../signage/hours.ts';
import { dress } from '../casting.ts';
import { dist } from '../grid.ts';
import { holds } from '../roomname.ts';
import { busyness, type Hall, type Place } from '../rooms.ts';
import type { Member } from '../stream.ts';

const FOOD = /^(restaurant|fast_food|cafe|dessert|campus_dining)$/;
const EATS = /^(restaurant|cafe|dining)$/;
const WHOLE = /^(restaurant|fast_food|cafe|coffee_shop|bakery)$/;
const MEALS: Hours = [[7, 22.5]], COFFEE: Hours = [[6.5, 22]], HALL: Hours = [[7, 21]];

interface Kept { hours: Hours;   main: Place; bar: boolean }
const kept = new WeakMap<Place, Kept>();
const clocks = new WeakMap<Place, () => number>();
const KIDS = /pre-?school|pre-?kindergarten|kindergarten|nursery|elementary|day ?care|child ?care|child development lab|toddler|boys (&|and) girls/i;
const young = new WeakSet<Place>();

const wrap = (t: number) => ((t % 24) + 24) % 24;

export function keepHours(H: Hall, L: Interior, buildingId: string, all: Business[] | undefined, now?: () => number) {
  const here = (Array.isArray(all) ? all : []).filter((b) => b.buildingId === buildingId);
  const name = L.name ?? '', school = !/university lab|young adult/i.test(name) && (L.kind === 'school' || KIDS.test(name));
  for (const p of H.places) {
    const r = p.info.room, said = `${r.name ?? ''} ${r.tenant ?? ''}`;
    if (!p.use || /^(lobby|office|open_office|corridor)$/.test(p.info.kind)) continue;
    if ((school && (!r.tenant || KIDS.test(r.tenant) || r.tenant === name)) || KIDS.test(said)) young.add(p);
  }
  const food = here.filter((b) => FOOD.test(b.category) || b.category === 'bar');
  const kind = (L.kind ?? '').toLowerCase(), whole = WHOLE.test(kind);
  const own = new Map<Place, Business>();
  for (const p of H.places) {
    if (!p.use) continue;
    let best: Business | undefined, most = p.info.room.tenant ? 0 : 1;
    for (const b of food) { const s = holds(p.info.room, b.id, b.name); if (s > most) { most = s; best = b; } }
    if (best) own.set(p, best);
  }
  const groups = new Map<string, { hours: Hours; bar: boolean; rooms: Place[] }>();
  const give = (p: Place, key: string, hours: Hours, bar = false) => (groups.get(key) ?? groups.set(key, { hours, bar, rooms: [] }).get(key)!).rooms.push(p);
  const usual = (p: Place): Hours => (p.info.kind === 'cafe' || p.info.kind === 'counter' ? COFFEE : p.info.kind === 'dining' && !whole ? HALL : MEALS);
  const of = (b: Business, p: Place) => {
    const bar = b.category === 'bar';
    give(p, b.id, (bar ? undefined : parseHours(b.hours)) ?? (bar ? [[11, 26.5]] : usual(p)), bar);
  };
  const eats = (p: Place) => EATS.test(p.info.kind) || p.info.kind === 'kitchen_pro' || (p.info.kind === 'counter' && p.use?.trade === 'food');
  const listed = parseHours(L.hours);
  const sole = food.length === 1 && (whole || kind === 'bar' || kind === 'pub') ? food[0] : undefined;

  for (const [p, b] of own) if (!(b.category === 'bar' && p.info.kind === 'bar')) of(b, p);
  const rest = H.places.filter((p) => p.use && !own.has(p) && (eats(p) || (whole && !p.info.room.tenant)));
  for (const p of rest.sort((a, b) => +EATS.test(b.info.kind) - +EATS.test(a.info.kind))) {
    if (sole) { of(sole, p); continue; }
    const near = p.ways.map((q) => H.places[q.a === p.i ? q.b : q.a]).filter((o) => o && own.has(o));
    const next = near.find((o) => EATS.test(o.info.kind) || o.info.kind === 'bar') ?? near[0];
    if (next && (!EATS.test(p.info.kind) || whole || kind === 'bar')) { own.set(p, own.get(next)!); of(own.get(next)!, p); continue; }
    if (whole) {
      const b = food.filter((b) => FOOD.test(b.category)).sort((m, n) => dist(m.at, p.info.box.center) - dist(n.at, p.info.box.center))[0];
      if (b) { of(b, p); continue; }
    }
    if (kind === 'bar' || kind === 'pub') { give(p, 'bar', [[11, 26.5]], true); continue; }
    const hall = food.find((b) => b.layout === 'dining_hall');
    if (hall && p.info.kind !== 'cafe') { of(hall, p); continue; }
    const h = (whole || /dining/.test(kind)) && listed ? listed : usual(p);
    give(p, `usual${h[0][0]}`, h);
  }
  for (const g of groups.values()) {
    const rank = (p: Place) => (EATS.test(p.info.kind) ? 1e5 : 0) + p.info.area;
    const main = g.rooms.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    for (const p of g.rooms) { kept.set(p, { hours: g.hours, main, bar: g.bar }); if (now) clocks.set(p, now); }
  }
}

export function closed(p: Place | undefined, hour = p && clocks.get(p)?.()) {
  if (p && young.has(p)) return true;
  const k = p && kept.get(p);
  return !!k && hour !== undefined && !isOpen(k.hours, wrap(hour));
}

export function castHour(p: Place, hour: number) {
  const k = kept.get(p), u = p.use;
  if (!k || !u || k.bar || busyness(u.hours, hour) > 0.35) return hour;
  for (let d = 0.5; d <= 12; d += 0.5) for (const t of [wrap(hour - d), wrap(hour + d)]) if (busyness(u.hours, t) > 0.35) return t;
  return hour;
}

export function afterHours(H: Hall, p: Place, hour: number, rnd: () => number, avoid: XZ[]): Member[] {
  const k = kept.get(p);
  if (!k || young.has(p) || k.main !== p || !p.use || !(isOpen(k.hours, wrap(hour - 1)) || isOpen(k.hours, wrap(hour + 1)))) return [];
  const list = H.stations(p).filter((s) => !s.taken && !/art|poster|tv/.test(s.kind) && H.W.roomAt(s.at) === p.i && !avoid.some((a) => dist(a, s.at) < 1.6));
  const st = list[Math.floor(rnd() * list.length)];
  if (!st) return [];
  return [{ place: p, extra: false, tpl: { role: 'work', at: st.at, yaw: st.yaw, lift: 0, station: st, look: dress(H, { ...p.use, trade: 'food' }, rnd, true, false), anim: 'interact', acts: ['interact', 'interact', 'idle'], pace: 1 } }];
}
