import { noteSide, trueWindows } from './realism/fvl/true-windows/apply.ts';
import type { TrueDress, TrueLayout } from './realism/fvl/true-windows/layout.ts';
import { mull, type Mulled } from './realism/fvl/depth-geo/mulled.ts';
import { tonedRoof, trueSurface } from './realism/fvl/true-roofs/true-roofs.ts';
import { Color, SRGBColorSpace } from 'three';
import type { Building, Facade, Roof } from '../../core/data.ts';
import { absent, trusted } from './fields.ts';
import { holdHome, settleMulled, withHomes, type Sashes } from './realism/fvl/depth-geo/homes.ts';
import { SURF, moreBrick, isBrick, isStone, mixc, shade, type Surf } from './mesh.ts';
import { fitBetween, record, slabOf, type Slab } from './realism/facades-relief.ts';
import { carries, carry, pinOf } from './realism/mf-palette.ts';
import { roofShape, skirtOf } from './roof.ts';

export type Arch = 'georgian' | 'classical' | 'gothic' | 'modern' | 'midcentury' | 'brutalist' | 'dorm' | 'apartment' | 'tower' | 'storefront' | 'strip' | 'house' | 'parking' | 'utility' | 'shed' | 'arena' | 'greenhouse' | 'canopy';

export const MODE = { none: 0, punched: 1, arched: 2, pointed: 3, ribbon: 4, curtain: 5, store: 6, parking: 7, round: 8 } as const;
export const ROOM = { office: 0, home: 1, shop: 2, hall: 3 } as const;
export const TRIM = { sill: 1, lintel: 2, keystone: 4, surround: 8, shutters: 16, spandrel: 32, transom: 64,   rail: 128} as const;

export interface Win {
  mode: number; floorH: number; w: number; h: number; sill: number; recess: number;
  cols: number; rows: number; trim: number; trimBits: number; frame: number; frameW: number;
  seed: number; lit: number; room: number; band: number; glass: number; group: number; shutter: number; accent: number;
  lift?: number;
  fit?: number;
  uneven?: number;
  base?: number;
  keep?: boolean;
  barred?: boolean;
  mulled?: Mulled;
  verified?: TrueLayout;
  dressed?: TrueDress;
  deep?: boolean;
  splay?: number;
  slab?: Slab;
  cut?: number;
  sashes?: Sashes;
}

export interface Zone { wall: Surf; win: Win; bay: number; h: number; bays?: number; second?: Style['second'];   frontOnly: boolean;   street?: boolean;   pattern: string;   glass?: number }

export interface Style {
  exact: boolean;
  pattern: string;
  glass?: number;
  bays?: number;
  trimGiven: boolean;
  top?: Zone;
  baseCourse: boolean;
  second?: { wall: Surf; share: number };
  arch: Arch;
  wall: Surf; trim: Surf; plinth: Surf; roof: Surf; deck: Surf;
  win: Win; bay: number; margin: number;
  ground?: Zone;
  floorH: number; floors: number;
  spans?: number;
  plinthH: number; cornice: number; parapet: number; overhang: number; pitch: number;
  bands: boolean;
  door: 'portico' | 'arch' | 'canopy' | 'porch' | 'stoop' | 'store' | 'flush' | 'garage' | 'surround' | 'recess' | 'vestibule' | 'awning';
  doorColor: number; steps: number;
  feat: Set<string>;
  accent: number;
  awning: number;
}

const MATS: [RegExp, number, number][] = [
  [/brick_?orange|orange_?(red_?)?brick/, SURF.brick_orange, 0xa1644b], [/brick_?deep_?red|deep_?red_?brick/, SURF.brick_deep_red, 0x6c3b31], [/brick_?(charcoal|gr[ae]y|black)|(charcoal|gr[ae]y|black)_?brick/, SURF.brick_charcoal, 0x4e4c4b],
  [/diaper/, SURF.brick_diaper, 0xa0634b], [/rough_?stone|rubble|field_?stone/, SURF.stone_rough, 0xaca28f], [/split_?face/, SURF.block_split, 0xa2998a], [/board_?form|concrete_?board/, SURF.concrete_board, 0xa6a198],
  [/^(louvers?|louvres?)(_metal)?$/, SURF.louver, 0x9a9ea0], [/curtain_?wall_?grid/, SURF.glass_grid, 0x54616a], [/translucent|kalwall/, SURF.panel_translucent, 0xcdd4d4], [/solar|photovoltaic/, SURF.solar, 0x414752],
  [/spandrel_?ribbed|ribbed_?(spandrel|metal|panel)/, SURF.panel_ribbed, 0xc0c4c6], [/wood_?slat/, SURF.wood_slat, 0x947451], [/timber_?framing/, SURF.stucco_timber, 0xb8ae9b],
  [/(brown|dark).*brick|brick_?(brown|dark)/, SURF.brick2, 0x6e4a3a], [/(tan|buff|yellow|cream|beige).*brick|brick_?(tan|buff|yellow|cream)/, SURF.brick3, 0xb09a7a], [/painted_?brick/, SURF.brick_painted, 0xc8c0b0],
  [/brick|masonry/, SURF.brick, 0x8c4a38], [/limestone|cast_?stone/, SURF.stone, 0xcfc4ab], [/sandstone|brownstone/, SURF.sandstone, 0x9a6a52],
  [/granite/, SURF.stone_granite, 0x8d8a86], [/marble/, SURF.stone, 0xdcd8d0], [/stone/, SURF.stone, 0xb5a88f],
  [/terra_?cotta/, SURF.terracotta, 0xc4a484], [/concrete_?tile/, SURF.tile, 0x6e6862], [/precast/, SURF.concrete_precast, 0xb8b1a4], [/block|cmu/, SURF.block, 0xa8a398], [/concrete|^cement$/, SURF.concrete, 0xa39e94],
  [/stucco|eifs|plaster/, SURF.stucco, 0xcbbfa8], [/half_?timber/, SURF.stucco_timber, 0xb8ae9b], [/wood_?sh(ingle|ake)/, SURF.shingle_wood, 0x7b5f4b], [/siding|clapboard|fiber_?cement|vinyl/, SURF.siding, 0xc9c2b0], 
  [/corrugated/, SURF.metal_corrugated, 0x9a9c9c], [/composite|rainscreen/, SURF.panel_composite, 0x8a8d90], [/metal_?panel|panel|alumin/, SURF.panel, 0x9da1a4],
  [/glass_?dark/, SURF.glass, 0x2c3a44], [/glass|curtain|glaz/, SURF.glass, 0x4a6272],
  [/slate/, SURF.slate, 0x4d5558], [/shingle|asphalt/, SURF.shingle, 0x5a5654], [/clay|roof_?tile|^tile/, SURF.tile, 0x9a4e36],
  [/copper|patina/, SURF.copper, 0x6f9a88], [/seam|roof_?metal|^metal$|steel_?roof/, SURF.seam, 0x7d8388], [/gravel|built_?up/, SURF.gravel, 0x8a857c],
  [/membrane_?dark|tar/, SURF.membrane, 0x55565a], [/membrane_?white/, SURF.membrane, 0xc8c8c4], [/membrane|rubber|epdm|tpo/, SURF.membrane, 0xa9a8a3], [/green|grass|sedum/, SURF.foliage, 0x5d6e3c],
  [/wood|timber/, SURF.wood, 0x7a5a40], [/steel|iron/, SURF.metal, 0x5c6064], [/paint/, SURF.plain, 0xd8d4ca], [/fabric|canvas/, SURF.plain, 0x6a3a34],
];

const tmp = new Color();
const colors = new Map<string, number | undefined>();
export function parseColor(s: string | undefined): number | undefined {
  if (!s || typeof s !== 'string') return undefined;
  let c = colors.get(s);
  if (c === undefined && !colors.has(s)) { c = readColor(s); if (colors.size < 50000) colors.set(s, c); }
  return c;
}
function readColor(s: string): number | undefined {
  const m = /^#?([0-9a-f]{6})$/i.exec(s.trim());
  if (m) return parseInt(m[1], 16);
  tmp.setRGB(-1, -1, -1);
  tmp.setStyle(s.trim(), SRGBColorSpace);
  return tmp.r < 0 ? undefined : tmp.getHex();
}
const matched = new Map<string, (typeof MATS)[number] | undefined>();
const match = (key: string | undefined) => {
  if (typeof key !== 'string') return undefined;
  let hit = matched.get(key);
  if (hit === undefined && !matched.has(key)) { const k = norm(key); matched.set(key, (hit = k ? MATS.find(([re]) => re.test(k)) : undefined)); }
  return hit;
};

export function surfacesIn(v: unknown, out = new Set<number>()): Set<number> {
  if (Array.isArray(v)) { for (const x of v) surfacesIn(x, out); return out; }
  if (!v || typeof v !== 'object') return out;
  const id = (v as { id?: unknown }).id;
  if (dedicated.length && typeof id === 'string' && id !== owner && dedicated.some((d) => d.buildings.includes(id))) return within(id, () => surfacesIn(v, out));
  for (const k in v) {
    const x = (v as Record<string, unknown>)[k];
    if (x && typeof x === 'object') { if (k !== 'polygon' && k !== 'provenance' && k !== 'signs' && k !== 'at') surfacesIn(x, out); }
    else if (typeof x === 'string' && (k === 'material' || k === 'trimMaterial')) {
      const own = dedicated.length ? scoped(norm(x)) : undefined;
      const s = pinOf(x)?.like ?? own?.surf.s ?? (match(x) ?? match(lookup.fn?.(x)?.key))?.[1];
      if (s !== undefined) out.add(s);
    }
  }
  return out;
}

const norm = (key: string | undefined) => (typeof key === 'string' ? key : '').toLowerCase().replace(/[\s-]/g, '_');

export interface Dedicated { names: string[]; buildings: readonly string[]; surf: Surf }
const dedicated: Dedicated[] = [];
const STANDS_FOR: Record<string, RegExp> = { spandrel_ribbed: /^(metal_panel|corrugated(_metal)?)$/, board_formed_concrete: /^concrete$/ };
let owner = '';
const DEDICATED0 = Object.keys(SURF).length;
export function dedicate(list: { name: string; aliases: readonly string[]; buildings: readonly string[]; key: string; color: number }[]) {
  dedicated.length = 0; moreBrick.clear();
  let next = DEDICATED0;
  for (const o of list.slice(0, 120)) {
    const k = norm(o.name);
    dedicated.push({ names: [k, ...o.aliases.map(norm)], buildings: o.buildings, surf: { s: match(k)?.[1] ?? next++, c: o.color } });
    const s = dedicated[dedicated.length - 1].surf.s;
    if (/brick/.test(o.key) && s >= DEDICATED0) moreBrick.add(s);
  }
  return dedicated;
}
export function within<T>(id: string, f: () => T): T { const prev = owner; owner = id; try { return f(); } finally { owner = prev; } }
const scoped = (k: string) => dedicated.find((d) => d.buildings.includes(owner) && (d.names.includes(k) || STANDS_FOR[d.names[0]]?.test(k))) ?? dedicated.find((d) => d.names[0] === k);
export const dedicatedName = (s: number) => dedicated.find((d) => d.surf.s === s)?.names[0];

export function material(key: string | undefined, color: string | undefined, fb: Surf): Surf {
  const k = typeof key === 'string' ? key : '';
  const pin = pinOf(k);
  if (pin) return carry(owner, pin, parseColor(color));
  const own = k && dedicated.length ? scoped(norm(k)) : undefined;
  if (own) return { s: own.surf.s, c: parseColor(color) ?? own.surf.c };
  const hit = match(k);
  if (hit) return { s: hit[1], c: parseColor(color) ?? hit[2] };
  const alias = k ? lookup.fn?.(norm(k)) : undefined;
  if (alias && alias.key !== norm(k)) return material(alias.key, color ?? `#${alias.c.toString(16).padStart(6, '0')}`, fb);
  return { s: fb.s, c: parseColor(color) ?? fb.c };
}
export const lookup: { fn?: (k: string) => { key: string; c: number } | undefined } = {};

function bond(w: Surf): Surf {
  if (w.s !== S.brick || carries(owner, w.s)) return w;
  const r = (w.c >> 16) & 255, g = (w.c >> 8) & 255, b = w.c & 255;
  return g > 125 || r - b < 30 ? { s: S.brick3, c: w.c } : w;
}
function tone(c: number, keep: number, lo: number, hi: number, gain: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, l = r * 0.3 + g * 0.59 + b * 0.11;
  const k = Math.min(hi, Math.max(lo, l * gain)) / Math.max(l, 1);
  const f = (v: number, sh: number) => Math.min(255, Math.round((l + (v - l) * keep) * k)) << sh;
  return f(r, 16) | f(g, 8) | f(b, 0);
}

const FEATS: [string, RegExp][] = [
  ['quoins', /quoin/], ['pilasters', /pilaster|engaged/], ['piers', /^piers?$/], ['columns', /columns|portico|temple.?front/], ['colonnade', /colonnade/], ['crenellation', /crenell|battlement/], ['fire_escape', /fire.?escape/], ['canopy', /^(entrance_)?canopy$/], ['pediment', /pediment/],
  ['balconies', /balcon/], ['awnings', /awning/], ['belt', /belt|string.?course|banding|horizontal.?band/], ['timber', /half.?timber/], ['surround', /full.?surround|stone.?surround|archivolt/], ['shutters', /shutter/], ['dormers', /dormer/],
  ['chimney', /chimney/], ['cupola', /cupola/], ['steeple', /steeple|spire/], ['fins', /(^|_)fins?($|_)|brise|sunshade|sun_shade/],
  ['cornice', /cornice|corbel|dentil/], ['balustrade', /balustrade/], ['solar', /solar|photovolt/], ['skylight', /skylight|clerestory/],
  ['penthouse', /penthouse/], ['stacks', /exhaust|stacks|smokestack|fume/], ['porch', /porch/],
  ['brackets', /bracket|rafter/], ['bay_window', /bay.?window|oriel/], ['pilotis', /pilotis/], ['no_sign', /no.?sign/], ['no_porch', /no.?porch/], ['no_cornice', /no.?cornice/], ['no_clutter', /no.?(clutter|hvac)/],
  ['arcade', /arcade/], ['storefront', /storefront|ground.?floor.?retail/], ['ac', /window.?(ac|a\/c|unit|air)|through.?wall|wall.?sleeve|ptac/], ['keystone', /keystone/], ['lintel', /lintel|stone.?head/],
];
const featsOf = new Map<string, string[]>();
export function features(list: unknown): Set<string> {
  const out = new Set<string>();
  if (Array.isArray(list)) for (const f of list) {
    const raw = String(f);
    let hit = featsOf.get(raw);
    if (!hit) {
      const s = raw.toLowerCase().replace(/[\s-]+/g, '_'), no = /^no[ _]/.test(s);
      featsOf.set(raw, (hit = FEATS.filter(([k, re]) => (!no || k.startsWith('no_')) && re.test(s)).map(([k]) => k)));
    }
    for (const k of hit) out.add(k);
  }
  return out;
}

const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length) % a.length];

const WINDOW_KEYS = ['windowWidth', 'windowHeight', 'sillHeight', 'bayWidth', 'glazing', 'groupSize', 'widthIsGroup', 'bays', 'muntins', 'surround', 'shutterColor', 'spandrelColor', 'recessDepth', 'recessSplay', 'slabBand'] as const;
export const hasWindows = (f: Partial<Facade> | undefined) => !!f && !!(f.windowStyle || f.windowWidth || f.windowHeight || f.bayWidth || f.bays || f.glazing !== undefined);

export const isGeneric = (b: Building) => !hasWindows(b.facade) && !hasWindows(b.facade?.ground);

export function overlaySide(base: Partial<Facade>, o: Partial<Facade>): Partial<Facade> {
  const f = overlay(base, o);
  if (hasWindows(o) && !o.features && Array.isArray(f.features)) f.features = f.features.filter((x) => !/shutter/.test(x));
  return noteSide(f, base, o);
}

export function overlay(base: Partial<Facade>, o: Partial<Facade>): Partial<Facade> {
  const f: Partial<Facade> = { ...base };
  delete f.sides; delete f.bays; delete f.floors;
  const swap = !!o.material && o.material !== base.material, glassy = isGlassy;
  if (swap) {
    delete f.color; delete f.ground; delete f.top; delete f.accent;
    if (o.trimMaterial === undefined && glassy(base.material)) { delete f.trimMaterial; delete f.trimColor; }
    if (glassy(base.material) && !glassy(o.material) && /curtain/.test(base.windowStyle ?? '')) { delete f.windowStyle; for (const k of WINDOW_KEYS) delete f[k]; }
  }
  if (o.trimMaterial && o.trimMaterial !== base.trimMaterial) delete f.trimColor;
  const glassSwap = swap && glassy(o.material), glass = glassSwap && !o.windowStyle;
  if (glass || (o.windowStyle && o.windowStyle !== base.windowStyle)) for (const k of WINDOW_KEYS) if (k !== 'shutterColor') delete f[k];
  if (glassSwap) delete f.glassColor;
  if (glass) delete f.windowStyle;
  if (o.windowStyle && o.windowStyle !== 'storefront' && Array.isArray(base.features)) f.features = base.features.filter((x) => x !== 'storefront' && x !== 'arcade');
  if (o.windowStyle === 'none') for (const k of ['ground', 'top'] as const) if (f[k]) f[k] = { ...f[k], windowStyle: 'none' };
  return Object.assign(f, o);
}

export const isGlassy = (m?: string) => /glass|curtain/.test(m ?? '') && !/curtain_?wall_?grid/.test(m ?? '');

const NO_SHOPS = /hospital|medical|clinic|office|hotel|motel/;
const HOTEL = /hotel|motel/;
export const isHotel = (b: Building) => HOTEL.test(b.kind ?? '');

export function archetype(b: Building, f: Partial<Facade>, area: number, height: number): Arch {
  const k = (b.kind ?? '').toLowerCase(), st = (b.style ?? '').toLowerCase(), y = b.yearBuilt ?? 0;
  const mat = (f.material ?? '').toLowerCase(), ws = (f.windowStyle ?? '').toLowerCase(), name = (b.name ?? '').toLowerCase();
  const glassy = isGlassy(mat) || /curtain/.test(ws);
  const roof = roofShape(b.roof?.shape), pitched = roof === 'hipped' || roof === 'gabled';
  if (/greenhouse/.test(k) || (/greenhouse/.test(name) && !/lab/.test(name) && height < 8 && (!mat || glassy)) || (isGlassy(b.roof?.material) && glassy && height < 10)) return 'greenhouse';
  if (/canopy|^roof$|carport|shelter|gazebo/.test(k)) return 'canopy';
  if (/parking|car_?park/.test(k)) return 'parking';
  const trad = /georgian|colonial|federal|jeffersonian/.test(st), classic = /classic|beaux|renaissance|palladian|greek.?revival/.test(st), goth = /gothic|romanesque|tudor|richardsonian|jacob|english/.test(st);
  if (/shed|garage|barn|outbuilding/.test(k) && area < 600) return 'shed';
  if (/stadium|arena|athletic|sport|gym/.test(k) && !(y && y < 1946) && !(trad || classic || goth)) return area < 600 && height < 7 ? 'utility' : 'arena';
  const survey = !!ws && ws !== 'storefront';
  if (/utility|industrial|warehouse|agricultur|service|garage|barn/.test(k) || /utilitarian|industrial|agricultural/.test(st)) return area < 110 && !b.name ? 'shed' : 'utility';
  if (k === 'academic' && /\bbarn\b|waste|storage/.test(name)) return 'utility';
  if (k === 'academic' && !b.name && area < 500 && !pitched && height < 8) return area < 60 ? 'shed' : 'utility';
  if (/greek|frat|soror/.test(k + st) && area > 250 && (pitched && !/modern|contemp/.test(st))) return goth ? 'gothic' : classic ? 'classical' : 'georgian';
  const greek = /resid|house|dorm/.test(k) && GREEK_RE.test(name) && area > 250 && height > 6.5;
  if (greek && (!st) && !glassy && y < 1960) return 'georgian';
  if ((/house|detached|townhouse|bungalow/.test(k) && !/greek|frat/.test(k)) || /four.?square|bungalow|ranch|prairie|craftsman|arts.and.crafts|queen.?anne|cape.?cod|residential.?vernacular/.test(st)) return area > 700 ? (goth ? 'gothic' : trad ? 'georgian' : 'apartment') : 'house';
  const office = NO_SHOPS.test(k);
  const res = /resid|apart|condo/.test(k) && !/residence_hall/.test(k);
  if (!(k === 'academic' && (trad || classic || goth) && mat && !/siding/.test(mat)) && (res || k === 'academic') && area < (res ? 280 : 450) && height <= 10 && (res ? roof !== 'flat' || /siding/.test(mat) : /siding/.test(mat))) return 'house';
  if (/relig|church|chapel/.test(k)) return goth ? 'gothic' : trad ? 'georgian' : classic ? 'classical' : /modern|contemp|brutal/.test(st) || y > 1950 ? 'midcentury' : 'gothic';
  if (goth) return 'gothic';
  if (trad) return 'georgian';
  if (classic) return 'classical';
  if (/brutal/.test(st)) return 'brutalist';
  if (k === 'academic' && !st && area > 2000 && /recreation|indoor|tennis|basketball|fieldhouse|field house|natatorium/.test(name) && !survey) return 'arena';
  if (k === 'commercial' && /contemp/.test(st) && survey && height > 7 && !f.features?.includes('storefront')) return 'modern';
  if (/dorm|residence_hall|greek|frat|soror/.test(k)) {
    if (/modern|international|mid.?century/.test(st)) return 'dorm';
    if (glassy || /contemp|postmodern/.test(st) || y >= 1990) return 'tower';
    if (/modern|international/.test(st)) return 'dorm';
    if (pitched && /brick|^$/.test(mat)) return 'georgian';
    return y && y < 1946 ? 'georgian' : 'dorm';
  }
  if (res || /mixed/.test(k)) {
    if (/garden|mid.?century/.test(st)) return 'apartment';
    if (height > 24 || /contemp|podium|postmodern/.test(st) || y >= 2000) return 'tower';
    return 'apartment';
  }
  if (HOTEL.test(k)) return /contemp|international|postmodern/.test(st) ? (glassy ? 'modern' : 'tower') : height > 20 || (y >= 1995 && height > 10) ? 'tower' : 'apartment';
  if (/commerc|retail|shop|store|restaurant|^bar/.test(k) || (!office && /commercial|chain/.test(st))) {
    if (/garden|mid.?century.?apartment/.test(st)) return 'apartment';
    if (/strip|chain/.test(st) || (height < 7.5 && area > 1800 && !/vernacular/.test(st))) return 'strip';
    if (glassy) return 'modern';
    if (height > 17) return 'tower';
    return 'storefront';
  }
  if (/garden|mid.?century.?apartment/.test(st)) return 'apartment';
  if (glassy) return 'modern';
  if ((!st || st === 'other') && pitched && /brick|^$/.test(mat) && y >= 1905) return 'georgian';
  if (/contemp|international|postmodern/.test(st)) return 'modern';
  if (/italianate|victorian|second.?empire|chateau|french/.test(st)) return 'georgian';
  if (/modern|deco|mid.?century/.test(st)) return 'midcentury';
  if (/spanish|mediterranean/.test(st)) return 'classical';
  if (y >= 1990) return 'modern';
  if (y >= 1946) return 'midcentury';
  if (y) return /limestone|stone/.test(mat) ? 'classical' : 'georgian';
  if ((k === 'other' || k === 'academic') && !b.name) return area < 60 ? 'shed' : area < 300 && roof !== 'flat' ? 'house' : 'midcentury';
  if (/concrete/.test(mat)) return 'brutalist';
  if (/metal|panel/.test(mat) || /ribbon/.test(ws)) return 'midcentury';
  if (/limestone/.test(mat)) return 'classical';
  if (/stucco/.test(mat)) return 'midcentury';
  if (isGeneric(b) || /other|dining/.test(k) || Array.isArray(b.provenance?.inferred)) return pitched ? 'georgian' : 'midcentury';
  if (/lab|research|science/.test(k + name) && roof === 'flat' && !/brick/.test(mat)) return 'modern';
  return 'georgian';
}

const GREEK = '(alpha|beta|gamma|delta|epsilon|zeta|theta|iota|kappa|lambda|sigma|phi|chi|psi|omega|tau|pi|xi|upsilon|zeta)';
const GREEK_RE = new RegExp(`fraternity|sorority|^${GREEK} ${GREEK}\\b`);

export const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : undefined);
const num0 = (v: unknown, hi: number) => (v === 0 ? 0 : num(v, 0, hi));

interface Base { wall: [number, number]; trim: [number, number]; floor: number; bay: number; w: number; h: number; sill: number; mode: number; cols: number; rows: number; bits: number; frame: number; recess: number; room: number; lit: number }

const S = SURF, T = TRIM, M = MODE;
const BASE: Record<Arch, Base> = {
  georgian: { wall: [S.brick, 0x86503f], trim: [S.stone, 0xd2c7ae], floor: 4.2, bay: 3.6, w: 1.45, h: 2.5, sill: 0.95, mode: M.punched, cols: 3, rows: 5, bits: T.sill | T.lintel | T.keystone, frame: 0xdedad0, recess: 0.28, room: ROOM.office, lit: 0.4 },
  classical: { wall: [S.stone, 0xcbbfa5], trim: [S.stone, 0xd8ceb8], floor: 4.4, bay: 4, w: 1.7, h: 2.7, sill: 1, mode: M.punched, cols: 2, rows: 4, bits: T.sill | T.surround | T.lintel, frame: 0x3e3a34, recess: 0.3, room: ROOM.office, lit: 0.4 },
  gothic: { wall: [S.brick, 0x7e4234], trim: [S.stone, 0xb9a88c], floor: 4.3, bay: 4.2, w: 2.2, h: 2.6, sill: 1, mode: M.arched, cols: 2, rows: 3, bits: T.sill | T.surround, frame: 0x3a332c, recess: 0.32, room: ROOM.hall, lit: 0.25 },
  modern: { wall: [S.panel, 0xa7aaab], trim: [S.metal, 0x5d6266], floor: 4.3, bay: 1.6, w: 1.6, h: 3.3, sill: 0.5, mode: M.curtain, cols: 1, rows: 2, bits: 0, frame: 0x8d9296, recess: 0.06, room: ROOM.office, lit: 0.4 },
  midcentury: { wall: [S.brick, 0x8f5440], trim: [S.concrete, 0xc2bbae], floor: 3.9, bay: 3.2, w: 2.4, h: 1.8, sill: 0.95, mode: M.punched, cols: 3, rows: 1, bits: T.sill | T.transom, frame: 0x9a9c9c, recess: 0.24, room: ROOM.office, lit: 0.4 },
  brutalist: { wall: [S.concrete, 0xa69f92], trim: [S.concrete, 0x9d968a], floor: 4, bay: 3, w: 1.3, h: 2.4, sill: 0.8, mode: M.punched, cols: 1, rows: 2, bits: 0, frame: 0x2e2c2a, recess: 0.55, room: ROOM.office, lit: 0.28 },
  dorm: { wall: [S.brick, 0x8a4c3a], trim: [S.stone, 0xcfc6b2], floor: 3.1, bay: 3.5, w: 2.1, h: 1.5, sill: 0.85, mode: M.punched, cols: 3, rows: 2, bits: T.sill, frame: 0xd9d6cc, recess: 0.2, room: ROOM.home, lit: 0.55 },
  apartment: { wall: [S.brick, 0x93604a], trim: [S.concrete, 0xb9b2a5], floor: 3, bay: 3.6, w: 1.7, h: 1.4, sill: 0.9, mode: M.punched, cols: 2, rows: 1, bits: T.sill, frame: 0xd6d3ca, recess: 0.16, room: ROOM.home, lit: 0.5 },
  tower: { wall: [S.panel, 0x6f7377], trim: [S.metal, 0x3c3f42], floor: 3.2, bay: 3.4, w: 2.5, h: 2.3, sill: 0.5, mode: M.punched, cols: 3, rows: 1, bits: T.transom, frame: 0x2f3235, recess: 0.12, room: ROOM.home, lit: 0.5 },
  storefront: { wall: [S.brick, 0x8a4e3a], trim: [S.stone, 0xc4b9a2], floor: 3.7, bay: 3, w: 1.2, h: 2, sill: 0.85, mode: M.punched, cols: 1, rows: 2, bits: T.sill | T.lintel, frame: 0x2f3a33, recess: 0.16, room: ROOM.home, lit: 0.4 },
  strip: { wall: [S.stucco, 0xc2b6a0], trim: [S.plain, 0x6b5a4c], floor: 4.5, bay: 4, w: 2.4, h: 2.2, sill: 0.7, mode: M.punched, cols: 2, rows: 1, bits: T.transom, frame: 0x4a4a48, recess: 0.1, room: ROOM.shop, lit: 0.6 },
  house: { wall: [S.siding, 0xcfc8b6], trim: [S.plain, 0xe6e3da], floor: 3, bay: 3.3, w: 1, h: 1.5, sill: 0.85, mode: M.punched, cols: 1, rows: 2, bits: T.sill | T.surround, frame: 0xe0ddd4, recess: 0.1, room: ROOM.home, lit: 0.45 },
  parking: { wall: [S.concrete, 0xa8a296], trim: [S.concrete, 0xb3ada1], floor: 3.2, bay: 9, w: 8.3, h: 1.9, sill: 1.1, mode: M.parking, cols: 1, rows: 1, bits: 0, frame: 0x555555, recess: 0.45, room: ROOM.hall, lit: 1 },
  utility: { wall: [S.brick, 0x86604e], trim: [S.concrete, 0xa8a398], floor: 4.5, bay: 6, w: 2.4, h: 1.4, sill: 1.6, mode: M.punched, cols: 4, rows: 3, bits: T.sill, frame: 0x4c504e, recess: 0.15, room: ROOM.hall, lit: 0.15 },
  shed: { wall: [S.siding, 0xb8b2a4], trim: [S.plain, 0xdedad0], floor: 3, bay: 5, w: 0.9, h: 0.9, sill: 1.1, mode: M.none, cols: 1, rows: 1, bits: T.surround, frame: 0xdddddd, recess: 0.06, room: ROOM.home, lit: 0.1 },
  arena: { wall: [S.concrete, 0xb0a898], trim: [S.concrete, 0xc4bcac], floor: 6, bay: 7, w: 4, h: 2.4, sill: 2.6, mode: M.punched, cols: 4, rows: 1, bits: T.transom, frame: 0x3a3d40, recess: 0.3, room: ROOM.hall, lit: 0.4 },
  greenhouse: { wall: [S.glass, 0x8fa3a6], trim: [S.metal, 0xd0d2d0], floor: 4, bay: 1.2, w: 1.2, h: 3.6, sill: 0.3, mode: M.curtain, cols: 1, rows: 3, bits: 0, frame: 0xd8dad8, recess: 0.03, room: ROOM.hall, lit: 0.3 },
  canopy: { wall: [S.plain, 0xcccccc], trim: [S.metal, 0x777777], floor: 4, bay: 4, w: 1, h: 1, sill: 1, mode: M.none, cols: 1, rows: 1, bits: 0, frame: 0x777777, recess: 0.1, room: ROOM.hall, lit: 0 },
};

const SIDING = [0xd6d1c4, 0xc8bfa6, 0xa9b0ae, 0x8f9a86, 0xc9b48a, 0x7d8a96, 0xb7a898, 0x9c6f5c, 0xe0ddd4, 0x6f7a6c];
const lum = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;
const BRICK = [0x86503f, 0x7a4a3c, 0x94604a, 0x805244, 0x9a6a52, 0x6c463a, 0x8a5a48];
const ACCENT = [0x1f3b2e, 0x5a1f22, 0x1e2c44, 0x2a2a2c, 0x6b4a22, 0x24474a];

export interface StyleIn {
  b: Building; f: Partial<Facade>; roof: Roof | undefined; area: number; height: number; levels: number; grounded: boolean; shops: boolean; rng: () => number; seed: number; arch?: Arch;
  lead?: Style;
  fixedLevels?: boolean;
  side?: boolean;
  zone?: 'ground' | 'top';
  shopOnly?: boolean;
  derived?: boolean;
}

const SURROUNDS: Record<string, number> = { sill: T.sill, lintel: T.lintel, keystone: T.keystone, casing: T.surround, surround: T.surround, shutters: T.shutters, spandrel: T.spandrel, transom: T.transom };
const obj = (o: Partial<Facade> | undefined) => { if (o && typeof o === 'object') for (const _ in o) return o; return undefined; };
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const patterns = new Map<string, string>();
export function windowPattern(s: string | undefined): string {
  if (!s || typeof s !== 'string') return '';
  let p = patterns.get(s);
  if (p === undefined) patterns.set(s, (p = patternOf(s.toLowerCase())));
  return p;
}
function patternOf(k: string): string {
  if (/^(round|circle|circular|oculus|porthole|roundel)$/.test(k)) return 'round';
  if (/point|gothic|lancet/.test(k)) return 'pointed';
  if (/arch|arcade/.test(k)) return 'arched';
  if (/store|shop/.test(k)) return 'storefront';
  if (/ribbon|strip_?h|band/.test(k)) return 'ribbon';
  if (/curtain|glass/.test(k)) return 'curtain';
  if (/none|blank|solid/.test(k)) return 'none';
  if (/irregular/.test(k)) return 'irregular';
  if (/vertical/.test(k)) return 'vertical';
  if (/pair/.test(k)) return 'paired';
  if (/group/.test(k)) return 'grouped';
  if (/sparse/.test(k)) return 'sparse';
  return 'punched';
}
const MODE_NAME = ['none', 'punched', 'arched', 'pointed', 'ribbon', 'curtain', 'storefront', 'ribbon', 'round'];
const nameOf = (w: Win) => (w.mode === M.punched && w.group > 1 ? (w.group === 2 ? 'paired' : 'grouped') : w.mode === M.punched && w.trimBits & T.spandrel ? 'vertical' : MODE_NAME[w.mode]);

function storeys(i: StyleIn, arch: Arch, B: Base): number {
  const H = i.height, n = Math.round(i.levels) || 0, guess = Math.max(1, Math.round(H / B.floor));
  if (!n) return guess;
  const each = H / n;
  if (each < 2.2) return arch === 'house' || arch === 'shed' ? Math.max(1, Math.floor(H / 2.6)) : Math.max(1, Math.min(n - 1, Math.round(H / Math.max(3, B.floor * 0.85))));
  const k = i.b.kind ?? '', hall = /arena|stadium|athletic|utility|industrial|agricultur|greenhouse|relig|church/.test(k) || arch === 'arena' || arch === 'utility';
  const limit = i.fixedLevels || i.b.provenance?.overridden?.includes('levels') ? Infinity : hall ? 30 : /resid|apart|dorm|house|parking/.test(k) ? 9 : 20;
  return each > limit ? guess : n;
}

const cloneZone = (z: Zone | undefined): Zone | undefined => z && { ...z, win: { ...z.win } };
export const cloneStyle = (s: Style): Style => ({ ...s, win: { ...s.win }, ground: cloneZone(s.ground), top: cloneZone(s.top), feat: new Set(s.feat) });

export function makeStyle(i: StyleIn): Style { return withHomes(() => resolveStyle(i)); }

function resolveStyle(i: StyleIn): Style {
  const { b, f, rng: r } = i;
  const arch = i.arch ?? archetype(b, f, i.area, i.height);
  const B = BASE[arch];
  const feat = features(f.features);
  const documented = !isGeneric(b) || hasWindows(f);
  const sty = (b.style ?? '').toLowerCase();
  const pattern = windowPattern(f.windowStyle);
  if (/half_?timber/i.test(f.material ?? '') || (!f.material || /stucco/.test(f.material)) && /tudor/.test(sty) || !documented && /tudor/.test(sty) && arch === 'house') feat.add('timber');
  if (absent(b, 'towers')) for (const k of ['steeple', 'cupola']) feat.delete(k);
  if (absent(b, 'columns')) for (const k of ['columns', 'colonnade', 'pilotis', 'pilasters', 'piers']) feat.delete(k);
  if (absent(b, 'chimney')) { feat.delete('chimney'); feat.add('no_chimney'); }
  if (absent(b, 'signage')) feat.add('no_sign');
  if (absent(b, 'hvac')) feat.add('no_hvac');

  let wc = B.wall[1], ws = B.wall[0];
  if (ws === S.siding) wc = pick(r, SIDING);
  if (ws === S.brick && arch !== 'georgian') wc = pick(r, BRICK);
  if (arch === 'georgian') wc = pick(r, [0x86503f, 0x7e4a3b, 0x8c5644]);
  if (arch === 'classical' && /spanish|mediterranean/.test(sty)) { ws = S.stucco; wc = 0xd3c4a6; }
  if (arch === 'tower') { [ws, wc] = pick(r, [[S.panel, 0x5f6368], [S.brick, 0x7a5044], [S.panel, 0xb9b2a6], [S.brick, 0x5a4a44], [S.siding, 0x8c8478]] as [number, number][]); }
  if (arch === 'modern' && !f.material) { [ws, wc] = pick(r, [[S.glass, 0x4a6272], [S.brick, 0x8a5442]] as [number, number][]); }
  if (!f.material && ws === S.glass && pattern && pattern !== 'curtain') { ws = S.panel; wc = 0xa7aaab; }
  let wall = material(f.material, f.color, { s: ws, c: wc });
  if (/^tile/.test(f.material ?? '')) wall = material('terracotta', f.color, wall);
  if (f.material && parseColor(f.color) === undefined && !pinOf(f.material)) {
    if (wall.s === S.brick) wall.c = arch === 'georgian' ? pick(r, [0x8a5040, 0x7e4a3b, 0x8f5644, 0x824c3c]) : pick(r, BRICK);
    else if (wall.s === S.siding) wall.c = pick(r, SIDING);
    else if ((wall.s === S.panel || wall.s === S.panel_composite) && arch === 'tower') wall.c = pick(r, [0x5f6368, 0xb9b2a6, 0x8d9094]);
    else wall.c = shade(wall.c, 0.94 + r() * 0.1);
  }
  const glassWall = wall.s === S.glass, glass = glassWall ? wall.c : undefined, gc = parseColor(f.glassColor) ?? glass;
  const glassTint = gc ?? (arch === 'greenhouse' ? 0x8fa3a6 : arch === 'modern' || arch === 'tower' ? 0x3f5560 : 0x2e3a40);
  if (glassWall) wall = { s: S.panel, c: shade(wall.c, 0.8) };

  const colonial = arch === 'house' && /colonial|georgian|four.?square|cape/.test(sty);
  const classicEra = arch === 'georgian' || arch === 'classical' || arch === 'gothic';
  wall = bond(wall);

  let trim = material(f.trimMaterial, f.trimColor, { s: B.trim[0], c: B.trim[1] });
  const trimWall = trim, trimGiven = parseColor(f.trimColor) !== undefined;
  if (trim.s === S.glass) trim = { s: S.metal, c: trimGiven ? trim.c : 0x5d6266 };
  if (isStone(trim.s) || trim.s === S.terracotta || trim.s === S.concrete || trim.s === S.block || trim.s === S.block_split || trim.s === S.concrete_board || trim.s === S.concrete_precast) trim = { s: S.dressed, c: trim.c };
  else if (trim.s === S.siding || trim.s === S.stucco || trim.s === S.stucco_timber || trim.s === S.shingle_wood) trim = { s: S.plain, c: trim.c };
  else if (trim.s === S.panel || trim.s === S.seam || trim.s === S.panel_composite || trim.s === S.metal_corrugated || trim.s === S.panel_ribbed || trim.s === S.glass_grid) trim = { s: S.metal, c: trimGiven ? trim.c : arch === 'tower' ? B.trim[1] : trim.c };
  const accent0 = pick(r, ACCENT), accent = trimGiven && lum(trim.c) < 110 ? trim.c : accent0;

  const H = i.height, lead = !i.zone && !i.fixedLevels && i.lead && i.lead.floorH > 2.3 && i.grounded ? i.lead : undefined;
  const fixedH = i.zone || i.shopOnly ? undefined : num(b.floorHeight, 2.4, 30);
  const givenG = !i.zone && !i.shopOnly && i.grounded ? num(b.groundFloorHeight, 2.4, 30) : undefined;
  let floors = i.zone ? Math.max(1, Math.round(i.levels)) : storeys(i, arch, B);
  const derive = fixedH !== undefined && (i.derived || !num(i.levels, 0, 400) || floors !== Math.round(i.levels));
  if (derive) {
    const g0 = givenG ?? 0;
    floors = g0 ? 1 + Math.max(0, Math.floor((H - g0) / fixedH + 0.15)) : Math.max(1, Math.floor(H / fixedH + 0.15));
  } else if (givenG !== undefined && !num(i.levels, 0, 400)) floors = 1 + Math.max(0, Math.round((H - givenG) / B.floor));

  let wst = pattern;
  const retail = arch === 'storefront' || arch === 'strip';
  const gw0 = !i.zone && i.grounded ? obj(f.ground) : undefined, gpat = windowPattern(gw0?.windowStyle);
  const tw0 = !i.zone ? obj(f.top) : undefined;
  const storeData = pattern === 'storefront';
  const guessed = !pattern && !gw0 && !NO_SHOPS.test(b.kind ?? '') && (retail || (i.shops && (arch === 'tower' || arch === 'apartment')) || /mixed/.test(b.kind ?? '') || /podium/.test(sty));
  const wantStore = !i.zone && i.grounded && (H >= 2.6 || i.shopOnly) && (storeData || gpat === 'storefront' || (!gpat && feat.has('storefront') && (!pattern || floors > 1)) || guessed);
  const shopDims = !!i.shopOnly || storeData && !i.zone && (floors === 1 || !f.windowWidth || f.windowWidth >= 2.4);
  if (storeData) wst = glassWall ? '' : (!shopDims && f.windowWidth) || i.zone ? 'punched' : '';
  const fd: Partial<Facade> = shopDims ? {} : f;

  let gh = 0;
  const gGiven = givenG !== undefined && givenG <= H + 0.3 && (floors === 1 || H - givenG >= 2.2 * (floors - 1) || derive) ? Math.min(givenG, H) : undefined;
  const counted = (!!num(i.levels, 0, 400) && floors === Math.round(i.levels)) || fixedH !== undefined;
  if (wantStore) {
    if (gGiven !== undefined || fixedH !== undefined) gh = floors === 1 && !derive ? H : fixedH !== undefined && !derive && gGiven === undefined && H - fixedH < 2.2 * (floors - 1) ? H / floors : gGiven ?? fixedH!;
    else if (counted) gh = floors === 1 ? H : H / floors;
    else if (lead?.ground?.frontOnly) gh = Math.min(H, lead.ground.h);
    else gh = H < 8 && (floors === 1 || H < 6.5) ? H : Math.min(5, Math.max(3.8, (H / floors) * 1.2));
    if (H - gh < (counted ? 2.19 : 2.4)) gh = H;
  }
  const upper = H - gh;
  let uf = gh ? (upper > 0 ? Math.max(1, floors - 1) : 0) : floors;
  if (!counted && uf && upper / uf < 2.4) uf = Math.max(1, Math.floor(upper / 2.8));
  let floorH = uf ? (fixedH !== undefined ? Math.min(fixedH, upper / uf) : upper / uf) : H;
  if (!gh && gGiven !== undefined && uf > 1) floorH = fixedH !== undefined ? Math.min(fixedH, (H - gGiven) / (uf - 1)) : (H - gGiven) / (uf - 1);
  if (lead && !lead.spans && uf && arch === lead.arch && fixedH === undefined && gGiven === undefined && !(counted && Math.abs(H - b.height) < 0.5)) {
    const k = upper / lead.floorH, n = Math.round(k);
    if (n >= 1 && k >= n - 0.35) { uf = n; floorH = Math.min(lead.floorH, upper / n); }
  }

  let mode: number = glassWall ? M.curtain : B.mode;
  if (arch === 'modern' && !glassWall) mode = M.ribbon;
  let bay = B.bay, w = B.w, h = B.h, sill = B.sill, cols = B.cols, rows = B.rows, bits = B.bits, group = 1, recess = B.recess;
  if (arch === 'storefront' && !wst && !f.windowWidth) {
    const v = r();
    if (v < 0.3) { group = 2; w = 2.1; bay = 3.6; }
    else if (v < 0.5) { w = 2.6; h = 2.1; bay = 4.4; cols = 3; rows = 1; bits = T.sill | T.lintel | T.transom; }
    else if (v < 0.62) { mode = M.arched; bits = T.sill | T.surround; }
  }
  if (arch === 'house') {
    if (/tudor|english/.test(sty)) { bits = T.sill; cols = 2; rows = 3; }
    if (colonial) { cols = 3; rows = 4; bits |= T.shutters; }
    if ((/ranch|prairie/.test(sty) || (!sty && floors === 1)) && !f.windowWidth) { w = 1.6; h = 1.25; cols = 2; rows = 1; }
  }
  if (arch === 'midcentury' && !wst && isBrick(wall.s)) {
    const v = r();
    if (v < 0.45) { group = 2; w = 2.3; bay = 3.8; cols = 1; rows = 2; bits = T.sill; }
    else if (v < 0.75) { w = 1.5; h = 2.3; bay = 2.7; cols = 1; rows = 1; bits = T.spandrel | T.transom; recess = 0.35; }
    else { group = 3; w = 4.2; bay = 6; cols = 1; rows = 1; bits = T.sill | T.transom; }
  }
  if ((arch === 'tower' || arch === 'apartment' || arch === 'dorm') && !wst) {
    const v = r();
    if (v < 0.3) { group = 2; w += 0.5; bay += 0.6; }
    if ((arch === 'tower' && v > 0.6) || (arch !== 'tower' && v > 0.85)) bits |= T.spandrel;
  }
  if (arch === 'georgian' && !wst) {
    const v = r();
    if (v < 0.3) { bits = T.sill | T.lintel; w = 1.3; bay = 3.2; }
    else if (v < 0.5) { group = 2; w = 2.5; bay = 4.4; bits = T.sill | T.lintel; cols = 2; }
  }
  if (arch === 'modern' && !glassWall) {
    bay = 1.5; w = 1.5; h = 2.1; sill = 0.9; cols = 1; rows = 1; bits = T.transom; recess = 0.22;
    const v = r();
    if (!wst && !f.windowWidth && v < 0.5) { mode = M.punched; bay = 4.6; w = 3.4; h = 2.3; sill = 0.8; cols = 3; if (v < 0.22) { group = 2; cols = 1; h = floorH - 1.1; sill = 0.5; bits = T.spandrel | T.transom; } }
  }


  const dw = num(fd.windowWidth, 0.2, 60), dh = num(fd.windowHeight, 0.3, 30), db = num(fd.bayWidth, 0.5, 60), ds = num0(fd.sillHeight, 30);
  const g = typeof fd.glazing === 'number' && fd.glazing >= 0 && fd.glazing <= 1 ? fd.glazing : undefined;
  const small = () => { if (B.mode === M.curtain || B.mode === M.none || B.mode === M.parking || arch === 'modern') { bay = 3.2; w = 1.8; h = 2.2; sill = 0.8; cols = 2; rows = 1; bits = T.sill; recess = 0.15; if (arch === 'shed') { w = 1; h = 1; sill = 1.1; } } group = 1; };
  if (arch === 'gothic' && /relig|church/.test(b.kind ?? '') && !wst) { mode = r() < 0.6 ? M.pointed : M.arched; w = 1.5; h = 3.4; }
  if (feat.has('arcade') && !i.zone && i.grounded && (uf < 2 || gh) && !storeData && ['', 'punched', 'paired', 'grouped', 'sparse'].includes(wst)) wst = 'arched';
  switch (wst) {
    case 'none': mode = M.none; break;
    case 'arched': case 'pointed':
      if (mode !== M.arched) { small(); h = Math.max(h, w * 1.5); }
      mode = wst === 'pointed' ? M.pointed : M.arched; break;
    case 'round': small(); mode = M.round; w = h = 1.2; sill = 1.2; cols = rows = 1; bits = T.surround; break;
    case 'ribbon': mode = arch === 'parking' ? M.parking : M.ribbon; break;
    case 'curtain': mode = M.curtain; break;
    case '': break;
    default:
      small(); mode = M.punched;
      if (wst === 'paired') { group = 2; w = Math.max(w, 2.3); bay = Math.max(bay, 4); }
      if (wst === 'grouped') { group = 3; w = Math.max(w, 3.4); bay = Math.max(bay, 5.2); }
      if (wst === 'sparse') { if (!db) bay *= 1.9; w = Math.min(w, 1.6); }
      if (wst === 'irregular') { if (!db) bay *= 1.3; }
      if (wst === 'vertical') { h = B.floor - 0.7; sill = 0.35; w = Math.min(w, 1.5); bits |= T.spandrel; }
  }
  if (mode === M.curtain && B.mode !== M.curtain) { bay = 1.6; w = 1.6; h = floorH - 0.9; sill = 0.45; cols = 1; rows = 1; bits = 0; recess = 0.06; }
  if (mode === M.ribbon) { if (arch !== 'modern') { h = Math.min(h, 1.9); cols = 1; rows = 1; bits = T.sill; } bay = 1.5; w = 1.5; }

  const k = clamp(floorH / B.floor, 0.7, 1.25);
  if (mode !== M.curtain) { h *= k; sill *= k; } else { sill = arch === 'greenhouse' ? 0.3 : 0.4; h = floorH - sill - 0.5; }
  if (mode === M.parking) { sill = 1.1; h = Math.max(0.8, floorH - 1.65); w = bay - 0.7; }

  const gs = num(fd.groupSize, 1, 12);
  if (gs && (mode === M.punched || mode === M.round || mode === M.arched || mode === M.pointed)) {
    const n = Math.round(gs);
    w = (w / group) * n; bay = Math.max(bay, w + 1); group = n;
  }
  let wGiven = dw;
  if (db) bay = db;
  const perLight = dw !== undefined && group > 1 && (typeof fd.widthIsGroup === 'boolean' ? !fd.widthIsGroup : dw < 1.2 || (g !== undefined && dh ? g * bay * floorH > dw * dh * 1.6 : dw < 1.8));
  const sure = typeof fd.widthIsGroup === 'boolean' || gs !== undefined;
  if (dw && perLight && (sure ? dw * group < (db ?? Infinity) : !db || dw * 2 + 0.5 < db)) {
    if (db && !sure) group = Math.max(2, Math.min(group, Math.floor((db - 0.5) / (dw + 0.24))));
    wGiven = (dw + 0.24) * group;
  } else if (dw && group > 1 && !sure) group = Math.max(dw < 1 ? 1 : 2, Math.min(group, Math.floor(dw / 0.9)));
  const cont = mode === M.ribbon || mode === M.curtain;
  if (wGiven) { w = wGiven; if (!db) bay = cont ? w : Math.max(bay, w + 0.8); }
  const broken = cont && !!dw && !!db && db >= dw + 0.8;
  if (broken) {
    bits = T.transom; rows = 1; group = 1;
    if (mode === M.ribbon) mode = M.punched;
  }

  const slab = i.shopOnly || arch === 'canopy' || arch === 'greenhouse' ? undefined : slabOf(b, fd, floorH, mode, trim);
  if (dh) h = dh;
  let spans: number | undefined;
  if (!i.zone && !i.shopOnly && !slab && uf > 0 && mode !== M.none && mode !== M.parking && (dh || ds)) {
    const base = !gh && gGiven !== undefined && uf > 1, n0 = base ? uf - 1 : uf, room = upper - (base ? gGiven! : 0), s0 = ds ?? 0, need = s0 + (dh ?? 0.6);
    if (n0 > 1 && ((dh ?? 0) > floorH * 1.2 || s0 >= floorH - 0.4) && (dh ?? 0.6) <= room + 0.5) {
      const k = Math.ceil((need + 0.1) / floorH - 0.01), rows = Math.max(1, Math.floor(n0 / k));
      if (rows === 1) { spans = n0; floorH = room; uf = base ? 2 : 1; }
      else if (n0 % rows === 0) { spans = n0 / rows; floorH *= spans; uf = base ? rows + 1 : rows; }
    } else if (n0 <= 1 && need > floorH - 0.2 && floorH * n0 < room - 0.1) {
      floorH = Math.min(room, need + 0.2); uf = base ? 2 : 1;
    }
  }
  if (mode === M.round && !dh) h = w / group;
  if (g !== undefined && mode !== M.none && mode !== M.parking) {
    if (g < 0.02 && !wst) mode = M.none;
    else if (g >= 0.02 && (!dw || !dh)) {
      const target = g * bay * floorH;
      if (cont && !broken) { if (!dh) h = Math.min(floorH - 0.5, target / bay); }
      else if (!dw && !dh) { h = Math.min(floorH - 0.6, h * Math.sqrt(target / (w * h))); w = Math.min(bay - 0.5, target / Math.max(h, 0.4)); }
      else if (!dw) w = Math.min(bay - 0.35, target / h);
      else h = Math.min(floorH - 0.5, target / w);
    }
  }
  const pad = cont ? 0.1 : 0.2;
  if (ds !== undefined) {
    const tight = Math.min(pad, 0.12), over = ds + h - (floorH - tight);
    sill = Math.min(ds, floorH - 0.4 - tight);
    if (over > 0 && dh && !cont && ds < floorH * 0.6) {
      h -= Math.min(over / 2, 0.24, h * 0.13);
      h = Math.min(h, floorH - tight - Math.min(sill, 0.5));
      sill = Math.min(sill, floorH - tight - h);
    } else if (h > floorH - pad - sill) {
      h = Math.min(h, floorH - pad - Math.min(sill, 0.5));
      sill = Math.min(sill, floorH - pad - h);
    }
  } else {
    h = clamp(h, 0.3, Math.max(0.3, floorH - (dh ? pad : 0.45)));
    sill = clamp(sill, 0.05, Math.max(0.05, floorH - h - (dh ? pad / 2 : 0.3)));
  }
  h = Math.max(0.3, h);
  if (slab) [sill, h] = fitBetween(slab, floorH, sill, h, cont && !broken && (mode === M.curtain || h > floorH * 0.75));

  const fit = db ? 1 : 0;
  if (cont && !broken) {
    if (!dw && bay > 3) bay /= Math.round(bay / 1.6);
    if (bay > 2.6) cols = Math.round(bay / 1.5);
    w = bay;
  } else w = clamp(w, 0.3, Math.max(0.3, bay - (wGiven ? 0.15 : 0.35)));

  if (mode === M.round) {
    if (!dw) w = Math.min(bay - 0.15, h * group);
    if (!(dw && dh)) { const d0 = Math.min(w / group, h); sill += (h - d0) / 2; h = d0; w = d0 * group; }
  }
  const pw = w / group;
  if (broken) cols = Math.max(1, Math.round(w / 1.4));
  else if ((dw || g !== undefined) && (mode === M.punched || mode === M.arched)) cols = arch === 'georgian' || colonial ? clamp(Math.round(pw / 0.45), 2, 6) : Math.max(1, Math.round(pw / 1.1));
  if (mode === M.punched && arch !== 'georgian' && !colonial && pw > 1.8) rows = Math.min(rows, 1);
  if (group > 1 && arch !== 'georgian') cols = 1;
  if (documented || Array.isArray(f.features)) bits &= ~T.shutters;
  if (!documented && arch === 'house' && !Array.isArray(f.features) && r() < 0.35) bits |= T.shutters;
  if (arch === 'house' && isBrick(wall.s) && mode !== M.round) bits = (bits & ~T.surround) | T.lintel;
  if (mode === M.arched && arch === 'georgian') bits = T.sill | T.keystone | T.surround;
  if (group > 1 && mode === M.arched) bits &= ~T.keystone;
  if (mode === M.arched || mode === M.pointed) { bits &= ~T.lintel; if (!dh && h < (w / group) * 1.2) h = Math.max(h, Math.min(floorH - sill - 0.3, (w / group) * 1.6)); }
  if (feat.has('keystone')) bits |= T.keystone;
  if (feat.has('lintel')) bits |= T.lintel;
  if (feat.has('surround') && (mode <= M.pointed || mode === M.round)) bits |= T.surround;
  if (feat.has('shutters')) bits |= T.shutters;
  if (Array.isArray(fd.surround)) {
    bits = wst === 'vertical' ? T.spandrel : 0;
    for (const s of fd.surround) bits |= SURROUNDS[String(s).toLowerCase()] ?? 0;
    if (feat.has('keystone')) bits |= T.keystone;
    if (feat.has('lintel')) bits |= T.lintel;
    if (feat.has('shutters')) bits |= T.shutters;
    if (feat.has('surround') && (mode <= M.pointed || mode === M.round)) bits |= T.surround;
  }
  const spandrel = parseColor(fd.spandrelColor);
  if (spandrel !== undefined) bits |= T.spandrel;
  if (mode === M.parking) bits = 0;
  else if (mode === M.curtain) bits &= T.spandrel;
  const mu = Array.isArray(fd.muntins) && num(fd.muntins[0], 1, 16) && num(fd.muntins[1], 1, 16) ? fd.muntins : undefined;
  if (mu) { cols = Math.round(num(mu[0], 1, 16)!); rows = Math.round(num(mu[1], 1, 16)!); }
  if (mode === M.punched && (arch === 'georgian' || arch === 'house' || arch === 'storefront') && rows >= 2 && !(bits & T.transom)) { if (!mu && rows === 5) rows = h > 2.3 ? 6 : 4; if (rows % 2 === 0) bits |= T.rail; }
  const frameGiven = parseColor(f.frameColor), frame = frameGiven ?? (arch === 'storefront' ? pick(r, [accent, 0xd8d2c4, 0x3a302a]) : B.frame);
  const home = /dorm|resid|apart|mixed|greek|hotel|motel/.test(b.kind ?? '');
  const win: Win = {
    mode, floorH, w, h, sill, recess, cols, rows, trim: trim.c, trimBits: bits, frame,
    frameW: mode === M.curtain ? 0.04 : arch === 'house' ? 0.05 : 0.06,
    seed: i.seed, lit: home ? 0.55 : B.lit, room: home ? ROOM.home : B.room, band: 0, glass: glassTint, group, shutter: parseColor(f.shutterColor) ?? accent,
    accent: spandrel ?? (arch === 'tower' || arch === 'modern' ? (r() < 0.5 ? shade(wall.c, 0.55) : 0x4a4d50) : shade(wall.c, 0.72)), fit, uneven: wst === 'irregular' ? 1 : 0,
  };
  if (mode === M.curtain) { if (broken) win.lift = -2; else if (!glassWall) win.lift = -1; }
  if (!documented && !(bits & T.spandrel)) {
    if (arch === 'dorm' || arch === 'midcentury') win.band = r() < 0.6 ? 0.22 : 0;
    if (arch === 'tower') win.band = 0.3;
  }
  if (arch === 'brutalist' && !(bits & T.spandrel)) win.band = Math.min(0.5, sill);
  if (mu) win.barred = true;
  if (trim.s === S.dressed) win.cut = 1;
  record(win, fd, bay, slab);
  if (!broken && !i.shopOnly) holdHome(win, b, arch, perLight, !!dw);
  if (mode === M.curtain || mode === M.parking || mode === M.none || win.slab || win.splay) win.band = 0;
  if (i.zone === 'ground' && mode === M.curtain && !home) { win.room = ROOM.hall; win.lit = 0.7; }
  const whole = !!dw && !perLight && !broken, keyed = feat.has('keystone') || (Array.isArray(fd.surround) && fd.surround.some((x) => String(x).toLowerCase() === 'keystone'));
  settleMulled(win, whole, keyed);
  mull(win, whole, keyed);
  const own = win.mulled && (wst === 'paired' || wst === 'grouped') ? 'punched' : wst || nameOf(win);

  const zbase: Partial<Facade> = { ...f, windowStyle: wst || undefined };
  delete zbase.ground; delete zbase.top; delete zbase.accent; delete zbase.floors; delete zbase.plinth;
  if (shopDims) for (const key of WINDOW_KEYS) delete zbase[key];
  if (Array.isArray(f.features)) zbase.features = f.features.filter((x) => x !== 'storefront' && x !== 'arcade');
  const zone = (which: 'ground' | 'top', z: Partial<Facade>, zh: number, n: number): Zone => {
    const zf = overlay({ ...zbase, material: zbase.material ?? (glassWall ? 'glass' : undefined) }, z);
    zf.frameColor ??= hex(frame);
    const s = makeStyle({ ...i, f: zf, height: zh, levels: n, arch, zone: which, lead: undefined, grounded: which === 'ground' });
    const same = !z.material || z.material === zbase.material, zh1 = zh / n;
    const res: Zone = { wall: same && !z.color ? wall : s.wall, win: { ...s.win, seed: i.seed + 0.5 }, bay: s.bay, h: zh, frontOnly: false, pattern: s.pattern, glass: s.glass, second: s.second, bays: s.bays };
    const looks = WINDOW_KEYS.some((key) => z[key] !== undefined) || z.windowStyle !== undefined || z.trimMaterial !== undefined || z.trimColor !== undefined;
    if (!looks && zf.windowStyle === zbase.windowStyle && Math.abs(zh1 - floorH) < 0.4 && sill + h <= zh1) {
      res.win = { ...win, floorH: zh1, frame: parseColor(z.frameColor) ?? frame, glass: parseColor(z.glassColor) ?? glassTint };
      res.bay = bay; res.pattern = own;
    }
    return res;
  };
  const span = (z: Partial<Facade> | undefined, room: number) => clamp(Math.round(num(z?.floors, 1, 100) ?? 1), 1, Math.max(1, room));

  let ground: Zone | undefined, top: Zone | undefined;
  if (gh) {
    const gw = gw0 && (gw0.material || gw0.color) ? bond(material(gw0.material ?? f.material, gw0.color ?? (gw0.material === f.material ? f.color : undefined), wall)) : undefined;
    const gGlass = gw?.s === S.glass ? gw.c : undefined;
    const gwall: Surf = gGlass !== undefined ? { s: S.panel, c: shade(gGlass, 0.7) } : gw ?? (arch === 'tower' && !documented ? { s: S.brick2 as number, c: 0x5e4c44 } : wall), old = arch === 'storefront';
    const sd: Partial<Facade> = shopDims ? { ...f, ...gw0 } : gw0 ?? {};
    const sw = num(sd.windowWidth, 0.8, 30), sb = num(sd.bayWidth, 1.2, 40), ss = num0(sd.sillHeight, 2), sh = num(sd.windowHeight, 1, 12);
    const gbay = sb ?? (sw ? sw + 0.7 : arch === 'strip' ? 6 : 6.5), gww = Math.min(gbay - (sw ? 0.2 : 0.4), sw ?? gbay - 0.7);
    const gsill = ss ?? 0.45;
    const gwh = Math.min(sh ?? Math.max(2.2, gh - gsill - 1.3), gh - gsill - (sh ? 0.2 : 0.9));
    const gm = Array.isArray(sd.muntins) ? sd.muntins : undefined;
    const gwin: Win = {
      ...win, lift: 0, fit: sb ? 1 : 0, uneven: 0, mode: M.store, floorH: gh, w: gww, h: Math.max(1, gwh), sill: gsill, recess: 0.25,
      cols: num(gm?.[0], 1, 16) ?? Math.max(1, Math.round(gww / 1.8)), rows: num(gm?.[1], 1, 8) ?? 1,
      trimBits: Array.isArray(sd.surround) ? sd.surround.reduce((a, s) => a | (SURROUNDS[s] ?? 0), 0) : gm ? 0 : T.transom,
      frame: parseColor(gw0?.frameColor) ?? frameGiven ?? (old ? accent : 0x2c2e30), frameW: 0.06, lit: 0.85, room: ROOM.shop, band: 0, group: 1,
      glass: parseColor(gw0?.glassColor) ?? gGlass ?? (gc !== undefined && !(gw && glassWall) ? glassTint : 0x34403f),
      accent: parseColor(sd.spandrelColor) ?? (old ? accent : shade(gwall.c, 0.7)), trim: parseColor(gw0?.trimColor) ?? trim.c,
    };
    delete gwin.deep; delete gwin.splay; delete gwin.slab; record(gwin, sd, gbay, undefined);
    const gb = num(sd.bays ?? (shopDims ? f.bays : undefined), 1, 200);
    ground = { bays: gb && Math.round(gb), wall: gwall, win: gwin, bay: gbay, h: gh, frontOnly: !gw && !(i.side && (storeData || gpat === 'storefront')), street: !(i.side && (storeData || gpat === 'storefront')), pattern: 'storefront', glass: gGlass };
  } else if (i.grounded && !i.zone && uf >= 2 && (gw0 || gGiven !== undefined || (feat.has('arcade') && mode !== M.none))) {
    const n = span(gw0, uf - 1 - (tw0 ? 1 : 0));
    const z: Partial<Facade> = { ...gw0 };
    if (feat.has('arcade') && !z.windowStyle && mode !== M.arched) Object.assign(z, { windowStyle: 'arched', windowWidth: w, widthIsGroup: true, groupSize: group, sillHeight: sill, bayWidth: bay });
    ground = zone('ground', z, (gGiven ?? floorH) + (n - 1) * floorH, n);
    uf -= n;
  } else if (!i.zone && i.grounded && win.mode !== M.none && !gw0 && !documented && (lead ? uf >= 1 && !!lead.ground && !lead.ground.frontOnly && lead.win.mode === win.mode : floors >= 3 && (arch === 'classical' || (arch === 'georgian' && r() < 0.5)))) {
    const gw: Surf = arch === 'classical' ? { s: S.stone, c: shade(wall.c, 0.93) } : isStone(trimWall.s) ? trimWall : { s: S.stone, c: trim.c };
    const gwin = { ...win, mode: lead?.ground?.win.mode ?? (arch === 'classical' || r() < 0.5 ? M.arched : M.punched), trimBits: T.sill | T.keystone, trim: shade(gw.c, 1.04), cut: 1 };
    ground = { wall: gw, win: gwin, bay, h: floorH, frontOnly: false, pattern: nameOf(gwin) };
    uf -= 1;
  }
  if (!ground && !i.zone && i.grounded && uf >= 2 && win.mode !== M.none && (feat.has('pilotis') || (Array.isArray(b.columns) && b.columns.some((c) => c?.kind === 'pilotis')))) {
    ground = zone('ground', { material: 'glass', windowStyle: 'curtain' }, floorH, 1);
    uf -= 1;
  }
  let baseCourse: Surf | undefined;
  if (gw0 && !ground && uf === 1) {
    if (hasWindows(gw0) && !hasWindows(f)) { uf = 0; ground = zone('ground', gw0, H, 1); }
    else if ((gw0.material || gw0.color) && windowPattern(gw0.windowStyle) !== 'curtain') { const s = bond(material(gw0.material ?? f.material, gw0.color ?? (gw0.material === f.material ? f.color : undefined), wall)); if (s.s !== S.glass) baseCourse = s; }
  }
  if (tw0 && uf >= 2) {
    const n = span(tw0, uf - 1);
    top = zone('top', tw0, n * floorH, n);
    uf -= n;
  }
  const ac = f.accent && typeof f.accent === 'object' && typeof f.accent.material === 'string' ? f.accent : undefined;
  let second: Style['second'];
  if (ac) { const s = bond(material(ac.material, ac.color, wall)); second = { wall: s, share: num(ac.share, 0.05, 0.95) ?? 0.4 }; }
  const bays = num(f.bays, 1, 200);

  const named = roofShape(i.roof?.shape), skirt = skirtOf(i.roof);
  const edged = !!skirt && named === 'flat';
  const shape = edged ? 'hipped' : named;
  const roofFb: Surf = shape === 'flat' ? { s: S.membrane, c: pick(r, [0x9c9a95, 0x8a8884, 0x6e6e6e, 0xb0aea8]) }
    : shape === 'dome' ? { s: S.copper, c: 0x6f9a88 }
    : /spanish|mediterranean/.test(sty) ? { s: S.tile, c: 0x9a5a40 }
    : classicEra ? { s: S.slate, c: pick(r, [0x55605c, 0x4c5258, 0x5d5a58]) }
    : arch === 'greenhouse' ? { s: S.glass, c: 0x9fb2b4 }
    : arch === 'arena' || arch === 'utility' || arch === 'modern' ? { s: S.seam, c: 0x8a8f92 }
    : { s: S.shingle, c: pick(r, [0x4e4c4c, 0x5e5650, 0x6a6662, 0x45484c, 0x6b5a4e]) };
  const rname = (k: string | undefined) => (/terra/i.test(k ?? '') ? 'clay_tile' : /metal_?panel/i.test(k ?? '') ? 'roof_metal' : k);
  const under = edged ? material(rname(i.roof?.material), i.roof?.color, { s: S.membrane, c: 0x8d8b86 }) : undefined, inherits = !!under && under.s !== S.membrane && under.s !== S.gravel && under.s !== S.foliage;
  const rkey = (typeof skirt?.material === 'string' ? skirt.material : undefined) ?? (edged && !inherits ? undefined : i.roof?.material), rmat = rname(rkey);
  const rcol = skirt && parseColor(skirt.color) !== undefined ? skirt.color : (edged && !inherits) || (skirt?.material && skirt.material !== i.roof?.material) ? undefined : i.roof?.color;
  let roof = material(rmat, rcol, roofFb);
  if (shape !== 'flat' && roof.s === S.membrane && rkey === 'roof_membrane' && b.provenance?.inferred?.some((x) => x === 'roof' || x === 'roof.material')) roof = { s: roofFb.s, c: roof.c };
  if (parseColor(rcol) !== undefined && rcol !== skirt?.color && roof.s !== S.glass && roof.s !== S.foliage && roof.s !== S.tile && roof.s !== S.copper && !trusted(b, 'roof.color', 'roof', 'roof.color')) roof = { s: roof.s, c: tone(roof.c, 0.5, 55, roof.s === S.membrane ? 190 : 140, 0.9) };
  let deck: Surf = shape === 'flat' ? (arch === 'parking' && !rmat ? { s: S.concrete, c: 0x8e8b85 } : roof) : under && !inherits ? under : { s: S.membrane, c: 0x8d8b86 };
  const dk = i.roof?.deck;
  if (dk && typeof dk === 'object') deck = material(rname(dk.material), dk.color, deck);
  { const was = roof, rc = parseColor(rcol); if (rc !== undefined && rcol !== skirt?.color) roof = { s: roof.s, c: tonedRoof(b, i.roof, rc, roof.c) }; roof = trueSurface(b, i.roof, roof); if (deck === was) deck = roof; }

  const low = ground?.win ?? win, lowSill = low.mode === M.none ? 2 : low.sill;
  const guessedPlinth = !i.grounded || wantStore || ground?.glass !== undefined || arch === 'parking' || arch === 'canopy' || feat.has('pilotis') ? 0 : classicEra ? Math.min(1.1, lowSill - 0.12) : arch === 'house' ? Math.min(0.45, lowSill - 0.1) : clamp(sill - 0.15, 0.3, 0.6);
  const pl = !i.zone && i.grounded && f.plinth && typeof f.plinth === 'object' ? f.plinth : undefined, plH = num0(pl?.height, 6);
  const plinth0: Surf = baseCourse ?? (classicEra ? { s: S.stone, c: shade(trim.c, 0.9) } : arch === 'house' || arch === 'shed' ? r() < 0.5 ? { s: S.brick2, c: 0x74503f } : { s: S.concrete, c: 0x8f8b83 } : { s: S.concrete, c: mixc(wall.c, 0x77736c, 0.6) });
  const plinth = pl ? bond(material(pl.material, pl.color, plinth0)) : plinth0;

  const homely = arch === 'house' || arch === 'apartment' || arch === 'shed';
  let door: Style['door'] = (feat.has('columns') || feat.has('colonnade')) && !(classicEra || homely) ? 'canopy' : feat.has('columns') || feat.has('colonnade') || feat.has('pediment') ? 'portico' : feat.has('porch') ? (classicEra ? 'portico' : 'porch') : feat.has('awnings') && !gh ? 'awning' : feat.has('canopy') && arch !== 'storefront' ? 'canopy'
    : ({ georgian: /greek|colonial/.test(sty + (b.kind ?? '')) || ((GREEK_RE.test((b.name ?? '').toLowerCase()) || /resid/.test(b.kind ?? '')) && r() < 0.6) || r() < 0.15 ? 'portico' : r() < 0.4 ? 'arch' : 'surround', classical: 'portico', gothic: 'arch', modern: 'canopy', midcentury: 'canopy', brutalist: 'canopy', dorm: 'canopy', apartment: 'canopy', tower: 'canopy', storefront: 'store', strip: 'store', house: feat.has('no_porch') || documented || /ranch|cape|contemp/.test(sty) ? 'stoop' : !sty && floors === 1 && r() < 0.5 ? 'stoop' : /craft|bungalow|four.?square/.test(sty) || (!/tudor/.test(sty) && r() < 0.8) ? 'porch' : 'stoop', parking: 'garage', utility: 'flush', shed: 'garage', arena: 'canopy', greenhouse: 'flush', canopy: 'flush' } as Record<Arch, Style['door']>)[arch];
  if (HOTEL.test(b.kind ?? '') && (door === 'surround' || door === 'arch' || door === 'portico' || door === 'canopy') && !(feat.has('columns') || feat.has('colonnade') || feat.has('pediment'))) door = 'canopy';
  if (door === 'portico' && absent(b, 'columns') && !feat.has('pediment')) door = homely ? 'stoop' : 'surround';

  const par = num0(i.roof?.parapet, 8), over = num0(i.roof?.overhang, 4);
  return trueWindows(i, {
    exact: documented, pattern: own, glass, bays: bays && Math.round(bays), trimGiven, second, top,
    arch, wall, trim, plinth, roof, deck, win, bay, ground, floorH, floors: uf, spans,
    margin: mode === M.curtain && !broken ? 0 : mode === M.ribbon ? (db ? 0.4 : 1.2) : mode === M.parking ? 0.3 : fit ? 0.1 : arch === 'house' ? 0.7 : classicEra ? 1.2 : 0.8,
    plinthH: pl ? Math.min(H, plH ?? Math.max(0.3, Math.min(guessedPlinth || 0.6, lowSill - 0.05))) : baseCourse ? Math.max(0.3, Math.min(1.2, lowSill - 0.1)) : Math.max(0, Math.min(guessedPlinth, lowSill - 0.05)),
    baseCourse: !!baseCourse || !!pl,
    cornice: feat.has('no_cornice') ? 0 : classicEra ? (arch === 'gothic' && !feat.has('cornice') ? 0.3 : 0.5) : arch === 'storefront' ? 0.4 : feat.has('cornice') ? (homely ? 0.3 : 0.4) : arch === 'dorm' ? 0.15 : 0,
    parapet: shape !== 'flat' ? 0 : par ?? (H < 3 ? 0 : arch === 'storefront' || arch === 'strip' ? 1 : arch === 'parking' ? 1.1 : arch === 'shed' ? 0 : 0.7),
    overhang: over ?? (/prairie|craft/.test(sty) ? 0.8 : arch === 'house' || arch === 'shed' ? 0.45 : arch === 'apartment' ? 0.4 : classicEra ? 0.35 : 0.25),
    pitch: arch === 'gothic' || /tudor|victorian|queen/.test(sty) ? 0.95 : /ranch|prairie/.test(sty) ? 0.4 : arch === 'house' ? 0.7 : classicEra ? 0.6 : 0.5,
    bands: !win.slab && (feat.has('belt') || classicEra),
    door, doorColor: arch === 'house' ? pick(r, [0x6e2420, 0x23384f, 0x2c4434, 0x3a2c24, 0xd8d4c8, 0x8a6a2a]) : classicEra ? pick(r, [0x4a3022, 0x2a3a30, 0x3b2a22]) : 0x3a3d40,
    steps: !i.grounded ? 0 : classicEra ? 4 : arch === 'house' ? 3 : arch === 'dorm' || arch === 'apartment' ? 1 : 0,
    feat, accent, awning: parseColor(f.ground?.awningColor) ?? parseColor(f.awningColor) ?? accent,
  });
}
