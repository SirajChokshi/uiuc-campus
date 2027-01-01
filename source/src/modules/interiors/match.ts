import type { AssetEntry } from '../../core/assets.ts';
import type { Business } from '../../core/data.ts';
import { CATALOG, aliasesOf, knownKind, vocab, type ItemDef } from './catalog.ts';
import { exactKind, type Kind } from './kinds.ts';
import { sportOf, type Sport } from './sport.ts';
import { tenantsBeside } from './climb/ownshops-held.ts';

export type Style = 'campus' | 'home' | 'dorm' | 'dining' | 'food' | 'bar' | 'galley' | 'retail' | 'sport' | 'clinic' | 'stage' | 'works';

const AFFINITY: Record<Style, string[]> = {
  campus: ['academic', 'campus', 'classroom', 'office', 'school', 'library', 'admin'],
  home: ['apartment', 'home', 'residential', 'living', 'bedroom'],
  dorm: ['dorm', 'residence', 'home', 'apartment', 'residential'],
  dining: ['cafeteria', 'communal', 'academic', 'commercial', 'dining'],
  food: ['restaurant', 'cafe', 'bistro', 'commercial', 'dining'],
  bar: ['bar', 'pub', 'tavern', 'nightlife', 'restaurant', 'commercial'],
  galley: ['commercial', 'stainless', 'restaurant', 'professional'],
  retail: ['retail', 'grocery', 'shop', 'store', 'supermarket', 'commercial'],
  sport: ['fitness', 'gym', 'sports', 'recreation', 'stadium'],
  clinic: ['clinic', 'medical', 'health', 'hospital', 'waiting'],
  stage: ['theater', 'auditorium', 'event', 'banquet', 'worship', 'church'],
  works: ['industrial', 'warehouse', 'utility', 'garage', 'workshop'],
};
const BY_ROOM: Partial<Record<Kind, Style>> = {
  bedroom: 'home', living: 'home', apartment: 'home', kitchen: 'home', dining_room: 'home', bathroom: 'home', dorm: 'dorm',
  dining: 'dining', cafe: 'food', restaurant: 'food', bar: 'bar', kitchen_pro: 'galley', counter: 'food', shop: 'retail',
  gym: 'sport', fitness: 'sport', stands: 'sport', locker: 'sport', clinic: 'clinic', theater: 'stage', ballroom: 'stage', worship: 'stage',
  workshop: 'works', mechanical: 'works', storage: 'works', garage: 'works', office: 'campus', open_office: 'campus', meeting: 'campus',
  classroom: 'campus', lecture: 'campus', lab: 'campus', computer_lab: 'campus', studio: 'campus', gallery: 'campus',
};
const liveIn = (s: Style) => s === 'home' || s === 'dorm';

function styleOfHost(host: string): Style {
  const h = host.toLowerCase();
  if (/dorm/.test(h)) return 'dorm';
  if (/apart|house|resid|hotel|greek/.test(h)) return 'home';
  if (/dining/.test(h)) return 'dining';
  if (/warehouse|utility|workshop|auto_shop/.test(h)) return 'works';
  if (/retail|grocer|conven|pharm/.test(h)) return 'retail';
  if (/^bar$/.test(h)) return 'bar';
  if (/restaur|food|cafe/.test(h)) return 'food';
  if (/clinic|hospital|medic/.test(h)) return 'clinic';
  return 'campus';
}

export function styleOfRoom(room: Kind, host = '', inUnit = false): Style {
  const base = styleOfHost(host), s = BY_ROOM[room];
  if (!s) return base;
  if (s === 'home') return liveIn(base) ? base : room === 'kitchen' && !inUnit ? base : 'home';
  if (room === 'dining' && base !== 'campus' && base !== 'dorm' && base !== 'clinic' && base !== 'works') return base;
  if (room === 'counter' && (base === 'retail' || base === 'dining' || base === 'clinic')) return base;
  return s;
}

const RESEARCH: Record<string, string> = {
  auditorium: 'theater_seat', theater: 'theater_seat', lecture_hall: 'fixed_lecture_seat', seating_bowl: 'stadium_seat',
  cafe: 'service_counter display_case cafe_chair', concession: 'service_counter', order_counter: 'service_counter', pharmacy_counter: 'service_counter',
  checkout: 'checkout_counter', sales_floor: 'checkout_counter', grocery_floor: 'produce_bin checkout_counter', food_court: 'food_stall', servery: 'beverage_station',
  dining_hall: 'beverage_station', bank_hall: 'teller_counter', platform_hall: 'ticket_counter', circulation_desk: 'book_cart',
  lobby: 'lounge_chair', living_room: 'lounge_chair', study_lounge: 'study_table lounge_chair', computer_lab: 'computer_workstation',
  research_lab: 'lab_stool storage_cabinet', teaching_lab: 'lab_stool', treatment_room: 'storage_cabinet', studio: 'drafting_table lab_stool flat_file',
  fitness_room: 'weight_machine', storage: 'storage_shelf', stockroom: 'storage_shelf', workshop: 'tool_cabinet storage_shelf',
  makerspace: '3d_printer lab_stool tool_cabinet', mechanical: 'hvac_unit electrical_panel', service_bay: 'car_lift tool_cabinet', greenhouse: 'grow_bench',
  dance_studio: 'ballet_barre', rehearsal_room: 'music_stand', practice_room: 'music_stand', dance_floor: 'dj_booth', laundry: 'folding_table', exhibit: 'exhibit_panel', observatory_dome: 'telescope',
  lounge: 'lounge_chair', event_hall: 'banquet_table',
};
export const researchKinds = (room: string) => (Object.hasOwn(RESEARCH, room) && RESEARCH[room] ? RESEARCH[room].split(' ') : []);

const NARROW = new Set(['rowing_machine', 'weight_machine', 'flat_file', 'storage_cabinet', 'tool_cabinet', 'cubbies', 'safe', 'salad_bar', 'food_stall', 'beverage_station', 'produce_bin', 'book_display',
  'jewelry_case', 'self_checkout', 'kiosk', 'register', 'bean_bag', 'rocking_chair', 'standing_desk', 'computer_workstation', 'study_carrel', 'drafting_table', 'press_counter', 'laptop', 'picnic_table', 'folding_table',
  'hay_bale', 'test_rig', 'kiln', 'imaging_scanner', 'telescope', 'freezer', 'bunk_bed', 'grill', 'goal', 'jukebox', 'foosball', 'grand_piano', 'organ', 'baptismal_font', 'exhibit_panel', 'mural', 'scoreboard',
  'grow_bench', 'greenhouse_bench', 'cleanroom_bench', 'prayer_rug', 'wayfinding_sign', 'directory_board', 'package_locker', 'dental_chair', 'massage_table', 'ticket_counter', 'teller_counter', 'stadium_seat', 'dryer',
  'starting_block', 'lifeguard_chair', 'hot_tub', 'climbing_wall', 'yoga_mat', 'ballet_barre', 'hockey_goal']);
const BY_NAME = new Set(['dorm_bed_lofted', 'microfridge', 'dishwasher', 'sink_kitchen', 'cabinet_base', 'dorm_heater', 'dorm_closet_shelf']);
for (const v of BY_NAME) NARROW.add(v);
const SELF_SERVE = new Set(['self_checkout', 'coffee_bar']);
export const isSelfServe = (v: string) => SELF_SERVE.has(vocab(v));
export const isNarrow = (v: string) => NARROW.has(vocab(v));
const OUTDOORS = new Set(['outdoor', 'outdoors', 'street', 'park', 'cemetery', 'vehicle', 'vehicles']);
const FIXTURES = new Set(['door', 'doorway', 'curtain', 'blinds', 'clutter', 'partition', 'railing', 'window']);
const MODULAR = new Set(['bar_counter', 'back_bar', 'serving_counter', 'gondola', 'wall_shelf', 'stacks', 'cooler', 'cabinet', 'vanity', 'bleachers', 'lockers', 'seat_row', 'pew', 'kitchen_counter', 'shelf', 'mailboxes', 'rack']);
const STRICT = new Set(['table', 'desk', 'student_desk', 'display_case', 'counter', 'bed', 'stool', 'cabinet', 'shelf', 'chair', 'cafe_table', 'stove', 'computer', 'reception', 'booth', 'seat_row']);
const ROTATABLE = new Set(['booth', 'weight_bench', 'ping_pong', 'pool_table']);
const NOT: Record<string, string[]> = {
  chair: ['office', 'swivel', 'task', 'lounge', 'armchair', 'tablet', 'bean', 'beanbag', 'row', 'salon', 'waiting', 'stool', 'gaming', 'wheel'],
  sink: ['kitchen', 'dish'], table: ['round', 'banquet', 'coffee', 'high', 'hightop', 'small'], desk: ['classroom', 'reception', 'standing'],
  fridge: ['mini', 'minifridge', 'microfridge', 'display', 'cooler', 'retail'], bed: ['hospital', 'twin', 'single', 'sofa', 'loft'], twin_bed: ['lofted', 'bunk'],
  shelf: ['retail', 'grocery', 'books', 'bookshelf'], bench: ['weight', 'row', 'seats', 'booth', 'pew', 'work', 'workbench'], cubicle: ['partition', 'panel'],
  counter: ['kitchen', 'bar', 'reception'], cabinet: ['tv', 'media', 'kitchen', 'tool'], booth: ['bench'], washer: ['dryer'], display_case: ['pastry', 'bakery', 'food'], stage: ['curtain', 'light', 'lighting'], art: ['poster'], seat_row: ['stadium', 'waiting'],
};
const BROAD = new Set(['lamp', 'machine', 'screen', 'menu', 'board', 'rack', 'weights', 'stage', 'bar', 'desk', 'table', 'shelf', 'chair', 'bench']);

const names = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x).map(vocab);
type Mount = 'floor' | 'wall' | 'ceiling' | 'top';
interface Entry { e: AssetEntry; size: [number, number, number]; words: Set<string>; own: Set<string>; mount: Mount; engine: string[] | null; first: string[]; research: string[]; kin: string[]; tail: string;   lift?: number }
export interface Choice { key: string; e: AssetEntry; top?: AssetEntry; turn: number; repeat: number; def: ItemDef;   lift?: number;   local?: boolean }
interface Hit { m: Entry; score: number }
export interface Site {
  building: string;
  tenants: string[];
  rooms: string[];
  own?: string[];
}
type Tenant = Pick<Business, 'id' | 'name' | 'storefront'>;
export function siteOf(building: string, r: { id?: string; number?: string; kind: string; name?: string; tenant?: string; unit?: string; furnishingSet?: string; use?: string; furnishings?: { item: string }[] }, kind: Kind, here: Tenant[], named?: Tenant): Site {
  here = tenantsBeside(building, here);
  const solo = !r.tenant && !r.unit && here.length === 1 && here[0].storefront === 'whole_building' ? here[0] : undefined;
  const lead = (n?: string) => (n ?? '').toLowerCase().split(/\s+/)[0];
  const biz = named ?? here.find((t) => t.id === r.tenant || (!!t.name && (t.name === r.tenant || t.name === r.name))) ?? solo
    ?? (r.tenant || r.unit || lead(r.name).length < 5 ? undefined : here.find((t) => lead(t.name) === lead(r.name)));
  const some = (l: (string | undefined)[]) => l.filter((q): q is string => !!q);
  const sport = r.furnishingSet ? undefined : sportOf(r, kind), set = sport && SET_OF[sport];
  return { building, tenants: some([r.tenant, biz?.id, biz?.name]), rooms: some([set || r.furnishingSet, r.kind, kind]), own: some([r.id, r.name, r.number && String(r.number)]) };
}

export interface Local { m: Entry; buildings: Set<string>; businesses: Set<string>; rooms: Set<string> }
export interface Ask { style?: Style; seed?: number;   local?: Local[] }

const ids = (v: unknown) => new Set((Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().toLowerCase()));
const isLocal = (e: AssetEntry) => { const x = e.extra ?? {}; return ids(x.buildings).size > 0 || ids(x.businesses).size > 0 || names(x.local_kinds).length > 0; };

export const isArch = (e: AssetEntry) => e.id.startsWith('furn_hd_arch_') || (!!e.extra?.kit && typeof e.extra.kit === 'object' && typeof (e.extra.kit as { role?: unknown }).role === 'string');

const SET_OF: Partial<Record<Sport, string>> = { cycle: 'cycle_studio', cardio: 'cardio_room', yoga: 'yoga_studio', mats: 'combat_room' };
const SCOPED: Record<string, string[]> = {
  furn_uiuc_krannert_greathall_seats: ['Foellinger Great Hall'],
  furn_uiuc_nhb_plesiosaur: ['Plesiosaur display'],
  furn_uiuc_shebik_reading_table: ['Shebik Family Reading Room'],
  furn_uiuc_shebik_chair: ['Shebik Family Reading Room'],
  furn_uiuc_ike_serving_station: ['Ikenberry Dining Center', 'Micro restaurant serving area'],
};

const DISTINCT = new Set(['climbing_wall', 'pool_deck', 'cycle_studio', 'cardio_room', 'yoga_studio', 'combat_room', 'bowling_alley', 'dance_floor', 'stage', 'dance_studio', 'court', 'ice_rink', 'indoor_field', 'indoor_track', 'pool', 'high_bay_lab', 'greenhouse', 'barn_floor', 'apparatus_bay', 'press_box', 'chapter_room', 'fitting_room', 'observatory_dome', 'break_room', 'suite', 'other', 'void']);
function inRoom(want: Set<string>, rooms: string[], self: string[] = []) {
  if (self.some((r) => want.has(r))) return true;
  const kind = rooms[rooms.length - 1], own = rooms.slice(0, -1);
  if (own.length > 1 && own[0] !== own[1]) return want.has(own[0]);
  if (own.some((r) => want.has(r))) return true;
  if (own.some((r) => DISTINCT.has(r))) return false;
  return want.has(kind) || (own.every((r) => r === kind) && [...want].some((r) => !DISTINCT.has(r) && exactKind(r, kind) === kind));
}
const hash = (s: string, seed: number) => { let h = (seed ^ 0x9e3779b9) | 0; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0; };
const scope = (id: string, rooms: string[]) => new Set(Object.hasOwn(SCOPED, id) && rooms.every((r) => exactKind(r)) ? names(SCOPED[id]) : rooms);
const banned = (m: Entry, kind: string) => !!NOT[kind]?.some((w) => (m.research.length ? m.own : m.words).has(w)) && !(kind === 'art' && m.e.subcategory === 'art');
const split = (v: string) => v.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export class Matcher {
  private byId = new Map<string, AssetEntry>();
  private pool: Entry[] = [];
  private tails = new Set<string>();
  private byResearch = new Map<string, Entry[]>();
  private byEngine = new Map<string, Entry[]>();
  private cands = new Map<string, Hit[]>();
  private cache = new Map<string, Choice | null>();
  private locals: Local[] = [];

  constructor(entries: Iterable<AssetEntry>) {
    const add = (map: Map<string, Entry[]>, k: string, m: Entry) => { const l = map.get(k); if (l) { if (!l.includes(m)) l.push(m); } else map.set(k, [m]); };
    for (const e of entries) {
      if (!e?.id) continue;
      const local = isLocal(e);
      if (!local) this.byId.set(e.id, e);
      const size = e.scale?.size_m;
      if (e.category !== 'furniture' || !Array.isArray(size) || size.length < 3 || !size.every((v) => v > 0)) continue;
      const tags = (Array.isArray(e.tags) ? e.tags : []).map((t) => String(t).toLowerCase()), x = e.extra ?? {};
      if (x.exterior === true || isArch(e)) continue;
      if (!local && !tags.includes('indoor') && (tags.some((t) => OUTDOORS.has(t)) || OUTDOORS.has(e.subcategory ?? ''))) continue;
      const o = e.scale!.origin, mount: Mount = o === 'wall' ? 'wall' : o === 'ceiling' ? 'ceiling' : x.placement === 'tabletop' || tags.includes('tabletop') || (e.subcategory === 'laptop' && size[1] < 0.5) ? 'top' : 'floor';
      const first = x.engine_default === true ? names(x.engine_kinds ?? e.subcategory) : names(x.engine_default);
      const engine = Array.isArray(x.engine_kinds) || typeof x.engine_kinds === 'string' ? [...new Set([...names(x.engine_kinds), ...first])] : first.length ? first : null;
      const own = new Set([...split(e.id), ...split(e.subcategory ?? '')]), words = new Set([...tags, ...tags.flatMap(split), ...own, e.subcategory ?? '']);
      const research = local ? [...new Set([...names(x.local_kinds), ...names(x.interior_kinds)])] : names(x.interior_kinds);
      const m: Entry = { e, size, words, own, mount, engine, first, research, kin: research.map((k) => knownKind(k) ?? ''), tail: String(x.variant_of ?? e.id).replace(/^furn(_(acad|academic|com|commercial|home|res|sport|ind|retail|util))?_/, '') };
      if (local) {
        if (research.length) this.locals.push({ m: { ...m, engine: null, first: [], mount: CATALOG[m.kin[0]]?.hang ? 'ceiling' : mount }, buildings: ids(x.buildings), businesses: ids(x.businesses), rooms: scope(e.id, names(x.rooms)) });
        continue;
      }
      const lift = Number(x.mount_height_m);
      const basin = lift > 0 && lift < 0.8 && mount === 'wall' && !words.has('kitchen');
      if (basin && (words.has('home') || x.hifi) && !engine?.length && (research.includes('sink') || e.subcategory === 'sink')) {
        Object.assign(m, { lift, mount: 'floor', size: [size[0], size[1] + lift, size[2]], engine: ['sink'], research: ['sink'], kin: ['sink'] });
      } else if (basin && x.hifi && e.subcategory === 'urinal' && !engine?.length) {
        Object.assign(m, { lift, mount: 'floor', size: [size[0], size[1] + lift, size[2]], research: ['urinal'], kin: [''] });
      } else if (x.hifi && mount === 'wall' && e.subcategory === 'hand_dryer' && !research.length) Object.assign(m, { research: ['hand_dryer'], kin: [''] });
      this.pool.push(m);
      this.tails.add(m.tail);
      for (const k of m.research) add(this.byResearch, k, m);
      for (const k of m.engine ?? []) add(this.byEngine, k, m);
    }
  }
  get size() { return this.pool.length + this.locals.length; }

  at(site: Site): Local[] | undefined {
    if (!this.locals.length) return undefined;
    const b = site.building.toLowerCase(), ts = site.tenants.map((t) => t.trim().toLowerCase()), rs = site.rooms.map(vocab), self = site.own?.map(vocab);
    const hit = this.locals.filter((l) => (l.buildings.size || l.businesses.size) && (!l.buildings.size || l.buildings.has(b))
      && (!l.businesses.size || ts.some((t) => l.businesses.has(t))) && (!l.rooms.size || inRoom(l.rooms, rs, self)));
    return hit.length ? hit : undefined;
  }
  featured(local: Local[] | undefined) { return (local ?? []).filter((l) => (l.rooms.size > 0 || l.businesses.size > 0) && l.m.mount !== 'top' && !FIXTURES.has(l.m.e.subcategory ?? '')).map((l) => l.m.research[0]); }

  private chooseLocal(local: Local[], kind: string, src: string, ask: Ask): Choice | null {
    const byId = local.find((l) => l.m.e.id === src);
    if (byId) return this.choice(byId.m, kind, false);
    const d = Object.hasOwn(CATALOG, kind) ? CATALOG[kind] : undefined, v = vocab(src), narrow = NARROW.has(v);
    let best: Entry | undefined, top = -Infinity, exact = false;
    for (const l of local) {
      const m = l.m, i = m.research.indexOf(v);
      if (d && !this.mountFits(m, d, kind)) continue;
      const row = m.size[0] > 1.3 && m.kin[0] === 'sink';
      if (row && kind === 'sink') continue;
      const kin = row && kind === 'vanity' ? 0 : i >= 0 || !d || narrow ? i : m.research.findIndex((r, j) => m.kin[j] === kind && !NARROW.has(r));
      if (kin < 0) continue;
      const score = (i >= 0 ? 10 : 0) + (kin === 0 ? 3 : 0) + (l.rooms.size ? 2 : 0) + (l.businesses.size ? 2 : 0) + (ask.seed === undefined ? 0 : hash(m.e.id, ask.seed) / 2 ** 32);
      if (score > top) { top = score; best = m; exact = narrow; }
    }
    return best ? this.choice(best, kind, !exact) : null;
  }

  pictures(style: Style): Choice[] {
    const all = this.candidates('art').filter((h) => h.m.research[0] !== 'portrait' && h.m.mount === 'wall').map((h) => ({ m: h.m, fit: this.fit(h.m, style), fam: String(h.m.e.extra?.art_family ?? h.m.e.extra?.variant_of ?? h.m.e.id) }));
    const top = Math.max(...all.map((a) => a.fit)), floor = top - 3.5, fams = new Set(all.filter((a) => a.fit >= floor).map((a) => a.fam));
    return all.filter((a) => fams.has(a.fam) && (top <= 0 || a.fit > 0)).map((a) => this.choice(a.m, 'art', true));
  }

  has(src: string, local?: Local[]) { const v = vocab(src); return !!local?.some((l) => l.m.research.includes(v) || l.m.e.id === src) || this.byResearch.has(v) || ((NARROW.has(v) || !knownKind(v)) && this.tails.has(v)); }

  private mixed = new Set<string>();
  lineup(src: string, ask: Ask = {}, lead?: string): string[] {
    let all = (this.byResearch.get(vocab(src)) ?? []).filter((m) => m.mount === 'floor' && (!ask.style || this.fit(m, ask.style) > -4));
    if (all.some((m) => m.e.extra?.hifi === true)) all = all.filter((m) => m.e.extra?.hifi === true);
    const out = all.map((m) => m.e.id).sort((a, b) => +(b === lead) - +(a === lead) || hash(a, ask.seed ?? 0) - hash(b, ask.seed ?? 0));
    for (const id of out) this.mixed.add(id);
    return out;
  }

  private mountFits(m: Entry, d: ItemDef, kind: string) {
    return m.mount === (d.hang ? 'ceiling' : d.y === undefined ? 'floor' : kind === 'computer' ? (m.mount === 'floor' ? 'floor' : 'top') : 'wall');
  }
  private repeat(kind: string, w: number, h: number, d: ItemDef) {
    if (kind === 'kitchen_counter' && h > 1.6) return 1;
    return MODULAR.has(kind) && w < d.size[0] * 0.7 ? Math.max(1, Math.min(4, Math.round(d.size[0] / w))) : 1;
  }
  private shape(m: Entry, kind: string, d: ItemDef) {
    let [w, h, dp] = m.size, turn = 0;
    const [W, H, D] = d.size;
    if (ROTATABLE.has(kind) && Math.abs(Math.log(W / D)) > 0.3 && Math.log(w / dp) * Math.log(W / D) < 0 && Math.abs(Math.log(w / dp)) > 0.3) { [w, dp] = [dp, w]; turn = Math.PI / 2; }
    if (kind === 'student_desk') {
      const anchors = (m.e.extra?.anchors ?? {}) as Record<string, { position?: number[] }>;
      const seat = Object.entries(anchors).find(([k]) => /chair|seat/.test(k))?.[1]?.position;
      if (seat ? seat[2] > 0 : /\+Z/i.test(String(m.e.extra?.facing ?? ''))) turn = Math.PI;
    }
    const n = this.repeat(kind, w, h, d);
    w *= n;
    return { w, h, d: dp, turn, n, err: (n > 1 ? 1.2 : 0) + Math.abs(Math.log(w / W)) + Math.abs(Math.log(dp / D)) * 0.5 + Math.abs(Math.log((h + 0.1) / (H + 0.1))) * 0.5 };
  }

  private candidates(kind: string): Hit[] {
    const hit = this.cands.get(kind);
    if (hit) return hit;
    const d = CATALOG[kind], out: Hit[] = [];
    if (d) {
      for (const m of this.byEngine.get(kind) ?? []) out.push({ m, score: 20 - this.shape(m, kind, d).err });
      const queries = (d.find ?? []).map(split), kin = new Set([kind, ...aliasesOf(kind).filter((a) => !NARROW.has(a))]);
      for (const m of this.pool) {
        if (m.engine || !this.mountFits(m, d, kind) || FIXTURES.has(m.e.subcategory ?? '') || (m.words.has('clutter') && m.mount !== 'top')) continue;
        const sub = m.e.subcategory ?? '';
        if (banned(m, kind)) continue;
        const named = [...kin].some((k) => m.tail === k || m.tail === `${k}s` || (sub === k && !BROAD.has(k))) || (kind === 'computer' && sub === 'laptop');
        const listed = m.research.findIndex((r) => kin.has(r));
        const q = queries.findIndex((ws) => ws.every((w) => m.words.has(w)) && (ws.length > 1 ? ws.some((w) => m.own.has(w)) : m.own.has(ws[0])));
        let score: number;
        if (m.research.length) {
          if (listed < 0 && !(named && !m.kin.includes('') && !NARROW.has(m.research[0]))) continue;
          if (listed > 0 && !named && q < 0) continue;
          score = (named ? 2 : 0) + (listed === 0 ? 2 : 0.5) + (q >= 0 ? 1.5 - Math.min(q, 3) * 0.5 : 0);
        } else {
          if (!named && q < 0) continue;
          score = (named ? 3 : 0) + (q >= 0 ? 2.5 - Math.min(q, 4) * 0.5 : 0);
        }
        const s = this.shape(m, kind, d), slack = named || listed === 0 ? 2 : 1.6, [W, H, D] = d.size;
        if (s.w > W * slack + 0.1 || s.w < W / (slack + 0.1)) continue;
        if (s.d > D * 2.2 + 0.3 || s.d < D * 0.45 - 0.1) continue;
        if (s.h < H * 0.4 - 0.1 || s.h > H * (named ? 4 : 2) + 0.4) continue;
        out.push({ m, score: score - s.err * 1.5 });
      }
    }
    this.cands.set(kind, out);
    return out;
  }

  fitOf(e: AssetEntry, style: Style) { return this.fit(this.entry(e), style); }
  private fit(m: Entry, style: Style) {
    const home = m.words.has('home') || m.words.has('residential');
    if (home && !liveIn(style)) return -4;
    const list = AFFINITY[style], i = list.findIndex((w) => m.words.has(w));
    if (i >= 0) return 6 - i - (style === 'home' && m.tail.startsWith('dorm') ? 4 : 0) + (style === 'dorm' && (m.words.has('dorm') || m.words.has('residence')) ? (m.tail.startsWith('dorm') ? 5 : 2) : 0);
    if (home !== liveIn(style)) return -4;
    return (Object.keys(AFFINITY) as Style[]).some((s) => m.words.has(AFFINITY[s][0])) ? -2 : 0;
  }

  private pick(hits: Hit[], kind: string, ask: Ask, strict: boolean): Entry | null {
    let ranked = hits.map((h) => {
      const fit = ask.style ? this.fit(h.m, ask.style) : 0;
      return { m: h.m, fit, score: h.score + fit * 1.5 + (h.m.first.includes(kind) ? 1.5 : 0) + (h.m.e.extra?.hifi === true ? 0.8 : 0) };
    });
    if (strict) ranked = ranked.filter((r) => r.fit > -4);
    if (ranked.some((r) => r.m.engine)) ranked = ranked.filter((r) => r.m.engine);
    if (!ranked.length) return null;
    const top = Math.max(...ranked.map((r) => r.score));
    if (ask.seed === undefined) return ranked.find((r) => r.score === top)!.m;
    const seed = ask.seed, near = ranked.filter((r) => r.score > top - 1.6);
    return near.reduce((a, b) => (hash(b.m.e.id, seed) > hash(a.m.e.id, seed) ? b : a)).m;
  }
  private choice(m: Entry, kind: string, adapt: boolean): Choice {
    const base = CATALOG[kind], x = m.e.extra ?? {}, mount = Number(x.mount_height_m), small = m.size[1] < 0.25 || (m.size[0] < 0.3 && m.size[2] < 0.3);
    const s = base && adapt ? this.shape(m, kind, base) : { w: m.size[0], h: m.size[1], d: m.size[2], turn: 0, n: 1 };
    const def: ItemDef = {
      ghost: m.e.collider?.type === 'none' || m.mount !== 'floor' || small, ...base,
      size: [s.w, s.h, Math.max(s.d, 0.01)], hang: m.mount === 'ceiling' || undefined,
      y: m.mount === 'wall' ? (mount > 0 ? mount : base?.y ?? 1.2) : base?.y ?? (m.mount === 'top' ? 0.75 : undefined),
    };
    if (m.mount === 'floor' && !s.turn && s.n === 1) {
      if (x.against_wall === true) def.flush = true;
      if (Number(x.module_width_m) > 0) def.run = true;
      const boxes = (m.e.collider as { parts?: { center?: number[]; size?: number[] }[] } | undefined)?.parts;
      const within = s.w * s.d > 8 && Object.entries((x.anchors ?? {}) as Record<string, { position?: number[] }>).some(([k, q]) => /use/.test(k) && !!q?.position && Math.abs(q.position[0]) < s.w / 2 && Math.abs(q.position[2]) < s.d / 2);
      if (within && !def.ghost && Array.isArray(boxes) && boxes.every((q) => q?.center?.length === 3 && q.size?.length === 3)) def.parts = boxes.map(({ center: c, size: z }) => [c![0], c![2], z![0], c![1] + z![1] / 2, z![2]]);
    }
    const key = `${m.e.id}|${s.turn.toFixed(2)}|${s.n}`;
    return m.lift ? { key: `${key}^${m.lift}`, e: m.e, turn: s.turn, repeat: s.n, lift: m.lift, def } : { key, e: m.e, turn: s.turn, repeat: s.n, def };
  }

  private entry(e: AssetEntry): Entry {
    return this.pool.find((m) => m.e === e) ?? { e, size: e.scale?.size_m ?? [1, 1, 1], words: new Set(), own: new Set(), mount: e.scale?.origin === 'wall' ? 'wall' : e.scale?.origin === 'ceiling' ? 'ceiling' : 'floor', engine: null, first: [], research: [], kin: [], tail: e.id };
  }

  choose(kind: string, src = kind, ask: Ask = {}): Choice | null {
    if (ask.local?.length && !this.mixed.has(src)) {
      const own = this.chooseLocal(ask.local, kind, src, ask);
      if (own) return { ...own, local: true };
    }
    const ck = `${kind}|${src}|${ask.style}|${ask.seed}`;
    if (!this.cache.has(ck)) {
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(ck, this.lookup(kind, src, ask));
    }
    return this.cache.get(ck)!;
  }

  private lookup(kind: string, src: string, ask: Ask): Choice | null {
    if (src !== kind && this.byId.has(src)) return this.choice(this.entry(this.byId.get(src)!), kind, false);
    const shelf = ask.style && liveIn(ask.style) ? (kind === 'wall_shelf' ? 'wall_shelf' : src === 'wall_bookcase' ? 'bookshelf' : '') : '';
    if (shelf) {
      const hung = (this.byResearch.get(shelf) ?? []).filter((m) => m.mount === 'wall' && (ask.style === 'dorm' || !m.tail.startsWith('dorm'))).map((m): Hit => ({ m, score: 0 }));
      const m = this.pick(hung, kind, ask, true);
      if (m) return this.choice(m, kind, false);
      if (kind === 'wall_shelf') return null;
    }
    const d = Object.hasOwn(CATALOG, kind) ? CATALOG[kind] : undefined;
    const v = vocab(src === kind && kind === 'counter' ? (ask.style === 'retail' ? 'checkout_counter' : 'service_counter') : src);

    if (v !== kind || NARROW.has(v)) {
      const narrow = NARROW.has(v) || !knownKind(v);
      const exact: Hit[] = [];
      let hits = this.byResearch.get(v) ?? [];
      if (!hits.length && narrow) hits = this.pool.filter((m) => m.tail === v && !FIXTURES.has(m.e.subcategory ?? ''));
      for (const m of hits) {
        if (d && !narrow && !this.mountFits(m, d, kind)) continue;
        if (!narrow && m.mount === 'top' && kind !== 'computer') continue;
        if (m.engine && !narrow && !m.engine.includes(kind)) continue;
        if (!narrow && banned(m, kind)) continue;
        if (narrow && d && !this.mountFits(m, d, kind)) continue;
        const lead = m.research.indexOf(v) === 0 ? 3 : 0, named = m.tail === v ? 3 : 0;
        if (d && !narrow) {
          const c = this.candidates(kind).find((h) => h.m === m);
          if (!c) continue;
          exact.push({ m, score: c.score + lead + named });
        } else exact.push({ m, score: lead + named });
      }
      const m = this.pick(exact, kind, ask, !!d && !BY_NAME.has(v) && v !== 'dryer' && (narrow || STRICT.has(kind)));
      if (m) return this.choice(m, kind, !narrow);
    }
    if (!d) return null;
    if (kind === 'sink' && ask.style === 'galley') {
      const k = this.pool.filter((m) => !m.engine && m.e.subcategory === 'sink' && m.words.has('kitchen') && this.fit(m, 'galley') > 0);
      if (k.length && !this.byEngine.has('sink')) return this.choice(k[0], kind, false);
    }
    if (kind === 'display_case' && (ask.style === 'food' || ask.style === 'dining' || ask.style === 'bar' || ask.style === 'retail') && !this.byEngine.has(kind)) {
      const c = this.pool.find((m) => !m.engine && m.own.has('pastry'));
      if (c) return this.choice(c, kind, false);
    }
    if (kind === 'weight_bench' && !this.candidates(kind).length) {
      const c = this.pool.find((m) => !m.engine && m.tail === 'weight_bench');
      if (c) return this.choice(c, kind, false);
    }
    const bare = (m: Entry) => kind === 'tv' && !m.engine && m.size[2] < 0.35;
    const plain = this.candidates(kind).filter((h) => !bare(h.m) && !(kind === 'art' && v !== 'portrait' && h.m.research[0] === 'portrait'));
    const m = this.pick(plain.length ? plain : this.candidates(kind).filter((h) => !bare(h.m)), kind, ask, STRICT.has(kind));
    if (m) return this.choice(m, kind, true);
    if (kind !== 'tv') return null;
    const set = this.pool.find((q) => q.e.subcategory === 'tv' && bare(q)), stand = this.pool.find((q) => !q.engine && /^(tv|media)_(stand|console)/.test(q.tail));
    if (!set || !stand) return null;
    const [a, b] = [stand.size, set.size];
    return { key: `${stand.e.id}+${set.e.id}`, e: stand.e, top: set.e, turn: 0, repeat: 1, def: { ...d, size: [Math.max(a[0], b[0]), a[1] + b[1], Math.max(a[2], b[2])] } };
  }
}
