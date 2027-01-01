import type { Business } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { countedIn, seatingOf } from '../gen/barkit-notes.ts';
import { seenIn } from '../gen/barkit-seen.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { wareOf } from '../gen/wares.ts';
import { rd, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { purposeOf, type Purpose, type RoomPurpose, type Trade as Line } from './sense-purpose.ts';
import { Shop } from './tpl-shops-floor.ts';
import { heldFor, holdRoom } from './tpl-shops-held.ts';
import { furnishTrade, type Part } from './tpl-shops-layout.ts';
import { grouped } from './adopt.ts';
import { enabled, groupOf, type ShopGroup } from './tpl-shops-switch.ts';
import { FITTINGS, forbidden, rowNamed, tradeOf, type Fit, type Fitting, type Row, type Trade } from './tpl-shops-table.ts';
import { lamplight, warmer } from './tpl-shops-warmth.ts';

const ROOMS: Record<Trade, RegExp> = { food: /^(cafe|restaurant|dining|counter)$/, drink: /^bar$/, shop: /^(shop|counter)$/, care: /^salon$/ };
const ANY = /^(shop|salon|cafe|restaurant|dining|counter|bar)$/;
const AWAY = /nurse|^(commercial )?kitchen|storage|stock ?room|\boffice\b|patio|terrace|rooftop|outdoor|open.air|\bdeck\b|courtyard|beer garden|dance floor|stage|vacant|former|food_court|dining_hall|cafeteria/i;
const UNKNOWN = /unconfirmed|unidentified|unknown|leasable|lease/i;

const OF_PURPOSE: Partial<Record<Purpose, string>> = {
  general_store: 'general store', clothing_store: 'clothing store', bookstore: 'bookstore', gift_shop: 'gift shop', jewelry_store: 'jeweler', florist: 'florist',
  furniture_store: 'furniture store', hardware_store: 'hardware and supply', electronics_store: 'electronics store', hobby_shop: 'game store', bike_shop: 'bike shop',
  music_store: 'music store', smoke_shop: 'smoke shop', pet_store: 'pet shop', grocery_store: 'grocery', convenience_store: 'convenience store',
  liquor_store: 'liquor store', pharmacy: 'pharmacy', bar: 'tavern', cocktail_bar: 'cocktail bar', taproom: 'taproom', sports_bar: 'sports bar',
  nightclub: 'nightclub', gaming_lounge: 'gaming lounge',
  restaurant: 'restaurant', private_dining: 'restaurant', quick_service: 'quick service', coffee_shop: 'coffee shop', bakery: 'bakery', dessert_shop: 'sweets', tea_shop: 'bubble tea',
  hair_salon: 'hair salon', barbershop: 'barbershop', nail_salon: 'nail salon', tattoo_studio: 'tattoo studio', spa_room: 'spa', tanning_room: 'spa',
};
const OF_LINE: Partial<Record<Line, string>> = {
  records: 'record store', pawn: 'pawn shop', eyewear: 'optician', optometry: 'optician', skate: 'skate shop', butcher: 'butcher', specialty_food: 'specialty food',
  showroom: 'interiors showroom', art: 'art supply', wine_bar: 'wine bar', music_venue: 'music bar',
  bubble_tea: 'bubble tea', smoothie: 'juice bar', ice_cream: 'ice cream', sweets: 'sweets', bakery: 'bakery', coffee: 'coffee shop', pizza: 'pizzeria', sushi: 'sushi',
  hot_pot: 'hot pot', noodles: 'east asian', chinese: 'east asian', asian: 'east asian', indian: 'south asian', latin: 'latin', mediterranean: 'mediterranean',
  italian: 'italian', steakhouse: 'steakhouse', barbecue: 'barbecue', burgers: 'burgers and chicken', chicken: 'burgers and chicken', sandwiches: 'deli', diner: 'diner',
  cafe: 'cafe', fast_food: 'quick service', tattoo: 'tattoo studio', nails: 'nail salon', tanning: 'spa', massage: 'spa', spa: 'spa', barber: 'barbershop', hair: 'hair salon',
};
const PUBLIC = /^(shop|grocery|restaurant|cafe|bar|salon|strip|mixed_use|hotel|apartments|office|community|event)$/;
const ASKED: [RegExp, Fit][] = [[/pool_table|billiard/, 'pool'], [/arcade/, 'arcades'], [/dart/, 'darts'], [/piano/, 'piano'], [/stage/, 'stage'], [/dj_booth/, 'dj'], [/foosball/, 'foosball'], [/jukebox/, 'jukebox'], [/\btv\b|wall_display/, 'screens'], [/sofa|lounge_chair/, 'club_seats']];

interface Claim { t?: Business; row: Row; part: Part; bar: boolean }
const surveys = new WeakMap<Plan, Map<number, Claim>>();

const words = (r: PRoom, t?: Business) => `${r.src.furnishingSet || r.src.kind || ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`.replace(t?.name ?? '\0', '');
const rowOf = (t: Business) => tradeOf(t.category ?? '', t.subcategory ?? '', t.name ?? '', t.layout ?? '');

function open(f: Floor, r: PRoom, t?: Business) {
  const s = r.src, sp = s.space;
  return ANY.test(r.kind) && r.reached && r.area >= 8 && r.area <= 1500 && Math.min(rw(r.inner), rd(r.inner)) >= 2 && !s.unit && !s.home && !Array.isArray(s.furniture)
    && !r.look?.set && !r.faces && !branded(r) && !zoneOf(r) && !curated(f.plan, r) && !sportOf(s, r.kind) && !AWAY.test(words(r, t))
    && !(sp && (sp.ceilingShape === 'open_air' || sp.look?.set));
}

function ownerOf(f: Floor, r: PRoom): Business | undefined {
  if (r.src.tenant) return f.tenant(r.src.tenant) ?? f.opts.tenant?.(r.src.tenant);
  if (f.tenants.length !== 1 || UNKNOWN.test(words(r))) return undefined;
  return f.tenants[0].storefront === 'interior' ? undefined : f.tenants[0];
}

function meant(p: RoomPurpose, trade: Trade): Row | null {
  const type = (p.trade && OF_LINE[p.trade]) ?? OF_PURPOSE[p.id] ?? OF_PURPOSE[p.template], row = type ? rowNamed(type) : null;
  return row?.trade === trade ? row : null;
}

function barOf(f: Floor, r: PRoom, p: RoomPurpose, t: Business | undefined, own: Row | null): Row | null {
  if (p.vague === 'closed' || /axe|bowl|escape/i.test(t?.subcategory ?? '') || /event room/i.test(r.src.name ?? '')) return null;
  let row = own?.trade === 'drink' && own.type !== 'tavern' ? own : meant(p, 'drink') ?? rowNamed('tavern');
  if (row.type === 'tavern' && (p.building === 'hotel' || (own?.trade === 'food' && own.type !== 'pub grub'))) row = rowNamed('restaurant bar');
  const asked = [...(Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')) : []), ...countedIn(r, f.opts).map(([w]) => w)].join(' ');
  const extra = ASKED.filter(([re, x]) => re.test(asked) && !(x === 'stage' && row.need.includes('dj')) && !row.need.includes(x) && !row.more?.includes(x)).map(([, x]) => x);
  const known = seatingOf(r, f.opts)?.seating;
  if (!extra.length && !known) return row;
  let seats = row.seats!;
  if (known) {
    const booths = known.includes('booths') || known.includes('banquette'), low = !known.includes('high_tops') && known.some((k) => /tables/.test(k));
    seats = { ...seats, booth: booths ? seats.booth ?? 'com_booth_restaurant' : undefined, long: known.includes('communal') ? seats.long ?? 'com_table_communal' : undefined };
    if (low && /table_high/.test(seats.two)) seats = { ...seats, chairs: 'com_chair_wood_slat', two: 'com_table_bistro_round', four: 'com_table_four_top' };
    else if (known[0] === 'high_tops' && !/table_high/.test(seats.two)) seats = { ...seats, chairs: 'com_stool_bar', two: 'com_table_high', four: undefined };
  }
  return { ...row, seats, more: [...extra, ...(row.more ?? [])] };
}

function shopOf(r: PRoom, p: RoomPurpose, t?: Business): Row | null {
  if (p.vague === 'closed') return null;
  const said = t ? `${t.subcategory ?? ''} ${words(r, t)}` : words(r);
  if (/adult/i.test(said)) return null;
  const byName = tradeOf('store', t ? t.subcategory ?? '' : r.src.name ?? '', ''), named = byName && byName.type !== 'general store' ? byName : tradeOf('store', said, '');
  const guess = meant(p, 'shop');
  if (named && named.type !== 'general store' && (p.from !== 'guess' || /uniform/i.test(said))) return named.type === 'grocery' && guess?.type === 'convenience store' ? guess : named;
  if (t && t.category !== 'store' && !/optom|repair|craft|pottery|jewel|tailor/.test(p.trade ?? '') && !(p.from === 'furnishings' && /alteration|tailor|seamstress/.test(t.subcategory ?? ''))) return null;
  return guess;
}

function otherOf(r: PRoom, p: RoomPurpose, t?: Business): Row | null {
  const trade: Trade = r.kind === 'salon' ? 'care' : 'food';
  if (p.vague === 'closed' || r.kind === 'counter') return null;
  if (t) {
    const own = rowOf(t);
    if (own?.trade === trade) return own;
    return own?.trade === 'drink' && trade === 'food' && /^(restaurant|private_dining)$/.test(p.id) ? rowNamed('pub grub') : null;
  }
  if (!PUBLIC.test(p.building)) return null;
  const row = trade === 'care' && rowNamed('salon and spa').is.test(words(r).toLowerCase()) ? rowNamed('salon and spa') : meant(p, trade);
  return row && (p.id === 'restaurant' || (p.building === 'restaurant' && r.kind === 'restaurant')) && row.serve === 'counter' ? rowNamed('restaurant') : row;
}

function survey(f: Floor): Map<number, Claim> {
  const had = surveys.get(f.plan);
  if (had) return had;
  const out = new Map<number, Claim>(), by = new Map<string, { r: PRoom; t?: Business; row: Row }[]>();
  surveys.set(f.plan, out);
  const add = (key: string, r: PRoom, row: Row, t?: Business) => { const l = by.get(key) ?? []; l.push({ r, t, row }); by.set(key, l); };
  for (const r of f.plan.rooms) {
    if (!ANY.test(r.kind) || !r.reached) continue;
    let t = ownerOf(f, r);
    if (r.kind === 'bar') {
      const p = purposeOf(f, r);
      t ??= p.tenant;
      const row = barOf(f, r, p, t, t ? rowOf(t) : null);
      if (row) add(`${t?.id ?? r.i}|drink`, r, row, t);
      continue;
    }
    if (t && !r.src.tenant && r.kind === 'shop' && /storefront/i.test(r.src.name ?? '') && rowOf(t)?.trade === 'care') t = undefined;
    let row = t && rowOf(t);
    if (r.kind === 'shop' && (!row || row.type === 'general store')) {
      const p = purposeOf(f, r), host = r.src.tenant ? t : UNKNOWN.test(words(r)) ? undefined : p.tenant;
      const theirs = !t && host ? rowOf(host) : null;
      const found = theirs?.trade === 'shop' ? theirs : shopOf(r, p, host);
      if (found) add(`${host?.id ?? r.i}|shop`, r, found, host);
      continue;
    }
    if (r.kind !== 'shop' && (!row || row.trade === 'drink')) {
      const p = purposeOf(f, r), host = r.src.tenant ? t : UNKNOWN.test(words(r)) ? undefined : p.tenant;
      const found = otherOf(r, p, host);
      if (found) add(`${host?.id ?? (/^(restaurant|cafe)$/.test(p.building) ? 'house' : r.i)}|${found.trade}`, r, found, host);
      continue;
    }
    if (!t || !row || row.trade === 'drink') continue;
    if (row.trade === 'food' && r.kind === 'shop') row = tradeOf('store', /coffee|roast/.test(t.subcategory ?? '') ? 'coffee roaster' : `${t.subcategory ?? ''} ${r.src.use ?? ''}`, '');
    if (!row) continue;
    const own = row.trade === 'shop' && r.src.name ? tradeOf('store', r.src.name.replace(t.name, ''), '') : null;
    const use = own && own.type !== 'general store' && t.category === 'store' && /card|comic|record|book|lighting|decor/.test(r.src.name!.toLowerCase()) ? own : row;
    add(`${t.id}|${row.trade}`, r, use, t);
  }
  for (const all of by.values()) {
    const bar = all.some((q) => q.t && f.plan.rooms.some((o) => o.kind === 'bar' && o.reached && ownerOf(f, o)?.id === q.t!.id));
    const mine = all.filter((q) => ROOMS[q.row.trade].test(q.r.kind) && open(f, q.r, q.t));
    if (!mine.length) continue;
    const rank = (r: PRoom) => (r.kind === 'counter' && mine.length > 1 && mine.some((q) => q.r.kind !== 'counter') ? 5000 : 0) + (r.doors.some((d) => d.kind === 'exit') ? 2000 : 0) + r.area;
    const lead = mine.slice().sort((a, b) => rank(b.r) - rank(a.r))[0];
    for (const q of mine) {
      const { r, row, t } = q;
      let part: Part = q === lead ? 'whole' : 'more';
      if (r.kind === 'counter') part = row.trade === 'shop' ? (r.area > 60 ? 'whole' : 'serve') : (mine.length > 1 && r.area < 60) || r.area < 40 || /concession/.test(words(r)) ? 'serve' : 'whole';
      if (row.trade === 'drink' && r.area < 35) part = 'serve';
      if (part === 'serve' && row.trade === 'food' && row.serve === 'host') {
        const c = t && tradeOf(t.category, t.subcategory ?? '', t.name, 'counter_service');
        if (!c || c.serve !== 'counter') continue;
        out.set(r.i, { t, row: c, part, bar });
        continue;
      }
      out.set(r.i, { t, row, part, bar });
    }
  }
  return out;
}

export function shopGroup(f: Floor, r: PRoom): ShopGroup | undefined {
  const c = ANY.test(r.kind) ? survey(f).get(r.i) : undefined;
  return c && groupOf(c.row);
}
grouped('tpl-shops', shopGroup);
const claimOf = (f: Floor, r: PRoom) => { const c = survey(f).get(r.i); return c && enabled(r.kind, c.row) ? c : undefined; };

const describe = (it: Item) => `${it.kind} ${it.model ?? ''} ${it.src ?? ''} ${(it as { fix?: string }).fix ?? ''}`;

function enough(r: PRoom, c: Claim, S: Shop, got: ReturnType<typeof furnishTrade>) {
  const { row, part } = c, first = row.need[0], at = (FITTINGS[first] as Fitting).at;
  const served = row.need.some((f) => (FITTINGS[f] as Fitting).at === 'line' && got.placed.get(f));
  if (part === 'serve') return served;
  if (row.trade === 'drink') return (part !== 'whole' || served) && got.seated >= (row.type === 'nightclub' ? 0 : Math.max(1, Math.min(3, Math.floor(r.area / 30))));
  if (row.trade === 'food') {
    if (part === 'whole' && (row.serve === 'counter' || at === 'line') && !served) return false;
    if (part === 'whole' && (at === 'run' || at === 'wall') && first !== 'pizza_oven' && !got.placed.get(first)) return false;
    return got.seated >= Math.max(1, Math.min(3, Math.floor(r.area / 30)));
  }
  if (part === 'whole' && !served && r.area >= 70) return false;
  const shown = [...got.placed].some(([f, n]) => n > 0 && /^(run|floor|wall)$/.test((FITTINGS[f] as Fitting).at));
  return shown && (!!got.placed.get(first) || r.area < 40 || S.covered > r.area * 0.08);
}

function furnish(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  if (!ANY.test(r.kind) || !f.opts.modelOf) return undefined;
  const c = claimOf(f, r);
  if (!c || f.opts.local?.(r).length || seenIn(f.plan, r)) return undefined;
  let row = c.row;
  if (c.bar && row.trade === 'food') row = { ...row, need: row.need.filter((x) => x !== 'bar' && x !== 'quiet_bar' && x !== 'back_bar') };
  if (c.row.trade === 'shop' && c.t?.subcategory && /fitness/.test(c.t.subcategory) && row.type === 'bike shop') row = { ...row, more: ['fitness', 'weights', ...(row.more ?? [])] };
  if (row.trade === 'food' && Array.isArray(r.src.furnishings) && r.src.furnishings.some((q) => q?.item === 'fireplace') && !row.more?.includes('fireplace')) row = { ...row, more: ['fireplace', ...(row.more ?? [])] };
  if (row.trade === 'food' && row.serve === 'host' && !c.bar && r.area > 100 && c.part === 'whole' && !row.need.some((x) => /bar/.test(x)) && Array.isArray(r.src.furnishings) && r.src.furnishings.some((q) => q?.item === 'bar_counter'))
    row = { ...row, need: [...row.need, 'quiet_bar', 'back_bar'] };
  let was: Laid | undefined;
  const sp = r.src.space;
  if (sp && !sp.derived) {
    was ??= usual();
    const floor = was.items.filter((i) => i.y < 0.3 && i.h > 0.3), cover = floor.reduce((n, i) => n + i.w * i.d, 0) / r.area;
    const wrong = was.items.some((i) => i.y < 0.3 && i.h > 0.3 && forbidden(row, describe(i)));
    if (!wrong && (cover > 0.09 || sp.density === 'sparse')) return was;
  }
  if (row.seats && (/private|party room/i.test(r.src.name ?? '') || sp?.layout === 'banquet' || purposeOf(f, r).id === 'private_dining')) row = { ...row, seats: { ...row.seats, booth: undefined, long: 'com_table_communal', per: 12 } };
  const S = new Shop(f, r);
  const got = furnishTrade(S, row, c.part);
  if (!enough(r, c, S, got)) return was ?? usual();
  const drawn = S.items.filter((i) => wareOf(i)).length;
  if (drawn && drawn * 2 > S.items.filter((i) => i.solid).length) {
    was ??= usual();
    if (was.items.filter((i) => wareOf(i)).length >= 3 && S.covered < 0.8 * was.items.reduce((n, i) => n + (i.solid && i.y < 0.3 ? i.w * i.d : 0), 0)) return was;
  }
  holdRoom(f.plan, r, row.type);
  return S.laid();
}

export const pass: Pass = {
  room: furnish,
  owns: (f, r) => !!heldFor(f.plan, r),
  finish(f, r, fin, finishFor) { const type = heldFor(f.plan, r); return type ? warmer(r, type, fin, finishFor) : undefined; },
  light(f, r, tone) { const type = heldFor(f.plan, r); return type ? lamplight(r, type, tone) : undefined; },
  furnish(f, laid) {
    const claims = survey(f);
    if (!claims.size) return;
    const gone = laid.items.filter((it) => {
      const c = claimOf(f, f.plan.rooms[it.room]);
      return !!c && (c.t || c.row.trade === 'drink') && !heldFor(f.plan, f.plan.rooms[it.room]) && !!it.model && it.kind !== 'mat' && forbidden(c.row, describe(it)) && !f.opts.modelOf?.(it.kind, it.src ?? it.kind, f.plan.rooms[it.room], 0)?.local;
    });
    if (!gone.length) return;
    const out = new Set(gone);
    for (const it of laid.items) if (it.y > 0.3 && it.y < 1.3 && !it.solid && gone.some((g) => g.room === it.room && g.y < 0.3 && Math.abs(g.x - it.x) < g.w / 2 + 0.1 && Math.abs(g.z - it.z) < g.w / 2 + 0.1)) out.add(it);
    laid.items = laid.items.filter((it) => !out.has(it));
    laid.npcs = laid.npcs.filter((n) => n.role !== 'sit' || !gone.some((g) => g.seat && Math.hypot(g.x - n.x, g.z - n.z) < 0.3));
  },
};
