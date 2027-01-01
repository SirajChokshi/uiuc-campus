import { grouped } from './adopt.ts';
import { makeRng } from '../../../core/load.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import type { Plan, PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import { eraOf } from './kits.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { typeOf } from './sense-type.ts';
import { bedroom } from './tpl-home-bed.ts';
import { patch } from './tpl-home-dress.ts';
import { Fit } from './tpl-home-fit.ts';
import { householdOf, lookOf, occupantOf } from './tpl-home-household.ts';
import { kitchen } from './tpl-home-kitchen.ts';
import { liveIn, type Scene } from './tpl-home-lived.ts';
import { lockerRoom, type Changing, type Locker } from './tpl-home-locker.ts';
import { unsign } from './tpl-home-signs.ts';
import { yieldShell } from '../sc-fill/held.ts';
import { drawShell, finishShell, lightShell, type Shell } from './tpl-home-shell.ts';
import { kit, type KitName } from './tpl-home-stock.ts';
import { diningRoom, study } from './tpl-home-study.ts';
import { CHANGING, denOf, DENS, HOMES, HOTELS, WASHROOMS, type Home, type Scheme } from './tpl-home-style.ts';
import { ENABLED, type RoomType } from './tpl-home-switch.ts';
import { tradeLook } from './tpl-home-trade.ts';
import { washroom, type Wash } from './tpl-home-wash.ts';

export type Template = 'wash' | 'kitchen' | 'bed' | 'locker' | 'study' | 'dining';
const claimed = new WeakMap<Plan, Map<number, Shell>>();
export const isClaimed = (plan: Plan, i: number) => !!claimed.get(plan)?.has(i);
export const schemeOf = (plan: Plan, i: number) => claimed.get(plan)?.get(i)?.scheme;

const low = (...s: (string | undefined)[]) => s.filter(Boolean).join(' ').toLowerCase().replace(/’/g, "'");
const hostOf = (f: Floor) => { const k = String(f.L.kind || '').toLowerCase(); return f.generated ? f.use : k || f.use; };
const roll = (seed: number, key: string) => Math.floor(makeRng(seed, key)() * 1000);
const next = (f: Floor, r: PRoom) => r.doors.map((d) => f.plan.rooms[d.a === r.i ? d.b : d.a]).filter((q): q is PRoom => !!q);
const LIVES = /^(house|residential|apartments)$/, HALLS = /^(dorm|greek_house)$/;
const SEXED = /\b(wo)?men'?s?\b|\b(fe)?male\b|gentlemen|gents|ladies|boys|girls/;
const NEUTRAL = /all.?gender|gender.?neutral|unisex|family|single|individual|private|inclusive/;

export function templateFor(f: Floor, r: PRoom): Template | null {
  const t = suiting(f, r);
  return t && ENABLED[typeFor(f, r, t)] ? t : null;
}

export function groupOf(f: Floor, r: PRoom): RoomType | undefined {
  const t = suiting(f, r);
  return t ? typeFor(f, r, t) : undefined;
}

export function typeFor(f: Floor, r: PRoom, t: Template): RoomType {
  switch (t) {
    case 'wash': return r.kind === 'bathroom' ? 'bathroom' : 'restroom';
    case 'bed': return isHotel(f, r) ? 'hotel' : 'bedroom';
    case 'locker': return showersOnly(f, r) ? 'shower' : 'locker';
    case 'kitchen': case 'study': case 'dining': return t;
    default: { const never: never = t; return never; }
  }
}

const showersOnly = (f: Floor, r: PRoom) => { const t = low(r.src.name, r.src.use); return purposeOf(f, r).id === 'shower_room' || (/shower/.test(t) && !/locker/.test(t)); };

function suiting(f: Floor, r: PRoom): Template | null {
  const k = r.kind, s = r.src;
  const known = k === 'restroom' || k === 'bathroom' || k === 'kitchen' || k === 'kitchen_pro' || k === 'bedroom' || k === 'locker';
  if (!known && (k === 'reserved' || k === 'apartment' || r.area > 90 || !/^(house|greek)$/.test(typeOf(f)))) return null;
  const guessed = !known && /^sense_/.test(String(s.furnishingSet ?? ''));
  if (s.home || Array.isArray(s.furniture) || (((s.furnishingSet && s.furnishingSet !== 'hotel_room') || r.look?.set || r.look?.classic) && !guessed) || r.area < 2.5 || r.area > (k === 'locker' ? 800 : 250)) return null;
  const carried = !!s.space?.shared && !!partOf(r) && !s.space.features?.length && !s.space.accents?.length && (s.space.furniture ?? []).every((q) => !q.asset || !!slotOf(q.asset));
  if (s.space && !s.space.derived && !carried) return null;
  const b = branded(r);
  if ((b && b.role !== 'keep') || curated(f.plan, r)) return null;
  const raw = low(s.kind), text = low(s.name, s.use), host = hostOf(f);
  if (!known) {
    const id = purposeOf(f, r).id, house = typeOf(f) === 'house' && !s.tenant;
    if (id === 'home_study' || (house && k === 'office' && /^study\b/.test(text))) return r.area >= 4 ? 'study' : null;
    if ((id === 'home_dining' && (k === 'living' || k === 'dining_room')) || (house && k === 'dining_room' && r.area <= 80)) return 'dining';
    return null;
  }
  if (k === 'locker') return /storage|parcel|package|evidence|bike/.test(text) ? null : 'locker';
  if (k === 'restroom' || k === 'bathroom') return (/shower/.test(low(s.name)) || /shower room/.test(text)) && !LIVES.test(host) && !HALLS.test(host) && host !== 'hotel' && !s.unit && r.area >= 6 ? 'locker' : 'wash';
  if (k === 'bedroom') return /bunk|patient|sleep lab|observ/.test(text) || /hospital|clinic/.test(host) || r.area > 90 ? null : 'bed';
  if (raw === 'break_room' || /break ?room|staff|commercial|catering|teaching|test kitchen|research|kosher|coffee/.test(text)) return null;
  if (s.unit) return 'kitchen';
  if (s.tenant) return null;
  if (raw === 'home_kitchen') return r.area <= 60 ? 'kitchen' : null;
  if (LIVES.test(host)) return r.area <= 60 ? 'kitchen' : null;
  if (HALLS.test(host) && raw === 'kitchen') return r.area <= 45 && !next(f, r).some((q) => q.kind === 'dining') ? 'kitchen' : null;
  return null;
}

function slotOf(id: string): KitName | null {
  const m = id.replace(/^furn_(hd_var_)?/, '').replace(/_[ab]$/, '');
  return ({ home_bed_queen: 'queen', home_bed_full: 'full', home_rug: 'rug', home_desk: 'desk', home_desk_chair: 'deskChair', acad_chair_task: 'deskChair', home_dorm_chair: 'deskChair', home_dresser: 'dresser', home_nightstand: 'nightstand', home_floor_lamp: 'floorLamp', home_table_lamp: 'lamp', home_armchair: 'armchair', hd_apt_wardrobe: 'wardrobe', home_bookshelf: 'bookcase', home_plant: 'plant', home_vanity: 'homeSink', home_toilet: 'toilet', home_shower: 'shower', home_bathtub: 'tub' } as Record<string, KitName>)[m] ?? null;
}
const recorded = (r: PRoom) => !!r.src.space?.shared;
const isHotel = (f: Floor, r: PRoom) => r.src.kind === 'hotel_room' || r.src.furnishingSet === 'hotel_room' || hostOf(f) === 'hotel';

grouped('tpl-home', groupOf);

function homeOf(f: Floor, r: PRoom): Home {
  const base = roll(17, f.b.id);
  if (isHotel(f, r)) return HOTELS[base % HOTELS.length];
  const era = eraOf(f), pool = era === 'classic' ? [2, 0, 4] : era === 'modern' ? [1, 3, 4] : [0, 1, 3, 4];
  const pick = r.src.unit ? roll(19, `${f.b.id}:${r.src.unit}`) % 2 : 0;
  return HOMES[pool[(base + pick) % pool.length]];
}

const sexOf = (q: string) => (SEXED.test(q) ? (/\bmen'?s?\b|\bmale\b|gentlemen|gents|boys/.test(q) && !/women|female|ladies|girls/.test(q) ? 'm' : 'w') : '');

function lockerOf(f: Floor, r: PRoom, p: RoomPurpose, turn: number): Locker {
  const t = low(r.src.name, r.src.use), who = low(f.b.name, f.L.name, p.tenant?.name), b = p.building;
  const sporty = b === 'gym' || b === 'arena' || b === 'stadium' || /gym|fitness|athletic|sport|pool|natatorium/.test(`${t} ${p.trade ?? ''}`);
  const sort: Changing = /team|athlet|football|basketball|baseball|softball|tennis|golf|soccer|hockey|coach|stadium|arena| field\b/.test(`${t} ${who}`) && (sporty || b === 'event') ? 'team'
    : /crew|turnout|fire|police/.test(t) || b === 'police' || b === 'fire_station' ? 'crew'
    : /food service|staff|employee|carrier/.test(t) && !/hospital|clinic|veterin/.test(b) ? 'staff'
    : sporty || (SEXED.test(t) && !/hospital|clinic|veterin|workshop/.test(b)) || b === 'community' || b === 'apartments' || b === 'hotel' ? 'gym'
    : /hospital|clinic|veterin|research|barn/.test(b) ? 'clinic' : 'staff';
  const beside = next(f, r).some((q) => q.kind === 'locker' && /shower/.test(low(q.src.name, q.src.use)));
  const wet = !beside && !/all.?gender/.test(t) && (sort === 'team' || sort === 'gym' || (sort === 'crew' && r.area >= 40) || (sort === 'clinic' && r.area >= 60 && b !== 'research'));
  const art = sort === 'team' ? ['local_legends_athlete_frame'] : sort === 'crew' ? ['hd_art_academic_colonnade', 'hd_art_home_canyon'] : ['hd_art_home_canyon', 'hd_art_home_lake_dusk', 'hd_art_academic_ink_mountains'];
  return { sort, wet, men: sexOf(t) === 'm', showersOnly: showersOnly(f, r), toilets: r.kind === 'restroom' || r.kind === 'bathroom' || /toilet|restroom|bath/.test(t), breaks: /break/.test(t), art, turn };
}

function washOf(f: Floor, r: PRoom, home: Home, turn: number): Wash {
  const host = hostOf(f), t = low(r.src.name, r.src.use), listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  const nb = next(f, r), guest = nb.length > 0 && nb.every((q) => /^(bedroom|dorm|apartment|living)$/.test(q.kind));
  const lives = (LIVES.test(host) || HALLS.test(host)) && !r.src.tenant, own = !!r.src.unit || (/^(house|residential)$/.test(host) && !r.src.tenant);
  const says = /shower/.test(`${t} ${listed}`), publicName = /restroom|washroom|toilet|lobby|public|staff|guest/.test(t);
  const showers = !/powder/.test(t) && (says || r.kind === 'bathroom' || (own && !publicName) || (guest && r.area < 16 && (lives || host === 'hotel')) || (lives && !publicName && (/bath/.test(t) || f.plan.floor.level !== 0)) || (/gym|recreation/.test(host) && /changing/.test(t)));
  const homely = own || (guest && r.area < 20) || r.kind === 'bathroom';
  const single = homely || (/single|individual|family|private|powder/.test(t) && r.area < 16) || (/accessible/.test(t) && !sexOf(t) && r.area < 13);
  let sex = sexOf(t);
  const who = low(f.b.name, f.L.name);
  if (!sex && !homely && !showers && !NEUTRAL.test(t) && !/sorority|women/.test(who) && (!lives || /fraternity/.test(who))) {
    const peers = f.plan.rooms.filter((q) => q.kind === 'restroom' && q.reached && !q.src.unit && q.area >= 13 && q.src.tenant === r.src.tenant && !SEXED.test(low(q.src.name, q.src.use)) && !NEUTRAL.test(low(q.src.name, q.src.use)));
    const i = peers.indexOf(r);
    if (i >= 0 && i % 2 === 0 && peers[i + 1]) sex = 'm';
  }
  const biz = r.src.tenant ? f.tenant(r.src.tenant) : undefined, trade = low(biz?.category) || host;
  const art = homely ? home.art : /hotel|restaurant|bar|cafe|office|worship|bank/.test(trade) ? ['hd_art_home_lake_dusk', 'hd_art_academic_ink_mountains', 'hd_art_home_monstera'] : [];
  return { showers, homely, single, men: sex === 'm', crowd: /stadium|arena|event|performing|auditorium/.test(host), sinksOnly: listed === 'sink' && /sink|wash/.test(t), art, turn, tubs: /^(house|residential)$/.test(host) && !r.src.tenant };
}

function washScheme(f: Floor, r: PRoom, w: Wash, home: Home): Scheme {
  if (w.homely) return home.bath;
  const biz = r.src.tenant ? f.tenant(r.src.tenant) : undefined, h = biz?.category ? low(biz.category) : hostOf(f);
  const sort = w.showers || HALLS.test(h) ? 'shared' : /hotel|event|performing|ballroom/.test(h) ? 'grand' : /restaurant|bar|cafe|nightclub|brew/.test(h) ? 'venue'
    : /clinic|hospital|medic|dental/.test(h) ? 'clinic' : /warehouse|workshop|industrial|gym|recreation|stadium|arena|parking|auto/.test(h) ? 'works'
    : /office|bank|retail|commercial|mixed|apartments|studio/.test(h) ? 'office' : 'campus';
  const list = WASHROOMS[sort];
  return list[roll(23, f.b.id) % list.length];
}

function furnish(f: Floor, r: PRoom): Laid | undefined {
  const what = templateFor(f, r);
  if (!what) return undefined;
  const F = new Fit(f, r);
  if (!F.sides.length || !F.open) return undefined;
  const home = homeOf(f, r), turn = roll(29, `${f.b.id}:${r.src.id}`), host = hostOf(f);
  const use = (models: Partial<Record<KitName, string>>) => { for (const [n, id] of Object.entries(models)) { const k = kit(f, r, n as KitName, id); if (k) F.prefer.set(n as KitName, k); } };
  use(home.models);
  const who = what === 'bed' && !isHotel(f, r) ? occupantOf(f, r, householdOf(f, r)) : undefined;
  const look = who && lookOf(who, home.bed, home.art, turn);
  if (look) use(look.models);
  let small = false;
  if (recorded(r)) for (const q of r.src.space!.furniture ?? []) {
    const n = q.asset && slotOf(q.asset), k = n && kit(f, r, n, q.asset!.slice(5));
    if (n && k) F.prefer.set(n, k);
    if (n === 'full') small = true;
  }
  let shell: Shell | null = null, scene: Scene | null = null;
  switch (what) {
    case 'wash': {
      const w = washOf(f, r, home, turn), own = w.homely || w.showers ? undefined : tradeLook(purposeOf(f, r), next(f, r).map((q) => purposeOf(f, q)), f.b.name ?? f.L.name ?? '');
      const scheme = own?.scheme ?? washScheme(f, r, w, home);
      const dressed = !!own?.dressed && r.area < 14;
      if (own?.dressed) use({ vanity: 'home_sink_counter', basin: 'home_vanity' });
      const got = washroom(F, { ...w, ...(own && { art: own.art, dressed, single: w.single || (dressed && r.area < 11), notice: own.notice, trade: true }), dado: scheme.dado?.top });
      if (got) {
        const v = w.homely ? F.pieces.find((p) => p.k.name === 'homeSink' && p.side) : undefined;
        shell = { scheme, splashes: [], vanity: v && patch(v.side!, v.t! - 0.28, v.t! + 0.28, v.k.h + 0.1, v.k.h + 0.22) };
        scene = w.homely ? null : { is: 'restroom' };
      }
      break;
    }
    case 'kitchen': {
      const hall = !r.src.unit && HALLS.test(host);
      if (hall) use({ chair: 'hd_var_acad_chair_student_b' });
      const got = kitchen(F, { art: home.cookArt.length ? home.cookArt : home.art, turn, shared: hall });
      if (got) { shell = { scheme: hall ? { ...home.kitchen, floor: { m: 'floor_tile', c: 0xa8a49c }, wall: { m: 'paint', c: 0xe2ded4 }, ceil: { m: 'ceiling_tile', c: 0xe2e0da }, crown: false, casing: false, warm: 0.5 } : home.kitchen, splashes: got.splashes }; scene = { is: 'kitchen', casual: householdOf(f, r) === 'students' }; }
      break;
    }
    case 'bed': {
      const part = partOf(r), peers = f.plan.rooms.filter((q) => q.kind === 'bedroom' && q.src.unit === r.src.unit);
      const main = part ? part.n === 0 : peers.every((q) => q.area <= r.area);
      const lean = (f.opts.density ?? 1) < 0.8 || f.plan.rooms.filter((q) => q.kind === 'bedroom').length > 16;
      const scheme = look?.scheme ?? home.bed;
      const got = bedroom(F, { hotel: isHotel(f, r), shared: !r.src.unit && HALLS.test(host) || !!part?.prog.shared, main, small, art: look?.art ?? home.art, turn, lean, dado: recorded(r) ? undefined : scheme.dado?.top, who });
      if (got) shell = { scheme, feature: got.feature, splashes: [] };
      break;
    }
    case 'locker': {
      const p = purposeOf(f, r), o = lockerOf(f, r, p, turn), list = CHANGING[o.showersOnly ? 'shower' : o.sort];
      const pick = o.sort === 'crew' ? (p.building === 'police' ? 1 : 0) : roll(31, f.b.id);
      if (o.sort === 'clinic' || o.sort === 'staff') use({ slatBench: 'acad_bench_corridor', chair: 'acad_chair_student' });
      const got = lockerRoom(F, o);
      if (got) { shell = { scheme: list[pick % list.length], ...got }; scene = { is: 'locker' }; }
      else if (r.kind !== 'locker') {
        F.reset();
        const w = washOf(f, r, home, turn), scheme = washScheme(f, r, w, home);
        if (washroom(F, { ...w, dado: scheme.dado?.top })) shell = { scheme, splashes: [] };
      }
      break;
    }
    case 'dining': {
      const got = diningRoom(F, { art: [...home.cookArt, ...home.art], turn, dado: home.bed.dado?.top });
      if (got) shell = { scheme: { ...home.bed, floor: home.kitchen.floor.m.includes('plank') ? home.kitchen.floor : { m: 'wood_plank' }, crown: true }, feature: got.feature, splashes: [] };
      scene = { is: 'dining' };
      break;
    }
    case 'study': {
      const shared = typeOf(f) === 'greek', i = roll(37, f.b.id), den = shared ? DENS[i % DENS.length] : denOf(home, i);
      use(den.models);
      const got = study(F, { art: den.art, turn, dado: den.scheme.dado?.top, shared, library: r.kind === 'library' || /library/.test(low(r.src.name)) });
      if (got) { shell = { scheme: den.scheme, feature: got.feature, splashes: [] }; scene = { is: 'study', shared }; }
      break;
    }
    default: { const never: never = what; return never; }
  }
  if (!shell) return undefined;
  if (typeOf(f) === 'house' && !r.src.tenant) for (const d of r.doors) { const q = f.plan.rooms[d.a === r.i ? d.b : d.a]; if (q && !q.src.tenant && !q.src.home) unsign(d); }
  if (scene) liveIn(F, scene, (f.opts.density ?? 1) < 0.8 || f.plan.rooms.filter((q) => q.kind === r.kind).length > 16);
  if (recorded(r) && what === 'bed') shell = { ...shell, kept: true, scheme: { ...shell.scheme, dado: undefined, trim: r.look?.trim ?? shell.scheme.trim } };
  let m = claimed.get(f.plan);
  if (!m) claimed.set(f.plan, (m = new Map()));
  m.set(r.i, shell);
  for (const it of F.items) if (it.model) hold(f.plan, r.i, it.model);
  return { items: F.items, npcs: [] };
}

export const pass: Pass = {
  room: furnish,
  owns: (f, r) => isClaimed(f.plan, r.i),
  finish(f, r, fin, finishFor) { const s = claimed.get(f.plan)?.get(r.i); if (s && !s.kept) return finishShell(r, fin, finishFor, s.scheme); },
  light(f, r, tone) { const s = claimed.get(f.plan)?.get(r.i); if (s) { return lightShell(tone, s.scheme); } },
  draw(f, st) { for (const [i, s] of claimed.get(f.plan) ?? []) drawShell(st, f.plan.rooms[i], yieldShell(f.plan.rooms[i], s)); },
};
