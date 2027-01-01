import { holding, moving, type Tweak } from './build.ts';
import { KNOWN } from './known.ts';
import { DRESSING, FENCES, KINDS, OWNED, type HoldId, type Id, type MoveId, type Role, type What } from './names.ts';
import { colorOf, stuffOf, stuffWord, words } from './stuff.ts';
import { HOLDS, MOVES, type Holds, type Moves } from './table.ts';
import type { Basis, Fixing, ManifestEntry, Profile, Query, Size, Stuff } from './types.ts';

export const HEAVIEST = 160;
const TALLEST_FENCE = 2.4;

const isLoose = (m: Moves) => m.anchor === 'free' || m.anchor === 'wheeled';
const isMove = (id: string): id is MoveId => Object.hasOwn(MOVES, id);
const isHold = (id: string): id is HoldId => Object.hasOwn(HOLDS, id);
const moves = (id: MoveId): Moves => MOVES[id];
const solid = (w: What | undefined) => !!w && isHold(w);

interface Model {
  id: string;
  name: string;
  what?: What;
  sub: string;
  tags: ReadonlySet<string>;
  size?: Size;
  stuff?: Stuff;
  declared?: Stuff;
  mass?: number;
  fixing?: Fixing;
  chosen?: Id;
  lit: boolean;
  oneOff: boolean;
  dressing?: boolean;
  segment: boolean;
  mounted: boolean;
  color?: number;
  known?: Id;
  firm?: HoldId;
}

const NO_TAGS: Readonly<Record<string, string>> = {};


const MUTCD = /(^|[_\s:-])(r15|w10)[_-]?\d/i;
const RAIL = /(^| )(railroad|railway|rail road|rail way|railside|rail side|lineside|line side|trackside|cross ?buck|semaphore|wigwag|catenary|derail|derailer|whistle post|mile ?post|switch ?stand|buffer ?stop|bump(ing|er) post|level crossing|grade crossing|dwarf signal|(rail|track|train|tram) (signal|sign|signals|light|lights|crossing|gate|switch|mast|hut|cabinet|post|relay|stop))( |$)/;
const RAIL_TAGS = /^(railroad|railway|crossbuck|cross_buck|level_crossing|semaphore|catenary|trackside|lineside)$/;
const FIRM = new Set<What>(['building', 'structure', 'shelter', 'wall', 'guard_rail', 'big_sign', 'fixture', 'gate', 'signal_pole', 'crossing', 'utility_pole', 'floodlight', 'tree']);

const spoken = (s: string) => words(s).join(' ');
const byRail = (s: string) => !!s && (/^rail$/i.test(s) || MUTCD.test(s) || RAIL.test(spoken(s)));
const firmOf = (s: string): HoldId | undefined => { const w = s ? named(s) : undefined; return w && FIRM.has(w) ? (w as HoldId) : undefined; };

function firmTags(t: Readonly<Record<string, string>>): HoldId | undefined {
  if (t === NO_TAGS) return undefined;
  for (const k in t) {
    if (k === 'railway' || k.startsWith('railway:') || k.startsWith('railroad') || /^crossing:(light|barrier|bell|saltire|on_demand)$/.test(k)) return 'crossing';
  }
  const sign = `${t.traffic_sign ?? ''} ${t.mutcd ?? ''} ${t.designation ?? ''}`;
  if (/(^|[\s,:;])(r15|w10)-|rail ?(road|way)[\s_-]*crossing/i.test(sign)) return 'crossing';
  return t.signal_pole ? 'signal_pole' : undefined;
}

const models = new Map<string, Model>();
const cache = new Map<string, Profile>();
const bareId = (id: string) => id.replace(/^ultra_(?=prop_)/, '');
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const kg = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
const sizeOf = (s: Readonly<Size> | undefined): Size | undefined =>
  s && Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z) && s.x > 0 && s.y >= 0 && s.z > 0 ? s : undefined;
const wide = (s: Size) => Math.max(s.x, s.z), thin = (s: Size) => Math.min(s.x, s.z);

const GENERIC = new Set(['', 'asset', 'prop', 'model', 'dressing', 'streetlife', 'storefront_fixture', 'placed', 'clutter', 'held']);

function named(k: string): What | undefined {
  const n = k.toLowerCase().replace(/^prop_/, '').replace(/[\s-]+/g, '_');
  return KINDS.get(n) ?? KINDS.get(n.replace(/_variant$/, ''));
}

function stuffAmong(list: Iterable<string>): Stuff | undefined {
  const seen = new Set<Stuff>();
  for (const w of list) { const s = stuffWord(w); if (s) seen.add(s); }
  return (['wood', 'stone', 'cardboard', 'metal', 'plastic', 'rubber', 'cloth'] as Stuff[]).find((s) => seen.has(s));
}

function read(e: ManifestEntry): Model {
  const x = obj(e.extra), ph = obj(x.physics), life = obj(x.streetlife), front = obj(x.storefront);
  const gis = (Array.isArray(x.gis) ? x.gis : x.gis ? [x.gis] : []).map(obj);
  const id = bareId(e.id), sub = str(e.subcategory).toLowerCase(), cat = str(e.category);
  const tags = new Set((Array.isArray(e.tags) ? e.tags : []).filter((t) => typeof t === 'string').map((t) => t.toLowerCase()));
  const [w, h, d] = e.scale?.size_m ?? [], size = sizeOf({ x: w, y: h, z: d });
  const declared = stuffOf(ph.material) ?? stuffOf(x.material);
  const inId = words(id).map(stuffWord).find((s) => s === 'stone' || s === 'wood' || s === 'plastic');
  const chosen = str(ph.profile), fixing = str(ph.fixing);
  const moving = fixing === 'loose' || fixing === 'fixed';
  const kinds = Array.isArray(x.engine_kinds) ? x.engine_kinds.map(str) : [];
  const names = [str(front.type), ...gis.map((g) => str(g.gis_kind) || str(g.kind)), sub, str(x.engine_default), ...kinds];
  let what = OWNED.get(`streetlife:${str(life.kind)}`) ?? [str(life.kind), ...names].filter(Boolean).map(named).find(Boolean);
  if (cat === 'heroes' || cat === 'interiors' || cat === 'homes') what = 'building';
  else if (cat === 'vehicles') what = 'machine';
  else if (sub === 'storefront_kit') what = 'building';
  else if (sub === 'kiosk' || (!what && names.includes('kiosk'))) what = tags.has('concrete') || tags.has('transit') || tags.has('column') ? 'kiosk' : tags.has('bulletin') || tags.has('notice') ? 'notice_board' : 'kiosk';
  else if (moving && (solid(what) || !what)) what = loosened(what, [id, ...names, ...tags].join(' ').toLowerCase().replace(/_/g, ' '), declared ?? inId, size);
  else if (what === 'kiosk' && /pay_?station/.test(id)) what = 'pay_station';
  else if (what === 'one_off') what = names.filter((n) => n && !/^(landmark_prop|custom)$/.test(n)).map(named).find(Boolean) ?? what;
  else if (what === '@table' && (tags.has('umbrella') || tags.has('parasol'))) what = 'cafe_umbrella';
  else if (what === '@bin' && tags.has('dual')) what = 'bin_dual';
  return {
    id, name: str(e.name), what, sub, tags, size, declared,
    stuff: declared ?? inId ?? stuffAmong(tags),
    mass: kg(ph.mass_kg) ?? kg(ph.mass) ?? kg(x.mass_kg) ?? kg(x.mass),
    fixing: fixing === 'loose' || fixing === 'fixed' || fixing === 'solid' ? fixing : undefined,
    chosen: isMove(chosen) || isHold(chosen) ? chosen : undefined,
    lit: !!(x.light || (Array.isArray(x.lights) && x.lights.length)),
    oneOff: sub === 'landmark_prop' || Array.isArray(x.placements),
    dressing: !!x.placed_as,
    segment: !!x.segment_length_m,
    mounted: !!x.wires || !!x.signal,
    color: colorOf(life.avg),
    known: Object.hasOwn(KNOWN, id) ? KNOWN[id][0] : undefined,
    firm: [...tags].some((t) => RAIL_TAGS.test(t)) || [id, str(e.name), str(life.kind), ...names].some(byRail) ? 'crossing'
      : /^(heroes|interiors|homes)$/.test(cat) || sub === 'storefront_kit' ? 'building' : [str(life.kind), ...names].map(firmOf).find(Boolean),
  };
}

export function learnModels(entries: Iterable<ManifestEntry>) {
  for (const e of entries) {
    if (!e || typeof e.id !== 'string' || (e.category !== 'props' && e.category !== 'storefronts' && !e.extra?.physics)) continue;
    const m = read(e);
    if (m.id !== e.id && !m.fixing && models.get(m.id)?.fixing) continue;
    models.set(m.id, m);
  }
  cache.clear();
}
export function forgetModels() { models.clear(); cache.clear(); }

function modelOf(raw: string): Model | undefined {
  const id = bareId(raw), m = models.get(id);
  if (m) return m;
  if (!Object.hasOwn(KNOWN, id)) return undefined;
  const [known, x, y, z, stuff] = KNOWN[id];
  return { id, name: '', sub: '', tags: new Set(), size: { x, y, z }, stuff, lit: false, oneOff: false, segment: known.startsWith('fence_'), mounted: false, known };
}

function loosened(w: What | undefined, said: string, stuff: Stuff | undefined, s: Size | undefined): What | undefined {
  if (!w || w === 'one_off') return undefined;
  if (stuff === 'stone' || !s) return w;
  switch (w) {
    case 'block': return /jersey|block|boulder|rock/.test(said) ? w : stuff === 'wood' ? 'sawhorse' : stuff === 'metal' ? 'crowd_barrier' : 'barricade';
    case 'bollard': return 'flex_post';
    case 'lamp_street': return s.y <= 6 ? '@post_lamp' : w;
    case 'kiosk': return s.y < 2.6 ? 'pay_station' : w;
    case 'fence_steel': return 'crowd_barrier';
    case 'planter_heavy': return 'pot_resin';
    default: return w;
  }
}


function once(key: string, make: () => Profile) {
  let p = cache.get(key);
  if (!p) {
    if (cache.size > 4000) cache.clear();
    cache.set(key, (p = make()));
  }
  return p;
}
const hold = (id: HoldId, basis: Basis) => once(`${id}|${basis}`, () => holding(id, HOLDS[id] as Holds, basis));
function refit(m: Moves, fixing: 'loose' | 'fixed' | undefined): Moves {
  if (!fixing || (fixing === 'loose') === isLoose(m)) return m;
  const breaks = m.bands.find(([o]) => o === 'shatter')?.[1];
  const tail = (least: number): Moves['bands'] => (breaks ? [['shatter', Math.max(breaks, least)]] : []);
  if (fixing === 'loose') {
    const v = Math.round((0.3 + m.mass / 50) * 10) / 10;
    return { ...m, anchor: 'free', hold: 0, water: undefined, sparks: false, bands: [['shove', v], ['tip', v + 2.5], ...tail(v + 6)] };
  }
  const v = Math.round(Math.min(6, 2 + m.mass / 30) * 10) / 10;
  return { ...m, anchor: 'bolted', hold: 25, bands: [['tip', v], ...tail(v + 5)] };
}

function move(id: MoveId, basis: Basis, size: Size | undefined, t: Tweak = {}, fixing?: 'loose' | 'fixed'): Profile {
  const m = refit(moves(id), fixing);
  if (size && m.max && (size.y > m.max[0] || wide(size) > m.max[1])) return hold('too_big', basis);
  if (t.mass === undefined && m.span && size) t = { ...t, scale: Math.round(Math.min(1.8, Math.max(0.5, wide(size) / m.span)) * 4) / 4 };
  if (t.mass !== undefined && t.mass > HEAVIEST && t.mass <= 2 * HEAVIEST && !isLoose(m) && m.mass >= 60) t = { ...t, mass: HEAVIEST };
  if ((t.mass ?? m.mass * (t.scale ?? 1)) > HEAVIEST) return hold('too_heavy', basis);
  return once(`${id}|${m.anchor}|${basis}|${t.mass}|${t.scale}|${t.stuff}|${t.color}|${t.lit}`, () => moving(id, m, basis, t));
}


interface Facts { size?: Size; collider?: Size; stuff?: Stuff; tags: Readonly<Record<string, string>>; m?: Model; low?: boolean; drawn?: boolean; stone: boolean; has(...w: string[]): boolean }

function resolve(role: Role, f: Facts): Id {
  const { size, stuff, tags, m } = f;
  switch (role) {
    case 'bin':
      if (f.stone) return 'bin_concrete';
      if (/^(yes|true|1)$/.test(tags.dual ?? '') || (size && wide(size) > 1.15 && size.y > 0.8)) return 'bin_dual';
      if (stuff === 'wood') return 'bin_wood';
      if (stuff === 'plastic' || stuff === 'cardboard' || f.has('event', 'tailgate', 'temporary')) return 'bin_light';
      return 'bin_steel';
    case 'seat': return f.stone ? 'seat_stone' : stuff === 'wood' ? 'bench_wood' : 'bench_steel';
    case 'picnic': return f.stone ? 'seat_stone' : stuff === 'metal' ? 'picnic_steel' : 'picnic_wood';
    case 'chair': return f.stone ? 'seat_stone' : stuff === 'wood' ? 'chair_wood' : stuff === 'metal' ? 'chair_metal' : 'chair';
    case 'drum':
      if (f.stone) return 'block';
      return stuff === 'wood' ? 'cask' : stuff === 'metal' ? 'oil_drum' : 'traffic_drum';
    case 'crate': return f.stone ? 'block' : stuff === 'wood' ? 'crate_wood' : stuff === 'cardboard' ? 'cardboard' : 'crates';
    case 'aframe': return f.stone ? 'masonry' : stuff === 'metal' ? 'aframe_metal' : 'aframe';
    case 'stand': return f.stone ? 'masonry' : stuff === 'metal' ? 'display_rack' : 'display_stand';
    case 'table':
      if (f.stone) return 'seat_stone';
      if (size && size.y > 1.8) return 'cafe_umbrella';
      if (m && size && wide(size) < 1.1 && size.y < 1.3 && !f.has('chairs', 'set')) return 'cafe_single';
      return stuff === 'wood' && size && wide(size) > 2 && thin(size) > 1.3 && !m ? 'picnic_wood' : 'cafe_set';
    case 'planter': {
      if (f.stone || !size || wide(size) > 1.25 || size.y > 1.6) return 'planter_heavy';
      if (f.has('terracotta', 'clay', 'ceramic', 'pottery', 'earthenware') || /^(terracotta|clay|ceramic)$/i.test(tags.material ?? '')) return 'pot_clay';
      if (stuff === 'plastic' || f.has('resin', 'plastic')) return 'pot_resin';
      return m?.tags.has('storefront') ? 'pot_resin' : 'planter_heavy';
    }
    case 'bollard': return stuff === 'plastic' || /flex/.test(tags.bollard ?? '') || f.has('delineator', 'flexible') ? 'flex_post' : 'bollard';
    case 'sign':
      if (f.stone) return 'big_sign';
      if (size && wide(size) > 1.3 && size.y < 2.4) return 'sign_panel';
      return size && wide(size) < 0.6 ? 'sign_post_small' : 'sign_post';
    case 'lamp':
    case 'post_lamp': {
      const mount = tags.lamp_mount ?? '', use = tags.lamp_use ?? '';
      if (/cobra/.test(mount) || f.has('cobra', 'floodlight', 'davit', 'roadway', 'combo')) return 'lamp_street';
      const s = f.collider && m?.size && f.drawn ? f.collider : m?.size ?? f.collider;
      const h = s?.y ?? 0;
      const low = f.low || /bollard/.test(mount) || (h > 0 && h < 1.8) || (!h && use === 'landscape');
      if (low) return f.stone ? 'block' : 'lamp_low';
      if (stuff === 'wood' || h > (m ? 5.6 : 5.9) || f.has('lot', 'parking', 'area')) return 'lamp_street';
      if (role === 'lamp' && !m?.fixing && !(m?.size && f.has('lamppost', 'post', 'globe', 'acorn', 'lantern'))) return 'lamp_street';
      if (f.stone) return 'lamp_concrete';
      return f.has('twin', 'double', 'dual') || Number(tags.fixtures) >= 2 ? 'lamp_twin' : 'lamp_pedestrian';
    }
    default: { const never: never = role; return never; }
  }
}

const inWorld = (q: Query) => (str(q.source).toLowerCase() || 'world') === 'world';

function fence(q: Query, kind: string, m: Model | undefined, id: string): Profile {
  const t = q.tags ?? {}, type = `${t.fence_type ?? ''} ${t.material ?? ''}`.toLowerCase(), basis: Basis = m ? 'model' : 'kind';
  const stuff = stuffOf(t.material);
  if (kind === 'wall' || kind === 'curbwall') return hold('wall', basis);
  if (kind === 'guard' || kind === 'guardrail') return hold('guard_rail', basis);
  if (/^(railing|handrail)$/i.test(t.fence_type ?? '') && !m?.fixing) return hold('fence_steel', basis);
  if (/^(curbwall|retaining)/.test(t.barrier ?? '') || (stuff === 'stone' && !/wood/.test(kind))) return hold('wall', basis);
  if (q.panel && !inWorld(q) && !FENCES.has(kind) && named(kind)) return settle(q, named(kind)!, m, 'kind', false);
  const again = m?.chosen ?? m?.known ?? (m?.fixing && m.what === 'one_off' ? undefined : m?.what);
  if (again && isHold(again)) return hold(again, basis);
  const h = (q.drawn || !m ? sizeOf(q.size)?.y : m.size?.y) ?? 0;
  let pick: MoveId | undefined;
  const told = m?.chosen ?? m?.known;
  if (told && isMove(told) && told.startsWith('fence_')) pick = told;
  else if (/post_and_chain/.test(id) || t.barrier === 'chain') pick = 'fence_post_chain';
  else if (/chain_?link/.test(id) || m?.tags.has('chainlink')) pick = 'fence_chainlink';
  else if (m || (id && (q.source ?? 'world') === 'world')) {
    if (m?.stuff === 'wood' || /wood|timber/.test(id)) pick = 'fence_wood';
    else if (m?.fixing === 'fixed' || m?.fixing === 'loose') pick = m.stuff === 'stone' ? undefined : 'fence_chainlink';
    else return hold('fence_steel', basis);
  } else if (kind === 'wood' || (kind !== 'chain' && (stuff === 'wood' || /wood|split_rail/.test(type)))) pick = 'fence_wood';
  else if (kind === 'chain' || /chain|wire|mesh/.test(type)) pick = /barbed|wire/.test(type) && !/chain/.test(type) ? 'fence_wire' : 'fence_chainlink';
  if (!pick) return hold('fence_steel', basis);
  if (h > TALLEST_FENCE + 0.01) return hold('fence_tall', basis);
  return move(pick === 'fence_wood' && h > 0 && h < 1.3 ? 'fence_wood_low' : pick, basis, undefined);
}


const NEVER = new Set(('wall walls building house shed shack hut cabin tower column pillar pier piers arch archway bridge deck ramp stairs stair steps platform foundation plinth pedestal base plinths '
  + 'statue sculpture monument memorial memorials grave gravestone tombstone headstone plaque obelisk marker art artwork installation sculpture fountain basin pool pond well rill '
  + 'tree trunk log stump boulder rock stone slab block blocks jersey concrete masonry brick tank silo vault safe generator transformer compressor machine machinery engine crane forklift '
  + 'car truck van bus trailer vehicle container dumpster enclosure shelter canopy pergola gazebo pavilion arbor trellis roof gate gateway fence railing rail guardrail pylon pole mast '
  + 'signal cabinet kiosk booth atm vending locker lockers bleacher bleachers grandstand goal hoop backstop scaffold scaffolding dock stage tent marquee chimney manhole grate cover drain curb kerb '
  + 'mounted wallmounted hanging overhead ceiling roof rooftop storefront facade window door counter store structural structure fixed heavy permanent bollard').split(' '));

const GUESSES: [RegExp, What][] = [
  [/(^| )(cone|cones)( |$)/, 'cone'],
  [/(^| )(trash|garbage|litter|waste|rubbish|recycling|bin|trashcan|recycle)( |$)/, '@bin'],
  [/(^| )(chair|chairs|stool|stools)( |$)/, '@chair'],
  [/(^| )(crate|crates)( |$)/, '@crate'],
  [/(^| )(carton|cartons|cardboard|parcel|package|boxes)( |$)/, 'cardboard'],
  [/(^| )(sack|sacks|bag|bags|sandbag)( |$)/, 'sack'],
  [/(^| )(bucket|pail|basket|cooler)( |$)/, 'bucket'],
  [/(^| )(ball|toy|bottle|cup|mug)( |$)/, 'trinket'],
  [/(^| )(cushion|pillow|towel|blanket|backpack|suitcase)( |$)/, 'soft_item'],
  [/(^| )(vase)( |$)/, 'glass_item'],
  [/(^| )(parasol|umbrella)( |$)/, 'parasol'],
  [/(^| )(barrel|oildrum)( |$)/, '@drum'],
  [/(^| )(flowerpot|flowerpots)( |$)|flower pot/, 'pot_clay'],
  [/(^| )(easel|chalkboard|sandwich)( |$)|a frame|menu board/, 'aframe'],
  [/(trolley|shopping cart|wheelbarrow|handcart)/, 'display_rack'],
  [/(^| )(sawhorse|trestle)( |$)/, 'sawhorse'],
  [/(^| )(cask)( |$)/, 'cask'],
  [/(^| )(bench)( |$)/, '@seat'],
  [/(^| )(table)( |$)/, '@table'],
  [/(^| )(pallet|pallets)( |$)/, 'pallets'],
  [/(^| )(keg|kegs)( |$)/, 'kegs'],
];

function guess(text: string, f: Facts): Profile {
  const list = words(text), s = f.size;
  if (list.some((w) => NEVER.has(w))) return hold(f.stone || list.some((w) => /boulder|rock|stone|slab/.test(w)) ? 'block' : list.some((w) => /statue|sculpt|memorial|monument|art/.test(w)) ? 'artwork' : 'unknown', 'unknown');
  if (!s || f.stone || s.y < 0.08 || s.y > 1.8 || wide(s) > 2.2 || s.x * s.y * s.z > 3) return hold('unknown', 'unknown');
  const said = list.join(' ');
  if (/(trash|garbage|bin|rubbish|refuse) bags?/.test(said)) return move('trash_bags', 'guess', s, { color: f.m?.color });
  const hit = GUESSES.find(([re]) => re.test(said))?.[1];
  if (!hit) return hold('unknown', 'unknown');
  const id = hit[0] === '@' ? resolve(hit.slice(1) as Role, f) : (hit as Id);
  if (!isMove(id)) return hold(id, 'guess');
  if (f.m?.lit && !moves(id).lit) return hold('unknown', 'unknown');
  return move(id, 'guess', s, { color: f.m?.color, stuff: id === 'glass_item' ? undefined : f.stuff });
}

function declaredGuess(f: Facts, m: Model, text: string): Profile {
  const list = words(text);
  if (list.some((w) => /^(statue|sculpture|memorial|monument|gravestone|tombstone|tree|building|truck|car)$/.test(w))) return hold('kept', 'model');
  const said = list.join(' ');
  const hit = /(trash|garbage|bin|rubbish|refuse) bags?|trashbag/.test(said) ? 'trash_bags' : /news ?(box|stand|rack)|newspaper/.test(said) ? 'newsbox' : /a frame|aframe/.test(said) ? '@aframe' : GUESSES.find(([re]) => re.test(said))?.[1];
  const id = hit && (hit[0] === '@' ? resolve(hit.slice(1) as Role, f) : (hit as Id));
  if (id && !(m.lit && f.size && f.size.y > 3)) return settle({}, id, m, 'model', false);
  return declaredMove(f, m);
}

function declaredMove(f: Facts, m: Model): Profile {
  const s = f.size, fixed = m.fixing === 'fixed';
  if (!s || f.stone) return hold(f.stone ? 'masonry' : 'unknown', 'model');
  if (fixed && m.lit && s.y < 1.8 && wide(s) <= 1) return move('lamp_low', 'model', s, { mass: m.mass, stuff: m.declared });
  const post = (fixed && s.y > 3.5 * Math.max(0.2, wide(s))) || (fixed && m.lit && s.y >= 1.8 && wide(s) < 2);
  if (post) {
    if (s.y > 6 || wide(s) > 2.2) return hold('too_big', 'model');
    const id: MoveId = m.lit ? 'lamp_pedestrian' : s.y > 2 ? 'sign_post' : 'grill';
    return move(id, 'model', s, { mass: m.mass, stuff: m.declared, color: m.color });
  }
  if (s.y > 2.2 || wide(s) > 2.6 || s.x * s.y * s.z > 4) return hold('too_big', 'model');
  const mass = Math.max(0.5, Math.round((m.mass ?? Math.min(60, 4 + s.x * s.y * s.z * 30)) * 10) / 10), stuff = f.stuff ?? 'plastic';
  if (mass > 120) return hold('too_heavy', 'model');
  const tall = s.y > thin(s) * 1.1, start = Math.round((0.3 + mass / 50) * 10) / 10;
  const spec: Moves = { family: 'item', mass, stuff, anchor: 'free', bands: tall ? [['shove', start], ['tip', start + 2]] : [['shove', start]] };
  if (stuff === 'glass') spec.bands = [['shove', start], ['shatter', start + 3]];
  return once(`declared|${mass}|${stuff}|${tall}|${m.lit}|${fixed}`, () => moving(fixed ? 'declared_fixed' : 'declared_loose', refit(spec, fixed ? 'fixed' : 'loose'), 'model', { lit: m.lit }));
}


const ACTIVITIES = /^(activit|mission|quest|pastimes|quadlife|roadtrips|racing|explore|errands|veo|encounter|story|jobs|police)/;

export function profileFor(q: Query): Profile { return judge(q); }

function judge(q: Query): Profile {
  const p = weigh(q);
  if (!p.breakable) return p;
  const kind = str(q.kind), id = bareId(str(q.model).split('#')[0]), m = id ? models.get(id) : undefined, panel = !!q.panel;
  if (/(^|[_:-])(rail|railroad|railway|lineside|trackside)($|[_:-])/.test(str(q.source).toLowerCase())) return hold('crossing', 'kind');
  const tagged = firmTags(q.tags ?? NO_TAGS);
  if (tagged) return hold(tagged, 'kind');
  for (const k of [kind, str(q.mapped)]) {
    if (panel && k === 'rail') return hold('fence_steel', 'kind');
    if (byRail(k)) return hold('crossing', 'kind');
    const firm = k === kind || GENERIC.has(kind.toLowerCase()) ? firmOf(k) : undefined;
    if (firm) return hold(firm, 'kind');
  }
  if (m?.firm) return hold(m.firm, 'model');
  if (!m && !panel && byRail(id)) return hold('crossing', 'model');
  if (m?.known && FIRM.has(m.known)) return hold(m.known as HoldId, 'model');
  return p;
}
function weigh(q: Query): Profile {
  const source = str(q.source).toLowerCase() || 'world', world = source === 'world';
  if (ACTIVITIES.test(source)) return hold('mission', 'kind');
  let kind = str(q.kind).toLowerCase();
  const [raw = '', suffix] = str(q.model).split('#');
  const id = bareId(raw), m = id ? modelOf(id) : undefined, tags = q.tags ?? NO_TAGS;
  if (q.beacon) return hold('crossing', 'kind');
  if (m?.mounted) return hold(/pylon|power/.test(`${m.sub} ${id}`) ? 'utility_pole' : 'signal_pole', 'model');
  if (m?.fixing === 'solid') return hold('kept', 'model');
  if (m?.dressing && !m.fixing) return hold('ground', 'model');

  if (source === 'dressing') {
    const w = DRESSING.get(kind);
    if (!w) return hold(solid(KINDS.get(kind)) ? (KINDS.get(kind) as HoldId) : 'scenery', 'kind');
    return settle(q, w, m, 'kind', world);
  }

  if (q.panel || (world && FENCES.has(kind) && q.panel !== false)) return fence(q, kind, m, id);
  if (m && (!m.oneOff || m.fixing) && (m.segment || m.known?.startsWith('fence_'))) return fence(q, 'fence', m, id);

  if (m?.chosen) return settle(q, m.chosen, m, 'model', world, suffix);

  if (kind === 'bus_stop') {
    const s = sizeOf(q.size);
    if (!m?.known && m?.what !== 'sign_post' && !(s && wide(s) <= 0.6 && s.y >= 1.8)) return hold('shelter', 'kind');
    kind = 'bus_stop_sign';
  }
  if (kind === 'kiosk' && !m) return hold('kiosk', 'kind');
  if (tags.signal_pole && /lamp|light/.test(kind)) return hold('signal_pole', 'kind');

  const generic = GENERIC.has(kind), own = generic ? named(str(q.mapped)) : OWNED.get(`${source}:${kind}`) ?? named(kind);
  const fromModel = m?.known ?? m?.what;

  if ((q.fixed || m?.oneOff) && !m?.fixing) {
    const firm = [own, fromModel].find((w) => w && isHold(w) && w !== 'one_off') as HoldId | undefined;
    return hold(firm ?? (/^prop_art_|statue|sculpt|memorial|marker|plaque|mural|obelisk/.test(id) ? 'artwork' : /boulder|_stone|_urn|bench/.test(id) ? 'block' : 'one_off'), 'model');
  }

  if (m?.fixing && fromModel && !solid(fromModel)) return settle(q, fromModel, m, 'model', world, suffix);
  if (solid(own) && own !== 'kiosk') return hold(own as HoldId, 'kind');
  if (own === 'kiosk' && fromModel !== 'pay_station') return hold('kiosk', 'kind');
  const lampish = (w?: What) => w === '@lamp' || w === '@post_lamp';
  if (lampish(own) && lampish(fromModel)) return settle(q, own!, m, 'model', world, suffix);
  if (fromModel) return settle(q, fromModel, m, 'model', world, suffix);
  if (own) return settle(q, own, m, 'kind', world, suffix);

  const f = facts(q, m, suffix, world, false);
  if (m?.fixing) return declaredGuess(f, m, `${generic ? '' : kind} ${id.replace(/^(prop|sf|sl)_/, '')} ${m.sub} ${m.name}`);
  if (m?.sub === 'held' && f.size) return move('trinket', 'model', f.size, { stuff: f.stuff });
  if (!id && (generic || !kind)) return hold('unknown', 'unknown');
  return guess(`${generic ? (q.mapped ?? '') : kind} ${id.replace(/^(prop|sf|sl)_/, '')} ${m?.sub ?? ''} ${m?.name ?? ''}`, f);
}

function facts(q: Query, m: Model | undefined, suffix: string | undefined, world: boolean, recordedFirst: boolean): Facts {
  const tags = q.tags ?? NO_TAGS, recorded = stuffOf(tags.material), told = stuffOf(suffix), hint = stuffOf(q.material);
  const owner = !hint ? undefined : !world ? hint : hint === 'stone' || (hint === 'wood' && !/^(picnic|wood)$/.test(str(q.kind))) || (hint === 'metal' && q.kind === 'picnic') ? hint : undefined;
  let stuff: Stuff | undefined;
  if (m?.known) stuff = m.declared;
  else if (m) stuff = m.declared ?? (recordedFirst ? recorded ?? m.stuff : m.stuff ?? recorded) ?? told ?? (owner === 'stone' ? owner : undefined);
  else stuff = recorded ?? told ?? owner;
  const collider = sizeOf(q.size), size = m?.size ?? collider, said = m ? words(`${m.id} ${m.name}`) : [];
  return { size, collider, stuff, tags, m, low: q.low, drawn: q.drawn, stone: stuff === 'stone', has: (...w) => w.some((k) => m?.tags.has(k) || said.includes(k)) };
}

function settle(q: Query, w: What, m: Model | undefined, basis: Basis, world: boolean, suffix?: string): Profile {
  if (isHold(w)) return hold(w, basis);
  const role = w[0] === '@' ? (w.slice(1) as Role) : undefined;
  const f = facts(q, m, suffix, world, role === 'seat' || role === 'picnic' || role === 'lamp' || role === 'post_lamp');
  if (f.tags.signal_pole) return hold('signal_pole', basis);
  let id: Id = role ? resolve(role, f) : (w as Id);
  if (isMove(id) && moves(id).family === 'lamp') {
    if (m && f.drawn && (f.collider?.y ?? 0) > 6.6) id = 'lamp_street';
    else if (stuffOf(f.tags.material) === 'stone') id = id === 'lamp_low' ? 'block' : 'lamp_concrete';
  }
  if (!isMove(id)) return hold(id, basis);
  const spec = moves(id), loose = spec.anchor === 'free' || spec.anchor === 'wheeled';
  if (f.stone && spec.stuff !== 'stone') {
    if (spec.family !== 'bin') return hold('masonry', basis);
    return settle(q, 'bin_concrete', m, basis, world, suffix);
  }
  const told = m?.fixing === 'loose' || m?.fixing === 'fixed' ? m.fixing : undefined;
  if (m?.lit && !spec.lit && !loose && !m.chosen && !told) return hold('lit_post', basis);
  const stuff = m?.declared ?? (m?.known ? KNOWN[m.id][4] : undefined);
  const gauge = world && !m && f.size && q.kind !== 'asset' && thin(f.size) < 0.3 && f.size.y <= 3.01 ? undefined : f.size;
  return move(id, basis, gauge, { mass: m?.mass ?? (world ? undefined : kg(q.mass)), stuff, color: colorOf(f.tags.colour ?? f.tags.color) ?? m?.color, lit: (m?.lit || q.lit) && !spec.lit ? true : undefined }, m?.chosen || spec.family === 'fence' || (spec.stuff === 'stone' && !loose) ? undefined : told);
}
