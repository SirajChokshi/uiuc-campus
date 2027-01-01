import type { Business } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { givenUp, tenantsBeside } from '../climb/ownshops-held.ts';
import type { Kind } from '../kinds.ts';
import type { Door, Plan, PRoom } from '../plan.ts';

export type Shape = 'line' | 'counter' | 'carry' | 'coffee' | 'tea' | 'scoop' | 'sit' | 'hotpot' | 'island' | 'pub' | 'club'
  | 'bigbox' | 'grocery' | 'pharmacy' | 'quick' | 'aisles' | 'apparel' | 'tech' | 'show' | 'post' | 'bank' | 'keep';

export type Mark = 'rings' | 'chili' | 'star' | 'crown' | 'bell' | 'arrow' | 'leaf' | 'cup' | 'bean' | 'donut' | 'pizza' | 'burger' | 'drop'
  | 'octagon' | 'check' | 'cross' | 'heart' | 'sun' | 'wave' | 'shield' | 'clover' | 'bird' | 'flame' | 'paw' | 'egg' | 'spoon' | 'cone'
  | 'bowl' | 'brush' | 'block' | 'tiles' | 'cookie' | 'hat' | 'gem' | 'orb' | 'bolt' | 'house' | 'pepper' | 'fish' | 'plus' | 'antler' | 'bread';
export type Glow = 'dome' | 'globe' | 'bulb' | 'bar' | 'drum' | 'tube' | 'lantern' | 'panel' | 'shade' | 'string' | 'own';
export type Clad = 'plain' | 'slat' | 'plank' | 'tile' | 'brick' | 'steel' | 'ripple' | 'stone' | 'hedge' | 'stripe' | 'panel' | 'grid' | 'doodle';
export type Art = 'mural' | 'frames' | 'words' | 'neon' | 'tv' | 'merch' | 'shelves' | 'pennant' | 'mugs' | 'cubby' | 'food' | 'clock' | 'split' | 'spots' | 'none';

const FLOORS = {
  conc: ['polished_concrete', 0xa8a49c], dark: ['polished_concrete', 0x6c6a68], grey: ['vinyl_plank_grey', undefined], lvp: ['luxury_vinyl_plank', undefined],
  pale: ['luxury_vinyl_plank', 0xdcc49c], oak: ['hardwood', undefined], walnut: ['hardwood', 0x6a4a34], plank: ['wood_plank', undefined],
  tile: ['vinyl_tile', undefined], white: ['tile_large_light', 0xe8e6e0], big: ['tile_large_light', undefined], charcoal: ['tile_large_light', 0x5a5a5c],
  terr: ['terrazzo', undefined], marble: ['marble', undefined], quarry: ['quarry_tile', undefined], rubber: ['rubber_floor', 0x3c3e42],
  carpet: ['carpet', 0x7c7e82], maple: ['maple_sport_floor', undefined], checker: ['checker_tile', undefined],
} as const;
const WALLS = {
  paint: 'painted_plaster', tile: 'wall_tile', brick: 'brick', darkbrick: 'brick_charcoal', tanbrick: 'brick_tan', whitebrick: 'painted_brick',
  wood: 'wood_panel', slat: 'wood_slat', block: 'painted_block', metal: 'corrugated_metal', plaster: 'stucco', paper: 'wallpaper',
} as const;
const CEILS = { grid: 'acoustic_tile', open: 'exposed_structure', flat: 'painted_plaster', beam: 'wood_beam', coffer: 'deep_coffer', wood: 'wood_plank' } as const;

export type Lift = [Clad, number];
export interface Spec {
  p: Shape; c: [number, number]; m: Mark; badge?: [number, number];
  f: keyof typeof FLOORS | [keyof typeof FLOORS, number?];
  w: number | [keyof typeof WALLS, number?];
  top: keyof typeof CEILS | [keyof typeof CEILS, number];
  dado?: [number, number?, Clad?];
  band?: number;
  face?: Lift; art?: Art; say?: string; neon?: number;
  side?: Lift; art2?: Art;
  lamp?: Glow | [Glow, number];
  bar?: [number, Clad?, number?];
  seat?: [number, number, ('shell' | 'metal' | 'wood' | 'pad')?];
  kit?: [string?, string?];
  x?: string;
  menu?: [number, string];
  light?: [number, [number, number, number]?];
  stock?: number[];
  signs?: string[];
  frame?: number;
}

export interface Brand extends Spec {
  id: string;
  has: Set<string>;
  look: Look;
  counter: { c: number; clad: Clad; top: number };
  chair: number; tabletop: number;
  glow: Glow; glowC: number;
  bright: number; tone: [number, number, number];
}

const WHITE = 0xf2f0ea, INK = 0x26262a, GREY = 0xc8c6c2, OAK = 0xc49a68, WALNUT = 0x6a4630, PLANK = 0x9a6c44, CREAM = 0xeae0c8,
  RED = 0xc8202a, NAVY = 0x16294e, ORANGE = 0xe8601c, YELLOW = 0xf2c230, STEEL = 0xb4b8bc;

const DARKROOM: [number, [number, number, number]] = [0.72, [1, 0.8, 0.62]];
const COOL: [number, [number, number, number]] = [1.15, [1, 0.98, 0.95]];
const WARM: [number, [number, number, number]] = [1.0, [1, 0.88, 0.72]];
const BLACK: [keyof typeof CEILS, number] = ['open', 0x34322f];
const SNACKS = [0xd83a2a, 0xf2b81c, 0x2a6ac0, 0x3a9a4a, 0xee7a20, 0xf0e8d8];

const TABLE: Record<string, Spec> = {
  Target: { p: 'bigbox', c: [0xcc0000, 0xffffff], m: 'rings', f: ['big', 0xc8c4bc], w: 0xe6e4e0, top: ['grid', 0xe0e0de], band: 0xcc0000, face: ['plain', 0xcc0000], art: 'split',
    lamp: 'bar', bar: [0xcc0000, 'plain', 0xf4f4f4], x: 'selfcheck carts endcaps apparel produce coolers', stock: [0xcc0000, 0xf4f4f4, 0xc8b08a, 0x5a8ab8, 0xe8c040, 0x6aa088],
    signs: ['Grocery', 'Home', 'Beauty', 'Checkout', 'Dorm', 'Apparel'], light: [1.1, [1, 0.97, 0.93]] },
  Walgreens: { p: 'pharmacy', c: [0xd02030, 0xf4f1ea], m: 'plus', f: 'big', w: 0xf2eee4, top: 'grid', band: 0xd02030, lamp: 'panel', bar: [0xb8a080, 'plain', 0xf0ece4],
    dado: [0xa8896a, 0.2], x: 'pharmacy coolers endcaps', stock: SNACKS, signs: ['Pharmacy', 'Snacks', 'Health', 'Beauty', 'Drinks'], light: COOL },
  'CVS Pharmacy': { p: 'pharmacy', c: [0xcc0000, 0xffffff], m: 'heart', f: 'tile', w: WHITE, top: 'grid', band: 0xcc0000, lamp: 'bar', bar: [0xcc0000, 'plain', 0xeeeeee],
    seat: [0xcc0000, WHITE], x: 'pharmacy coolers endcaps wait', stock: [0xf4f4f4, 0x5a9ad0, 0xcc0000, 0xe8a0b8, 0x60b090], signs: ['Pharmacy', 'Beauty', 'Wellness', 'Snacks'], light: COOL },
  CarleRx: { p: 'pharmacy', c: [0x00693c, 0xf2f4f1], m: 'cross', f: 'lvp', w: WHITE, top: 'grid', band: 0x00693c, face: ['plank', 0xd8b888], lamp: 'panel', bar: [0xd8b888, 'plank', WHITE],
    seat: [0x00693c, OAK], x: 'pharmacy wait', stock: [0xf4f4f4, 0x7fbf3f, 0x5a90c0, 0x00693c], signs: ['Pharmacy'] },
  'Circle K': { p: 'quick', c: [0xd8102e, 0xf47b20], m: 'orb', f: 'big', w: WHITE, top: 'grid', band: 0xd8102e, lamp: 'panel', bar: [0x3a3a3e, 'stripe', WHITE],
    x: 'coffee soda frosty coolers', signs: ['Cold Drinks', 'Coffee', 'Beer'], stock: SNACKS, light: [1.25, [1, 1, 1]] },
  Niemanns: { p: 'grocery', c: [0xc83a24, 0xf4f4f1], m: 'house', f: 'lvp', w: WHITE, top: BLACK, band: 0x7aa8c8, face: ['plank', PLANK], lamp: ['bar', 0xf0f0f0], bar: [PLANK, 'plank', 0xd8b080],
    x: 'produce coolers', signs: ['Freezer', 'Cold Beer', 'The Market', 'Deli', 'Produce'], stock: SNACKS, light: [1.1, [1, 0.95, 0.88]] },
  'Fresh International Market': { p: 'grocery', c: [0xe8742a, 0x6cc048], m: 'leaf', f: 'conc', w: 0xe8843a, top: 'beam', face: ['grid', 0xf0dcb0], art: 'none', lamp: 'bar', bar: [WALNUT, 'slat', WHITE],
    x: 'produce coolers', signs: ['Produce', 'Seafood', 'Dessert Bar', 'Frozen'], frame: WALNUT },
  'Dollar General': { p: 'aisles', c: [0xffe000, INK], m: 'bolt', f: 'tile', w: 0xeeece4, top: 'grid', band: 0xffe000, lamp: 'panel', bar: [0x4a4a4c, 'plain', GREY], x: 'carts coolers dense', signs: ['Seasonal', 'Home', 'Food'] },
  AutoZone: { p: 'aisles', c: [0xf37f00, 0xd52b1e], m: 'bolt', f: 'tile', w: WHITE, top: ['open', 0xe8e8e8], band: 0xd52b1e, face: ['stripe', 0xf37f00], lamp: 'bar', bar: [0xd52b1e, 'plain', GREY],
    x: 'backcounter', stock: [0x1e2c5a, 0xf37f00, 0x2a2a2a, 0xc8c8c8, 0xd8b020], signs: ['Parts', 'Oil', 'Batteries'] },
  'Do it Best': { p: 'aisles', c: [0xd02a24, NAVY], m: 'house', f: ['tile', 0xcfcfcc], w: CREAM, top: ['open', 0xececec], lamp: 'bar', bar: [0x1c3264, 'plain', 0xd8c8a8],
    x: 'dense', stock: [0xc8a878, 0x2a5aa0, 0xc83a2a, 0xa8a8a8, 0xe8b820], signs: ['1', '2', '3', '4', 'Paint', 'Tools'] },
  'U-Haul': { p: 'show', c: [0xf06000, 0x2a8a3a], m: 'house', f: 'conc', w: WHITE, top: 'grid', face: ['plain', WHITE], art: 'words', say: 'YOUR STORAGE PLACE', lamp: 'bar', bar: [0xf06000, 'plain', GREY],
    x: 'boxes', stock: [0xc09a68, 0xb48c5c, 0xe8e8e8, 0xf06000] },
  Ebisu: { p: 'aisles', c: [0xe04a2e, 0xf49a2a], m: 'fish', f: ['conc', 0x9a9a9a], w: WHITE, top: 'flat', band: 0xe8602e, lamp: 'own', bar: [WHITE, 'plain', 0xe04a2e], face: ['grid', 0xf6e2c8], art: 'shelves',
    x: 'dense', stock: [0xf06a8a, 0xf6c22a, 0x6ac0e0, 0x8ad060, 0xffffff], signs: ['Snacks', 'Candy', 'Figures', 'Drinks'], light: COOL },
  DIGISO: { p: 'show', c: [0xf48ab8, 0xffffff], m: 'heart', f: 'marble', w: 0xf6b4cc, top: ['open', 0xf0a0c0], lamp: 'globe', face: ['plain', 0xf08ab4], art: 'words', say: 'HELLO CUTE', bar: [WHITE, 'plain', 0xf6c0d4],
    stock: [0xffffff, 0xf8a0c0, 0xa8d8f0, 0xc8b0f0, 0xfff0a0], x: 'coolers isles', light: [1.15, [1, 0.93, 0.95]] },
  'Gameday Spirit': { p: 'apparel', c: [NAVY, ORANGE], m: 'block', f: 'conc', w: CREAM, top: 'grid', band: NAVY, face: ['slat', CREAM], art: 'merch', side: ['plank', CREAM], art2: 'merch', lamp: 'panel',
    bar: [NAVY, 'plain', OAK], stock: [ORANGE, NAVY, 0xe8e8e8, 0x8a8c90, 0xe8782a] },
  'Underground Printing': { p: 'apparel', c: [0x1e1e20, 0xeae6dc], m: 'bolt', f: 'conc', w: 0xe6e2da, top: BLACK, face: ['plain', 0x202022], art: 'merch', lamp: 'bar', bar: [0x1e1e20, 'plain', 0x8a5c48], x: 'desks pickup',
    stock: [0x2a2a2e, 0xc83a30, 0x3a6aa0, 0xe8e0d0, 0x4a8a5a] },
  'Simplified Computers': { p: 'tech', c: [0xc84347, INK], m: 'orb', f: 'lvp', w: WHITE, top: 'grid', face: ['plain', 0xc84347], lamp: 'panel', bar: [INK, 'plain', OAK], seat: [0x8a6444, 0xa07a54], stock: [WHITE, 0x2a2a2e, 0x3a7ad0] },
  'AT&T': { p: 'tech', c: [0x00a8e0, 0xffffff], m: 'orb', f: ['carpet', 0x8a8e94], w: WHITE, top: 'grid', face: ['plain', 0x00a8e0], side: ['plain', 0x0098cc], art2: 'shelves', art: 'split', lamp: 'drum',
    bar: [WHITE, 'plain', WHITE], seat: [0x00a8e0, WHITE], light: COOL },
  Verizon: { p: 'tech', c: [0xee0000, 0xf8a020], m: 'check', f: ['big', 0xb8b8b8], w: 0xe8e8e8, top: 'flat', face: ['plain', INK], side: ['grid', OAK], art2: 'shelves', lamp: 'drum', bar: [OAK, 'slat', WHITE], seat: [0x505050, OAK], light: COOL },
  NuEra: { p: 'show', c: [0x1c2a50, 0xe8492f], m: 'leaf', f: 'pale', w: 0xe8e8e6, top: ['open', 0xd8d8d8], face: ['plain', 0x1c2a50], lamp: ['tube', WHITE], bar: [WHITE, 'plain', WHITE], x: 'queue kiosk backcounter' },
  Sunnyside: { p: 'show', c: [0xe87f1c, 0xfaf4e8], m: 'sun', f: 'pale', w: 0xf4efe6, top: 'flat', face: ['plain', 0xe87f1c], side: ['grid', OAK], art2: 'cubby', lamp: 'drum', bar: [OAK, 'slat', WHITE], stock: [WHITE, 0xe87f1c, 0x8ab080, 0xf0d080], x: 'isles screens' },
  'Fannie May': { p: 'show', c: [0x5a2634, 0xc8a860], m: 'gem', f: 'marble', w: 0xece8e0, top: 'flat', face: ['doodle', 0x5a2634], art: 'split', band: 0x5a2634, lamp: ['globe', 0xffd890], bar: [0x5a2634, 'panel', WHITE], x: 'cases isles', stock: [0x5a2634, 0xc8a860, 0xf0e8e0, 0x7a4a30] },
  'JB Hawks': { p: 'show', c: [0xd01b24, 0x231f20], m: 'bird', f: 'tile', w: WHITE, top: 'grid', band: 0xd01b24, lamp: 'panel', bar: [0x9a744e, 'plank', 0x2a2a2a], x: 'cases backcounter', stock: [0xd01b24, 0x2a2a2a, 0x40a0d0, 0x60c060] },
  'Pawn King': { p: 'show', c: [0x34508c, 0xd4b24e], m: 'crown', f: 'tile', w: 0xe8e4da, top: 'grid', band: 0x34508c, lamp: 'panel', bar: [0x34508c, 'plain', 0x222222], x: 'cases backcounter', stock: [0x2a2a2e, 0x8a8a8a, 0xd4b24e, 0xa83a30] },
  USPS: { p: 'post', c: [0x1f3a78, 0xc0202e], m: 'bird', f: ['terr', 0x6a6a6c], w: 0xe4e4e0, top: 'grid', band: 0x1f3a78, face: ['plain', 0x1f3a78], art: 'words', say: 'COUNTER SERVICE', lamp: 'panel', bar: [0x8a8e94, 'plain', 0x3a3c40], x: 'kiosk', signs: ['Drop-Off', 'Self Service'] },

  Chipotle: { p: 'line', c: [0xa81612, 0xf0e6d8], m: 'chili', f: 'conc', w: ['wood', 0xc8a074], top: BLACK, face: ['tile', 0xf0f0ec], side: ['ripple', 0xa8acb0], art2: 'split', dado: [0xa0a4a8, 0.95, 'ripple'],
    lamp: 'tube', bar: [0xb08458, 'plank', STEEL], seat: [0x9a9ea2, 0xc89c68, 'metal'], x: 'pickup soda soffit benches long rail', menu: [0x4a2a18, 'bowl'] },
  Qdoba: { p: 'line', c: [0xe8862a, 0x1e7a78], m: 'flame', f: 'grey', w: 0xd87a2a, top: BLACK, face: ['tile', 0x1e8480], side: ['plain', 0xe07a22], art2: 'split', lamp: 'dome',
    bar: [PLANK, 'slat', WHITE], seat: [0x6a4a38, OAK, 'wood'], x: 'booths soda screens soffit banquette', menu: [0x1a1a1a, 'bowl'] },
  'Panda Express': { p: 'line', c: [0xc4203a, 0xe8b040], m: 'paw', f: 'grey', w: 0xe8dcc8, top: ['flat', 0x3a3434], face: ['tile', 0x2a2a2c], side: ['plank', PLANK], art2: 'mural', art: 'split', lamp: ['lantern', 0xff8a5a],
    bar: [0xe8dcc0, 'grid', 0x2a2a2c], seat: [0xa82030, OAK, 'pad'], x: 'pickup soffit wok', menu: [0xb81c30, 'noodle'] },
  Subway: { p: 'line', c: [0x008c15, 0xffc20d], m: 'arrow', f: 'lvp', w: 0xf2efe6, top: 'flat', dado: [0x1f7a3a, 1.0, 'tile'], face: ['tile', 0x1f7a3a], side: ['plain', 0xffc20d], art2: 'words', say: 'FRESHLY SLICED',
    lamp: 'bar', bar: [OAK, 'slat', WHITE], seat: [0x1f8a3a, OAK, 'shell'], x: 'soda screens booths chips', menu: [0x0c6a20, 'sub'] },
  Potbelly: { p: 'line', c: [0x1f3a2c, 0xc9a24a], m: 'house', f: 'walnut', w: 0x9aaa84, top: ['grid', 0xc8b898], frame: 0x2a4a3a, dado: [WALNUT, 1.0, 'panel'], face: ['plain', 0xd8782a], art: 'frames', side: ['plain', 0x3a8a8a], art2: 'frames',
    lamp: ['shade', 0xe8c070], bar: [0x4a2e20, 'panel', 0xc8b088], kit: ['chair_bistro', 'table_two_top'], x: 'stove soda', menu: [0x1f3a2c, 'sub'], light: [1.0, [1, 0.86, 0.68]] },
  "Jersey Mike's Subs": { p: 'line', c: [0x184b7e, 0xd83c37], m: 'wave', f: 'lvp', w: ['wood', 0xa88a6a], top: 'flat', face: ['tile', WHITE], side: ['plank', PLANK], art2: 'words', say: 'ON THE JERSEY SHORE', lamp: 'globe',
    bar: [0x184b7e, 'plank', WHITE], kit: ['chair_bistro', 'table_two_top'], x: 'soda', menu: [0x184b7e, 'sub'] },
  "Moe's Southwest Grill": { p: 'line', c: [0x1fc0c8, 0xd54006], m: 'pepper', f: 'grey', w: WHITE, top: BLACK, dado: [0xd54006, 1.0], face: ['tile', 0xf0e0c0], side: ['plain', 0x1fb8c0], art2: 'mural', lamp: 'dome',
    bar: [0xd54006, 'tile', WHITE], seat: [0x1fb8c0, 0xd8b488, 'shell'], x: 'soda banquette', menu: [0x242021, 'bowl'] },
  'Forage Kitchen': { p: 'line', c: [0x7a8a4a, 0xf0b030], m: 'leaf', f: 'conc', w: WHITE, top: 'flat', face: ['tile', 0xa8b898], side: ['plain', 0xf4e4c0], art2: 'mural', art: 'neon', say: 'GOOD BOWLS', neon: 0xff70b0, lamp: 'globe',
    bar: [WHITE, 'tile', OAK], seat: [0x7a8a4a, 0xd8bc90, 'wood'], x: 'hedge', menu: [0x2c2e31, 'bowl'] },
  'Thai Fusion': { p: 'line', c: [0xd8322c, INK], m: 'leaf', f: 'tile', w: ['tile', WHITE], top: 'grid', face: ['tile', WHITE], bar: [0x2a2a2c, 'plain', STEEL], lamp: 'panel', x: 'screens soda', menu: [0xd8322c, 'noodle'] },
  Yangguofu: { p: 'hotpot', c: [0xe8702a, 0x3a8a50], m: 'bowl', f: 'grey', w: ['slat', 0xd8b88c], top: 'flat', face: ['plain', 0xf0e8dc], art: 'food', lamp: 'globe', bar: [OAK, 'slat', WHITE], seat: [0x3a8a50, WHITE, 'pad'], x: 'banquette', menu: [0xe8702a, 'noodle'] },
  'Zhang Liang Malatang': { p: 'hotpot', c: [0xef5922, 0xf2c14e], m: 'bowl', f: 'white', w: WHITE, top: ['flat', 0xef7a3a], face: ['plain', 0xef5922], side: ['plain', 0x2a2a2e], art2: 'neon', say: 'PICK YOUR BOWL', lamp: ['globe', 0xffc890],
    bar: [0xef5922, 'plain', WHITE], seat: [0xef5922, 0xf0eee8, 'shell'], x: 'banquette', menu: [INK, 'noodle'] },

  "McDonald's": { p: 'counter', c: [0xf0b020, 0xda291c], badge: [0x2a2a2c, 0xffc72c], m: 'burger', f: 'grey', w: 0xd8d4cc, top: 'flat', face: ['plank', 0x9a744e], side: ['plain', 0xffc72c], art2: 'split', dado: [0x4a4a4c, 1.0, 'slat'], band: 0x3a3a3c,
    lamp: ['tube', 0xffc72c], bar: [0x6a5a4a, 'slat', 0xe8e4dc], seat: [0xe8a820, 0xb08a60, 'shell'], x: 'kiosk kiosk screens pickup booths soda long', menu: [0x1c1c1e, 'burger'], light: [1.05, [1, 0.95, 0.88]] },
  'Burger King': { p: 'counter', c: [0xd62300, 0xff8732], m: 'crown', f: 'grey', w: 0xf5ebdc, top: ['flat', 0x502314], face: ['brick', 0xa85a3a], art: 'neon', say: 'FLAME GRILLED', side: ['plain', 0xd62300], art2: 'split', lamp: ['dome', 0x502314],
    bar: [0x502314, 'plain', 0xd8c8b0], seat: [0xff8732, OAK, 'shell'], x: 'kiosk screens booths soda', menu: [0x502314, 'burger'] },
  'Taco Bell': { p: 'counter', c: [0x702082, 0x2ac0c0], m: 'bell', f: 'big', w: 0x7a3a9a, top: ['flat', 0x2a2234], face: ['tile', 0xece8f0], side: ['plain', 0x2ab8b8], art2: 'mural', lamp: ['globe', 0xe8b0ff],
    bar: [WHITE, 'plain', 0x702082], seat: [0x702082, OAK, 'shell'], x: 'kiosk kiosk screens pickup soda banquette', menu: [0x4a1a60, 'bowl'], light: [1.0, [1, 0.92, 1]] },
  "Raising Cane's": { p: 'counter', c: [0xd81e2e, 0xf2c230], m: 'paw', f: 'plank', w: 0xe8dcc4, top: 'wood', frame: 0x8a5a34, face: ['brick', 0xa85a44], badge: [0xd81e2e, 0xffffff], art: 'split', side: ['plain', 0x2d1a18], art2: 'frames', lamp: ['globe', 0xffd8a0],
    bar: [0xd81e2e, 'tile', WHITE], seat: [0xd81e2e, 0xc8a070, 'metal'], x: 'kiosk love tree long long booths neonsign', menu: [0xd81e2e, 'chicken'], light: [1.05, [1, 0.9, 0.78]] },
  'Chick-fil-A': { p: 'counter', c: [0xe51636, WHITE], m: 'bird', f: 'lvp', w: WHITE, top: 'flat', dado: [PLANK, 1.0, 'panel'], face: ['tile', WHITE], side: ['plain', 0xe51636], art2: 'spots', lamp: 'dome',
    bar: [WHITE, 'tile', 0x3a3a3c], seat: [0xb01c30, WALNUT, 'pad'], x: 'screens booths soda', menu: [0xe51636, 'chicken'] },
  KFC: { p: 'counter', c: [0xe4002b, WHITE], m: 'house', f: 'big', w: WHITE, top: 'flat', face: ['stripe', 0xe4002b], side: ['tile', WHITE], art2: 'frames', lamp: 'dome', bar: [WHITE, 'stripe', 0xe8e4dc], seat: [0xe4002b, WHITE, 'shell'], x: 'screens soda', menu: [0x1a1a1a, 'chicken'] },
  "Dunkin'": { p: 'counter', c: [0xff671f, 0xda1884], m: 'donut', f: 'lvp', w: 0xd4d4d2, top: ['flat', 0x3a3a3c], face: ['slat', 0x4a4c50], art: 'words', say: 'FRESH DONUTS', side: ['stripe', 0xff671f], art2: 'split', band: 0xff671f,
    lamp: 'bar', bar: [WHITE, 'plain', 0x3a3a3c], seat: [0xff671f, WHITE, 'shell'], x: 'cases screens donut ledge', menu: [0xff671f, 'donut'], light: [1.1, [1, 0.97, 0.93]] },
  Cracked: { p: 'counter', c: [0xf8c008, INK], m: 'egg', f: 'lvp', w: 0xf8c820, top: ['grid', 0xf0f0f0], dado: [0x4a4a4e, 1.05, 'stone'], face: ['plain', 0xf8c820], art: 'split', side: ['plain', 0xf8c820], art2: 'frames', lamp: 'panel',
    bar: [INK, 'stone', 0xf8c008], seat: [0x222224, 0xe8702a, 'metal'], x: 'four flags', menu: [INK, 'egg'], light: [1.05, [1, 0.96, 0.88]] },
  'Atomic Wings': { p: 'counter', c: [0xee5a3c, 0x2a7ad0], m: 'bolt', f: 'conc', w: WHITE, top: ['grid', 0x4a4a4c], face: ['plain', WHITE], art: 'mural', side: ['plain', 0xee5a3c], art2: 'tv', lamp: 'bar',
    bar: [0xd0aa78, 'plank', 0x2a2624], seat: [0xee5a3c, 0xd8b488, 'wood'], x: 'hightop banquette column tvs', menu: [0x2a2624, 'chicken'] },
  'bb.q Chicken': { p: 'counter', c: [0xd7193a, 0xf2c230], m: 'bird', f: 'conc', w: 0xe8e2d8, top: ['flat', 0xc8202e], face: ['plain', 0x3a3a3e], art: 'split', side: ['plain', 0x7a8048], art2: 'frames', lamp: 'bulb',
    bar: [WHITE, 'plain', 0xd7193a], seat: [0xf2c230, OAK, 'metal'], x: 'screens soda mix', menu: [0x1a1a1a, 'chicken'] },
  'CM Chicken': { p: 'counter', c: [0xe0621f, 0x1e1e20], m: 'flame', f: 'charcoal', w: 0xe8e8e4, top: 'grid', dado: [0x2a2a2c, 1.0], face: ['plain', 0xe0621f], side: ['plain', 0x1e1e20], art2: 'words', say: 'CRISPY ALL DAY', lamp: 'tube',
    bar: [0xe0621f, 'plain', OAK], x: 'kiosk kiosk screens few', seat: [0x2a2a2c, OAK, 'metal'], menu: [0xe0621f, 'chicken'] },
  "Dave's Hot Chicken": { p: 'counter', c: [0xc8202f, 0xf2cf1d], m: 'flame', f: 'conc', w: 0x3a3a3c, top: BLACK, dado: [STEEL, 1.0, 'grid'], face: ['doodle', 0x2a6a9a], art: 'mural', lamp: 'dome',
    bar: [0xc8202f, 'tile', STEEL], seat: [0xc8202f, OAK, 'metal'], menu: [0xc8202f, 'chicken'] },
  Wingstop: { p: 'carry', c: [0x006938, 0xc4262e], m: 'bird', f: 'tile', w: 0xa8a49c, top: 'flat', dado: [0xa0a4a8, 1.0, 'ripple'], face: ['plain', 0x0c4a2c], side: ['plain', INK], art2: 'words', say: 'ENDLESS FLAVOR', frame: 0xc4262e, lamp: ['dome', 0x8a8e94],
    bar: [0x006938, 'ripple', STEEL], x: 'tvs', menu: [0x006938, 'chicken'] },
  "Culver's": { p: 'counter', c: [0x155195, 0xffffff], m: 'drop', f: 'big', w: 0xe8e0d0, top: ['beam', 0xe8e0d0], frame: 0x155195, face: ['tile', 0xc8b090], side: ['plain', 0x155195], art2: 'tv', lamp: 'drum',
    bar: [0x155195, 'panel', 0xe8e0d0], seat: [0x155195, 0xd8c0a0, 'pad'], x: 'screens booths soda', menu: [0x155195, 'burger'] },
  "Arby's": { p: 'counter', c: [0xd61820, CREAM], m: 'hat', f: 'tile', w: CREAM, top: 'grid', dado: [CREAM, 0.95, 'panel'], band: 0xa87080, frame: 0xd61820, face: ['plain', 0xd61820], lamp: ['dome', 0xc8a050], bar: [0xd61820, 'plain', CREAM], kit: ['chair_bistro', 'table_two_top'], menu: [0xa81820, 'sub'] },
  "Steak 'n Shake": { p: 'counter', c: [0xc8102e, WHITE], m: 'bird', f: 'checker', w: WHITE, top: 'grid', band: 0xc8102e, dado: [0xc8102e, 1.0, 'tile'], face: ['stripe', 0xc8102e], art: 'neon', say: 'STEAKBURGERS', lamp: 'globe',
    bar: [STEEL, 'ripple', 0xc8102e], seat: [0xc8102e, WHITE], x: 'kiosk booths', menu: [0x151515, 'burger'] },
  'DQ Grill & Chill': { p: 'counter', c: [0xd8202f, 0xf5a43c], m: 'spoon', f: 'big', w: WHITE, top: 'flat', face: ['tile', 0x445262], side: ['plain', 0xf5a43c], art2: 'split', band: 0xd8202f, lamp: 'globe',
    bar: [0xd8202f, 'plain', WHITE], seat: [0xd8202f, WHITE, 'shell'], x: 'screens booths', menu: [0xd8202f, 'cone'] },
  "Jimmy John's": { p: 'counter', c: [0xd0212e, 0x1e1e20], m: 'star', f: 'charcoal', w: ['tile', WHITE], top: 'flat', face: ['tile', WHITE], art: 'words', say: 'SUBS IN A FLASH', side: ['plain', 0x1e1e20], art2: 'split', band: 0xd0212e,
    lamp: ['tube', 0xd0212e], bar: [0x1e1e20, 'plain', WHITE], seat: [0xd0212e, 0x2a2a2c, 'metal'], x: 'chips frontchips soda', menu: [0x1e1e20, 'sub'], signs: ['ORDER HERE'] },
  'Fat Sandwich Company': { p: 'counter', c: [0xe8641e, NAVY], m: 'burger', f: 'walnut', w: 0xe8641e, top: 'flat', dado: [NAVY, 1.0], face: ['plain', NAVY], art: 'words', say: 'FAT LUIGI FAT MULE', side: ['plain', 0xe8641e], art2: 'split', lamp: 'dome',
    bar: [NAVY, 'plain', 0xe8641e], seat: [NAVY, OAK], x: 'soda few', menu: [NAVY, 'sub'] },
  'Burrito King': { p: 'counter', c: [0xecc93a, 0xe87a5a], m: 'crown', f: 'lvp', w: 0xe8805e, top: 'flat', face: ['plain', 0x2a2a30], art: 'neon', say: 'OPEN LATE', lamp: 'bulb', bar: [0xe8e0d0, 'plain', WALNUT], kit: ['chair_bistro', 'table_four_top'], x: 'ledge', menu: [0x1a1a1f, 'bowl'] },
  'Noodles & Company': { p: 'counter', c: [0xc8323a, 0x9ab890], m: 'bowl', f: ['carpet', 0x8a8a88], w: 0xeeece4, top: BLACK, face: ['grid', OAK], art: 'cubby', side: ['plain', 0xb8ccb0], art2: 'frames', lamp: ['drum', 0xc8945a],
    bar: [PLANK, 'plank', 0xf0f0f0], seat: [0x8a8e92, 0xd4b084, 'metal'], x: 'long long booths soda duct four', menu: [0x2a6a8a, 'noodle'] },
  'Sticky Rice': { p: 'counter', c: [0x1d2a4f, 0xf26a21], m: 'leaf', f: ['big', 0xd8ccb4], w: 0xf0ece2, top: 'flat', dado: [0x222224, 1.0], face: ['grid', OAK], art: 'neon', say: 'FRESH NOODLES', neon: 0xfff0d8, side: ['plain', 0xe8dcc0], art2: 'mural', lamp: ['lantern', 0xf8e8c8],
    bar: [OAK, 'grid', 0x222224], seat: [0x3a3a3c, 0xd8bc90, 'wood'], x: 'kiosk', menu: [0x1d2a4f, 'noodle'] },
  "Mia Za's": { p: 'counter', c: [0xc93a36, 0xdcb11a], m: 'pizza', f: 'tile', w: 0xf0e6d0, top: 'flat', dado: [0x3a6a3a, 1.0, 'tile'], face: ['tile', 0xdcb11a], art: 'food', side: ['brick', 0xb06a50], art2: 'pennant', lamp: 'bulb',
    bar: [WALNUT, 'plank', WHITE], kit: ['chair_wood_slat', 'table_two_top'], x: 'kiosk kiosk booths cases', menu: [0x232428, 'pizza'] },
  'Smoothie King': { p: 'carry', c: [0xe31c24, 0x111111], m: 'crown', f: 'big', w: WHITE, top: 'flat', face: ['tile', WHITE], side: ['plain', 0x111111], art2: 'split', band: 0xe31c24, lamp: 'bar', bar: [0xe31c24, 'plain', WHITE], seat: [0x111111, WHITE, 'shell'], x: 'pickup screens few stockwall', menu: [0xe31c24, 'cup'], stock: [0xe31c24, WHITE, 0x222222] },
  'Tropical Smoothie Cafe': { p: 'counter', c: [0xf0782a, 0xa8c040], m: 'sun', f: 'maple', w: 0xb8c8a8, top: 'flat', dado: [0xb8c8a8, 0.95, 'panel'], frame: CREAM, face: ['plain', 0xc8402a], side: ['plain', 0xb8c8a8], art2: 'frames', lamp: 'drum',
    bar: [WHITE, 'panel', OAK], seat: [0xf0782a, WHITE, 'shell'], menu: [0x3a7a8a, 'cup'] },
  'Einstein Bros. Bagels': { p: 'counter', c: [0xb88a3a, 0x2a211c], m: 'donut', f: ['big', 0xd8c8a8], w: ['tile', WHITE], top: 'flat', face: ['tile', 0xe8dcc0], lamp: 'globe', bar: [0xd8c8a8, 'tile', WHITE], seat: [0x8a6a40, WHITE, 'wood'], x: 'cases coffee', menu: [0x2a211c, 'donut'] },

  "Domino's": { p: 'carry', c: [0x0a62b0, 0xd4243a], m: 'pizza', f: 'big', w: WHITE, top: 'grid', face: ['tile', 0x0a62b0], side: ['tile', 0xd4243a], art2: 'split', band: 0x0a62b0, lamp: 'panel', bar: [0x0a62b0, 'tile', WHITE], art: 'words', say: 'HOT FRESH PIZZA', x: 'makeline', menu: [0x0a62b0, 'pizza'] },
  "Papa John's": { p: 'carry', c: [0x1f6a3e, 0xc8202f], m: 'pizza', f: 'big', w: ['tile', WHITE], top: 'flat', face: ['slat', 0x1f5a38], art: 'split', lamp: 'dome', bar: [0x1f6a3e, 'slat', OAK], x: 'makeline', menu: [0x1f6a3e, 'pizza'] },
  'Little Caesars': { p: 'carry', c: [0xff6000, 0x1a1a1a], m: 'pizza', f: 'charcoal', w: 0xe8e8e8, top: 'grid', face: ['plain', 0x1e1e20], art: 'words', say: 'HOT AND READY ZONE', side: ['plain', 0xff6000], art2: 'split', lamp: 'panel', bar: [0x26262a, 'stripe', 0x3a3a3c], x: 'locker screens', menu: [0xff6000, 'pizza'] },
  "Jet's Pizza": { p: 'carry', c: [0xc62a35, 0x2a8a40], m: 'tiles', f: 'tile', w: WHITE, top: 'grid', dado: [0x2a8a40, 1.1, 'stripe'], face: ['plain', 0x6e2c33], art: 'food', lamp: 'panel', bar: [0xc62a35, 'tile', WHITE], x: 'makeline', menu: [0xc62a35, 'pizza'] },
  'D.P. Dough': { p: 'carry', c: [0xb8322d, WHITE], m: 'bread', f: ['tile', 0x7a5a44], w: 0xb03a30, top: 'grid', dado: [0x8a8682, 1.0, 'plank'], face: ['plain', 0x2a2e2c], art: 'words', say: 'CALZONES TILL LATE', side: ['plain', 0xb03a30], art2: 'shelves', stock: [WHITE, 0xe8e4dc], lamp: 'panel', bar: [0xd8d4cc, 'plain', 0xc0302a], menu: [0x2a2e2c, 'sub'] },
  'Crumbl Cookies': { p: 'carry', c: [0xffa8c4, 0x26262a], m: 'cookie', f: ['conc', 0xb0b0b0], w: 0xf8f8f8, top: 'flat', face: ['tile', 0xffc0d4], band: 0xffb0cc, lamp: 'panel', bar: [WHITE, 'plain', 0xffa8c4], x: 'cases makeline', menu: [0xffa8c4, 'cookie'] },
  'Insomnia Cookies': { p: 'carry', c: [0x6f52b5, 0xf2d030], m: 'cookie', f: 'lvp', w: 0x6a4ab0, top: 'flat', face: ['tile', WHITE], art: 'words', say: 'WARM COOKIES DELIVERED', side: ['plain', 0x5a3aa0], art2: 'split', lamp: 'globe',
    bar: [0x5a3aa0, 'plain', WHITE], seat: [0xf2d030, OAK], x: 'cases ledge screens', menu: [0x3a2470, 'cookie'] },

  'Baskin-Robbins': { p: 'scoop', c: [0xf05097, 0x2a6ac8], m: 'cone', f: ['conc', 0xc8c4c0], w: WHITE, top: 'grid', band: 0xf05097, face: ['plain', 0xf8c8dc], lamp: 'globe', bar: [STEEL, 'steel', WHITE], seat: [0xf05097, WHITE, 'shell'], x: 'screens few coolers', menu: [0xf05097, 'cone'] },
  'The Main Scoop': { p: 'scoop', c: [0xd9569a, 0xd99a48], m: 'cone', f: 'oak', w: ['brick', undefined], top: ['grid', 0x4a4a4a], face: ['plain', WHITE], art: 'split', lamp: 'globe', bar: [WHITE, 'plain', WHITE], seat: [0x222224, 0x26262a, 'metal'], x: 'banquette', menu: [0x1a1a1a, 'cone'] },

  Starbucks: { p: 'coffee', c: [0x00704a, 0x1e3932], m: 'star', f: 'grey', w: 0xe6ded0, top: ['flat', 0x5a4e44], dado: [0x5a3a28, 1.0, 'plank'], face: ['tile', 0x0c5a40], art: 'split', side: ['slat', 0x7a5438], art2: 'frames', lamp: ['bulb', 0xffc880],
    bar: [0x6a4a32, 'slat', 0x2a2a2a], kit: ['chair_wood_slat', 'table_two_top'], x: 'cases long lounge stockwall pickup', stock: [0x00704a, 0xf0ece0, 0x8a5a3a, 0x1e3932], menu: [0x1e3932, 'cup'], light: [0.98, [1, 0.88, 0.74]] },
  'Espresso Royale': { p: 'coffee', c: [0x7a2a20, 0xc8a060], m: 'bean', f: 'walnut', w: ['plaster', 0xd8c4a0], top: ['flat', 0x6a5444], dado: [0x3e2618, 1.1, 'panel'], face: ['steel', 0xa88058], art: 'split', side: ['panel', 0x7a2a20], art2: 'frames', lamp: ['shade', 0x7a2a20],
    bar: [0x5a3020, 'panel', 0x2a2420], kit: ['chair_bistro', 'table_bistro_round'], x: 'cases lounge', menu: [0x2a1a14, 'cup'], light: [0.95, [1, 0.84, 0.66]] },
  'Caffe Bene': { p: 'coffee', c: [0x6a4a3a, 0xd8c0a0], m: 'cup', f: 'dark', w: ['wood', 0xa07a58], top: ['flat', 0xc8a878], face: ['stone', 0x9a9894], art: 'clock', lamp: 'bulb',
    bar: [PLANK, 'plank', 0xe0d8c8], kit: ['chair_wood_slat', 'table_two_top'], x: 'cases long long booths', menu: [0x3a2a20, 'cup'], light: WARM },
  "Sinclaire's Coffee": { p: 'coffee', c: [0x525c53, 0xf2e9e3], m: 'bean', f: 'oak', w: ['tanbrick', undefined], top: 'coffer', frame: 0x2a2a2c, face: ['plank', 0x2a2a2c], art: 'words', say: 'SEASONAL DRINKS', lamp: 'drum',
    bar: [0x262628, 'slat', OAK], kit: ['chair_wood_slat', 'table_two_top'], x: 'cases chips', menu: [0x26282a, 'cup'] },
  'Mad Goat Coffee': { p: 'coffee', c: [0xb85a2a, 0x232122], m: 'antler', f: ['white', 0xf4f4f0], w: WHITE, top: BLACK, face: ['brick', 0xb07a60], art: 'split', lamp: ['globe', 0xffb050],
    bar: [0x1e1e20, 'tile', WHITE], seat: [0xb85a2a, WALNUT, 'wood'], x: 'lounge duct', menu: [0x232122, 'cup'] },
  'Cotti Coffee': { p: 'coffee', c: [0xa52337, WHITE], m: 'cup', f: 'big', w: 0xe4e4e2, top: ['flat', 0x2a2a2c], face: ['plain', 0xa52337], art: 'split', lamp: 'bar', bar: [0x2a2a2c, 'plain', WHITE], seat: [0xa52337, WHITE, 'shell'], x: 'few screens condiments', menu: [0xa52337, 'cup'] },
  'Yummy Future': { p: 'coffee', c: [0x1f4fc0, 0x5bb8ec], m: 'bolt', f: 'conc', w: 0xe8ecf0, top: 'flat', face: ['plain', 0x1a1a24], art: 'neon', say: 'ROBOT COFFEE', neon: 0x9a70ff, lamp: ['bar', 0xc8b0ff], bar: [0xd8b88c, 'plank', 0xd8b88c], seat: [0xd8b88c, WHITE, 'wood'], x: 'robot kiosk kiosk few', menu: [0x1f4fc0, 'cup'], light: [1.05, [0.95, 0.92, 1.08]] },
  '7 Brew': { p: 'carry', c: [0xd8232f, 0x2f7cb8], m: 'cup', f: 'tile', w: 0xc8ccca, top: 'flat', band: 0x2f7cb8, face: ['stripe', 0xd8232f], lamp: 'bar', bar: [0x2f7cb8, 'steel', STEEL], x: 'makeline', menu: [0x111111, 'cup'] },
  'Kung Fu Tea': { p: 'tea', c: [0xd8203a, 0x26221f], m: 'brush', f: 'walnut', w: 0xece6dc, top: ['flat', 0x2a2624], face: ['plain', 0xc8203a], art: 'split', side: ['plank', WALNUT], art2: 'words', say: 'SHAKE IT', band: 0xc8203a, lamp: ['lantern', 0xff6a4a],
    bar: [0x4a2e22, 'slat', WHITE], seat: [0xc8203a, OAK, 'wood'], x: 'booths', menu: [0x26221f, 'boba'] },
  Latea: { p: 'tea', c: [0x6cb83a, 0x3a3c44], m: 'leaf', f: 'conc', w: 0xe8e4dc, top: BLACK, face: ['hedge', 0x3a7a3a], art: 'split', lamp: ['globe', 0xffe0b0],
    bar: [PLANK, 'slat', WHITE], kit: ['chair_metal_cafe', 'table_bistro_round'], x: 'long lounge ledge banquette', seat: [0x8a6a4a, OAK], menu: [0x3a3c44, 'boba'] },
  'Moge Tee': { p: 'tea', c: [0xbd9166, WHITE], m: 'leaf', f: 'pale', w: 0xf2eee6, top: 'flat', face: ['hedge', 0x5a8a4a], side: ['doodle', 0xe8c8b0], art2: 'none', lamp: 'globe', bar: [WHITE, 'plain', 0xd8b888], seat: [0xd8b888, 0xd8bc90, 'wood'], x: 'cases plants', menu: [0xbd9166, 'boba'] },
  'Matcha En': { p: 'tea', c: [0x6aaa2a, 0x25272b], m: 'leaf', f: 'conc', w: WHITE, top: BLACK, face: ['slat', OAK], art: 'split', side: ['plain', WHITE], art2: 'none', lamp: 'tube', bar: [OAK, 'plank', WHITE], seat: [0xd0aa78, 0xd0aa78, 'wood'], x: 'hedge cases condiments', menu: [0x25272b, 'cup'] },

  Kajiken: { p: 'sit', c: [0x1e1e1e, 0xb3262e], m: 'brush', f: 'conc', w: ['plaster', 0xeeeae2], top: 'flat', face: ['plank', 0xd8c0a0], art: 'split', side: ['slat', 0xd0b088], art2: 'none', lamp: 'lantern', bar: [0xd0b088, 'slat', 0x2a2a2a],
    seat: [0xc8a878, 0xd8b88c, 'wood'], x: 'kiosk noren', menu: [0xf2f0ea, 'noodle'], light: [1.05, [1, 0.93, 0.84]] },
  'Shi Miao Dao Yunnan Rice Noodle': { p: 'sit', c: [0x2a4a91, 0xd03030], m: 'brush', f: 'big', w: 0xf0ece4, top: 'flat', face: ['plain', 0x2a4a91], art: 'split', side: ['plain', 0xf0ece4], art2: 'food', lamp: ['lantern', 0xffd0a0], bar: [0x2a4a91, 'panel', OAK],
    seat: [0x3a3a40, 0xd0aa78, 'pad'], x: 'banquette hightop', menu: [0x2a4a91, 'noodle'] },
  'So Gong Dong': { p: 'sit', c: [0xd62f33, 0x262a31], m: 'bowl', f: 'grey', w: 0xe6dac4, top: 'flat', dado: [0xd0b088, 1.0, 'plank'], face: ['grid', 0xc8a478], art: 'split', side: ['plain', 0xe6dac4], art2: 'food', lamp: ['bulb', 0xffb060],
    bar: [0xc8a478, 'slat', 0x262a31], seat: [0x3a3430, 0xd0aa78, 'pad'], x: 'four banquette', menu: [0x262a31, 'bowl'] },
  'Maize Mexican Grill': { p: 'sit', c: [0xdbaf42, 0x1c3350], m: 'sun', f: 'terr', w: 0xdeb048, top: 'beam', dado: [0xc8b090, 1.1, 'stone'], face: ['plain', 0xa8302a], art: 'split', side: ['plain', 0x5a2e6a], art2: 'frames', lamp: 'bulb', frame: 0x5a3a24,
    bar: [0x1e1e20, 'panel', 0x8a5a38], kit: ['chair_wood_slat', 'table_four_top'], x: 'pubbar host redroom', light: WARM },
  "Rosati's": { p: 'sit', c: [0x1f8a4a, 0xc8102e], m: 'pizza', f: 'quarry', w: ['brick', undefined], top: ['flat', 0x3a3634], face: ['stripe', 0x1f8a4a], art: 'split', side: ['plank', WALNUT], art2: 'tv', lamp: ['dome', 0x1f6a3a],
    bar: [WALNUT, 'panel', 0x2a2a2a], seat: [0x8a1c24, PLANK, 'wood'], x: 'booths tvs tricolour', menu: [0x1e1f26, 'pizza'] },
  'Baxters American Grille': { p: 'sit', c: [0x6a2a1e, 0xb09c86], m: 'shield', f: ['carpet', 0x6a6a48], w: 0xc8b898, top: ['flat', 0xd8ccb4], dado: [0x6a2a1e, 1.1, 'panel'], lamp: 'drum', face: ['panel', 0x6a2a1e], art: 'frames', bar: [0x6a2a1e, 'panel', 0x1a1a1a], seat: [0x222222, 0x2a2a2a, 'wood'], x: 'booths pubbar host', light: [0.9, [1, 0.86, 0.7]] },
  "Biaggi's Ristorante Italiano": { p: 'sit', c: [0xbd985f, 0x2e3033], m: 'leaf', f: ['big', 0xa8a8a8], w: 0xe3dcc8, top: 'coffer', dado: [WALNUT, 1.0, 'panel'], lamp: 'own', face: ['slat', 0xd0b088], art: 'split', bar: [WALNUT, 'panel', WHITE], seat: [0xe0d4b8, OAK, 'wood'], x: 'booths pubbar host', light: WARM },
  'Black Dog': { p: 'sit', c: [0xee7a1c, 0x1c1a18], m: 'paw', f: 'plank', w: 0xd8902a, top: 'beam', frame: 0xa85a1c, face: ['brick', 0xa87058], art: 'frames', lamp: 'string', bar: [PLANK, 'plank', WALNUT], kit: ['chair_wood_slat', 'table_four_top'], seat: [PLANK, OAK], x: 'booths pubbar', light: WARM },
  'Nando Milano': { p: 'sit', c: [0x7a4322, 0xcc7a35], m: 'leaf', f: 'dark', w: ['brick', undefined], top: 'beam', frame: 0x5a3a24, face: ['brick', 0xa85a44], art: 'cubby', lamp: 'globe', bar: [WALNUT, 'panel', WALNUT], seat: [0x3a2a22, WALNUT, 'wood'], x: 'banquette pubbar', light: WARM },
  "Merry Ann's Diner": { p: 'sit', c: [0xd8322a, 0x2f4499], m: 'egg', f: ['tile', 0x6a4a38], w: 0xeae4d8, top: 'grid', band: 0x2f4499, dado: [0xe0d8c8, 1.0, 'tile'], lamp: ['dome', 0xe85a2a], face: ['tile', WHITE], art: 'clock', bar: [WHITE, 'plain', 0x2f4499], seat: [0xc82a2a, 0xe0d8c8], x: 'booths booths cases', menu: [0x2f4499, 'egg'] },
  "Papa Del's": { p: 'sit', c: [0xf0a82c, 0xa3262c], m: 'pizza', f: 'plank', w: 0xd8a040, top: 'beam', frame: 0x3a2a20, face: ['plain', 0x2a2624], art: 'merch', lamp: 'dome', stock: [ORANGE, 0x1a1a1a], bar: [0x3a2a20, 'panel', OAK], seat: [0x8a2028, OAK, 'wood'], x: 'booths pubbar tvs fireplace' },
  Perkins: { p: 'sit', c: [0x1f5444, 0xe8c830], m: 'sun', f: ['big', 0xd8c8a8], w: CREAM, top: 'grid', dado: [0x7a2a30, 1.0, 'panel'], face: ['panel', 0x1f5444], lamp: ['dome', 0xc8a050], bar: [OAK, 'panel', CREAM], seat: [0x2a5a4a, 0xe8dcc0], x: 'cases booths host' },

  KAMS: { p: 'island', c: [0xf26a2e, 0x5a4aff], m: 'shield', f: ['conc', 0x8c8c94], w: ['darkbrick', 0x8a8088], top: ['open', 0x1e1e24], dado: [0x5a3c28, 1.0, 'plank'], face: ['plain', NAVY], art: 'neon', say: 'DRINKING ILLINI', neon: 0x4a8aff, side: ['brick', 0x9a6a58], art2: 'merch',
    lamp: 'string', bar: [0xb8844e, 'plank', 0xc89a64], stock: [0xf26a2e, NAVY], x: 'led booths tvs dj', light: [0.8, [0.78, 0.78, 1.15]] },
  "Murphy's Pub": { p: 'island', c: [0x137a45, 0xf2c230], m: 'clover', f: ['plank', 0x7a5434], w: ['wood', 0x7a5232], top: ['grid', 0x5a4a3a], dado: [0x4a2e1c, 1.1, 'panel'], face: ['plain', 0x1f6a3e], art: 'split', side: ['plank', 0x6a4628], art2: 'frames',
    lamp: ['shade', 0x2a8a4a], bar: [0x7a4626, 'panel', 0x5a321c], x: 'canopy carved booths tvs', light: [0.85, [1, 0.84, 0.64]] },
  "Joe's Brewery": { p: 'club', c: [0xc9504a, 0xe9dcc8], m: 'antler', f: ['plank', 0x6a4a34], w: ['darkbrick', 0x70707a], top: ['open', 0x222226], dado: [0x8a3a2a, 1.1, 'brick'], face: ['brick', 0x3e3a3e], art: 'words', say: 'GREETINGS FROM CAMPUS', side: ['brick', 0x8a5040], art2: 'frames',
    lamp: 'dome', bar: [0x6a3a24, 'panel', 0x8a5030], badge: [0x3e7a6a, 0xf0e4cc], x: 'hightop dj tvs postcard', light: [0.8, [1, 0.82, 0.7]] },
  'Legends Bar & Grill': { p: 'pub', c: [0xe8731f, 0x24418f], m: 'shield', f: 'plank', w: 0x8a2a24, top: ['coffer', 0x5a4a3e], frame: 0x4a3020, dado: [0x5a3a24, 1.2, 'panel'], face: ['plank', 0x6a4628], art: 'pennant', side: ['plain', 0x8a2a24], art2: 'frames', lamp: ['shade', 0xffa840],
    bar: [0x4a2c1a, 'panel', 0x7a4a2a], x: 'tvs booths pool', light: [0.85, [1, 0.84, 0.66]] },
  'The Red Lion': { p: 'club', c: [0xc1273a, 0xd8b050], m: 'shield', f: ['dark', 0x6a6460], w: ['brick', 0x8a5a50], top: ['open', 0x1e1a1a], face: ['plain', 0x1e1a1a], art: 'pennant', lamp: 'string', bar: [0x4a2a1e, 'panel', 0x6a3a26], x: 'dj pennants tvs', light: [0.78, [1.1, 0.68, 0.68]] },
  'Illini Inn': { p: 'pub', c: [0xe4501e, 0x2a3460], m: 'shield', f: 'conc', w: ['brick', undefined], top: BLACK, dado: [0x3a2a20, 1.1, 'panel'], face: ['brick', 0xa86a50], art: 'mugs', side: ['plank', 0x3a2e28], art2: 'tv', lamp: ['drum', 0xa87a48],
    bar: [0x7a7a7c, 'plain', 0xb88a58], x: 'ubar tvs duct', light: [0.9, [1, 0.86, 0.7]] },
  'Brothers Bar & Grill': { p: 'pub', c: [0x7a2a32, 0xefcf5b], m: 'house', f: 'dark', w: 0x6a5a50, top: BLACK, dado: [PLANK, 1.1, 'plank'], face: ['plank', 0x8a6444], art: 'frames', side: ['plain', 0x7a2a32], art2: 'tv', lamp: 'dome', bar: [0x4a3022, 'panel', 0x6a4428], x: 'booths booths tvs pool host' },
  'Green Street Café': { p: 'pub', c: [0x3a8a4a, 0x26221f], m: 'leaf', f: 'walnut', w: ['brick', 0x9a6a58], top: BLACK, face: ['plain', 0x2a4a30], art: 'neon', say: 'COLD BEER', neon: 0x60ff90, lamp: ['shade', 0x3a7a4a], bar: [0x5a3a28, 'panel', 0x6a4a34], x: 'slots darts pool tvs booths' },
  "Dotty's": { p: 'pub', c: [0xc8323a, 0xe8e4dc], m: 'heart', f: ['carpet', 0x8a5a50], w: CREAM, top: 'grid', band: 0xc8323a, dado: [0xd8c8b0, 0.95, 'panel'], lamp: 'dome', bar: [OAK, 'panel', CREAM], kit: ['chair_wood_slat', 'table_two_top'], x: 'slots slots', light: WARM },

  Chase: { p: 'bank', c: [0x117aca, WHITE], m: 'octagon', f: 'big', w: WHITE, top: 'flat', face: ['slat', 0xd8b88c], art: 'split', side: ['plain', 0x117aca], art2: 'tv', lamp: 'bar', bar: [WHITE, 'plain', 0x117aca], seat: [0x6a7a8a, WHITE], x: 'lounge', light: COOL },
  'PNC Bank': { p: 'bank', c: [0xf58025, 0x0062a8], m: 'arrow', f: ['carpet', 0x7a8088], w: 0xeeeeec, top: 'flat', band: 0xf58025, face: ['plain', 0xf58025], art: 'split', side: ['plain', 0x0062a8], art2: 'tv', lamp: 'bar', bar: [0xf58025, 'plain', WHITE], seat: [0x0062a8, OAK] },
  'University of Illinois Community Credit Union': { p: 'bank', c: [0xc2402a, NAVY], m: 'shield', f: ['carpet', 0x8a8478], w: CREAM, top: 'grid', band: NAVY, face: ['plain', CREAM], art: 'tv', side: ['plain', NAVY], art2: 'split', lamp: 'panel', bar: [NAVY, 'plain', WHITE], seat: [0xb8783a, WHITE], x: 'lounge video' },
  INB: { p: 'bank', c: [0x0a8ee0, WHITE], m: 'drop', f: ['carpet', 0x8a8c90], w: WHITE, top: 'flat', face: ['plain', 0x3ab8c8], lamp: 'bar', bar: [WHITE, 'plain', 0x2a2e34], seat: [0xd8d0c0, WHITE], x: 'lounge' },
  'Busey Bank': { p: 'bank', c: [0x003863, 0xc9ccd0], m: 'gem', f: 'terr', w: 0xe8e6e0, top: 'grid', face: ['panel', 0x003863], side: ['plain', 0xe8e6e0], art2: 'frames', lamp: 'drum', bar: [0x55585c, 'panel', WHITE], band: 0x003863 },
  'First Federal Savings Bank': { p: 'bank', c: [0x105670, 0x93d500], m: 'house', f: 'carpet', w: WHITE, top: 'grid', band: 0x93d500, face: ['plain', 0x105670], lamp: 'panel', bar: [0x105670, 'plain', WHITE], seat: [0x93b520, OAK] },
  'First Financial Bank': { p: 'bank', c: [0xd4b02c, 0x1a1a1a], m: 'gem', f: ['carpet', 0x5a5a5e], w: 0xe8e4da, top: 'grid', band: 0x1a1a1a, face: ['panel', 0x222222], lamp: 'drum', bar: [0x222222, 'stripe', 0xd8d0c0] },
  'First Mid Bank & Trust': { p: 'bank', c: [0x1e52a5, 0xb5883f], m: 'star', f: 'carpet', w: WHITE, top: 'grid', band: 0x1e52a5, face: ['plain', 0x1e52a5], lamp: 'panel', bar: [0x1e52a5, 'plain', WHITE], x: 'video' },

  'Anytime Fitness': { p: 'keep', c: [0x5c2d91, WHITE], m: 'check', f: 'rubber', w: 0xc8c8cc, top: ['open', 0x2a2830], face: ['plain', 0x5c2d91], band: 0x5c2d91, lamp: 'own' },
  'Orangetheory Fitness': { p: 'keep', c: [0xec5a1c, WHITE], m: 'flame', f: 'rubber', w: 0x4a4644, top: ['open', 0x2a2624], face: ['plain', 0xec5a1c], band: 0xec5a1c, lamp: 'own', light: [0.9, [1.15, 0.72, 0.5]] },
  CrossFit: { p: 'keep', c: [0xde2328, WHITE], m: 'bolt', f: 'rubber', w: ['block', 0x9a9a9a], top: BLACK, face: ['plain', 0xc8202a], art: 'words', say: 'WORK HARD', lamp: 'own' },
  'Gracie Barra': { p: 'keep', c: [0xec2c24, 0x1f4fa8], m: 'shield', f: ['carpet', 0x1f4fa8], w: WHITE, top: 'grid', dado: [0x1f4fa8, 1.3], face: ['plain', 0x1f4fa8], lamp: 'own' },
  'Cost Cutters': { p: 'keep', c: [0xa8202a, WHITE], m: 'gem', f: 'lvp', w: 0xe8e4e0, top: 'grid', face: ['plain', 0x9a1c26], art: 'frames', side: ['plain', 0x9a1c26], art2: 'split', lamp: 'own' },
  'Starcrest Cleaners': { p: 'keep', c: [0x123a7a, 0xc9ac61], m: 'star', f: 'tile', w: WHITE, top: 'grid', band: 0x123a7a, face: ['plain', 0x8aa8c8], art: 'mural', lamp: 'own' },
  Mathnasium: { p: 'keep', c: [0xe03a33, WHITE], m: 'plus', f: 'carpet', w: WHITE, top: 'grid', dado: [0xe03a33, 1.1], face: ['plain', WHITE], art: 'words', say: 'A+', lamp: 'own' },
};

const FAMILY: Record<Shape, 'food' | 'bar' | 'shop' | 'bank' | 'post' | 'keep'> = {
  line: 'food', counter: 'food', carry: 'food', coffee: 'food', tea: 'food', scoop: 'food', sit: 'food', hotpot: 'food',
  island: 'bar', pub: 'bar', club: 'bar',
  bigbox: 'shop', grocery: 'shop', pharmacy: 'shop', quick: 'shop', aisles: 'shop', apparel: 'shop', tech: 'shop', show: 'shop',
  post: 'post', bank: 'bank', keep: 'keep',
};
export const familyOf = (b: Brand) => FAMILY[b.p];
const HOLDS: Record<ReturnType<typeof familyOf>, Kind[]> = {
  food: ['cafe', 'restaurant', 'dining', 'counter', 'bar'],
  bar: ['bar', 'dining', 'restaurant', 'game_room', 'lounge', 'counter'],
  shop: ['shop', 'counter'],
  bank: ['bank', 'counter', 'lobby'],
  post: ['lobby', 'counter', 'mailroom', 'shop'],
  keep: ['fitness', 'salon', 'laundry', 'counter', 'lounge', 'open_office', 'classroom', 'shop'],
};
const LIGHT: Record<Shape, [number, [number, number, number]]> = {
  line: [1.08, [1, 0.95, 0.88]], counter: [1.08, [1, 0.95, 0.88]], carry: [1.1, [1, 0.97, 0.93]], coffee: WARM, tea: [1.05, [1, 0.94, 0.86]], scoop: [1.1, [1, 0.97, 0.93]], sit: WARM, hotpot: [1.1, [1, 0.96, 0.9]],
  island: DARKROOM, pub: DARKROOM, club: DARKROOM, bigbox: COOL, grocery: COOL, pharmacy: COOL, quick: COOL, aisles: COOL, apparel: [1.1, [1, 0.96, 0.9]], tech: COOL, show: [1.1, [1, 0.97, 0.93]], post: COOL, bank: [1.1, [1, 0.97, 0.93]], keep: COOL,
};

const norm = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ'’.]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NAME = new Map<string, Brand>(), BY_ID = new Map<string, Brand>();

function make(name: string, s: Spec): Brand {
  const id = norm(name).replace(/ /g, '-');
  const [f, fc] = Array.isArray(s.f) ? s.f : [s.f, undefined];
  const [w, wc] = Array.isArray(s.w) ? s.w : ['paint' as const, s.w];
  const [top, cc] = Array.isArray(s.top) ? s.top : [s.top, undefined];
  const [glow, gc] = Array.isArray(s.lamp) ? s.lamp : [s.lamp ?? (top === 'grid' ? 'panel' : 'dome'), undefined];
  const food = FAMILY[s.p] === 'food' || FAMILY[s.p] === 'bar';
  const look: Look = { floor: FLOORS[f][0], fc: fc ?? FLOORS[f][1], wall: WALLS[w], wc, ceiling: CEILS[top], cc: cc ?? (top === 'flat' ? 0xeeece6 : undefined), wainscot: 0, trim: (top === 'beam' ? s.frame : s.dado?.[0]) ?? (food ? 0x3a3632 : 0x8a8a88), frame: s.frame ?? 0x2e3034 };
  if (glow === 'own' && s.p !== 'keep') look.lamp = top === 'coffer' ? 'chandelier' : 'ring';
  const [bright, tone] = s.light ?? LIGHT[s.p];
  const b: Brand = {
    ...s, id, look, has: new Set((s.x ?? '').split(' ').filter(Boolean)),
    counter: { c: s.bar?.[0] ?? s.c[0], clad: s.bar?.[1] ?? 'plain', top: s.bar?.[2] ?? 0xe8e4dc },
    chair: s.seat?.[0] ?? s.c[0], tabletop: s.seat?.[1] ?? OAK,
    glow, glowC: gc ?? (glow === 'shade' ? s.c[0] : glow === 'dome' || glow === 'tube' ? 0x2a2a2c : glow === 'drum' ? 0xe8dcc4 : 0xfff0d8),
    bright, tone: tone ?? [1, 0.95, 0.9],
  };
  for (const k of Object.keys(look) as (keyof Look)[]) if (look[k] === undefined) delete look[k];
  return b;
}
for (const [name, s] of Object.entries(TABLE)) { const b = make(name, s); BY_NAME.set(norm(name), b); BY_ID.set(b.id, b); }
export const BRANDS = [...BY_ID.values()];
export const brandById = (id: string) => BY_ID.get(id);

export const brandNamed = (name: string | undefined) => (name ? BY_NAME.get(norm(name)) : undefined);
export const brandOf = (t: Pick<Business, 'name' | 'brand'> | undefined) => t && (brandNamed(t.brand) ?? brandNamed(t.name));

export type Role = 'whole' | 'serve' | 'dine' | 'dance' | 'entry' | 'games' | 'bar' | 'keep';
export interface Branded { brand: Brand; role: Role; owner: string;   main: boolean;   door?: Door }
export type BrandLook = Look & { brand?: Branded };
export const branded = (r: PRoom | undefined): Branded | undefined => (r?.look as BrandLook | undefined)?.brand;

const OUTSIDE = /outdoor|open.air|(?<!access to the )rooftop|patio|terrace|beer garden|garden/i;
const NOBODYS = /vacant|former|sublease|excess|undocumented|resident|apartment|leas/i;

export function dressBrands(plan: Plan, here: Business[], find?: (id: string) => Business | undefined): number {
  here = tenantsBeside(givenUp(plan.floor)?.building, here);
  const owned = new Map<PRoom, { b: Brand; owner: string }>();
  const open = (r: PRoom) => !r.src.space && !r.src.unit && !r.src.home && !r.look?.set && !r.faces && r.src.kind !== 'stage' && r.src.kind !== 'bowling_alley'
    && !OUTSIDE.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`) && !/open_to/.test(plan.ceilOf({ ...r, look: undefined }));
  const fits = (b: Brand | undefined, r: PRoom, claimed: boolean) => {
    if (!b || r.src.kind === 'other') return false;
    const dressed = !!r.look?.classic;
    if (dressed && !(claimed && r.src.tenant && (r.kind === 'bank' || r.kind === 'shop' || r.kind === 'counter' || r.kind === 'cafe'))) return false;
    if (r.kind === 'lobby' && FAMILY[b.p] === 'bank' && /executive/i.test(r.src.name ?? '')) return false;
    return HOLDS[FAMILY[b.p]].includes(r.kind) || (claimed && r.kind === 'lobby');
  };
  const tenants = here.filter((t) => t && t.category !== 'apartments' && !/mobile|kiosk/.test(t.storefront ?? ''));
  for (const r of plan.rooms) {
    if (!open(r)) continue;
    const id = r.src.tenant;
    const t = id ? find?.(id) ?? here.find((q) => q.id === id || q.name === id) : here.find((q) => !!r.src.name && (q.name === r.src.name || (!!q.brand && norm(q.brand) === norm(r.src.name))));
    const b = brandOf(t) ?? brandNamed(id) ?? (id ? undefined : brandNamed(r.src.name));
    if (b && fits(b, r, true)) owned.set(r, { b, owner: t?.id ?? here.find((q) => brandOf(q) === b)?.id ?? id ?? b.id });
  }
  const leads = tenants.filter((t) => t.storefront === 'whole_building' && brandOf(t));
  const solo = here.length === 1 && tenants.length === 1 && tenants[0].storefront !== 'interior' ? tenants[0] : leads.length === 1 ? leads[0] : undefined, sb = brandOf(solo);
  const public0 = (r: PRoom) => !r.src.tenant && !owned.has(r) && open(r) && !NOBODYS.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`) && !brandNamed(r.src.name);
  if (solo && sb) for (const r of plan.rooms) {
    if (!public0(r) || !fits(sb, r, false) || (r.kind === 'lobby' && FAMILY[sb.p] !== 'post') || (r.kind === 'lounge' && FAMILY[sb.p] !== 'bar')) continue;
    if (solo.storefront !== 'whole_building' && (FAMILY[sb.p] === 'keep' || FAMILY[sb.p] === 'shop')) continue;
    owned.set(r, { b: sb, owner: solo.id });
  }
  const other = (r: PRoom, d: Door) => (d.b < 0 ? undefined : plan.rooms[d.a === r.i ? d.b : d.a]);
  for (const r of plan.rooms) {
    if (!public0(r) || r.area > 400) continue;
    const near = r.doors.map((d) => other(r, d)).filter((q): q is PRoom => !!q && HOLDS.food.concat(HOLDS.shop, HOLDS.bar).includes(q.kind));
    const h = near[0] && owned.get(near[0]);
    if (!h || near.some((q) => owned.get(q)?.owner !== h.owner) || !fits(h.b, r, false) || r.kind === 'lobby') continue;
    const fam = FAMILY[h.b.p];
    if (fam !== 'food' || near.some((q) => q.kind === 'counter' || r.kind === 'counter')) owned.set(r, h);
  }

  const groups = new Map<string, PRoom[]>();
  for (const [r, { owner }] of owned) { const g = groups.get(owner); if (g) g.push(r); else groups.set(owner, [r]); }
  for (const [owner, rooms] of groups) {
    const b = owned.get(rooms[0])!.b, fam = FAMILY[b.p];
    const shallow = fam === 'food' && b.p !== 'sit' && rooms.some((r) => r.kind !== 'counter') && rooms.every((r) => r.kind !== 'counter' || Math.min(r.inner.x1 - r.inner.x0, r.inner.z1 - r.inner.z0) < 1.8);
    const serves = (r: PRoom) => r.kind === 'counter' && !shallow;
    const inside = (r: PRoom) => (d: Door) => { const q = other(r, d); return !!q && owned.get(q)?.owner === owner; };
    const mainOf = (list: PRoom[]) => list.filter((r) => r.src.kind !== 'dance_floor' && r.kind !== 'lobby').sort((p, q) => +serves(p) - +serves(q) || +(q.kind === 'bar' && fam === 'bar') - +(p.kind === 'bar' && fam === 'bar') || q.area - p.area)[0] ?? rooms[0];
    const main = mainOf(rooms);
    let serve = 0;
    for (const r of rooms) if (serves(r)) serve += r.area;
    for (const r of rooms) {
      const raw = String(r.src.kind);
      let role: Role = 'whole';
      if (fam === 'keep') role = 'keep';
      else if (raw === 'dance_floor') role = 'dance';
      else if (r.kind === 'game_room') role = 'games';
      else if (r.kind === 'lobby' && fam !== 'post' && (fam !== 'bank' || rooms.some((q) => q.kind === 'bank'))) role = 'entry';
      else if (r.kind === 'bar' && fam === 'food') role = 'bar';
      else if (fam === 'food' || fam === 'shop' || fam === 'bar') {
        if (serves(r)) role = rooms.length > 1 || b.p === 'carry' || /servery|concession/.test(raw) || r.area < 60 ? 'serve' : 'whole';
        else if (fam === 'food' && serve > 0 && r.doors.some((d) => { const q = other(r, d); return inside(r)(d) && serves(q!); })) role = 'dine';
        else if (fam === 'food' && r !== main && !serves(main) && b.p !== 'sit') role = 'dine';
        else if (fam === 'food' && plan.floor.level > 0 && solo && !r.src.tenant && b.p !== 'sit' && b.p !== 'carry') role = 'dine';
        else if (fam === 'bar' && r !== main && r.kind !== 'bar') role = 'dine';
        else if (fam === 'shop' && r !== main) role = 'dine';
      }
      const doors = r.doors;
      const widest = (l: Door[]) => l.slice().sort((p, q) => q.w - p.w)[0];
      const out = doors.filter((d) => !inside(r)(d)), inn = doors.filter(inside(r));
      const door = serves(r) ? widest(inn) ?? widest(out) : out.find((d) => d.kind === 'exit') ?? widest(out.filter((d) => { const q = other(r, d); return q && /lobby|corridor|concourse|hall/.test(q.kind); })) ?? widest(inn) ?? r.doors[0];
      const look: BrandLook = { ...b.look, brand: { brand: b, role, owner, main: r === main, door } };
      if (b.has.has('redroom') && /red room/i.test(r.src.name ?? '')) look.wc = 0x9a2a24;
      if (/sky|glass/.test(plan.ceilOf({ ...r, look: undefined }))) { delete look.ceiling; delete look.cc; }
      r.look = look;
    }
  }
  return owned.size;
}
