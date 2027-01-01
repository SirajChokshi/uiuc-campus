import type { Business } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { familyOf } from '../arch.ts';
import { CATALOG, knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts, Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated, eateryOf } from '../gen/dining.ts';
import { rd, rw } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import { isNarrow } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { hold, isHeld } from './kits-held.ts';
import { FOOD, HOME, SHARED, TRADES, WORK, type Era, type Kit } from './kits-sets.ts';
import type { Floor, Pass } from './pass.ts';

type ModelOf = NonNullable<FurnishOpts['modelOf']>;
type Got = NonNullable<ReturnType<ModelOf>>;

export const MOST = 40;

type Home = 'house' | 'greek' | 'flats' | 'dorm' | 'hotel' | 'none';
interface Place { home: Home; host: string; name: string; clinic: boolean; era: Era; work: Kit; live: Kit; shared: Kit; turn: number; campus: boolean }
interface Spot {
  r: PRoom; kind: Kind; raw: string; about: string; biz?: Business;
  trade: boolean;
  seen: boolean;
  off: boolean;
  own: boolean;
  kit: Kit;
  side: string;
  turn: number;
}

const GREEK = /fraternity|sorority/i;
const SELLS_FOOD = /^(restaurant|fast_food|cafe|dessert|campus_dining|bar)$/;
const PRIVATE = new Set(['bedroom', 'living', 'apartment', 'dining_room', 'bathroom', 'kitchen']);
const EATS = new Set(['cafe', 'restaurant', 'bar']);
const idOf = (key: string) => key.split('|')[0].replace(/^furn_(hd_var_)?/, '');

export function eraOf(f: Pick<Floor, 'b' | 'L'>): Era {
  const trim = f.L.looks?.trim, s = (f.b.style ?? '').toLowerCase(), y = f.b.yearBuilt ?? 0;
  if (trim === 'historic' || (!trim && familyOf(f.b) === 'historic')) return 'classic';
  return /contemporary|international/.test(s) || y >= 2000 ? 'modern' : 'plain';
}

function placeOf(f: Floor): Place {
  const host = String(f.L.kind || f.b.kind || '').toLowerCase(), name = (f.b.name ?? f.L.name ?? '').toLowerCase();
  const lives = f.use === 'house' || f.use === 'apartments' || f.use === 'dorm';
  const home: Home = /greek/.test(host) || (lives && GREEK.test(name)) ? 'greek'
    : f.use === 'hotel' || /hotel/.test(host) ? 'hotel'
    : f.use === 'dorm' || /dorm/.test(host) ? 'dorm'
    : f.use === 'house' ? 'house'
    : f.use === 'apartments' ? 'flats' : 'none';
  const clinic = f.use === 'medical' || /clinic|hospital|medic/.test(host), era = eraOf(f);
  const trade = clinic ? 'clinic' : f.use === 'worship' ? 'worship' : f.use === 'research' || host === 'lab' ? 'research'
    : f.use === 'industrial' || f.use === 'parking' || /auto_shop|warehouse|workshop|utility/.test(host) ? 'works'
    : f.use === 'gym' || f.use === 'arena' || f.use === 'stadium' ? 'sport' : f.use === 'academic' && era !== 'modern' ? 'campus' : '';
  const live = home === 'hotel' ? { ...HOME.modern, bed: 'home_bed_queen', small_bed: 'home_bed_queen' } : HOME[era];
  const shared = home === 'house' || home === 'none' || (home === 'flats' && era !== 'modern') ? live : { ...live, ...SHARED[home] };
  const work = { ...WORK[era], ...TRADES[trade] };
  if (home !== 'none') Object.assign(work, { art: shared.art, chair: shared.chair });
  return { home, host, name, clinic, era, work, live, shared, turn: Math.floor(makeRng(13, f.b.id)() * 3), campus: f.use === 'academic' || f.use === 'research' };
}

function spotOf(f: Floor, p: Place, r: PRoom): Spot {
  const s = r.src, biz = s.tenant ? f.tenant(s.tenant) : undefined, k = r.kind;
  const cat = (biz?.category ?? '').toLowerCase(), raw = vocab(s.furnishingSet || s.kind || '');
  const about = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase(), eatery = eateryOf(f.plan, r, f.opts);
  const trade = SELLS_FOOD.test(cat) || /restaurant|caf[eé]\b|tavern|bistro|bakery|deli\b|grill/.test(about) || !!eatery;
  const off = !!s.home || k === 'reserved' || Array.isArray(s.furniture) || !!branded(r) || curated(f.plan, r) || !!r.look?.set;
  const lives = p.home !== 'none' && !trade;
  let kit = p.work, side = 'work';
  if (EATS.has(k) || (trade && (k === 'dining' || k === 'counter' || k === 'lounge' || k === 'lobby'))) { kit = { ...p.work, ...FOOD[p.era] }; side = 'food'; }
  else if (k === 'clinic') kit = { ...p.work, ...TRADES.clinic };
  else if (lives && (PRIVATE.has(k) || s.unit) && !(k === 'kitchen' && p.home !== 'house' && !s.unit)) { kit = p.live; side = 'live'; }
  else if (k === 'dining' || (k === 'counter' && /servery|concession|order/.test(raw))) { kit = lives && p.home !== 'flats' && p.home !== 'dorm' ? p.shared : { ...p.work, ...FOOD.canteen }; side = 'dine'; }
  else if (lives && !/^(office|open_office|meeting|computer_lab|classroom|lab|bank|salon|shop|counter)$/.test(k)) { kit = { ...p.work, ...p.shared }; side = 'shared'; }
  return { r, kind: k, raw, about, biz, trade, seen: !!s.space && !s.space.derived, off, own: !!eatery || !!partOf(r) || k === 'bar' || k === 'shop', kit, side, turn: p.turn + r.i };
}

function publicWash(p: Place, q: Spot) {
  const { r } = q;
  if (r.kind !== 'restroom' || r.src.unit) return false;
  if (p.home === 'house' || p.home === 'greek' || p.home === 'dorm') return !!q.biz && !/apart|resid|hous|frat|soror/.test(q.biz.category ?? '');
  return true;
}

function noBath(p: Place, q: Spot) {
  if (!publicWash(p, q) || /shower|bath|locker|changing|fire|crew|bunk/.test(q.about)) return false;
  if (/fire (station|department)|firehouse/.test(`${p.name} ${q.biz?.name ?? ''}`.toLowerCase())) return false;
  return !(q.r.src.furnishings ?? []).some((w) => /shower|tub/.test(String(w?.item)));
}

const houseDining = (p: Place, q: Spot) => q.kind === 'dining' && (p.home === 'greek' || p.home === 'house') && !q.trade && !/mixed/.test(p.host);
const breakRoom = (q: Spot) => q.r.kind === 'kitchen' && (q.raw === 'break_room' || /break ?room|staff lounge/.test(q.about)) && !q.trade;
const roomy = (r: PRoom) => Math.min(rw(r.inner), rd(r.inner)) >= 6 && r.area >= 90;
const CANTEEN = /serving_counter|kitchen_counter|menu|cooler|vending|counter/;
const LONG = 'com_table_communal';

function instead(p: Place, q: Spot, kind: string, src: string, was: string, vary: number): string | undefined {
  const k = q.kind, home = p.home, kit = q.kit;
  const lives = home !== 'none' && !q.trade;
  const priv = PRIVATE.has(k) && k !== 'kitchen' && !q.trade;
  switch (kind) {
    case 'vending':
      return was === 'acad_vending_machine_drinks' ? 'acad_vending_machine_snacks' : undefined;
    case 'chair':
      if (k === 'ballroom' || k === 'worship' || k === 'theater') return 'hd_venues_banquet_chair';
      if (k === 'classroom' || k === 'lecture' || k === 'music') return p.work.pupil;
      if (k === 'dorm') return 'home_dorm_chair';
      return kit.chair;
    case 'office_chair':
      if (k === 'dorm') return undefined;
      if (priv) return kit.office_chair;
      return k === 'computer_lab' && p.work.lab_chair ? `${p.work.lab_chair} ${p.work.office_chair}` : p.work.office_chair;
    case 'table':
      if (k === 'laundry') return undefined;
      if (k === 'classroom' || k === 'lab' || k === 'studio') return p.work.study ?? p.work.table;
      if (houseDining(p, q) && roomy(q.r)) return LONG;
      if (k === 'dining' && was === 'com_table_communal' && roomy(q.r) && !houseDining(p, q)) return was;
      return kit.table;
    case 'desk':
      if (k === 'dorm') return undefined;
      return priv ? 'home_desk' : p.work.desk;
    case 'computer':
      return priv || k === 'dorm' ? undefined : p.work.computer;
    case 'sofa':
      return /loveseat/.test(was) ? undefined : kit.sofa;
    case 'armchair': case 'coffee_table': case 'rug': case 'cafe_table': case 'high_table':
      return kit[kind];
    case 'stool':
      return /lab|studio|workshop/.test(k) ? undefined : kit.stool;
    case 'student_desk': case 'instructor': case 'reading_table': case 'stacks':
      return p.work[kind];
    case 'bed':
      return home === 'hotel' && q.r.area >= 24 ? kit.bed : /queen/.test(was) ? kit.bed : kit.small_bed;
    case 'dresser':
      return k === 'dorm' ? undefined : kit.dresser;
    case 'board':
      return (home === 'hotel' || home === 'house') && !q.trade && k !== 'dorm' ? picture(q, 3) : undefined;
    case 'art':
      return src === 'portrait' || k === 'gallery' || k === 'worship' ? undefined : picture(q, vary);
    case 'stove':
      if (was !== 'com_range_commercial' || k !== 'kitchen' || q.trade) return undefined;
      return breakRoom(q) || q.raw === 'home_kitchen' ? 'home_stove' : undefined;
    case 'kitchen_counter':
      if (breakRoom(q) && /back_counter/.test(was)) return 'util_kitchenette';
      if (k === 'dining' && was.startsWith('home_') && !houseDining(p, q)) return 'hd_dining_back_counter';
      return /kitchen_run/.test(was) ? kit.kitchen_counter : undefined;
    case 'sink':
      return publicWash(p, q) && was.startsWith('home_') ? 'acad_sink_restroom' : undefined;
    case 'toilet':
      return publicWash(p, q) && was === 'home_toilet' ? 'acad_toilet_commercial' : undefined;
    case 'vanity':
      if (!publicWash(p, q) || !was.startsWith('home_')) return undefined;
      return was === 'home_vanity_double' && q.r.area < 30 ? 'home_sink_counter' : 'hd_utility_vanity';
    case 'trash':
      if (publicWash(p, q) || (home === 'hotel' && !priv)) return was.startsWith('home_') ? 'acad_trash_bin' : undefined;
      return was.startsWith('home_') ? 'home_trash_can' : undefined;
    case 'seat_row':
      if (k === 'stands') return 'com_stadium_seats';
      if (k === 'theater') return q.raw === 'theater' ? 'com_theater_seats' : 'com_auditorium_seats';
      return p.work.seat_row;
    case 'cabinet':
      return k === 'clinic' && (q.raw === 'exam_room' || q.raw === 'patient_room') ? 'hd_clinic_cart' : undefined;
    case 'whiteboard':
      if (k === 'lab') return 'hd_var_acad_whiteboard_a';
      return p.campus ? 'acad_whiteboard' : 'hd_var_acad_whiteboard_b';
    case 'wall_tv':
      if (k === 'meeting') return p.era === 'modern' ? 'hd_var_acad_wall_display_b' : 'acad_wall_display';
      if (k === 'classroom' || k === 'computer_lab' || k === 'open_office') return 'hd_var_acad_wall_display_a';
      return 'home_tv_wall';
    case 'counter':
      if (was !== 'com_checkout_counter') return undefined;
      if (k === 'library' || k === 'lobby') return 'acad_reception_desk';
      return /book/.test(`${q.about} ${q.biz?.subcategory ?? ''}`.toLowerCase()) || (k === 'shop' && /library/.test(p.host)) ? 'com_counter_retail' : undefined;
    case 'cooler':
      return k === 'dining' && was === 'local_cooler_wall' ? 'com_fridge_display' : undefined;
    case 'lockers':
      return k === 'mailroom' && lives && was === 'acad_lockers' ? 'util_parcel_pickup' : undefined;
    case 'bench':
      return k === 'locker' || k === 'gym' || k === 'fitness' || k === 'gallery' || k === 'corridor' ? 'acad_bench_corridor' : undefined;
    case 'display_case':
      return (k === 'cafe' || k === 'restaurant') && /vitrine/.test(was) ? 'com_pastry_case' : undefined;
    case 'washer':
      if (k !== 'laundry' || src === 'dryer') return undefined;
      return was === 'home_washer_dryer_stack' ? 'home_washer' : undefined;
  }
  return undefined;
}

function picture(q: Spot, vary: number) {
  const all = q.kit.art.split(' ');
  return all[(q.turn + vary) % all.length];
}

const ALWAYS = new Set(['vending', 'counter', 'cooler']);
const FIRM = new Set(['vending', 'counter', 'cooler', 'trash', 'sink', 'toilet', 'vanity', 'stove', 'kitchen_counter', 'seat_row', 'lockers', 'washer', 'display_case', 'cabinet', 'board']);

function unfit(p: Place, q: Spot, it: Item): boolean {
  const k = it.kind;
  if (k === 'bathtub' || k === 'shower') return noBath(p, q);
  if (q.seen) return false;
  if (houseDining(p, q)) return k === 'dresser' || k === 'serving_counter' || k === 'kitchen_counter' || k === 'menu' || k === 'cooler' || k === 'vending';
  if (k === 'vending') return (p.home === 'house' || p.home === 'greek') && !q.trade && (q.r.kind === 'lounge' || q.r.kind === 'living' || homeLaundry(q.r));
  if (k === 'stove') return breakRoom(q);
  if (k === 'display_table') return !!it.model?.startsWith('furn_com_display_table') && q.r.kind !== 'shop' && q.r.kind !== 'counter';
  return false;
}

const homeLaundry = (r: PRoom) => r.kind === 'laundry' && !!r.src.unit && r.src.id.includes('~s');

function fits(c: Got, was: Got, kind: string) {
  if (!!c.def.hang !== !!was.def.hang || (c.def.y === undefined) !== (was.def.y === undefined)) return false;
  if (kind === 'lockers' || kind === 'vanity' || kind === 'art' || kind === 'board' || kind === 'seat_row') return true;
  const [w, , d] = c.def.size, [W, , D] = was.def.size;
  return w <= W * 1.15 + 0.15 && d <= D * 1.15 + 0.15;
}

interface Chosen { place: Place; spot: (r: PRoom) => Spot; full: () => boolean }
const chosen = new WeakMap<Plan, Chosen>();

function choose(f: Floor) {
  const base = f.opts.modelOf;
  if (!base) return;
  const place = placeOf(f), spots = new Map<number, Spot>(), memo = new Map<string, Got>();
  const used = new Set<string>(), first = new Map<string, Got>();
  const spot = (r: PRoom) => { let q = spots.get(r.i); if (!q) spots.set(r.i, (q = spotOf(f, place, r))); return q; };
  chosen.set(f.plan, { place, spot, full: () => used.size >= MOST });
  const pick = (kind: string, v: string, r: PRoom, vary: number, was: Got): Got => {
    const q = spot(r);
    if (q.off || (q.own && !ALWAYS.has(kind))) return was;
    if (q.seen && (kind !== 'vending' || q.r.src.space?.furniture?.some((w) => w.asset && knownKind(w.kind) === kind))) return was;
    let got: Got | undefined;
    const ids = instead(place, q, kind, v, idOf(was.key), vary);
    if (ids) for (const id of ids.split(' ')) {
      const c = f.exact(`furn_${id}`, kind);
      if (c && (ids === LONG || fits(c, was, kind))) { got = c; break; }
    }
    const next = got ?? was;
    const slot = kind === 'art' ? kind : `${q.side}|${kind}`;
    if (!used.has(next.key) && used.size >= MOST && !FIRM.has(kind)) {
      const had = first.get(slot);
      if (had && fits(had, was, kind) && Math.abs(Math.log(had.def.size[0] / next.def.size[0])) < 0.4) got = had;
    }
    if (got) hold(f.plan, r.i, got.key);
    if (!first.has(slot)) first.set(slot, got ?? was);
    return got ?? was;
  };
  f.opts.modelOf = (kind, src, r, vary) => {
    const was = base(kind, src, r, vary);
    if (!was || was.local || !r || !Object.hasOwn(CATALOG, kind) || kind === 'parked_car') return was;
    const v = vocab(src);
    if (v.startsWith('furn_') || isNarrow(v) || knownKind(v) !== kind) { used.add(was.key); return was; }
    const ck = `${r.i}|${kind}|${v}|${kind === 'art' ? vary % 4 : 0}|${was.key}`;
    let got = memo.get(ck);
    if (!got) {
      memo.set(ck, (got = pick(kind, v, r, vary % 4, was)));
      used.add(got.key);
    }
    return got;
  };
}

export const pass: Pass = {
  choose,
  room(f, r, usual) {
    if (r.kind !== 'dining') return undefined;
    const c = chosen.get(f.plan), q = c?.spot(r);
    if (!c || !q || q.off || q.seen || !houseDining(c.place, q)) return undefined;
    const listed = r.src.furnishings;
    r.kind = 'dining_room';
    if (Array.isArray(listed)) r.src.furnishings = listed.filter((w) => !CANTEEN.test(knownKind(String(w?.item)) ?? String(w?.item)));
    try { return usual(); } finally { r.kind = 'dining'; if (listed) r.src.furnishings = listed; }
  },
  furnish(f, laid) {
    const c = chosen.get(f.plan);
    if (!c) return;
    if (!c.full()) {
      const dealt = new Map<number, number>();
      for (const it of laid.items) {
        if (it.kind !== 'art' || !isHeld(f.plan, it.room, it.model)) continue;
        const n = dealt.get(it.room) ?? 0, m = f.exact(`furn_${picture(c.spot(f.plan.rooms[it.room]), n)}`, 'art');
        dealt.set(it.room, n + 1);
        if (!m || m.key === it.model) continue;
        const [w, h, d] = m.def.size, k = Math.min(it.w / w, 1.8);
        it.y = Math.max(0.3, it.y + (it.h - h * k) / 2);
        Object.assign(it, { w: w * k, h: h * k, d, model: m.key });
        hold(f.plan, it.room, m.key);
      }
    }
    const washers = new Map<number, number>();
    laid.items = laid.items.filter((it) => {
      const r = f.plan.rooms[it.room];
      if (!r) return true;
      if (it.kind === 'washer' && homeLaundry(r)) { const n = (washers.get(r.i) ?? 0) + 1; washers.set(r.i, n); if (n > 2) return false; }
      const q = c.spot(r);
      if (q.off || !unfit(c.place, q, it) || claimedBy(f.plan, it.room) === 'service') return true;
      return !!it.model && !!f.opts.modelOf?.(it.kind, it.src ?? it.kind, r, 0)?.local;
    });
  },
};
