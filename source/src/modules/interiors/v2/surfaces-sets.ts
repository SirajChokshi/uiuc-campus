
import { shared } from './adopt-on.ts';



import type { Business } from '../../../core/data.ts';
import { familyOf, type ArchRole, type Trim } from '../arch.ts';
import type { Look } from '../character.ts';
import type { Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { clamp, rCenter } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { Face, woody } from '../ornament.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';
import { runsOf, type Run } from '../sc-fill/runs.ts';
import type { Surfaces } from '../surfaces.ts';
import { accentWall } from '../trim-rules.ts';
import type { Role } from '../venue.ts';
import type { Floor, Site } from './pass.ts';
import { compose, type FinishSet, type RoomType, type Skin, type Style } from './surfaces-catalogue.ts';
import { detailCeiling } from './surfaces-detail.ts';
import { hash } from './surfaces-tone.ts';
import { echo, fitted, suits, themeFor, themeOf, themed, type PurposeLike, type Theme } from './surfaces-trades.ts';

export { THEMES, themeOf, type PurposeLike, type Theme } from './surfaces-trades.ts';
export { ROOM_TYPES, STYLES, type Ceiling, type FinishSet, type RoomType, type Skin, type Style, type Wainscot } from './surfaces-catalogue.ts';

const TYPES: Partial<Record<Kind, RoomType>> = {
  office: 'office', classroom: 'classroom', computer_lab: 'classroom', living: 'living', apartment: 'living', lobby: 'lobby', bank: 'lobby',
  open_office: 'open_office', meeting: 'meeting', bedroom: 'bedroom', dorm: 'dorm', lounge: 'lounge', game_room: 'lounge', library: 'library', corridor: 'corridor', hall: 'corridor',
  clinic: 'clinic', dining: 'dining', dining_room: 'dining', cafe: 'cafe', restaurant: 'restaurant', bar: 'restaurant', restroom: 'restroom', bathroom: 'bathroom', kitchen: 'kitchen',
  kitchen_pro: 'commercial_kitchen', laundry: 'laundry', lab: 'lab', lecture: 'lecture', music: 'lecture', storage: 'storage', mailroom: 'storage', workshop: 'workshop',
  ballroom: 'event_hall', fitness: 'fitness', theater: 'theater', shop: 'shop', salon: 'shop', worship: 'worship', gallery: 'gallery', studio: 'studio',
};

export const roomTypeOf = (k: Kind): RoomType | undefined => TYPES[k];

export function styleOf(s: Pick<Site, 'b' | 'use'> & { L?: Site['L'] }): Style {
  const said = String(s.L?.kind ?? '').toLowerCase(), use = s.use;
  if (familyOf(s.b) === 'historic' || use === 'worship' || use === 'museum' || said === 'greek_house') return 'classic';
  if (use === 'house' || use === 'apartments' || use === 'hotel' || use === 'dining' || use === 'library' || use === 'arts' || /apartments|house|residential|hotel/.test(said)) return 'warm';
  if (use === 'office' || use === 'commercial' || use === 'union' || said === 'office' || said === 'bank') return 'modern';
  return 'institutional';
}

export function finishSet(type: RoomType, style: Style, seed: string | number = 0): FinishSet {
  return compose(type, style, typeof seed === 'number' ? seed : hash(seed));
}

export function tradeSet(theme: Theme, seed: string | number = 0, style?: Style): FinishSet {
  return themed(theme, typeof seed === 'number' ? seed : hash(seed), style);
}

export interface Ask {
  type?: RoomType;
  style?: Style;
  purpose?: PurposeLike;
  theme?: Theme | null;
}

const RAW_PLACES = new Set(['drill', 'barn', 'greenhouse']);
const RAW_PURPOSES = new Set(['drill_room', 'greenhouse', 'stable', 'riding_arena', 'barn_storage', 'pool', 'terrace', 'ice_rink', 'stage', 'observatory', 'belfry', 'tea_room', 'sauna', 'holding_cell', 'cold_storage']);
const RAW_NAME = /\bburn (building|house|tower|prop|room|maze)|firemanship|training prop|rescue prop|smoke (tower|house)|drill tower|greenhouse|glasshouse/i;
const OUTDOORS = /\bpatio\b|rooftop|roof deck|courtyard|^outdoor\b|open.air/i;
const EMPTY = /\bvacant\b|for lease|leasable|unconfirmed|unidentified|disused|abandoned/i;

const tenantOf = (f: Site, r: PRoom): Business | undefined => {
  if (r.src.tenant) return f.tenant?.(r.src.tenant) ?? f.tenants?.find((t) => t.id === r.src.tenant || t.name === r.src.tenant);
  const all = f.tenants ?? [];
  return all.length === 1 && all[0].storefront !== 'interior' && !/vacant|leas|unconfirmed|unidentified/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`) ? all[0] : undefined;
};

export function finishSetFor(f: Site, r: PRoom, o: Ask = {}): FinishSet | undefined {
  const p = o.purpose;
  if (o.theme) return o.type ? fitted(o.theme, o.type, hash(p?.tenant?.id ?? r.src.tenant ?? f.b.id), o.style) : tradeSet(o.theme, p?.tenant?.id ?? r.src.tenant ?? f.b.id, o.style);
  if (!o.type && (RAW_NAME.test(`${f.b.name ?? ''} ${r.src.name ?? ''}`) || /greenhouse/.test(String(r.src.kind ?? '')) || RAW_PLACES.has(p?.building ?? '') || RAW_PURPOSES.has(p?.id ?? '') || OUTDOORS.test(r.src.name ?? ''))) return undefined;
  const part = partOf(r)?.use, raw = String(r.src.kind ?? '');
  let type = o.type ?? (part === 'bedroom' ? 'bedroom' : part === 'bathroom' ? 'bathroom' : roomTypeOf(r.kind));
  if (!o.type) {
    if (type === 'bedroom' && (f.use === 'hotel' || raw === 'hotel_room')) type = 'hotel_room';
    else if (type === 'lobby' && raw === 'waiting_room') type = 'waiting';
    else if (type === 'kitchen' && raw === 'break_room') type = 'break_room';
    if (p?.id === 'waiting_room') type = 'waiting';
    else if (p?.id === 'break_room') type = 'break_room';
    else if (p?.id === 'hotel_room') type = 'hotel_room';
    else if (p?.id === 'home_study') type = 'office';
  }

  if (o.theme !== null && !(r.look as { brand?: unknown } | undefined)?.brand && p?.vague !== 'closed' && !EMPTY.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`)) {
    const t = p?.tenant ?? tenantOf(f, r), theme = (p && themeFor(p)) ?? (t && !p?.trade && (!p || type === 'restroom') ? themeOf(t) : undefined);
    const counter = !o.type && r.kind === 'counter' && (!p?.id || /counter|checkout|concession|servery/.test(p.id));
    const seed = hash(t?.id ?? f.b.id);
    if (theme && counter && suits(theme, 'storage', true)) return tradeSet(theme, seed, o.style);
    if (theme && type && suits(theme, type)) return fitted(theme, type, seed, o.style);
    if (theme && type === 'restroom' && (r.src.tenant || p?.tenant || (f.tenants?.length ?? 0) === 1)) return echo(finishSet(type, o.style ?? styleOf(f), f.b.id), theme, seed);
  }
  if (!type) return undefined;
  const set = finishSet(type, o.style ?? styleOf(f), f.b.id), said = String(f.L?.kind ?? '').toLowerCase();
  if (type === 'lobby' && (f.use === 'house' || /house|residential/.test(said))) return { ...set, floor: { mat: 'wood_plank' }, accent: { mat: 'painted_drywall', colour: set.palette.accent } };
  return set;
}

export interface Wear {
  accent?: Wall | null;
  lamp?: Look['lamp'];
}
interface Worn { auto?: 'full' | 'part'; skip?: Set<Wall>; set: FinishSet; wear: Wear; fin?: Finish; build?: number; kept?: boolean; accent?: { w: Wall; mat: Mat; c: number }; band?: { mat: Mat; c: number }; rug?: Mat; kit: Set<ArchRole> }

const worn = new WeakMap<PRoom, Worn>();

export function wearFinishSet(r: PRoom, set: FinishSet | undefined, wear: Wear = {}) { if (set && shared('cut4-surfaces')) worn.set(r, { set, wear, kit: new Set() }); }
export const wornFinishSet = (r: PRoom): FinishSet | undefined => worn.get(r)?.set;
export const wornByDefault = (r: PRoom) => !!worn.get(r)?.auto;
export const wornMats = (r: PRoom): Mat[] => { const w = worn.get(r); return w ? [w.band?.mat, w.accent?.mat, w.rug].filter((m): m is Mat => !!m) : []; };


let now: { surf: Surfaces; trim?: Trim } | undefined, builds = 0;
const seeds = new WeakMap<Surfaces, Map<string, { mat: Mat; tint: boolean } | null>>();

export function holdFinishTools(surf: Surfaces, trim: Trim | undefined) {
  now = { surf, trim }; builds++;
  if (trim) steer(trim);
}

export function keepFinishTools() {
  let mine: typeof now, id = builds;
  return <T>(step: () => T): T => {
    const was = now, other = builds;
    now = mine; builds = id;
    try { return step(); } finally { mine = now; id = builds; now = was; builds = other; }
  };
}

function steer(trim: Trim) {
  const of = trim.of.bind(trim), asked = trim.asked.bind(trim), clads = trim.clads.bind(trim);
  const wants = (role: ArchRole, w: Worn, r: PRoom): boolean | undefined => {
    const s = w.set;
    if (w.auto === 'part') return undefined;
    switch (role) {
      case 'baseboard': return s.baseboard.kit;
      case 'wainscot': return !w.kept && s.wainscot?.kind === 'kit';
      case 'chair_rail': return s.wainscot?.kind === 'rail';
      case 'cornice': return s.trim.crown && trim.family === 'historic' && r.h >= 3.2;
      case 'wall_panel': return !!s.accent?.kit && w.wear.accent !== null && r.h <= 5;
      case 'ceiling_panel': return trim.family === 'historic' ? undefined : false;
      case 'pilaster': return false;
      default: return undefined;
    }
  };
  trim.of = (role, r) => { const w = worn.get(r); return w && wants(role, w, r) === false ? [] : of(role, r); };
  trim.asked = (role, r) => { const w = worn.get(r), v = w && wants(role, w, r); return v === undefined ? asked(role, r) : v && of(role, r).length > 0; };
  trim.clads = (a, r, x, z, sg) => {
    const w = worn.get(r)?.wear.accent;
    return w ? w.a[0] === x && w.a[1] === z && (w.left === r.i ? 1 : -1) === sg : clads(a, r, x, z, sg);
  };
}

const VARIANT_OF: Record<string, [string, Role]> = {
  herringbone_parquet: ['hardwood', 'floor'], vinyl_plank_walnut: ['luxury_vinyl_plank', 'floor'], carpet_diamond_checker: ['carpet', 'floor'],
  octagon_dot_mosaic: ['ceramic_tile', 'floor'], vct_soft_checker: ['vinyl_tile', 'floor'], acoustic_tegular_panel: ['acoustic_tile', 'ceiling'],
  carpet_plank_striped: ['carpet', 'floor'], terrazzo_grey_coarse: ['terrazzo', 'floor'], ribbed_block: ['painted_block', 'wall'], stacked_wall_tile: ['ceramic_tile', 'wall'],
  acoustic_charcoal_tile: ['acoustic_tile', 'ceiling'], exposed_dark_deck: ['exposed_structure', 'ceiling'],
};

function variant(name: string, r: PRoom) {
  const surf = now?.surf, of = VARIANT_OF[name];
  if (!surf || !of) return undefined;
  let memo = seeds.get(surf);
  if (!memo) seeds.set(surf, (memo = new Map()));
  let hit = memo.get(name);
  if (hit === undefined) {
    hit = null;
    for (let i = 0; i < 160 && !hit; i++) {
      const v = surf.variant({ role: of[1], kind: r.kind, raw: r.src.kind, given: of[0], usual: of[0], styled: false }, i * 7919);
      if (v && v.mat.replace(/:tint$/, '') === `lib:var:${name}`) hit = v;
    }
    memo.set(name, hit);
  }
  return hit ?? undefined;
}

const CORE: Record<string, Mat> = { painted_drywall: 'wall_paint', painted_plaster: 'wall_paint', floor_carpet: 'floor_carpet', terrazzo: 'floor_terrazzo', ceramic_tile: 'floor_tile', acoustic_tile: 'ceiling_tile', brick: 'brick' };

export function resolve(role: Role, s: Skin, r: PRoom, finishFor: Stage['finishFor']): { mat: Mat; c: number } {
  const v = s.variant ? variant(s.variant, r) : undefined;
  if (v) return { mat: v.mat, c: v.tint ? s.colour ?? 0x808080 : 0xffffff };
  if (CORE[s.mat]) return { mat: CORE[s.mat], c: s.colour ?? 0xd0c8bc };
  const c = s.colour ?? 0x808080;
  const look: Look = role === 'floor' ? { floor: s.mat, fc: c } : role === 'wall' ? { wall: s.mat, wc: c } : { ceiling: s.mat, cc: c };
  const g = finishFor(r, look), mat = role === 'floor' ? g.floor : role === 'wall' ? g.wall : g.roof ?? 'wall_paint';
  if (!mat.startsWith('lib:')) return { mat, c: s.colour ?? (/concrete|epoxy|rubber/.test(s.mat) ? 0x8e8a82 : role === 'floor' ? 0xa07a56 : role === 'wall' ? 0x9a7654 : PLASTER) };
  if (s.colour !== undefined) return { mat, c: s.colour };
  return { mat: mat.replace(/:tint$/, '') as Mat, c: 0xffffff };
}
const PLASTER = 0xe8e3d8;

export function applyFinishSet(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor'], wear?: Wear): Finish {
  if (!shared('cut4-surfaces')) return fin;
  let w = worn.get(r);
  if (!w || w.set !== set || wear) worn.set(r, (w = { set, wear: wear ?? {}, kit: new Set() }));
  const kept = w.kept = !!set.keeps && (fin.wall === 'brick' || fin.wall === 'stone' || fin.wall === 'wood' || /^lib:.*(brick|stone|wood|plank|slat)/.test(fin.wall));
  const floor = resolve('floor', set.floor, r, finishFor), wall = kept ? { mat: fin.wall, c: fin.wc } : resolve('wall', set.walls, r, finishFor), roof = resolve('ceiling', set.ceiling, r, finishFor);
  let shape = set.ceiling.shape;
  if ((shape === 'beams' || shape === 'coffers') && (r.h < 3.1 || r.area < 16)) shape = 'flat';
  if (shape === 'open' && r.h < 3.4) { shape = 'flat'; roof.mat = 'wall_paint'; roof.c = set.ceiling.variant === 'exposed_dark_deck' ? 0x6a6662 : 0xd8d4cc; }
  if (shape === 'flat' && fin.roof && /wood|plank|slat/.test(fin.roof) && set.ceiling.mat === 'painted_plaster') { roof.mat = fin.roof; roof.c = fin.rc; }
  const chosen = w.wear.lamp ?? (fin.lamp && fin.lamp !== r.look?.lamp && fin.ceil !== 'dome' && fin.ceil !== 'coffer' ? fin.lamp : undefined);
  let lamp = chosen ?? set.ceiling.lamp;
  if (!chosen && (((lamp === 'drum' || lamp === 'pendant') && r.h < 3) || ((lamp === 'chandelier' || lamp === 'track' || lamp === 'linear') && r.h < 3.3))) lamp = 'recessed';
  const look: Look = { trim: set.baseboard.colour, frame: set.trim.colour };
  if (fin.look?.drape !== undefined && !r.look) look.drape = fin.look.drape;
  if (set.trim.frieze !== undefined) look.accent = set.trim.frieze;
  const out: Finish = {
    floor: floor.mat, fc: floor.c, wall: wall.mat, wc: wall.c, roof: roof.mat, rc: roof.c, trim: set.baseboard.colour, look, lamp, turned: false, deep: false,
    ceil: shape === 'open' ? 'open' : shape === 'grid' ? 'tile' : shape === 'beams' ? 'beam' : shape === 'coffers' ? 'coffer' : 'plain',
  };
  if (shape === 'coffers') out.deep = true;

  const kit = now?.trim, has = (role: ArchRole) => !!kit && kit.of(role, r).length > 0;
  w.kit.clear();
  for (const role of ['baseboard', 'wainscot', 'chair_rail', 'cornice', 'wall_panel'] as ArchRole[]) if (has(role)) w.kit.add(role);

  if (fin.ceil === 'sky') Object.assign(out, { ceil: 'sky', roof: fin.roof, rc: fin.rc, lamp: undefined, deep: false });
  else if (fin.ceil === 'dome') Object.assign(out, { ceil: 'dome', roof: fin.roof, rc: fin.rc, lamp: w.wear.lamp ?? fin.lamp, deep: fin.deep });
  if ((shape === 'coffers' || shape === 'beams') && w.kit.has('baseboard')) look.trim = set.palette.wood;
  const ws = kept ? undefined : set.wainscot;
  w.band = undefined;
  if (ws?.kind === 'kit') { out.wainscot = ws.colour; look.wainscot = ws.colour; }
  else if (ws && ws.kind !== 'rail') w.band = resolve('wall', ws, r, finishFor);

  const a = set.accent && !kept && w.wear.accent !== null ? w.wear.accent ?? accentWall(r)?.w : undefined;
  w.accent = a && set.accent && !w.kit.has('wall_panel') ? { w: a, ...resolve('wall', set.accent, r, finishFor) } : undefined;
  w.rug = set.inlay?.rug !== undefined ? resolve('floor', { mat: 'carpet', colour: set.inlay.rug }, r, finishFor).mat : undefined;
  w.fin = out; w.build = now ? builds : undefined;
  return out;
}

export function finishWorn(r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish {
  const w = worn.get(r);
  if (!w) return fin;
  if (now && w.build === builds) return fin;
  try { return applyFinishSet(r, w.set, fin, finishFor); } catch (err) { console.warn('[interiors] finish set', err); worn.delete(r); return fin; }
}

export function finishAround(r: PRoom, fin: Finish, finishFor: Stage['finishFor'], adjust: (fin: Finish) => Finish): Finish {
  const w = worn.get(r);
  if (w) w.build = undefined;
  if (w?.auto) worn.delete(r);
  const before = w?.auto ? undefined : w?.fin, out = adjust(fin), after = worn.get(r);
  return after?.fin && after.fin !== before ? out : finishWorn(r, out, finishFor);
}

export function finishLate(r: PRoom, fin: Finish, finishFor: Stage['finishFor'], adjust: (fin: Finish) => Finish): Finish {
  const w = worn.get(r), out = adjust(fin), after = worn.get(r);
  return after && after !== w && !after.fin ? finishWorn(r, out, finishFor) : out;
}

export function wearByDefault(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor']): Finish {
  worn.set(r, { set, wear: {}, kit: new Set(), auto: 'full' });
  return applyFinishSet(r, set, fin, finishFor);
}

export function addByDefault(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor'], accent: Wall | null) {
  const ws = set.wainscot;
  worn.set(r, {
    set, wear: { accent }, kit: new Set(), auto: 'part', fin, build: now ? builds : undefined,
    band: ws && ws.kind !== 'rail' ? resolve('wall', ws, r, finishFor) : undefined,
    accent: accent && set.accent ? { w: accent, ...resolve('wall', set.accent, r, finishFor) } : undefined,
  });
}


const drawn = new WeakSet<Mesher>();

function free(a: number, b: number, taken: [number, number][]) {
  const out: [number, number][] = [];
  let t = a;
  for (const [p, q] of taken.sort((m, n) => m[0] - n[0])) { if (t >= b) break; if (p > t) out.push([t, Math.min(p, b)]); t = Math.max(t, q); }
  if (t < b) out.push([t, b]);
  return out;
}

function moulding(F: Face, m: Mat, c: number, a: number, b: number, y: number, h: number, d: number) {
  if (b - a < 0.02) return;
  F.flat(m, c, a, b, y, y + h, d);
  const z = F.sg > 0 ? F.z : F.z - d;
  F.M.quad(m, c, [a, y, z], [b - a, 0, 0], [0, 0, d], undefined, 1.25);
  F.M.quad(m, c, [a, y + h, z + d], [b - a, 0, 0], [0, 0, -d]);
}

function coat(F: Face, w: Wall, H: number, e: number, m: Mat, c: number, lo: number, hi: number, off: number, tile = 0, run?: Run) {
  const piece = (p: number, q: number, y0: number, y1: number) => {
    y0 = Math.max(y0, lo); y1 = Math.min(y1, hi);
    if (tile) {
      if (y1 - y0 < 0.01 || q - p < 0.01) return;
      const top = y1 < hi - 0.01 && y1 >= 0.5 ? y1 : hi, k = tile / top, x0 = (F.sg > 0 ? p : -q) + (run?.shift ?? 0);
      const lay = (a: number, b: number, k0: number, k1: number) => { if (b - a > 0.005) F.flat(m, c, p, q, a, b, off, k0, k1, [x0, a * k, x0 + q - p, b * k]); };
      const mid = clamp(0.5, y0, y1);
      lay(y0, mid, 0.8, 1); lay(mid, y1, 1, 1);
      return;
    }
    if (y1 - y0 < 0.01 || q - p < 0.01) return;
    const mid = clamp(0.6, y0, y1), top = clamp(H - 0.5, mid, y1);
    F.flat(m, c, p, q, y0, mid, off, 0.78, 1);
    F.flat(m, c, p, q, mid, top, off);
    F.flat(m, c, p, q, top, y1, off, 1, 0.82);
  };
  let t = run?.lo ?? e;
  for (const k of w.cuts.slice().sort((m, n) => m.t0 - n.t0)) {
    if (k.t1 <= t) continue;
    piece(t, Math.max(t, k.t0), 0, H);
    piece(Math.max(t, k.t0), k.t1, 0, k.y0); piece(Math.max(t, k.t0), k.t1, k.y1, H);
    t = k.t1;
  }
  piece(t, run?.hi ?? w.len - e, 0, H);
}

const UTILITY = new Set<RoomType>(['storage', 'workshop', 'commercial_kitchen', 'fitness', 'lab', 'studio', 'restroom']);
const trimMat = (c: number): Mat => (woody(c) ? 'wood' : 'wall_paint');

interface Hung { it: Item; y0: number; y1: number; mirror: boolean }
const hungIn = new WeakMap<Plan, Map<number, Hung[]>>();
const LOOSE = /lamp|computer|laptop|toaster|microwave|counter_top|glassware|microscope|oscilloscope|printer/;
function hungOn(plan: Plan, r: PRoom): Hung[] {
  let m = hungIn.get(plan);
  if (!m) {
    hungIn.set(plan, (m = new Map()));
    for (const it of plan.items ?? []) {
      const name = `${it.kind} ${it.src ?? ''} ${it.model ?? ''}`;
      let q: Hung;
      if ((it.kind === 'sink' || it.kind === 'vanity') && it.y < 0.4 && it.h >= 1.5 && /vanity|mirror/.test(name)) q = { it, y0: it.y + it.h * 0.54, y1: it.y + it.h, mirror: true };
      else if (it.y >= 0.4 && it.y <= 2.8 && Math.min(it.w, it.d) <= 0.35 && Math.max(it.w, it.d) >= 0.15 && !LOOSE.test(name)) q = { it, y0: it.y, y1: it.y + it.h, mirror: /mirror/.test(name) };
      else continue;
      const l = m.get(it.room);
      if (l) l.push(q); else m.set(it.room, [q]);
    }
  }
  return m.get(r.i) ?? [];
}

function covers(it: Item, wall: Wall, sg: number, e: number): [number, number] | undefined {
  const dx = it.x - wall.a[0], dz = it.z - wall.a[1], off = (-wall.dz * dx + wall.dx * dz) * sg - e, t = dx * wall.dx + dz * wall.dz;
  const c = Math.abs(Math.cos(it.yaw) * wall.dx - Math.sin(it.yaw) * wall.dz), along = (c * it.w + (1 - c) * it.d) / 2, deep = (c * it.d + (1 - c) * it.w) / 2;
  if (it.y < 0.4 && c < 0.9) return undefined;
  if (off - deep > 0.15 || off < -0.1 || t + along < 0 || t - along > wall.len) return undefined;
  return [t - along - 0.02, t + along + 0.02];
}

function lift(it: Item, wall: Wall, sg: number, e: number, off: number) {
  if (it.y < 0.4 || it.d > 0.06 || it.solid) return;
  const nx = -wall.dz * sg, nz = wall.dx * sg, gap = off + 0.008 - ((it.x - wall.a[0]) * nx + (it.z - wall.a[1]) * nz - e - it.d / 2);
  if (gap > 0) { it.x += nx * gap; it.z += nz * gap; }
}

function drawRoom(st: Stage, r: PRoom, w: Worn) {
  const { M, plan } = st, s = w.set, H = r.h;
  let ws = s.wainscot;
  const things = ws || s.trim.picture || w.accent ? hungOn(plan, r) : [];
  if (ws && w.band && (s.type === 'restroom' || s.type === 'bathroom')) {
    const top = ws.height + 0.05;
    const low = Math.min(Infinity, ...things.filter((q) => q.mirror && q.y0 < top).map((q) => q.y0));
    if (low >= 0.95 && low < top) ws = { ...ws, height: low - 0.06 };
  }
  const hung = !!w.auto && !!w.fin && detailCeiling(st, r, s.type, st.fin?.[r.i] ?? w.fin);
  for (const wall of r.walls) {
    if (wall.gap || w.skip?.has(wall)) continue;
    const sg = wall.left === r.i ? 1 : -1, e = wall.left < 0 || wall.right < 0 ? 0 : HALF;
    M.place(wall.a[0], 0, wall.a[1], Math.atan2(-wall.dz, wall.dx));
    const run = runsOf(plan)?.run(wall, r), t0 = run?.lo ?? e, t1 = run?.hi ?? wall.len - e;
    const F = new Face(M, sg * e, sg), runs = (y0: number, y1: number) => free(t0, t1, wall.cuts.filter((k) => k.y0 < y1 && k.y1 > y0).map((k) => [k.t0, k.t1]));
    const on = things.flatMap((q) => { const c = covers(q.it, wall, sg, e); return c ? [{ ...q, c }] : []; });
    const clear = (y0: number, y1: number, pad = 0) => free(t0, t1, [...wall.cuts.filter((k) => k.y0 < y1 && k.y1 > y0 - pad).map((k): [number, number] => [k.t0 - (pad ? 0.1 : 0), k.t1 + (pad ? 0.1 : 0)]), ...on.filter((q) => q.y0 < y1 && q.y1 > y0).map((q) => q.c)]);
    const clad = w.kit.has('wall_panel') && (w.wear.accent ?? accentWall(r)?.w) === wall;
    const base = s.baseboard.height;
    const part = w.auto === 'part';
    if (w.accent?.w === wall) {
      const lo = w.band && ws ? ws.height : base;
      coat(F, wall, H, e, w.accent.mat, w.accent.c, lo, H, 0.003);
      for (const q of on) if (q.y1 > lo) lift(q.it, wall, sg, e, 0.003);
    }
    if (clad) continue;
    if (!part && !w.kit.has('baseboard')) for (const [a, b] of runs(0, base)) moulding(F, trimMat(s.baseboard.colour), s.baseboard.colour, a, b, 0, base, 0.018);
    if (ws && w.band) {
      const spec = st.surf?.band?.(w.band.mat);
      const off = part ? 0.0025 : 0.004;
      coat(F, wall, H, e, w.band.mat, w.band.c, part ? 0.1 : base, ws.height, off, spec && !spec.pad ? spec.tile : 0, run);
      for (const q of on) if (q.y0 < ws.height) lift(q.it, wall, sg, e, off);
      for (const [a, b] of clear(ws.height - 0.03, ws.height + 0.04)) moulding(F, trimMat(ws.cap), ws.cap, a, b, ws.height - 0.025, 0.06, 0.025);
    } else if (ws?.kind === 'rail' && !w.kit.has('chair_rail')) {
      for (const [a, b] of clear(ws.height - 0.03, ws.height + 0.04)) moulding(F, trimMat(ws.cap), ws.cap, a, b, ws.height - 0.025, 0.06, 0.025);
    }
    const pic = s.trim.picture;
    if (pic && !hung && !st.low && H - pic > 0.3 && !w.kit.has('cornice')) for (const [a, b] of clear(pic - 0.02, pic + 0.1, 0.13)) moulding(F, trimMat(s.trim.colour), s.trim.colour, a, b, pic, 0.045, 0.02);
    if (!part && !st.low && s.style !== 'institutional' && !UTILITY.has(s.type)) for (const k of wall.cuts) {
      if (k.kind === 'open' || k.kind === 'exit' || H - k.y1 < 0.12 || (k.kind !== 'window' && r.look?.frame !== undefined)) continue;
      const other = plan.rooms[sg > 0 ? wall.right : wall.left];
      if (other?.kind === 'reserved') continue;
      const c = s.trim.colour, m = trimMat(c), t = 0.08;
      if (k.t0 - t < t0 || k.t1 + t > t1 || wall.cuts.some((q) => q !== k && q.t0 < k.t1 + t && q.t1 > k.t0 - t)) continue;
      if (cased(st, r, wall, k.t0, k.t1)) continue;
      F.bar(m, c, k.t0 - t, k.t0, k.y0, k.y1 - k.y0, 0.022); F.bar(m, c, k.t1, k.t1 + t, k.y0, k.y1 - k.y0, 0.022);
      F.bar(m, c, k.t0 - t, k.t1 + t, k.y1, t, 0.024);
    }
  }
  M.place();
  const I = s.inlay, b = r.inner, W = b.x1 - b.x0, D = b.z1 - b.z0;
  if (!I || !w.fin || Math.min(W, D) < 6 || W * D < 50) return;
  const quad = (m: Mat, c: number, x0: number, z0: number, x1: number, z1: number, y: number) => M.quad(m, c, [x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1]);
  const x0 = b.x0 + 0.7, x1 = b.x1 - 0.7, z0 = b.z0 + 0.7, z1 = b.z1 - 0.7, t = 0.18, m = w.fin.floor;
  quad(m, I.border, x0, z0, x1, z0 + t, 0.004); quad(m, I.border, x0, z1 - t, x1, z1, 0.004);
  quad(m, I.border, x0, z0 + t, x0 + t, z1 - t, 0.004); quad(m, I.border, x1 - t, z0 + t, x1, z1 - t, 0.004);
  if (I.rug === undefined || !w.rug || Math.min(W, D) < 6.5 || plan.items.some((i) => i.room === r.i && /rug|carpet/.test(i.kind))) return;
  const [cx, cz] = rCenter(b), hw = Math.min(W / 2 - 1.8, 5), hd = Math.min(D / 2 - 1.8, 5);
  quad(w.rug, shade(I.rug, 0.75), cx - hw, cz - hd, cx + hw, cz + hd, 0.006);
  quad(w.rug, I.rug, cx - hw + 0.2, cz - hd + 0.2, cx + hw - 0.2, cz + hd - 0.2, 0.008);
}

function cased(st: Stage, r: PRoom, w: Wall, t0: number, t1: number) {
  const kit = st.o.trim;
  if (!kit) return false;
  const mid = (t0 + t1) / 2, x = w.a[0] + w.dx * mid, z = w.a[1] + w.dz * mid;
  for (const [key, list] of kit.placed) {
    if (!/surround|casing|frame|architrave/.test(key)) continue;
    for (const i of list) if ((i.room === r.i || i.room === w.left || i.room === w.right) && Math.hypot(i.x - x, i.z - z) < 0.4) return true;
  }
  return false;
}

export function drawFinishSets(st: Stage, only?: Set<number>) {
  if (drawn.has(st.M)) return;
  drawn.add(st.M);
  for (const r of st.plan.rooms) {
    const w = worn.get(r);
    if (only && !only.has(r.i)) continue;
    if (w?.fin && w.auto !== 'part') try { drawRoom(st, r, w); } catch (err) { console.warn('[interiors] finish set', err); }
  }
  st.M.place();
  now = undefined;
  marks.set(st.M, new Map([...st.M.bufs].map(([m, b]) => [m, b.idx.length])));
}

const marks = new WeakMap<Mesher, Map<Mat, number>>();

export function drawAdditions(st: Stage) {
  const mark = marks.get(st.M);
  if (!mark) return;
  marks.delete(st.M);
  const todo = st.plan.rooms.filter((r) => worn.get(r)?.auto === 'part');
  if (!todo.length) return;
  const seen = new Map<number, { low: Map<Wall, number>; high: Set<Wall> }>();
  for (const r of todo) seen.set(r.i, { low: new Map(), high: new Set() });
  for (const [m, b] of st.M.bufs) {
    if (m === 'glow' || m === 'glass' || m === 'sign') continue;
    const P = b.pos, N = b.nor, I = b.idx;
    for (let k = mark.get(m) ?? 0; k + 2 < I.length; k += 3) {
      const a = I[k] * 3, c = I[k + 1] * 3, d = I[k + 2] * 3;
      if (Math.abs(N[a + 1]) > 0.2) continue;
      const y0 = Math.min(P[a + 1], P[c + 1], P[d + 1]), y1 = Math.max(P[a + 1], P[c + 1], P[d + 1]);
      if (y1 - y0 < 0.25 || y0 > 1.7) continue;
      const x = (P[a] + P[c] + P[d]) / 3, z = (P[a + 2] + P[c + 2] + P[d + 2]) / 3, nx = N[a], nz = N[a + 2];
      const i = st.plan.roomAt(x + nx * 0.4, z + nz * 0.4), S = seen.get(i);
      if (!S) continue;
      const len = Math.hypot(Math.max(P[a], P[c], P[d]) - Math.min(P[a], P[c], P[d]), Math.max(P[a + 2], P[c + 2], P[d + 2]) - Math.min(P[a + 2], P[c + 2], P[d + 2]));
      if (len < 0.3) continue;
      for (const w of st.plan.rooms[i].walls) {
        const sg = w.left === i ? 1 : -1, off = ((x - w.a[0]) * -w.dz + (z - w.a[1]) * w.dx) * sg, t = (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
        if (off < -0.01 || off > HALF + 0.08 || t < 0 || t > w.len || (-w.dz * nx + w.dx * nz) * sg < 0.9) continue;
        if (y0 < 0.7 && y1 > 0.45) S.low.set(w, (S.low.get(w) ?? 0) + len / 2);
        if (y1 > 1.2) S.high.add(w);
        break;
      }
    }
  }
  for (const r of todo) {
    const w = worn.get(r)!, S = seen.get(r.i)!;
    let low = 0;
    for (const [wall, n] of S.low) if (!S.high.has(wall)) low += n;
    if (low > 1.5 || (S.high.size > 1 && S.low.size > 1)) {
      w.set = { ...w.set, trim: { ...w.set.trim, picture: undefined } }; w.band = undefined; w.set = { ...w.set, wainscot: undefined }; }
    if (S.high.size) { w.accent = undefined; w.skip = S.high; }
    if (w.band || w.accent || w.set.trim.picture || !st.low) try { drawRoom(st, r, w); } catch (err) { console.warn('[interiors] finish set', err); }
  }
  st.M.place();
}
