import type { Business } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import type { Ceiling, FinishSet, RoomType, Skin, Style, Wainscot } from './surfaces-catalogue.ts';
import { blend, mute } from './surfaces-tone.ts';

export const THEMES = [
  'steakhouse', 'trattoria', 'pizzeria', 'cantina', 'izakaya', 'chinese', 'spice', 'levant', 'smokehouse', 'diner', 'quick', 'bistro',
  'roastery', 'patisserie', 'sweets', 'tea', 'canteen',
  'pub', 'cocktail', 'taproom', 'sports', 'club',
  'bookshop', 'boutique', 'jeweller', 'florist', 'showroom', 'supply', 'gadget', 'hobby', 'market', 'apothecary', 'cellar',
  'barber', 'salon', 'nails', 'tattoo', 'spa', 'therapy', 'surgery', 'kids', 'yoga', 'dojo',
  'chambers', 'tech',
] as const;
export type Theme = (typeof THEMES)[number];

const m = (mat: string, colour?: number, variant?: string): Skin => ({ mat, ...(colour !== undefined ? { colour } : {}), ...(variant ? { variant } : {}) });
const paint = (c: number) => m('painted_drywall', c), paper = (c: number) => m('wallpaper', c);
const oak = m('wood_plank'), lvp = m('luxury_vinyl_plank'), walnut = m('wood_plank', undefined, 'vinyl_plank_walnut'), parquet = m('wood_plank', undefined, 'herringbone_parquet');
const mosaic = m('ceramic_tile', 0xb0a898, 'octagon_dot_mosaic'), checker = m('checker_tile'), quarry = m('quarry_tile'), marble = m('marble');
const polished = m('polished_concrete'), concrete = m('sealed_concrete'), tile = (c: number) => m('ceramic_tile', c), carpet = (c: number, v?: string) => m('carpet', c, v);
const terrazzo = (c: number) => m('terrazzo', c), vct = m('vinyl_tile', 0xb8b0a2, 'vct_soft_checker');
const brick = m('brick', 0xa06a56), deepBrick = m('brick_deep_red'), slats = m('wood_slat'), veneer = m('wood_panel'), stone = m('rough_stone');

const flat = (lamp?: Look['lamp'], colour = 0xe8e3d8): Ceiling => ({ shape: 'flat', mat: 'painted_plaster', colour, lamp });
const beams = (lamp: Look['lamp'] = 'pendant', colour = 0xd8cbb4): Ceiling => ({ shape: 'beams', mat: 'painted_plaster', colour, lamp });
const coffers = (lamp: Look['lamp'] = 'chandelier', colour = 0xdccfb6): Ceiling => ({ shape: 'coffers', mat: 'painted_plaster', colour, lamp });
const deck = (lamp?: Look['lamp']): Ceiling => ({ shape: 'open', mat: 'exposed_structure', lamp });
const darkDeck = (lamp: Look['lamp'] = 'pendant'): Ceiling => ({ shape: 'open', mat: 'exposed_structure', variant: 'exposed_dark_deck', lamp });
const grid: Ceiling = { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6, variant: 'acoustic_tegular_panel' };
const timber = (lamp: Look['lamp'] = 'pendant'): Ceiling => ({ shape: 'flat', mat: 'wood_slat', lamp });

const band = (mat: string, colour: number | undefined, cap: number, height = 1.0): Wainscot => ({ kind: 'band', ...m(mat, colour), height, cap });
const panel = (c: number, cap = c, height = 1.05) => band('wainscot', c, cap, height);
const tiled = (c: number, cap: number, height = 1.3) => band('wall_tile', c, cap, height);
const sage = (cap: number, height = 1.3): Wainscot => ({ kind: 'band', ...m('wall_tile', 0x9ba89d, 'stacked_wall_tile'), height, cap });
const dado = (c: number, cap = blend(c, 0x2a2420, 0.25), height = 0.95) => band('painted_drywall', c, cap, height);
const kit = (c: number): Wainscot => ({ kind: 'kit', mat: 'wainscot', colour: c, height: 1.05, cap: c });

const WHITE = 0xece8e0, BLACK = 0x34312e, WALNUT = 0x5a3a28, OAK = 0x8a6444;

interface Spec {
  type: RoomType; style: Style;
  pairs: [number, number][];
  floor: Skin | Skin[];
  walls?: (c: number) => Skin;
  accent?: Skin | ((c: number) => Skin) | null;
  ceiling: Ceiling;
  wood?: number; trim?: number;
  wainscot?: Wainscot | ((wall: number, accent: number) => Wainscot);
  frieze?: boolean;
  keeps?: boolean;
  soft?: number;
}

const SPECS: Record<Theme, Spec> = {
  steakhouse: { keeps: true, type: 'restaurant', style: 'classic', pairs: [[0x8a5a4c, 0x5e3a30], [0x6e7460, 0x4a3a2c], [0x8c6e58, 0x5a3c30]], floor: [carpet(0x6e3a32, 'carpet_diamond_checker'), walnut],
    walls: paper, accent: m('wood_panel', 0x6a4630), ceiling: coffers('chandelier', 0xb8a68a), wood: WALNUT, wainscot: panel(0x5e3c2a, 0x4a2e20, 1.2), soft: 0x6e3a32 },
  trattoria: { keeps: true, type: 'restaurant', style: 'warm', pairs: [[0xd8b88a, 0x8a5a3c], [0xd6c09a, 0x6e7448], [0xd4ac8c, 0x7a4a36]], floor: [quarry, oak], accent: stone, ceiling: beams(), wood: 0x6a4630, wainscot: panel(0x6a4630) },
  pizzeria: { keeps: true, type: 'restaurant', style: 'warm', pairs: [[0xdccaa8, 0x8e3a2c], [0xd8ccb0, 0x3e5e44]], floor: [checker, quarry], accent: brick, ceiling: beams('pendant', 0xd8ccb8), wood: 0x6e4a32, wainscot: (_w, a) => tiled(0xe6e2d8, a, 1.2) },
  cantina: { type: 'restaurant', style: 'warm', pairs: [[0xd6a060, 0xa8503a], [0xd8b070, 0x3e7a80], [0xc98a68, 0x4a6a8a]], floor: quarry, ceiling: beams('pendant', 0xdcc8a8), wood: 0x6a4630, wainscot: (_w, a) => tiled(blend(a, 0xe8e0d0, 0.25), 0x6a4630, 1.1) },
  izakaya: { keeps: true, type: 'restaurant', style: 'modern', pairs: [[0xd8ccb4, 0x3e4a5e], [0xd4c8b0, 0x7a3a30], [0xcfc6b4, 0x4a5a50]], floor: [walnut, polished], accent: slats, ceiling: timber(), wood: 0x6a4a34, trim: 0x4a3628, wainscot: band('wood_panel', undefined, 0x4a3628, 1.0) },
  chinese: { type: 'restaurant', style: 'classic', pairs: [[0xdcc09a, 0x8e2e26], [0xd8c4a0, 0x7a2a28]], floor: [walnut, parquet], accent: (a) => paper(a), ceiling: coffers('pendant', 0xd8c4a0), wood: 0x5e3024, trim: 0x6a2e24, wainscot: panel(0x6a2e24, 0xa8843e, 1.05), soft: 0x7a3a30 },
  spice: { type: 'restaurant', style: 'warm', pairs: [[0xd4a070, 0x8a3a4a], [0xd8b080, 0x2e6a6a], [0xcfa878, 0x9a5a2a]], floor: [walnut, terrazzo(0xb09a80)], accent: (a) => paper(a), ceiling: flat('pendant', 0xe0ccb0), wood: 0x5e3c28, wainscot: panel(0x6a4030, 0xa8843e) },
  levant: { type: 'restaurant', style: 'warm', pairs: [[0xe4dccc, 0x3a6a8a], [0xe0d6c2, 0x3e7a78], [0xe2d4bc, 0x8a7a4a]], floor: [terrazzo(0xc4b49c), mosaic], accent: stone, ceiling: beams('pendant', 0xe4dccc), wood: 0x7a5a40, wainscot: (_w, a) => tiled(blend(a, 0xe8e4dc, 0.3), 0x7a5a40, 1.2) },
  smokehouse: { type: 'restaurant', style: 'warm', keeps: true, pairs: [[0xb8a488, 0x7a3e2e], [0xaea08a, 0x4e5a48]], floor: [oak, walnut], accent: deepBrick, ceiling: beams('pendant', 0xb8a890), wood: 0x5e4030, wainscot: band('wood_panel', 0x7a5a40, 0x5e4030, 1.3) },
  diner: { type: 'restaurant', style: 'warm', pairs: [[0xe4dcc8, 0xa83a34], [0xdce0d4, 0x3e8a88], [0xe6dcc0, 0x3a5a8a]], floor: [m('checker_tile', 0xc4b8a8), mosaic], accent: (a) => paint(blend(a, 0xe4dcc8, 0.2)), ceiling: flat('pendant', 0xe8e4dc), trim: 0x8a8c8e, wainscot: (_w, a) => tiled(blend(a, 0xe8e4dc, 0.35), 0xa8aaac, 1.1), frieze: true },
  quick: { type: 'restaurant', style: 'modern', pairs: [[0xe0d8c8, 0xb0603a], [0xdcd8cc, 0x4e7a5a], [0xe0d6c0, 0xc08a3a], [0xd8d6d0, 0x9a3e34]], floor: [tile(0x9a8e80), lvp, polished], accent: (a) => m('painted_brick', blend(a, 0xd8d0c4, 0.15)), ceiling: darkDeck(), trim: BLACK, wainscot: tiled(0xe2ded6, BLACK, 1.1) },
  bistro: { keeps: true, type: 'restaurant', style: 'warm', pairs: [[0xc8b89c, 0x4e6a5a], [0xcfc0a8, 0x4a5a74], [0xcbb49c, 0x8a5040]], floor: [parquet, mosaic], accent: (a) => paper(a), ceiling: beams(), wood: 0x6a4630, wainscot: (_w, a) => panel(a, 0x6a4630, 1.15) },
  roastery: { keeps: true, type: 'cafe', style: 'warm', pairs: [[0xdccfb8, 0x4e6458], [0xd8ccb8, 0x6a4e3e], [0xd6d0c0, 0x4a5a6a]], floor: [oak, polished], accent: brick, ceiling: beams(), wood: 0x6a4a34, wainscot: (_w, a) => panel(a) },
  patisserie: { type: 'cafe', style: 'warm', pairs: [[0xe6dccb, 0x7d9484], [0xe6dccc, 0x7a8ea4], [0xe8dcc8, 0xb08a70]], floor: [mosaic, parquet], ceiling: flat('pendant', 0xeee8de), trim: 0x4a544c, wainscot: (_w, a) => panel(blend(a, WHITE, 0.2), WHITE) },
  sweets: { type: 'cafe', style: 'modern', pairs: [[0xecdcd8, 0xd08a96], [0xdce8e2, 0x6aaea0], [0xece4cc, 0xd8a84a], [0xe2dcea, 0x9a84b8]], floor: [checker, terrazzo(0xcfc4bc)], ceiling: flat('pendant', 0xf0ebe4), trim: 0x5a5050, wainscot: (_w, a) => tiled(0xf0ece6, a, 1.2), frieze: true },
  tea: { type: 'cafe', style: 'modern', pairs: [[0xe8e0d2, 0x8aa07a], [0xeae0d6, 0xc09a80], [0xe4e0d4, 0x9a8a70]], floor: [m('luxury_vinyl_plank', 0xc8ac88), terrazzo(0xc8c0b4)], accent: slats, ceiling: flat('pendant', 0xf0ece4), wood: 0xa88a68, trim: 0x5a4a44, wainscot: (_w, a) => tiled(blend(a, 0xf0ece6, 0.4), 0xa88a68, 1.1) },
  canteen: { type: 'dining', style: 'institutional', pairs: [[0xdad2c2, 0x6a7a5a], [0xd6d2c8, 0x4e6480], [0xdccfb8, 0xa06a40]], floor: [terrazzo(0xb4a894), lvp], accent: slats, ceiling: grid, wood: OAK, trim: 0x5e5044, wainscot: panel(OAK) },

  pub: { keeps: true, type: 'restaurant', style: 'classic', pairs: [[0x7a6a50, 0x3e5a48], [0x8a6a54, 0x6a3430], [0x6e7464, 0x4a3a2c]], floor: [walnut, oak], accent: deepBrick, ceiling: beams('pendant', 0xa89a84), wood: 0x4e3424, wainscot: panel(0x54382a, 0x44301f, 1.3), soft: 0x5a3a30 },
  cocktail: { type: 'restaurant', style: 'classic', pairs: [[0x4e6a62, 0x6a4a5a], [0x5a5a74, 0x8a6a4a], [0x7a5458, 0x4a5a6a]], floor: [walnut, carpet(0x5a3a44, 'carpet_diamond_checker')], walls: paper, accent: (a) => paper(a), ceiling: flat('pendant', 0x6a5e58), wood: 0x4e3428, trim: 0x8a7048, wainscot: panel(0x4a3228, 0xa8843e, 1.1), soft: 0x5a3a44 },
  taproom: { type: 'restaurant', style: 'warm', keeps: true, pairs: [[0xb4a690, 0x5a6a5a], [0xb0a492, 0x8a5a3a]], floor: [oak, m('polished_concrete', 0x8a8074)], accent: brick, ceiling: darkDeck(), wood: 0x6a4a34, trim: 0x4a3628, wainscot: band('wood_panel', 0x7a5a40, 0x5a3c2a, 1.2) },
  sports: { keeps: true, type: 'restaurant', style: 'modern', pairs: [[0xa89c8c, 0x34486e], [0xa8a090, 0x8a3a30], [0xa09c90, 0x3e5a44]], floor: [walnut, concrete], accent: deepBrick, ceiling: darkDeck(), wood: 0x5a3c2a, trim: BLACK, wainscot: band('wood_panel', 0x6a4a36, BLACK, 1.2), frieze: true },
  club: { type: 'restaurant', style: 'modern', pairs: [[0x5e5468, 0x8a4a7a], [0x545a70, 0x4a7a8a], [0x64545a, 0x9a5a4a]], floor: [walnut, m('polished_concrete', 0x6a6868)], accent: (a) => m('padded_wall', a), ceiling: darkDeck('track'), wood: 0x4a3a34, trim: BLACK, soft: 0x4a4050 },

  bookshop: { keeps: true, type: 'shop', style: 'classic', pairs: [[0xd4c6aa, 0x4e6656], [0xd2c4aa, 0x7a4a3e], [0xccc4b0, 0x4a5a70]], floor: [oak, parquet], ceiling: beams('drum'), wood: 0x6a4630, wainscot: kit(0x6a4630) },
  boutique: { type: 'shop', style: 'modern', pairs: [[0xe6e0d6, 0xb8a090], [0xe2e0da, 0x8a9a8c], [0xe6dcd4, 0x9a8a9a], [0xe0dcd2, 0x6e7a88]], floor: [m('luxury_vinyl_plank', 0xc4a888), parquet, polished], ceiling: flat('track', 0xeeebe4), trim: 0x4a4440 },
  jeweller: { type: 'shop', style: 'classic', pairs: [[0xd8d0c2, 0x3e4a5e], [0xdcd2c4, 0x4a5e54], [0xd6ccc4, 0x6a4a54]], floor: [marble, carpet(0x6e645c)], walls: paper, accent: (a) => paper(a), ceiling: coffers('chandelier', 0xe4dccc), wood: 0x5a4030, trim: 0x8a7450 },
  florist: { type: 'shop', style: 'warm', pairs: [[0xd8dcc8, 0x5e7a5a], [0xe0d8c8, 0x6e8a6a]], floor: [quarry, terrazzo(0xb0aa98)], ceiling: beams(), wood: 0x7a5a40, wainscot: sage(0x5e6a50, 1.1) },
  showroom: { keeps: true, type: 'shop', style: 'warm', pairs: [[0xdcd4c6, 0x7a6a58], [0xd6d4cc, 0x5e6e78], [0xded2c0, 0x8a6a54]], floor: [oak, lvp], ceiling: deck('track'), wood: OAK, trim: 0x5a4a3c },
  supply: { type: 'shop', style: 'institutional', pairs: [[0xd0ccc2, 0xa85a34], [0xcccec8, 0x3e5a7a], [0xd2ccbc, 0x4e6a4a]], floor: [concrete, polished], walls: (c) => m('painted_block', c), accent: (a) => m('painted_block', a), ceiling: deck('strip'), trim: 0x5a5a58, wainscot: band('painted_block', 0x8e8a84, 0x6a6864, 1.2), frieze: true },
  gadget: { type: 'shop', style: 'modern', pairs: [[0xe2e2de, 0x3e6a9a], [0xe0deda, 0x5a5e66], [0xe2e0dc, 0xb04a44]], floor: [polished, tile(0xb4b2ac)], ceiling: flat('linear', 0xe8e8e6), trim: BLACK },
  hobby: { type: 'shop', style: 'modern', pairs: [[0xcfc6b4, 0x5a4a7a], [0xc8c4b8, 0x3e6a74], [0xd0c0ac, 0x9a4a3a]], floor: [lvp, { mat: 'floor_carpet', colour: 0x6a6470 }], ceiling: darkDeck('track'), trim: BLACK, wainscot: (_w, a) => dado(blend(a, 0x2a2a2a, 0.2)) },
  market: { type: 'shop', style: 'institutional', pairs: [[0xe0dcd2, 0x4e7a4a], [0xe0dad0, 0xa84a3a], [0xdcddd8, 0x3e6488]], floor: [tile(0xbab4a8), vct, polished], ceiling: grid, trim: 0x6a6a68, wainscot: (_w, a) => tiled(0xe4e2dc, a, 1.2), frieze: true },
  apothecary: { type: 'shop', style: 'modern', pairs: [[0xe2e4e0, 0x4a8a84], [0xe2e2e0, 0x4a6e9a]], floor: [tile(0xc0bcb4), lvp], ceiling: grid, trim: 0x8a8e90, wainscot: (w, a) => dado(blend(w, a, 0.4)) },
  cellar: { keeps: true, type: 'shop', style: 'classic', pairs: [[0xb8a48a, 0x6a3a40], [0xb0a48e, 0x4a5a44]], floor: [walnut, quarry], accent: deepBrick, ceiling: flat('track', 0x6e6258), wood: 0x5a3a28, wainscot: panel(0x5a3a28) },

  barber: { keeps: true, type: 'shop', style: 'classic', pairs: [[0xc8bca4, 0x3e4e5e], [0xc4b8a0, 0x6a3a34], [0xc0bcaa, 0x3e5446]], floor: [checker, mosaic], accent: deepBrick, ceiling: flat('pendant', 0xd8d0c0), wood: 0x5a3a28, wainscot: (_w, a) => tiled(0xe4e0d6, a, 1.3) },
  salon: { type: 'shop', style: 'modern', pairs: [[0xe4dcd2, 0x8a6e64], [0xe0ded8, 0x6a7a74], [0xe6dcd6, 0xa07a80]], floor: [walnut, marble, lvp], accent: (a) => paper(a), ceiling: flat('track', 0xeeeae4), trim: BLACK },
  nails: { type: 'shop', style: 'modern', pairs: [[0xece0dc, 0xc49a9a], [0xe6e0e6, 0xa89ab4], [0xeae2d6, 0xb8a088]], floor: [marble, tile(0xc8c0b8)], accent: (a) => paper(a), ceiling: flat('chandelier', 0xf2eee8), trim: 0x6a5a58, wainscot: panel(0xece6e0, 0xb09a6a, 0.95) },
  tattoo: { type: 'shop', style: 'modern', pairs: [[0x8a847c, 0x7a3a34], [0x7e8480, 0x3e5a5a], [0x8a8078, 0x5a4a6a]], floor: [checker, polished], accent: m('brick_charcoal'), ceiling: darkDeck('track'), trim: BLACK, wainscot: tiled(0x4a4a4c, BLACK, 1.2) },
  spa: { type: 'clinic', style: 'warm', pairs: [[0xcfc4b0, 0x7a8a74], [0xcbc0b0, 0x8a7460], [0xc8c6b8, 0x6e8084]], floor: [oak, lvp], walls: paper, accent: stone, ceiling: flat('recessed', 0xd8d0c2), wood: 0x7a5e48, soft: 0x9a8e7c },
  therapy: { type: 'clinic', style: 'warm', pairs: [[0xd4d0bc, 0x7a8a74], [0xd8ccb8, 0x8a7a68], [0xccd2cc, 0x6a7e8a]], floor: [carpet(0x9a8c7a), lvp], ceiling: flat('drum'), trim: WHITE, soft: 0x9a8c7a },
  surgery: { type: 'clinic', style: 'institutional', pairs: [[0xd4dcd8, 0x6a9a94], [0xd6dadc, 0x6a86a0]], floor: m('epoxy', 0x9aa4a4), ceiling: { shape: 'grid', mat: 'vinyl_ceiling_tile' }, trim: 0x8a8e90, wainscot: (_w, a) => tiled(blend(a, 0xe8e8e4, 0.5), 0x9a9c9e, 1.5) },
  kids: { type: 'clinic', style: 'warm', pairs: [[0xe4dcc4, 0x6a9ab0], [0xdce2d0, 0xd0a04a], [0xe2dcd4, 0x7aa07a]], floor: [lvp, tile(0xb8b0a0)], ceiling: grid, trim: WHITE, wainscot: (w, a) => dado(blend(w, a, 0.5), a) },
  yoga: { type: 'fitness', style: 'warm', pairs: [[0xdcd2c0, 0x9a8a74], [0xd6d4c6, 0x84907c]], floor: [m('wood_plank', 0xb89878), lvp], accent: slats, ceiling: flat('recessed', 0xe4ded2), wood: 0xa08060 },
  dojo: { type: 'fitness', style: 'modern', pairs: [[0xd6d2c8, 0x3e5480], [0xd4d0c8, 0x8a3a34]], floor: m('rubber_floor'), ceiling: deck('linear'), trim: BLACK, wainscot: (_w, a) => band('padded_wall', a, BLACK, 1.6) },

  chambers: { type: 'office', style: 'classic', pairs: [[0xd2c6ac, 0x4e5e52], [0xd0c4ae, 0x6e4a40], [0xccc6b6, 0x4a566a]], floor: [carpet(0x6a4a40), parquet], ceiling: flat('drum'), wood: 0x5e3e2a, wainscot: kit(0x5e3e2a), soft: 0x6a4a40 },
  tech: { type: 'office', style: 'modern', pairs: [[0xdedcd6, 0x3e7a8a], [0xdcdad4, 0xc07a3e], [0xdadcd8, 0x5e8a5a]], floor: [polished, { mat: 'floor_carpet', colour: 0x74726e }], ceiling: darkDeck('linear'), trim: BLACK },
};

export function themed(theme: Theme, seed: number, style?: Style): FinishSet {
  const S = SPECS[theme], n = seed >>> 0, [wall, accent] = S.pairs[n % S.pairs.length];
  const floors = Array.isArray(S.floor) ? S.floor : [S.floor], floor = floors[(n >>> 7) % floors.length];
  const wood = S.wood ?? OAK, trim = S.trim ?? wood, st = style ?? S.style;
  const feature = S.accent === null ? undefined : typeof S.accent === 'function' ? S.accent(accent) : S.accent ?? paint(accent);
  return {
    id: `${theme}/${n % S.pairs.length}`, theme, ...(S.keeps ? { keeps: true } : {}), type: S.type, style: st, floor,
    walls: (S.walls ?? paint)(wall), accent: feature, ceiling: S.ceiling,
    baseboard: { colour: trim, height: st === 'classic' ? 0.16 : 0.12, kit: false },
    trim: { colour: trim, crown: st === 'classic', ...(S.frieze ? { frieze: accent } : {}) },
    wainscot: typeof S.wainscot === 'function' ? S.wainscot(wall, accent) : S.wainscot,
    palette: { wall, accent, wood, soft: S.soft ?? blend(accent, 0x8a8074, 0.6) },
  };
}

type Rules = readonly (readonly [RegExp, Theme])[];
const FOOD: Rules = [
  [/concession/, 'quick'], [/cafeteria|dining hall|food hall|food court/, 'canteen'],
  [/bubble tea|boba|milk tea|matcha|smoothie|juice|nutrition/, 'tea'], [/steak/, 'steakhouse'],
  [/burger|diner|breakfast/, 'diner'], [/ice cream|frozen yogurt|frozen custard|gelato|donut|doughnut|cookie|chocolat|dessert|sweets/, 'sweets'],
  [/bakery|patisserie|bagel/, 'patisserie'], [/coffee|espresso|roaster/, 'roastery'],
  [/pizz|calzone/, 'pizzeria'], [/italian|trattoria/, 'trattoria'], [/chinese|cantonese|dim sum|sichuan/, 'chinese'],
  [/sushi|poke|ramen|soba|\bpho\b|noodle|hot pot|malatang|japan|korean|thai|vietnam|asian/, 'izakaya'],
  [/indian|nepal|ethiop|zambian|african/, 'spice'], [/mexican|tex-mex|taco|burrito|latin|salvador|ecuador|caribbean/, 'cantina'],
  [/mediterranean|middle eastern|halal|falafel|greek|moroccan|lebanese/, 'levant'], [/barbecue|bbq|soul food/, 'smokehouse'],
  [/tavern|\bpub\b/, 'pub'], [/chicken|wings|sandwich|deli|\bsubs?\b|wraps|fast.?food|fast.?casual|takeout/, 'quick'], [/caf[eé]/, 'roastery'], [/bistro|crepe/, 'bistro'],
];
const DRINK: Rules = [[/night ?club|music venue/, 'club'], [/cocktail|speakeasy|wine/, 'cocktail'], [/brew|tap ?room|beer bar/, 'taproom'], [/sports|college bar|gaming|axe/, 'sports']];
const GOODS: Rules = [
  [/comic|hobby|video game|metaphysical|fantasy|record|vinyl|guitar|music|instrument|skate|smoke|vape|tobacc|cannabis|dispensary/, 'hobby'], [/book/, 'bookshop'],
  [/jewel|coin|bullion|eyewear|optical/, 'jeweller'], [/florist|flower|\bplants?\b|houseplant/, 'florist'],
  [/cloth|apparel|fashion|boutique|thrift|sportswear|beauty|cosmetic|gift|candle|yarn|decor|lifestyle|alteration|tailor/, 'boutique'],
  [/furniture|furnish|mattress|salvage|antique|vintage|flooring|\brugs?\b|drapery|showroom|home goods/, 'showroom'],
  [/hardware|\bpaint|supply|parts|locksmith|rental|vacuum|bike|bicycle|pawn|engine/, 'supply'], [/wireless|phone|computer|electronic|repair|print/, 'gadget'],
  [/grocery|supermarket|discount|convenience|butcher|market/, 'market'], [/liquor/, 'cellar'], [/pharmacy/, 'apothecary'],
];
const BEAUTY: Rules = [[/barber/, 'barber'], [/tattoo|piercing/, 'tattoo'], [/nail/, 'nails'], [/massage|day spa|^spa|tanning/, 'spa']];
const CARE: Rules = [[/counsel|psycholog|group therapy|behavioral/, 'therapy'], [/massage|acupunct/, 'spa'], [/^(?!.*urgent).*(pediatric|children)/, 'kids']];
const SPORT: Rules = [[/yoga|pilates/, 'yoga'], [/boxing|jiu|martial|karate/, 'dojo']];
const WORK: Rules = [[/\blaw\b|legal|attorney/, 'chambers'], [/^(?!.*insur).*(software|\bai\b|analytics|cyber|computing|fintech|technology|design agency)/, 'tech']];

const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/_/g, ' ');
const first = (rules: Rules, text: string) => rules.find(([re]) => re.test(text))?.[1];

export function themeOf(t: Pick<Business, 'category' | 'name'> & Partial<Business>): Theme | undefined {
  const c = low(t.category), s = low(t.subcategory), n = low(`${t.name ?? ''} ${t.brand ?? ''}`);
  const read = (rules: Rules) => first(rules, s) ?? (s ? undefined : first(rules, n));
  switch (c) {
    case 'restaurant': { const q = read(FOOD); return q === 'roastery' || !q ? 'bistro' : q; }
    case 'fast food': { const q = read(FOOD); return q === 'bistro' || q === 'roastery' || !q ? 'quick' : q; }
    case 'cafe': return read(FOOD) ?? 'roastery';
    case 'dessert': return read(FOOD) ?? 'sweets';
    case 'campus dining': return s === 'dining hall' ? 'canteen' : s === 'cafe' ? 'roastery' : s === 'dessert' ? 'sweets' : first(FOOD, n) ?? (s === 'restaurant' ? 'bistro' : 'quick');
    case 'bar': return read(DRINK) ?? 'pub';
    case 'store': return read(GOODS);
    case 'grocery': return 'market';
    case 'convenience': return 'market';
    case 'liquor': return /convenience/.test(s) ? 'market' : 'cellar';
    case 'pharmacy': return 'apothecary';
    case 'salon': return read(BEAUTY) ?? 'salon';
    case 'health': return read(CARE);
    case 'fitness': return read(SPORT);
    case 'service': return /contractor|builder|preschool|child|tutor|school|studio|laundr|post office|rail|transit|cowork|funeral|cater|psychic|ticket/.test(s) ? undefined : first(GOODS, s);
    case 'auto': return /parts/.test(s) ? 'supply' : /dealer/.test(s) ? 'gadget' : undefined;
    case 'office': return read(WORK);
    default: return undefined;
  }
}

const TRADES: Record<string, Theme> = {
  steakhouse: 'steakhouse', italian: 'trattoria', pizza: 'pizzeria', latin: 'cantina', sushi: 'izakaya', hot_pot: 'izakaya', noodles: 'izakaya', asian: 'izakaya', chinese: 'chinese',
  indian: 'spice', mediterranean: 'levant', barbecue: 'smokehouse', diner: 'diner', burgers: 'diner', chicken: 'quick', sandwiches: 'quick', fast_food: 'quick', concession: 'quick',
  restaurant: 'bistro', coffee: 'roastery', cafe: 'roastery', bakery: 'patisserie', sweets: 'sweets', ice_cream: 'sweets', bubble_tea: 'tea', smoothie: 'tea', cafeteria: 'canteen', food_hall: 'canteen',
  bar: 'pub', pub: 'pub', cocktail_bar: 'cocktail', wine_bar: 'cocktail', taproom: 'taproom', sports_bar: 'sports', nightclub: 'club', music_venue: 'club', gaming_lounge: 'sports',
  books: 'bookshop', clothing: 'boutique', gifts: 'boutique', beauty: 'boutique', tailoring: 'boutique', specialty_food: 'boutique', jewelry: 'jeweller', eyewear: 'jeweller', flowers: 'florist',
  furniture: 'showroom', showroom: 'showroom', hardware: 'supply', bikes: 'supply', pawn: 'supply', electronics: 'gadget', repair: 'gadget', printing: 'gadget', car_dealer: 'gadget',
  hobby: 'hobby', skate: 'hobby', records: 'hobby', instruments: 'hobby', smoke: 'hobby', grocery: 'market', international_grocery: 'market', convenience: 'market', discount: 'market', pets: 'market',
  butcher: 'market', pharmacy: 'apothecary', liquor: 'cellar', barber: 'barber', hair: 'salon', nails: 'nails', tattoo: 'tattoo', spa: 'spa', massage: 'spa', tanning: 'spa',
  counseling: 'therapy', psychic: 'therapy', pediatrics: 'kids', yoga: 'yoga', martial_arts: 'dojo', law: 'chambers', tech: 'tech', design: 'tech',
};

const PURPOSES: Record<string, Theme> = {
  barbershop: 'barber', nail_salon: 'nails', tattoo_studio: 'tattoo', spa_room: 'spa', counseling_room: 'therapy', operating_room: 'surgery', preschool: 'kids',
  cafeteria: 'canteen', food_court: 'canteen', servery: 'canteen', concession_stand: 'quick', cocktail_bar: 'cocktail', cocktail_lounge: 'cocktail', taproom: 'taproom', sports_bar: 'sports', nightclub: 'club',
  bookstore: 'bookshop', florist: 'florist', hardware_store: 'supply', grocery_store: 'market', convenience_store: 'market', pharmacy: 'apothecary',
  mat_room: 'dojo',
};
const LIKELY: Record<string, Theme> = {
  jewelry_store: 'jeweller', hair_salon: 'salon', quick_service: 'quick', coffee_shop: 'roastery', bakery: 'patisserie', dessert_shop: 'sweets', tea_shop: 'tea', bar: 'pub',
  clothing_store: 'boutique', gift_shop: 'boutique', furniture_store: 'showroom', electronics_store: 'gadget', hobby_shop: 'hobby', bike_shop: 'supply', music_store: 'hobby', smoke_shop: 'hobby',
  pet_store: 'market', liquor_store: 'cellar',
};

export interface PurposeLike { id?: string; template?: string; trade?: string; building?: string; tenant?: Business; vague?: string }

const own = (t: Record<string, Theme>, k?: string) => (k && Object.hasOwn(t, k) ? t[k] : undefined);

export function themeFor(p: PurposeLike): Theme | undefined {
  const fixed = own(PURPOSES, p.id);
  if (fixed) return fixed;
  const trade = own(TRADES, p.trade);
  if (p.trade === 'pawn') return 'supply';
  if ((p.trade === 'restaurant' || p.trade === 'bar' || (p.trade === 'cafe' && p.tenant?.category === 'restaurant')) && p.tenant) return themeOf(p.tenant) ?? trade;
  return trade ?? own(LIKELY, p.id);
}

const EAT = new Set<RoomType>(['restaurant', 'cafe', 'dining']);
const FRONT = new Set<RoomType>(['lobby', 'waiting', 'office', 'open_office', 'meeting']);

export function suits(theme: Theme, type: RoomType, counter = false): boolean {
  const home = SPECS[theme].type;
  if (home === 'office') return FRONT.has(type) && type !== 'waiting';
  if (theme === 'kids') return type === 'clinic' || type === 'classroom' || type === 'waiting' || type === 'lobby';
  if (theme === 'therapy' || theme === 'spa') return type === 'clinic' || type === 'lounge' || type === 'waiting' || type === 'lobby' || (theme === 'spa' && type === 'shop');
  if (home === 'clinic') return type === 'clinic' || type === 'waiting' || type === 'lobby';
  if (EAT.has(home)) return EAT.has(type) || counter || (theme === 'cocktail' && type === 'lounge');
  if (home === 'shop') return type === 'shop' || counter;
  return type === home;
}

export function fitted(theme: Theme, type: RoomType, seed: number, style?: Style): FinishSet {
  const set = themed(theme, seed, style);
  if (set.type === type) return set;
  const out: FinishSet = { ...set, type };
  if (type === 'lobby' && theme === 'chambers') out.floor = marble;
  return out;
}

export function echo(set: FinishSet, theme: Theme, seed: number): FinishSet {
  const main = themed(theme, seed), { wall, accent, wood } = main.palette, home = main.type;
  if (home === 'office' || home === 'clinic' || home === 'fitness' || main.style === 'institutional') return set;
  const dark = home === 'restaurant' && main.style === 'classic';
  return {
    ...set, id: `restroom/${main.id}`, theme,
    floor: dark || theme === 'barber' || theme === 'diner' ? mosaic : tile(blend(accent, 0x8a847c, 0.6)),
    walls: paint(blend(wall, 0xe8e3d8, 0.2)),
    wainscot: { kind: 'band', mat: 'wall_tile', colour: blend(mute(accent, 0.2, 0.45), 0xe8e4dc, dark ? 0.45 : 0.55), height: 1.5, cap: dark ? wood : blend(accent, 0x2a2420, 0.2) },
    palette: main.palette,
  };
}
