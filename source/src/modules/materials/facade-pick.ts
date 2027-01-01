import type * as THREE from 'three/webgpu';
import { homeStone } from '../buildings/realism/fvl/scan-pick/home-stone.ts';
import { hashStr } from './gen.ts';
import type { FacadeOf, SurfaceInfo } from './surface-api.ts';

interface Look { era: 'old' | 'mid' | 'new'; home: boolean; works: boolean; collegiate: boolean; brutal: boolean; shed: boolean; garage: boolean }

type Choice = readonly [string, number | ((l: Look) => number)];

const eras = (old: number, mid: number, now: number) => (l: Look) => (l.era === 'old' ? old : l.era === 'mid' ? mid : now);
const only = (ok: (l: Look) => boolean, w: number) => (l: Look) => (ok(l) ? w : 0);

interface Kind { re: RegExp; choices: readonly Choice[]; keep?: number | ((l: Look) => number); brick?: boolean }

const RED: Choice[] = [
  ['brick_scan_wirecut', eras(0.5, 4, 2)], ['brick_scan_pressed', eras(1, 3, 4)], ['brick_scan_flash', eras(1, 2, 4)],
  ['brick_scan_moulded', eras(5, 1, 1)], ['brick_scan_flemish', (l) => (l.collegiate && l.era !== 'new' ? 4 : l.era === 'old' && !l.works ? 0.6 : 0)],
  ['brick_scan_handmade', eras(0.8, 0, 0)],
];
const BROWN: Choice[] = [['brick_scan_umber', eras(3, 4, 2)], ['brick_scan_manganese', eras(1, 3, 4)], ['brick_scan_reclaimed', only((l) => !l.works && l.era !== 'mid', 0.7)]];
const TAN: Choice[] = [['brick_scan_buff', eras(3, 4, 2)], ['brick_scan_cream', eras(2, 3, 3)], ['brick_scan_smooth_tan', only((l) => l.era === 'new' && !l.home, 1.5)]];

const STONE: Choice[] = [['limestone_scan_ashlar', eras(5, 3, 2)], ['limestone_scan_coursed', eras(2, 3, 2)], ['limestone_scan_panels', eras(0, 0.5, 4)]];
const ROUGH: Choice[] = [['stone_scan_ledge', 3], ['stone_scan_veneer', only((l) => l.home, 2)], ['stone_scan_ledged', only((l) => l.home && l.era !== 'old', 2)]];
const PANEL: Choice[] = [
  ['metal_rainscreen', (l) => (l.works ? 0 : l.era === 'new' ? 4 : 2)], ['metal_plank_cladding', (l) => (l.works ? 0 : l.era === 'new' ? 3 : 1.5)],
  ['metal_rib_panel', (l) => (l.works ? (l.shed ? 1 : 4) : 0)], ['metal_scan_corrugated', only((l) => l.works, 1.5)],
];

const KINDS: readonly Kind[] = [
  { re: /diaper|half_timber|timber_fram|glass|glaz|curtain|translucent|louv|marble|granite|split_?face|cast_?stone|trim|solar|membrane_white/, choices: [] },
  { re: /painted_?brick|brick_painted/, choices: [['brick_scan_painted', 1]] },
  { re: /brick_orange|orange_brick/, choices: [['brick_scan_orange', 1]] },
  { re: /deep_?red/, choices: [['brick_scan_deep', 1]] },
  { re: /brick_(charcoal|gr[ae]y|black)|(charcoal|gr[ae]y|black)_brick/, choices: [['brick_scan_grey', 1]] },
  { re: /flemish/, choices: [['brick_scan_flemish', 1]] },
  { re: /(brown|dark).*brick|brick_(brown|dark)/, choices: BROWN, brick: true },
  { re: /(tan|buff|yellow|cream|beige).*brick|brick_(tan|buff|yellow|cream)/, choices: TAN, brick: true },
  { re: /brick|^masonry$/, choices: RED, brick: true },
  { re: /sandstone/, choices: [['sandstone_scan_blocks', 1]], keep: 1 },
  { re: /rough_?stone|rubble|field_?stone/, choices: ROUGH },
  { re: /limestone|^stone/, choices: STONE },
  { re: /shingles?_wood|wood_?sh(ingle|ake)/, choices: [['shake_scan_weathered', 1]] },
  { re: /clay_?tile|roof_?tile/, choices: [['tile_scan_clay', 1]] },
  { re: /terra_?cotta/, choices: [['terracotta_scan_baguette', 1]] },
  { re: /fiber_?cement|fibre_?cement/, choices: [['siding_fiber_cement', 1]] },
  { re: /siding|clapboard|^vinyl$/, choices: [['siding_vinyl_lap', eras(5, 4, 3)], ['siding_dutch_lap', eras(1.5, 3, 2.5)], ['siding_fiber_cement', eras(1.5, 1.5, 4)], ['siding_batten_wall', only((l) => l.home && l.era === 'new', 0.8)]] },
  { re: /corrugated/, choices: [['metal_scan_corrugated', 1], ['metal_rib_panel', eras(0.5, 1.5, 2)]] },
  { re: /composite|rainscreen/, choices: PANEL.slice(0, 2), keep: (l) => (l.works ? 1 : 0) },
  { re: /metal_?panel/, choices: PANEL },
  { re: /stucco|eifs/, choices: [['stucco_scan_dash', eras(4, 2, 1)], ['stucco_scan_trowel', eras(1, 2, 4)]] },
  { re: /concrete_?block|^c(inder_)?(block|mu)$/, choices: [['cmu_scan_grey', 1]] },
  { re: /board_?form/, choices: [['concrete_scan_board', 1]] },
  { re: /precast/, choices: [['concrete_scan_precast', only((l) => l.garage || l.works || l.brutal, 1)]] },
  { re: /^concrete$/, choices: [['concrete_scan_cast', 3], ['concrete_scan_aggregate', only((l) => !l.works, 2)], ['concrete_scan_precast', only((l) => l.garage, 5)], ['concrete_scan_board', only((l) => l.brutal, 5)], ['concrete_scan_fluted', only((l) => l.brutal, 2)]] },
  { re: /shingle/, choices: [['shingle_three_tab', eras(3, 3, 1)], ['shingle_laminated', eras(2, 2, 4)]] },
  { re: /slate/, choices: [['slate_scan_aged', 1]] },
  { re: /membrane_dark/, choices: [['roof_scan_bitumen', 1]] },
];
const LISTED = new Set(KINDS.flatMap((k) => k.choices.map(([id]) => id)));

const OLD = /georgian|colonial|federal|classic|beaux|renaissance|gothic|romanesque|tudor|victorian|italianate|queen_anne|craftsman|bungalow|foursquare|commercial_vernacular|deco/;
const MID = /midcentury|mid_century|modernist|brutal|ranch|garden_apartment|international/;
const NEW = /contemporary|postmodern|podium|chain/;

const looks = new Map<string, Look>();
function lookOf(b: FacadeOf): Look {
  const k = `${b.kind}|${b.style}|${b.yearBuilt}|${b.levels}`;
  let l = looks.get(k);
  if (!l) looks.set(k, (l = readLook(b)));
  return l;
}
function readLook(b: FacadeOf): Look {
  const kind = (b.kind ?? '').toLowerCase(), style = (b.style ?? '').toLowerCase(), y = b.yearBuilt ?? 0;
  const era = y > 0 ? (y < 1946 ? 'old' : y < 1990 ? 'mid' : 'new') : NEW.test(style) ? 'new' : MID.test(style) ? 'mid' : OLD.test(style) ? 'old' : 'mid';
  const works = /utility|industrial|warehouse|shed|garage|barn|arena|stadium|canopy/.test(kind) || /utilitarian|industrial|agricultural/.test(style);
  return {
    era, works,
    home: /house|residential|apartment/.test(kind) && (b.levels ?? 2) <= 4 && !works,
    collegiate: /georgian|colonial|federal/.test(style) || (/academic|dorm|library|religious/.test(kind) && era === 'old'),
    brutal: /brutal/.test(style) || (kind !== 'residential' && style === 'modernist' && (b.levels ?? 0) >= 6),
    shed: /agricultural|shed|barn/.test(style + kind),
    garage: /parking/.test(kind),
  };
}

const weight = (w: Choice[1] | undefined, l: Look) => (w === undefined ? 0 : typeof w === 'number' ? w : w(l));

function unit(s: string) {
  let h = hashStr(s);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function brickOf(c: THREE.Color, named: readonly Choice[]): readonly Choice[] | 'grey' {
  const hex = c.getHex(), r = hex >> 16, g = (hex >> 8) & 255, b = hex & 255, l = r * 0.3 + g * 0.59 + b * 0.11, warm = (r - b) / Math.max(r, 1);
  if (r - b < 22 && l < 125) return 'grey';
  if (l >= 150 || (g >= 128 && named === RED)) return TAN;
  if (named !== RED) return named;
  return warm < 0.38 && l < 125 ? BROWN : warm < 0.36 ? TAN : RED;
}

const kindCache = new Map<string, Kind | null>();
function kindOf(key: string) {
  let kind = kindCache.get(key);
  if (kind === undefined) kindCache.set(key, (kind = KINDS.find((k) => k.re.test(key)) ?? null));
  return kind;
}

const joins = (key: string, i: SurfaceInfo, offered: boolean) => !LISTED.has(i.id) && !i.indoor && (i.tags.includes('facade_variant') || (offered && i.variant > 0 && !!kindOf(key)?.choices.length));

export function facadeSet(all: readonly SurfaceInfo[], offered: (i: SurfaceInfo) => boolean = () => false): SurfaceInfo[] {
  return all.filter((i) => LISTED.has(i.id) || joins(i.group, i, offered(i)));
}

export function pickFacade(key: string, b: FacadeOf, color: THREE.Color | undefined, fallback: SurfaceInfo, find: (id: string) => SurfaceInfo | undefined, others: readonly SurfaceInfo[] = [], offered: (i: SurfaceInfo) => boolean = () => false): SurfaceInfo {
  const kind = kindOf(key);
  if (!kind && !others.length) return fallback;
  const l = lookOf(b), pool: [SurfaceInfo, number][] = [];
  let choices = kind?.choices ?? [], moved = false;
  if (kind?.brick && color) {
    const k = brickOf(color, choices), hex = color.getHex(), r = hex >> 16, g = (hex >> 8) & 255, lum = r * 0.3 + g * 0.59 + (hex & 255) * 0.11;
    moved = k !== choices;
    choices = k === 'grey' ? [['brick_scan_grey', 1]] : k !== RED ? k
      : lum > 108 ? [...k, ['brick_scan_orange', 8]] : lum < 84 ? [...k, ['brick_scan_deep', 6]] : k;
  }
  if (kind && /terra/.test(key) && !/tile/.test(key)) {
    const hex = color?.getHex() ?? 0;
    if (l.era === 'old' || (hex >> 16) - (hex & 255) < 70) return fallback;
  }
  if (/^stone(_veneer)?$/.test(key) && l.home) choices = ROUGH;
  for (const [id, w] of choices) { const i = find(id), v = weight(w, l); if (i && v > 0) pool.push([i, v]); }
  if (!moved) for (const i of others) if (joins(key, i, offered(i))) pool.push([i, 3]);
  if (!pool.length) return fallback;
  const keep = weight(kind?.keep, l);
  if (keep > 0) pool.push([fallback, keep]);
  let t = unit(`${b.id}|${kind ? KINDS.indexOf(kind) : key}`) * pool.reduce((a, p) => a + p[1], 0);
  let got = pool[pool.length - 1][0];
  for (const [i, w] of pool) if ((t -= w) < 0) { got = i; break; }
  const fit = homeStone(got.id, b);
  return fit === got.id ? got : find(fit) ?? got;
}
