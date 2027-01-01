import type { Goods } from '../gen/wares.ts';
import { shade } from '../mesher.ts';
import { GLASS_MAT, GLOW_MAT, GOODS_MAT, cell, count, part, type Family } from './stock-atlas.ts';
import { INK, Pen, STEEL, WHITE, mixc } from './stock-pen.ts';
import { fitting, rangeOf, stockRun } from './stock-retail-draw.ts';

export type Line = Goods | 'locks' | 'music' | 'print' | 'bulbs' | 'auto' | 'tea' | 'glassart' | 'video' | 'comics' | 'chocolate' | 'general' | 'frozen' | 'dairy' | 'meat' | 'deli' | 'bread' | 'beer' | 'drinks' | 'moving'
  | 'snacks' | 'household' | 'stationery' | 'care' | 'tools' | 'plumbing' | 'garden' | 'oil' | 'pets' | 'herb' | 'wine' | 'homeware' | 'refill' | 'aqua' | 'coffee' | 'books' | 'mystic' | 'gifts' | 'olive' | 'trading' | 'builder'
  | 'noodles' | 'sauces' | 'rice' | 'bites' | 'spices' | 'lentils' | 'curries' | 'masa' | 'salsas' | 'dulces' | 'chilled' | 'fabric' | 'salvage' | 'spares' | 'rx';

type Lot =
  | { box: Family; w: number; h: number; d?: number; n?: number; up?: number; only?: number[] }
  | { row: Family; w: number; h: number; only?: number[] }
  | { one: Single; w: number };
type Single = 'glass' | 'hookah' | 'tin' | 'candle' | 'vase' | 'bowl' | 'mug' | 'jar' | 'paint' | 'folds' | 'yarn' | 'hat' | 'helmet' | 'plant' | 'flowers' | 'bust' | 'specs' | 'stack' | 'bottle' | 'phone' | 'loaf' | 'crystal' | 'grinder' | 'shoes' | 'pump' | 'bulk' | 'fusto' | 'throw' | 'print' | 'basket' | 'humidor' | 'bolt' | 'swatches' | 'knob';

const B = (box: Family, w: number, h: number, n = 3, d = 0.16, up = 1, only?: number[]): Lot => ({ box, w, h, n, d, up, only });
const Rw = (row: Family, w: number, h: number, only?: number[]): Lot => ({ row, w, h, only });
const rowCell = (l: { row: Family; only?: number[] }, k: number) => cell(l.row, l.only ? l.only[k % l.only.length] : k % count(l.row));
const O = (one: Single, w: number): Lot => ({ one, w });

const SPIRIT = Rw('bottles', 0.42, 0.3), WINE = Rw('bottles', 0.38, 0.31, [3, 5, 8, 11]), OIL = Rw('oils', 0.42, 0.3), CANS = Rw('cans', 0.34, 0.13), DRINKS = Rw('drinks', 0.38, 0.23), PUMPS = Rw('pumps', 0.3, 0.21), JARS = Rw('jars', 0.34, 0.13), VIALS = Rw('vials', 0.3, 0.14), DAIRY = Rw('dairy', 0.4, 0.24);

const SHELF: Record<Line, Lot[]> = {
  pipes: [B('vape', 0.075, 0.17, 4, 0.1), O('glass', 0.17), B('smokes', 0.07, 0.1, 5, 0.12, 2), B('juice', 0.07, 0.13, 4, 0.1), O('tin', 0.16), B('cigar', 0.22, 0.13, 2, 0.16, 2), B('incense', 0.06, 0.2, 5, 0.08), O('hookah', 0.26), B('papers', 0.13, 0.065, 3, 0.1, 3), O('grinder', 0.14)],
  tobacco: [Rw('briars', 0.6, 0.3), Rw('leafjar', 0.42, 0.25), O('humidor', 0.28), Rw('briars', 0.6, 0.3), O('humidor', 0.28)],
  devices: [B('tech', 0.15, 0.18, 2, 0.1), B('techwide', 0.3, 0.19, 1, 0.2), O('phone', 0.16), B('tech', 0.13, 0.16, 3, 0.08), B('disc', 0.13, 0.18, 3, 0.1)],
  rx: [B('remedy', 0.1, 0.12, 4, 0.12), VIALS],
  remedies: [B('remedy', 0.12, 0.14, 3, 0.14), VIALS, B('remedy', 0.1, 0.12, 4, 0.12, 2), PUMPS, B('remedy', 0.16, 0.19, 2, 0.16)],
  beauty: [Rw('makeup', 0.4, 0.2), Rw('perfume', 0.36, 0.22), B('mask', 0.13, 0.18, 3, 0.08), Rw('creams', 0.36, 0.14), B('cosmetic', 0.09, 0.18, 3, 0.1), Rw('makeup', 0.4, 0.2)],
  cartons: [B('tool', 0.13, 0.21, 3, 0.08), B('parts', 0.22, 0.16, 2, 0.2), O('paint', 0.22), B('carton', 0.32, 0.24, 1, 0.26), B('locks', 0.14, 0.2, 2, 0.1), B('bulb', 0.12, 0.17, 3, 0.12)],
  locks: [B('locks', 0.14, 0.2, 3, 0.1), B('locks', 0.17, 0.23, 2, 0.12), B('tool', 0.13, 0.21, 3, 0.08), B('parts', 0.2, 0.14, 2, 0.18), B('carton', 0.3, 0.22, 1, 0.24)],
  auto: [B('parts', 0.22, 0.16, 2, 0.2), Rw('jugs', 0.46, 0.27, [2, 3]), B('tool', 0.13, 0.21, 3, 0.08), B('parts', 0.28, 0.2, 2, 0.22), O('paint', 0.22)],
  print: [B('paper', 0.3, 0.12, 2, 0.22, 2), B('tech', 0.14, 0.17, 3, 0.1), B('carton', 0.32, 0.24, 1, 0.26), B('greet', 0.13, 0.18, 3, 0.06)],
  bulbs: [B('bulb', 0.12, 0.17, 3, 0.12), B('carton', 0.32, 0.24, 1, 0.26), B('parts', 0.22, 0.16, 2, 0.2), B('tool', 0.13, 0.21, 3, 0.08)],
  moving: [B('carton', 0.36, 0.27, 2, 0.28), B('parts', 0.22, 0.16, 2, 0.2), B('tool', 0.13, 0.21, 3, 0.08)],
  paint: [O('paint', 0.2), Rw('tins', 0.72, 0.2), O('paint', 0.2), B('brush', 0.13, 0.21, 3, 0.08), Rw('tins', 0.72, 0.2)],
  olive: [OIL, O('fusto', 0.26), JARS, O('bottle', 0.12), OIL, B('pantry', 0.14, 0.2, 2, 0.1)],
  trading: [B('card', 0.09, 0.13, 4, 0.08, 2), B('game', 0.2, 0.2, 2, 0.14), B('card', 0.11, 0.15, 3, 0.1), B('disc', 0.13, 0.18, 3, 0.1)],
  builder: [B('carton', 0.32, 0.24, 1, 0.26), B('hardware', 0.26, 0.2, 2, 0.2)],
  refill: [Rw('refills', 0.4, 0.24), O('bulk', 0.24), B('soap', 0.12, 0.08, 3, 0.1, 2), O('pump', 0.11), O('bulk', 0.22), Rw('refills', 0.4, 0.24)],
  machines: [B('appliance', 0.32, 0.28, 1, 0.26), B('appliance', 0.28, 0.24, 2, 0.24), B('parts', 0.2, 0.14, 2, 0.18)],
  games: [B('game', 0.27, 0.27, 2, 0.1), O('stack', 0.34), B('game', 0.22, 0.22, 2, 0.1), B('card', 0.09, 0.13, 4, 0.08), B('disc', 0.13, 0.18, 3, 0.1)],
  video: [B('disc', 0.135, 0.18, 4, 0.12), B('techwide', 0.3, 0.19, 1, 0.2), B('disc', 0.14, 0.19, 3, 0.12), B('tech', 0.16, 0.19, 2, 0.12)],
  media: [B('cover', 0.3, 0.3, 1, 0.04), B('cover', 0.3, 0.3, 1, 0.04), B('disc', 0.13, 0.13, 3, 0.12)],
  comics: [B('comic', 0.17, 0.26, 3, 0.06), B('comic', 0.17, 0.26, 2, 0.06), B('game', 0.22, 0.22, 1, 0.12)],
  cards: [B('card', 0.09, 0.13, 4, 0.08), B('game', 0.22, 0.22, 1, 0.1)],
  gear: [B('cycle', 0.13, 0.2, 3, 0.08), O('helmet', 0.3), B('cycle', 0.15, 0.23, 2, 0.1), B('locks', 0.13, 0.18, 2, 0.08)],
  music: [B('strings', 0.13, 0.17, 3, 0.08), B('strings', 0.15, 0.2, 2, 0.1), B('tech', 0.15, 0.18, 2, 0.1), B('cover', 0.28, 0.28, 1, 0.04)],
  cloth: [O('folds', 0.36), O('folds', 0.36), O('folds', 0.36), O('shoes', 0.3)],
  hats: [O('hat', 0.36)],
  yarn: [O('yarn', 0.16)],
  crafts: [O('vase', 0.24), O('bowl', 0.28), B('gift', 0.18, 0.18, 2, 0.16), O('candle', 0.16), O('mug', 0.16), B('greet', 0.13, 0.18, 3, 0.05), O('jar', 0.16)],
  glassart: [O('vase', 0.24), O('bowl', 0.28), O('crystal', 0.18), O('vase', 0.22)],
  candles: [O('candle', 0.15), O('candle', 0.15), O('crystal', 0.17), B('incense', 0.06, 0.2, 5, 0.08), B('soap', 0.12, 0.08, 3, 0.1, 2)],
  bottles: [OIL, JARS, B('pantry', 0.14, 0.2, 3, 0.1), O('jar', 0.16), O('bottle', 0.12)],
  tea: [O('tin', 0.16), B('tea', 0.12, 0.18, 3, 0.1), O('mug', 0.16), B('tea', 0.13, 0.2, 2, 0.1), JARS],
  chocolate: [B('choco', 0.22, 0.16, 2, 0.1), B('gift', 0.18, 0.18, 2, 0.16), B('choco', 0.26, 0.18, 2, 0.1)],
  jewelry: [O('bust', 0.26), O('bust', 0.24), O('bust', 0.28), B('gift', 0.12, 0.12, 1, 0.12)],
  coins: [O('stack', 0.34), B('novel', 0.16, 0.24, 2, 0.05)],
  frames: [O('specs', 0.2)],
  plants: [O('plant', 0.27), O('plant', 0.25), O('plant', 0.28), O('plant', 0.26), O('plant', 0.3), O('vase', 0.2)],
  flowers: [O('flowers', 0.32)],
  liquor: [SPIRIT, SPIRIT, WINE, SPIRIT],
  beer: [Rw('drinks', 0.38, 0.24, [4, 5]), Rw('cans', 0.34, 0.13, [1, 5]), Rw('drinks', 0.38, 0.24, [4, 5]), B('beercase', 0.36, 0.18, 1, 0.24)],
  drinks: [DRINKS, CANS, DRINKS, Rw('dairy', 0.4, 0.24, [3])],
  dairy: [DAIRY, DAIRY, JARS, B('frozen', 0.24, 0.17, 2, 0.1)],
  frozen: [B('frozen', 0.24, 0.17, 2, 0.12), B('frozen', 0.2, 0.14, 3, 0.1)],
  meat: [B('frozen', 0.24, 0.17, 2, 0.12), JARS],
  deli: [JARS, B('pantry', 0.14, 0.2, 3, 0.1), Rw('dairy', 0.4, 0.24, [4, 5])],
  bread: [O('loaf', 0.26), B('bakery', 0.24, 0.15, 2, 0.22), O('loaf', 0.26)],
  snacks: [B('snack', 0.18, 0.25, 3, 0.14), B('snack', 0.16, 0.22, 3, 0.14), CANS, B('frozen', 0.22, 0.16, 2, 0.12)],
  household: [B('household', 0.26, 0.22, 2, 0.2), Rw('jugs', 0.46, 0.27, [0, 1, 4, 5]), B('household', 0.24, 0.2, 2, 0.2)],
  stationery: [B('stationery', 0.16, 0.21, 3, 0.08), B('greet', 0.13, 0.18, 3, 0.06), B('paper', 0.28, 0.12, 2, 0.2, 2)],
  care: [Rw('care', 0.36, 0.25), PUMPS, B('cosmetic', 0.1, 0.2, 3, 0.1), Rw('care', 0.36, 0.25)],
  tools: [B('hardware', 0.26, 0.2, 2, 0.2), B('tool', 0.14, 0.22, 3, 0.08), B('hardware', 0.3, 0.22, 2, 0.2), B('locks', 0.14, 0.2, 3, 0.1)],
  plumbing: [B('hardware', 0.24, 0.18, 2, 0.2), B('bulb', 0.12, 0.18, 3, 0.12), B('tool', 0.14, 0.22, 3, 0.08), B('parts', 0.22, 0.16, 2, 0.2)],
  garden: [B('garden', 0.24, 0.3, 2, 0.2), Rw('jugs', 0.46, 0.27, [4]), B('garden', 0.22, 0.27, 2, 0.2)],
  oil: [Rw('jugs', 0.46, 0.27, [2, 3]), Rw('jugs', 0.46, 0.27, [1, 2, 3]), B('parts', 0.22, 0.16, 2, 0.2)],
  pets: [B('pet', 0.22, 0.27, 2, 0.18), Rw('kibble', 0.36, 0.14), B('pet', 0.16, 0.2, 3, 0.12), B('pet', 0.26, 0.31, 2, 0.2)],
  aqua: [B('aqua', 0.14, 0.2, 3, 0.12), Rw('kibble', 0.36, 0.14, [1, 3]), B('aqua', 0.22, 0.28, 2, 0.2), VIALS, B('pet', 0.2, 0.25, 2, 0.16)],
  coffee: [B('beans', 0.12, 0.2, 3, 0.1), O('mug', 0.16), B('beans', 0.14, 0.23, 3, 0.1), O('tin', 0.16), B('beans', 0.12, 0.2, 2, 0.1)],
  books: [B('novel', 0.16, 0.24, 1, 0.05), B('novel', 0.15, 0.22, 2, 0.05)],
  mystic: [O('candle', 0.13), O('crystal', 0.16), B('incense', 0.06, 0.2, 4, 0.08), O('bowl', 0.26), B('card', 0.09, 0.13, 3, 0.08), O('jar', 0.14), O('vase', 0.22), O('candle', 0.13)],
  gifts: [O('vase', 0.22), O('throw', 0.32), O('candle', 0.13), O('print', 0.24), O('bowl', 0.26), B('gift', 0.16, 0.16, 1, 0.14), O('basket', 0.3), O('mug', 0.14), B('soap', 0.12, 0.08, 2, 0.1, 2), O('plant', 0.24), B('greet', 0.13, 0.18, 2, 0.05), O('jar', 0.14)],
  herb: [B('herb', 0.1, 0.15, 3, 0.1), O('tin', 0.15), B('herb', 0.11, 0.17, 3, 0.1), VIALS],
  wine: [WINE],
  homeware: [B('appliance', 0.3, 0.26, 1, 0.24), B('household', 0.26, 0.22, 2, 0.2), O('folds', 0.36), B('gift', 0.2, 0.2, 2, 0.18)],
  noodles: [B('ramen', 0.17, 0.13, 3, 0.16, 2), Rw('cups', 0.42, 0.15), B('ramen', 0.16, 0.12, 2, 0.16, 2)],
  sauces: [Rw('sauces', 0.44, 0.3, [0, 1, 2, 3, 4, 5]), Rw('sauces', 0.44, 0.3, [0, 1, 2, 4]), JARS],
  rice: [B('sack', 0.24, 0.31, 2, 0.2, 1, [0, 1, 7]), B('sack', 0.22, 0.28, 2, 0.2, 1, [0, 1, 7]), B('tea', 0.13, 0.2, 3, 0.1)],
  bites: [B('bites', 0.18, 0.25, 3, 0.14, 1, [0, 1, 2, 3, 4, 5, 6]), B('bites', 0.16, 0.22, 3, 0.14, 1, [0, 1, 2, 3, 4, 5, 6]), B('tea', 0.13, 0.2, 3, 0.1)],
  spices: [B('spice', 0.11, 0.15, 3, 0.12, 2, [0, 1, 2, 3, 8]), Rw('vials', 0.3, 0.14, [1, 3, 5]), B('spice', 0.12, 0.16, 3, 0.12, 2, [0, 1, 2, 3, 8]), JARS],
  lentils: [B('spice', 0.17, 0.25, 3, 0.14, 1, [4, 5, 6, 7, 9]), B('sack', 0.24, 0.31, 2, 0.2, 1, [2, 3, 4]), B('spice', 0.16, 0.23, 3, 0.14, 1, [4, 5, 6, 7, 9])],
  curries: [Rw('sauces', 0.44, 0.3, [3, 7]), JARS, B('spice', 0.15, 0.22, 3, 0.14, 1, [2, 0]), B('tea', 0.13, 0.2, 3, 0.1)],
  masa: [B('sack', 0.24, 0.31, 2, 0.2, 1, [5, 6]), B('latino', 0.17, 0.24, 3, 0.14, 1, [1, 2, 7, 5]), Rw('kibble', 0.36, 0.14, [0, 3])],
  salsas: [Rw('sauces', 0.44, 0.3, [6, 1, 3]), Rw('kibble', 0.36, 0.14, [0, 2, 3]), B('latino', 0.16, 0.22, 3, 0.12, 1, [0, 6, 8])],
  dulces: [B('latino', 0.18, 0.25, 3, 0.14, 1, [3, 4, 9, 8]), B('latino', 0.16, 0.22, 3, 0.14, 1, [3, 4, 9, 0]), CANS],
  chilled: [B('chill', 0.24, 0.17, 2, 0.12), B('chill', 0.2, 0.14, 3, 0.1)],
  fabric: [O('bolt', 0.42), O('swatches', 0.3), O('bolt', 0.42)],
  salvage: [O('knob', 0.2), O('vase', 0.22), O('knob', 0.2)],
  spares: [B('parts', 0.2, 0.14, 2, 0.18), B('techwide', 0.3, 0.19, 1, 0.2), B('carton', 0.3, 0.22, 1, 0.24), B('tech', 0.14, 0.17, 3, 0.1)],
  general: [B('pantry', 0.16, 0.22, 3, 0.12), JARS, B('frozen', 0.22, 0.16, 2, 0.12), CANS, B('remedy', 0.13, 0.16, 3, 0.12), PUMPS, B('tea', 0.12, 0.18, 3, 0.1)],
};

export const MARKET = new Set<Line>(['noodles', 'sauces', 'rice', 'bites', 'spices', 'lentils', 'curries', 'masa', 'salsas', 'dulces']);

export const packed = (l: Line) => (l === 'remedies' || l === 'rx' || l === 'care' ? rangeOf(l) : undefined);

export const isLine = (s: string): s is Line => Object.hasOwn(SHELF, s);
export const LINES = Object.keys(SHELF) as Line[];

const TRAYS: Partial<Record<Line, Family[]>> = {
  pipes: ['lighters', 'handpipes', 'cigars'], tobacco: ['pipebox', 'cigars'], salvage: ['knobs'], jewelry: ['jewels', 'jewels', 'watches'], coins: ['coins'], cards: ['cards'], games: ['cards'],
  meat: ['meat'], deli: ['deli', 'meat'], bread: ['pastry'], chocolate: ['chocolates'], mystic: ['stones'], trading: ['cards'],
};

const MIXED = new Set<Line>(['pipes', 'games', 'chocolate', 'mystic']);

export const CLOTH = [0x34445e, 0xd8d2c4, 0x7a443c, 0x5c6a54, 0x34343a, 0xb89a74, 0x8a8e94, 0x6a7a94, 0xa86a44, 0xe8e6e0];
const YARN = [0xa84a44, 0x3e6a8a, 0xc8a048, 0x5a8464, 0x84608a, 0xd8d0c0, 0xc87a5a, 0x6a6a70, 0x2e4a5a];
const GLASSWARE = [0x4a8a9a, 0x7a64a0, 0x5a9068, 0xb08848, 0xa8bcc4, 0xa05a6a, 0x4a5e94];
const POTS = [0xb06a44, 0xdcd6ca, 0x6a7a80, 0x4a4a48, 0x9aa088, 0xc8b090];
const HATS = [0x4a3c32, 0xc8b088, 0x74767c, 0x7a3038, 0x2e3a54, 0x9a7a50, 0x2c2c30];

 
function glassPipe(p: Pen, x: number, y: number, z: number, h: number, k: number) {
  const c = p.of(GLASSWARE, k, 1), r = Math.min(0.065, h * 0.2), kind = p.n(k, 2) % 3;
  const prof: [number, number][] = kind === 0 ? [[r, 0], [r * 0.95, h * 0.08], [r * 0.42, h * 0.42], [r * 0.4, h * 0.95], [r * 0.48, h]]
    : kind === 1 ? [[r * 0.8, 0], [r * 0.8, h * 0.03], [r * 0.45, h * 0.05], [r * 0.45, h * 0.96], [r * 0.52, h]]
    : [[r * 0.6, 0], [r, h * 0.15], [r * 0.9, h * 0.3], [r * 0.4, h * 0.45], [r * 0.6, h * 0.62], [r * 0.38, h * 0.75], [r * 0.45, h]];
  p.lathe(mixGlass(c), x, y, z, prof, { m: GLASS_MAT, n: 10 });
  p.lathe(c, x, y, z, [[prof[0][0] * 1.01, 0], [prof[1][0] * 1.01, Math.max(0.012, prof[1][1] * 0.6)]], { n: 10, cap: true });
  p.lathe(c, x, y, z, [[prof[prof.length - 1][0] * 0.95, h * 0.93], [prof[prof.length - 1][0] * 1.02, h]], { n: 10 });
  p.lathe(mixc(c, 0xd8e4e8, 0.45), x, y, z, [[r * 0.3, h * 0.04], [r * 0.24, h * 0.3], [r * 0.14, h * 0.6]], { n: 6 });
  if (p.fine) { p.tube(c, [x + r * 0.5, y + h * 0.15, z], [x + r * 1.4, y + h * 0.36, z], 0.008, 'gloss', 5); p.cyl(c, x + r * 1.4, y + h * 0.35, z, 0.01, 0.025, 0.018, 6, 'gloss'); }
}
const mixGlass = (c: number) => mixc(c, 0xd8e8ec, 0.3);
function hookah(p: Pen, x: number, y: number, z: number, h: number, k: number) {
  const c = p.of([0x5a2a3a, 0x2a4a5a, 0x3a5a3a, 0x7a5a2a, 0x3a3a44], k), m = p.of([0xb89a58, 0xa8acb0, 0x8a6a4a], k, 3), r = Math.min(0.09, h * 0.24);
  p.lathe(c, x, y, z, [[r * 0.7, 0], [r, h * 0.12], [r * 0.85, h * 0.26], [r * 0.3, h * 0.38]], { n: 10 });
  p.lathe(m, x, y, z, [[r * 0.25, h * 0.36], [r * 0.14, h * 0.45], [r * 0.24, h * 0.6], [r * 0.12, h * 0.7], [r * 0.12, h * 0.84], [r * 0.85, h * 0.86], [r * 0.2, h * 0.88]], { m: 'metal', n: 8 });
  p.lathe(0x8a4a30, x, y, z, [[r * 0.15, h * 0.88], [r * 0.35, h]], { n: 8, cap: true });
  if (p.fine) p.tube(0x2a2a2e, [x + r * 0.2, y + h * 0.45, z], [x + r * 1.1, y + 0.02, z - r * 0.4], 0.01, 'paint', 5);
}
export function bottle(p: Pen, x: number, y: number, z: number, h: number, k: number, wine = false, food = false) {
  const c = food ? p.of([0x3a441c, 0x441a1a, 0xa88a30, 0xb06a1a], k) : wine ? p.of([0x3a1420, 0x34401e, 0x8a8a48], k) : p.of([0x8a4a18, 0xa86a28, 0xb8c4c4, 0x3a4a22, 0x5a2414], k), r = h * (wine ? 0.125 : 0.14), s = wine ? 0.6 : 0.66;
  p.lathe(c, x, y, z, [[r, 0], [r, h * s], [r * 0.8, h * (s + 0.08)], [r * 0.36, h * (s + 0.16)], [r * 0.36, h]], { n: 12 });
  p.lathe(WHITE, x, y, z, [[r * 1.04, h * 0.16], [r * 1.04, h * 0.5]], food ? { n: 12, uv: cell('label', p.n(k, 4) % 6), mid: 0.25 } : { n: 12, uv: cell(wine ? 'wine' : 'spirit', p.n(k, 4)) });
  p.lathe(p.of([0x1e1e1e, 0x7a1a24, 0xb89a50], k, 5), x, y, z, [[r * 0.4, h * 0.86], [r * 0.4, h * 1.01]], { n: 5, cap: true });
}
function paintCan(p: Pen, x: number, y: number, z: number, h: number, k: number, r = 0.085) {
  const was = p.most; p.most = Math.max(was, 12);
  p.lathe(WHITE, x, y, z, [[r, 0], [r, h]], { n: 12, uv: cell('paintcan', p.n(k, 6)), mid: 0.25, top: cell('lid') });
  p.most = was;
}
function pump(p: Pen, x: number, y: number, z: number, h: number, k: number) {
  const c = p.of([0x6a3a14, 0x34503a, 0xc8ccc4, 0x4a5664], k), r = 0.04;
  p.lathe(c, x, y, z, [[r, 0], [r, h * 0.62], [r * 0.4, h * 0.76], [r * 0.4, h * 0.82]], { n: 10 });
  p.lathe(WHITE, x, y, z, [[r * 1.04, h * 0.14], [r * 1.04, h * 0.52]], { n: 10, uv: cell('label', 2 + (p.n(k, 4) % 6)), mid: 0.25 });
  p.lathe(INK, x, y, z, [[r * 0.42, h * 0.8], [r * 0.2, h * 0.86], [r * 0.2, h * 0.97]], { n: 6, m: 'paint' });
  p.box(INK, x + 0.015, y + h * 0.95, z, 0.05, 0.012, 0.016);
}
function bulkJar(p: Pen, x: number, y: number, z: number, h: number, k: number) {
  const c = p.of([0xd8c8a0, 0x8a5a34, 0xc89a50, 0x6a7a4a, 0xe8e4d8, 0x5a3a2a], k), r = 0.085;
  p.lathe(c, x, y, z, [[r * 0.9, 0], [r, h * 0.08], [r, h * 0.7]], { n: 12, m: 'paint', cap: true });
  p.lathe(0xd8e4e4, x, y, z, [[r * 1.04, 0], [r * 1.04, h * 0.78], [r * 0.8, h * 0.9]], { n: 12, m: GLASS_MAT });
  p.lathe(0xa88458, x, y, z, [[r * 0.85, h * 0.88], [r * 0.85, h]], { n: 12, m: 'wood', cap: true });
  p.lathe(WHITE, x, y, z, [[r * 1.07, h * 0.25], [r * 1.07, h * 0.55]], { n: 12, uv: cell('label', 2 + (p.n(k, 4) % 6)), mid: 0.25 });
}
export function labelled(p: Pen, f: Family, x: number, y: number, z: number, r: number, h: number, k: number, lid: number) {
  p.lathe(WHITE, x, y, z, [[r, 0], [r, h]], { n: 10, uv: cell(f, p.n(k, 6)) });
  p.lathe(lid, x, y, z, [[r * 1.04, h * 0.94], [r * 1.04, h * 1.06]], { n: 10, m: 'metal', cap: true });
}
function jar(p: Pen, x: number, y: number, z: number, r: number, h: number, k: number) {
  const c = p.of([0x7a1e28, 0x5a6a2a, 0xc8841e, 0x4a1e44, 0xa84a1e, 0x6a4a2a], k);
  p.lathe(c, x, y, z, [[r * 0.9, 0], [r, h * 0.1], [r, h * 0.78], [r * 0.8, h * 0.88]], { n: 10 });
  p.lathe(WHITE, x, y, z, [[r * 1.03, h * 0.25], [r * 1.03, h * 0.65]], { n: 10, uv: cell('jar', p.n(k, 2)) });
  p.lathe(p.of([0xb89a50, 0x2a2a2a, 0x8a2a2a], k, 3), x, y, z, [[r * 0.85, h * 0.86], [r * 0.85, h]], { n: 10, m: 'metal', cap: true });
}
function candle(p: Pen, x: number, y: number, z: number, k: number) {
  const c = p.of([0x6a4a2a, 0xe8e0d0, 0x8a9a88, 0xc8a8a0, 0x3a3a40, 0xb8a888], k), r = 0.045, h = 0.09 + p.r(k, 1) * 0.04;
  p.lathe(c, x, y, z, [[r, 0], [r, h]], { n: 10 });
  p.disc(0xf0e8d8, x, y + h - 0.008, z, r * 0.92);
  p.lathe(WHITE, x, y, z, [[r * 1.03, h * 0.2], [r * 1.03, h * 0.75]], { n: 10, uv: cell('candle', p.n(k, 2)) });
}
function vase(p: Pen, x: number, y: number, z: number, h: number, k: number, glassy = false) {
  const s = p.n(k, 1) % 3, r = h * 0.3;
  const prof: [number, number][] = s === 0 ? [[r * 0.6, 0], [r, h * 0.35], [r * 0.8, h * 0.65], [r * 0.4, h * 0.85], [r * 0.5, h]] : s === 1 ? [[r * 0.7, 0], [r * 0.75, h * 0.7], [r * 0.35, h * 0.85], [r * 0.35, h]] : [[r * 0.5, 0], [r * 1.1, h * 0.5], [r * 0.9, h * 0.8], [r * 0.6, h * 0.85]];
  if (glassy) { p.lathe(p.of(GLASSWARE, k, 2), x, y, z, prof, { n: 12 }); p.lathe(p.of(GLASSWARE, k, 2), x, y, z, prof.filter((_, i) => i % 2 === 0 || i === prof.length - 1).map(([a, b]) => [a * 1.1, b] as [number, number]), { m: GLASS_MAT, n: 8 }); }
  else p.lathe(WHITE, x, y, z, prof, { n: 12, uv: cell('glaze', p.n(k, 2)) });
  p.disc(0x2a2420, x, y + prof[prof.length - 1][1] - 0.005, z, prof[prof.length - 1][0] * 0.9);
}
function bowl(p: Pen, x: number, y: number, z: number, k: number) {
  const n = 1 + (p.n(k) % 3), uv = cell('glaze', p.n(k, 2));
  for (let i = 0; i < n; i++) p.lathe(WHITE, x, y + i * 0.025, z, [[0.05, 0], [0.09, 0.03], [0.115, 0.075]], { n: 12, uv });
  p.disc(0xd8d0c0, x, y + (n - 1) * 0.025 + 0.05, z, 0.1, 12);
}
export function folds(p: Pen, x: number, y: number, z: number, w: number, h: number, d: number, c: number, k: number) {
  if (!p.fine) { p.pack(cell('folds'), x, y, z, w, h, d, { c }); return; }
  const layers = Math.max(2, Math.min(4, Math.round(h / 0.06))), t = h / layers, uv = part(cell('folds'), 0, 0.25, 1, 0.5);
  for (let i = 0; i < layers; i++) {
    const cc = shade(c, 0.9 + ((i + k) % 3) * 0.08), o = (p.r(k, i) - 0.5) * 0.02;
    p.pack(uv, x + o, y + i * t, z + o * 0.5, w - (i % 2) * 0.01, t * 0.96, d, { c: cc, back: true, lid: i === layers - 1 ? cell('tee', p.n(k, 7)) : cell('knit') });
  }
}
function hat(p: Pen, x: number, y: number, z: number, k: number) {
  const c = p.of(HATS, k), s = p.n(k, 1) % 4;
  if (s === 0) { p.lathe(c, x, y, z, [[0.095, 0], [0.092, 0.05], [0.07, 0.09], [0.03, 0.11], [0.001, 0.112]], { m: 'fabric', n: 12, sz: 1.1 }); p.disc(shade(c, 0.85), x, y + 0.01, z - 0.1, 0.085, 10, 'fabric', 0.9); return; }
  if (s === 1) { p.lathe(c, x, y, z, [[0.1, 0], [0.1, 0.05], [0.092, 0.05], [0.085, 0.11], [0.05, 0.15], [0.001, 0.16]], { m: 'fabric', n: 12 }); return; }
  const b = s === 2 ? 0.17 : 0.14;
  p.lathe(c, x, y, z, [[0.09, 0.005], [b, 0.015], [b, 0.025], [0.095, 0.02]], { m: 'fabric', n: 14, sz: 1.1 });
  p.lathe(shade(c, 0.4), x, y, z, [[0.097, 0.02], [0.095, 0.05]], { m: 'fabric', n: 12, sz: 1.1 });
  p.lathe(c, x, y, z, [[0.095, 0.05], [0.088, 0.12], [0.07, 0.14], [0.001, 0.13]], { m: 'fabric', n: 12, sz: 1.1 });
}
export function plant(p: Pen, x: number, y: number, z: number, h: number, k: number) {
  const c = p.of(POTS, k), ph = h * 0.32, r = Math.min(0.12, h * 0.25), s = p.n(k, 1) % 5, a = p.r(k, 2) * 3;
  p.lathe(c, x, y, z, [[r * 0.72, 0], [r, ph * 0.85], [r * 1.08, ph * 0.85], [r * 1.08, ph]], { n: 10, m: s === 0 ? 'gloss' : 'paint' });
  p.disc(0x3a2c22, x, y + ph - 0.01, z, r * 0.98, 8);
  const top = y + ph - 0.02, H = h - ph;
  if (s === 4) { for (let i = 0; i < 6; i++) p.sub(x, z, a + i * 1.05, () => p.lean(cell('leaf', 2), 0, top, -r * 0.2, r * 0.8, H * (0.7 + (i % 3) * 0.15), -r * 0.7)); return; }
  if (s === 3) { p.cross(cell('fern'), x, top, z, H * 1.0, H * 1.05, a, 3); return; }
  const uv = cell('sprig', p.n(k, 3));
  p.cross(uv, x, top, z, H * 1.45, H * 1.15, a, p.fine ? 3 : 2);
  if (p.fine) for (let i = 0; i < 5; i++) p.sub(x, z, a + i * 1.26, () => p.lean(cell('leaf', i % 2), 0, top, -r * 0.3, H * 0.3, H * 0.45, -H * 0.5));
}
export function flowers(p: Pen, x: number, y: number, z: number, h: number, k: number, vase = false) {
  const bh = h * 0.36, r = Math.min(0.1, h * 0.18), a = p.r(k, 2) * 3, v = p.n(k, 1);
  if (vase) { p.lathe(0xdde8ec, x, y, z, [[r * 0.7, 0], [r * 0.8, bh * 0.5], [r * 0.65, bh]], { m: GLASS_MAT, n: 10 }); for (let i = 0; i < 5; i++) p.tube(0x4a6a34, [x + Math.cos(i * 1.3) * r * 0.3, y + 0.01, z + Math.sin(i * 1.3) * r * 0.3], [x + Math.cos(i * 1.3 + 1) * r * 0.35, y + bh + 0.05, z + Math.sin(i * 1.3 + 1) * r * 0.35], 0.006, 'paint', 3); }
  else { const c = p.of([0x7a8086, 0x34383a, 0x8a9094], k, 3); p.lathe(c, x, y, z, [[r * 0.72, 0], [r, bh * 0.94], [r * 1.07, bh * 0.95], [r * 1.07, bh]], { n: 12, m: 'metal' }); p.disc(0x2a3a22, x, y + bh - 0.01, z, r, 8); }
  const H = Math.min(0.46, (h - bh + 0.04) * 1.15), top = y + bh - 0.08;
  p.cross(cell('bunch', v), x, top, z, H * 1.05, H, a, 3);
  if (p.fine) for (let i = 0; i < 5; i++) {
    const t = a + i * 1.26, s = H * 0.2;
    p.sub(x, z, t, () => p.lean(cell('bloom', [0, 3, 2, 4, 5, 6][v % 6]), 0, top + H * (0.42 + (i % 2) * 0.14), -H * 0.3, s, s * 0.7, s * 0.7));
  }
}
function loaf(p: Pen, x: number, y: number, z: number, k: number, s = 1) {
  const long = s < 1 || p.n(k) % 2;
  p.lump(p.of([WHITE, 0xe8d0b8, 0xfff0e0], k, 1), x, y + 0.045 * s, z, (long ? 0.06 : 0.1) * s, 0.055 * s, (long ? 0.15 : 0.1) * s, cell('crust'));
}

const FABRIC = [0xd8ccb4, 0x5a6e84, 0x8a4a40, 0x7a8468, 0xc0a070, 0x6a5a6a];
function briar(p: Pen, x: number, y: number, z: number, k: number) {
  const c = p.of([0x7a3a18, 0x9a5226, 0x5a2a16], k);
  p.lathe(c, x - 0.04, y, z, [[0.012, 0], [0.024, 0.015], [0.024, 0.055]], { n: 8 });
  p.disc(0x1a100a, x - 0.04, y + 0.056, z, 0.017, 6);
  p.tube(c, [x - 0.03, y + 0.015, z], [x + 0.02, y + 0.018, z], 0.01, 'gloss', 5);
  p.tube(0x16120f, [x + 0.02, y + 0.018, z], [x + 0.08, y + 0.03, z], 0.008, 'gloss', 5, 0.004);
}
function humidor(p: Pen, x: number, y: number, z: number, w: number, d: number, h: number, k: number) {
  p.box(0x9a6a40, x, y, z, w, 0.05, d, 'wood');
  p.lean(cell('cigars', k), x, y + 0.05, z - d / 2, w - 0.02, Math.min(0.08, h * 0.4), d * 0.9);
  p.lean(cell('cigar', p.n(k, 3)), x, y + 0.05, z + d / 2 - 0.02, w, h - 0.05, 0.02);
}

function single(p: Pen, s: Single, line: Line, x: number, y: number, z: number, w: number, H: number, d: number, k: number, grp: number) {
  switch (s) {
    case 'glass': glassPipe(p, x, y, z, Math.min(H, 0.22 + p.r(k) * 0.14), k); break;
    case 'hookah': hookah(p, x, y, z, Math.min(H, 0.5), k); break;
    case 'tin': labelled(p, 'tin', x, y, z, 0.05, Math.min(H - 0.02, 0.13 + (grp % 2) * 0.04), grp, 0xa8a090); break;
    case 'grinder': { const c = p.of([0x8a8e94, 0x3a3a40, 0x5a6a7a, 0x7a5a4a], k); p.lathe(c, x, y, z, [[0.035, 0], [0.035, 0.05]], { n: 10, m: 'metal', cap: true }); p.lathe(c, x, y, z + 0.1, [[0.035, 0], [0.035, 0.05]], { n: 8, m: 'metal', cap: true }); break; }
    case 'candle': candle(p, x, y, z, grp); break;
    case 'vase': vase(p, x, y, z, Math.min(H, 0.18 + p.r(k) * 0.14), k, line === 'glassart'); break;
    case 'bowl': bowl(p, x, y, z, k); break;
    case 'mug': p.lathe(WHITE, x, y, z, [[0.04, 0], [0.043, 0.1]], { n: 10, uv: cell('glaze', p.n(grp)) }); p.disc(0x5a5048, x, y + 0.09, z, 0.04, 8); p.tube(0xc8c0b0, [x + 0.04, y + 0.08, z], [x + 0.065, y + 0.05, z], 0.008, 'gloss', 4); p.tube(0xc8c0b0, [x + 0.065, y + 0.05, z], [x + 0.04, y + 0.025, z], 0.008, 'gloss', 4); break;
    case 'jar': jar(p, x, y, z, 0.05, Math.min(H, 0.13), grp); break;
    case 'paint': paintCan(p, x, y, z, Math.min(H - 0.02, 0.19), grp); break;
    case 'pump': pump(p, x, y, z, Math.min(H, 0.22), grp); break;
    case 'fusto': { const h = Math.min(H - 0.02, 0.3); p.lathe(0xc0c4c8, x, y, z, [[0.1, 0], [0.1, h * 0.9], [0.105, h * 0.92], [0.105, h]], { n: 12, m: 'metal', cap: true }); p.lathe(WHITE, x, y, z, [[0.103, h * 0.35], [0.103, h * 0.7]], { n: 12, uv: cell('label', p.n(grp, 4) % 5), mid: 0.25 }); p.box(INK, x, y + h * 0.1, z - 0.11, 0.025, 0.04, 0.04); break; }
    case 'throw': { const uv = cell('woven', p.n(k)); for (let j = 0; j < 3; j++) p.pack(uv, x + (j % 2) * 0.01, y + j * 0.05, z, Math.min(w - 0.04, 0.28), 0.048, Math.min(d, 0.24), { c: j % 2 ? 0xd8d8d8 : WHITE, back: true, lid: uv }); break; }
    case 'print': { const h = Math.min(H, 0.28); p.lean(cell('frame', p.n(k)), x, y, z - 0.04, h * 0.8, h, 0.07); p.box(0x3a2e26, x, y, z + 0.03, 0.03, h * 0.6, 0.03); break; }
    case 'basket': p.lathe(WHITE, x, y, z, [[0.1, 0], [0.13, 0.16]], { n: 10, uv: cell('wicker') }); p.disc(0x6a4a2a, x, y + 0.15, z, 0.125, 8); break;
    case 'humidor': humidor(p, x, y, z, Math.min(w - 0.04, 0.24), Math.min(d, 0.2), Math.min(H, 0.24), k); break;
    case 'bolt': {
      const len = Math.min(w - 0.04, 0.38), r = 0.06;
      for (let j = 0; j < (H > 0.24 ? 2 : 1); j++) {
        const c = p.of(FABRIC, k, j), l = len / 2 - j * 0.02, cy = y + r + j * r * 1.8;
        p.tube(c, [x - l, cy, z], [x + l, cy, z], r, 'fabric', p.fine ? 8 : 5);
        p.pic(part(cell('swatch', p.n(k, j)), 0, 0, 1, 0.5), x, cy - r * 0.6, z - r - 0.003, l * 2 - 0.02, r * 1.2);
      }
      break;
    }
    case 'swatches': { const h = Math.min(H, 0.3); for (let j = 0; j < 3; j++) p.lean(cell('swatch', p.n(k, j)), x + (j - 1) * 0.03, y, z - 0.06 + j * 0.04, h * 0.72, h, 0.06); break; }
    case 'knob': { const c = p.of([0xc8a050, 0xe8e4dc, 0x8a5a3a, 0x4a4a4a], k); p.box(0x6a4a30, x, y, z, 0.16, 0.03, 0.1, 'wood'); for (const e of [-1, 1]) p.lump(c, x + e * 0.04, y + 0.06, z, 0.03, 0.032, 0.03, undefined, 6); break; }
    case 'bulk': bulkJar(p, x, y, z, Math.min(H, 0.26), grp); break;
    case 'bottle': bottle(p, x, y, z, Math.min(H, 0.3), grp, line !== 'liquor', line === 'bottles' || line === 'olive'); break;
    case 'folds': folds(p, x, y, z, Math.min(w - 0.05, 0.3), Math.min(H, 0.13 + p.r(k) * 0.1), Math.min(d, 0.28), p.of(CLOTH, k), k); break;
    case 'shoes': for (const e of [-1, 1]) { const c = p.of([0x4a3024, 0x2a2a2c, 0xd8d4cc, 0x8a5a3a], k); p.M.soft('paint', 0xe0dcd4, x + e * 0.06, y, z, 0.09, 0.025, 0.26, 0.04); p.lump(c, x + e * 0.06, y + 0.04, z, 0.045, 0.04, 0.12); p.lump(c, x + e * 0.06, y + 0.07, z + 0.06, 0.042, 0.045, 0.06); } break;
    case 'yarn': { const c = p.of(YARN, grp); for (let j = 0; j < (p.most < 10 ? 1 : 2) && (j + 1) * 0.12 <= H + 0.02; j++) p.lump(shade(c, 1 - j * 0.08), x, y + 0.06 + j * 0.11, z + j * 0.03, 0.07, 0.064, 0.08, cell('yarn'), 6); break; }
    case 'hat': hat(p, x, y, z, k); break;
    case 'helmet': { const c = p.of([0x2e3034, 0xd8d8d4, 0x8a3a34, 0x3a5a7a, 0x7a8a4a], k); p.lathe(c, x, y, z, [[0.1, 0.02], [0.105, 0.07], [0.085, 0.13], [0.04, 0.165], [0.001, 0.17]], { n: 12, sz: 1.25 }); for (const e of [-1, 0, 1]) p.lump(INK, x + e * 0.045, y + 0.11, z - 0.1 + Math.abs(e) * 0.02, 0.012, 0.03, 0.02, undefined, 6); break; }
    case 'plant': plant(p, x, y, z, Math.min(H, 0.3 + p.r(k) * 0.14), k); break;
    case 'flowers': flowers(p, x, y, z, Math.min(H, 0.5), k); break;
    case 'bust': p.pic(cell('bust', p.n(k)), x, y, z, 0.17, 0.23); p.box(0x2a2a30, x, y, z + 0.02, 0.08, 0.02, 0.06); break;
    case 'specs': p.pic(cell('specs', p.n(k)), x, y + 0.03, z - 0.04, 0.14, 0.052); p.box(0xd8dce0, x, y, z - 0.02, 0.015, 0.05, 0.03, 'gloss'); break;
    case 'stack': for (let j = 0; j < 3 && (j + 1) * 0.06 < H; j++) p.pack(cell('spine', p.n(k, j)), x + (p.r(k, j) - 0.5) * 0.02, y + j * 0.062, z, 0.3, 0.06, Math.min(d, 0.26), { lid: cell('game', p.n(k, j)) }); break;
    case 'phone': p.box(0xc8ccd0, x, y, z + 0.02, 0.05, 0.05, 0.06, 'metal'); p.lean(cell('phone', p.n(k)), x, y + 0.02, z - 0.02, 0.075, 0.15, 0.04, WHITE, GLOW_MAT); break;
    case 'loaf': loaf(p, x, y, z, k); break;
    case 'crystal': { const c = p.of([0x8a6aa8, 0xd8dce4, 0xd8a8b0, 0x6a8a7a], k); for (let i = 0; i < 3; i++) p.lathe(c, x + (i - 1) * 0.035, y, z + (i % 2) * 0.03, [[0.022, 0], [0.022, 0.06 + (i % 2) * 0.05], [0.001, 0.1 + (i % 2) * 0.05]], { n: 6 }); break; }
    default: { const never: never = s; return never; }
  }
}

const widthOf = (l: Lot) => ('box' in l ? l.w * (l.n ?? 3) : l.w);

export function shelve(p: Pen, line: Line, v: number, w: number, y: number, z: number, d: number, room: number, lit = false, bulk = false) {
  const range = lit ? undefined : packed(line);
  if (range) { stockRun(p, fitting(range, v, room - 0.02), v, w, y, z, d, room - 0.02); return; }
  const all = SHELF[line] ?? SHELF.general, flat = bulk ? all.filter((l) => !('one' in l)) : all, lots = flat.length ? flat : all, H = room - 0.03;
  p.most = Math.min(p.most, 8);
  const main = p.n(v, 11) % lots.length, other = (main + 1 + (p.n(v, 12) % Math.max(1, lots.length - 1))) % lots.length, cut = w * (0.4 + p.r(v, 13) * 0.5), varied = line === 'gifts' || line === 'mystic', loose = bulk && (MARKET.has(line) || line === 'beauty');
  let x = 0, i = 0;
  const front = z + 0.03;
  while (x < w - 0.08) {
    const lot = lots[varied ? (main + i * 2 + (i >> 1)) % lots.length : loose ? (main + (i % 3 === 2 ? 1 : 0) + (x < cut ? 0 : 1)) % lots.length : x < cut ? main : other], k = v * 37 + i, left = w - x;
    let span = widthOf(lot);
    const at = (s: number) => -w / 2 + x + s / 2;
    if ('box' in lot) {
      const most = loose ? 2 : bulk ? Math.max(lot.n ?? 3, Math.round(0.45 / lot.w)) : lot.n ?? 3, rest = bulk && !loose && left < lot.w * (most + 1.5);
      const n = Math.max(1, rest ? Math.round(left / lot.w) : Math.min(most, Math.floor(left / lot.w))), bw = rest ? left / n : Math.min(lot.w, left), sc = loose ? Math.min(1.05, H / lot.h) : bulk ? Math.min(1.15, (H * 0.92) / lot.h / Math.max(1, Math.round((H * 0.92) / lot.h))) : Math.min(1, H / lot.h), bh = lot.h * sc, dd = Math.min(d - 0.05, bulk ? d : lot.d ?? 0.16);
      span = bw * n;
      const pick = p.n(v, 1) + i * 3, uv = cell(lot.box, lot.only ? lot.only[pick % lot.only.length] : pick), up = Math.max(1, Math.min(bulk ? 3 : Math.max(lot.up ?? 1, bh < 0.2 && dd >= 0.08 ? 2 : 1), Math.floor((H + 0.001) / bh)));
      if (loose && p.fine) for (let j = 0; j < up; j++) for (let q = 0; q < n; q++) {
        if (j && j === up - 1 && p.r(k, q) < 0.25) continue;
        const dd2 = Math.min(dd, 0.3), o = p.r(k, q + j * 3) * 0.03;
        p.facing(uv, -w / 2 + x + (q + 0.5) * bw, y + j * bh, front + dd2 / 2 + o, bw - 0.014, bh - 0.004, dd2, 1);
      }
      else for (let j = 0; j < up; j++) p.facing(uv, at(span), y + j * bh, front + dd / 2 + (j % 2) * 0.005, span - 0.012, bh - 0.003, dd, n);
    } else if ('row' in lot) {
      const sc = Math.min(bulk && lot.h * 2 > H ? Math.min(1.2, (H * 0.92) / lot.h) : 1, H / lot.h, left / (lot.w * 0.5)), rh = lot.h * sc;
      span = bulk && left < lot.w * sc * 1.5 ? left : Math.min(left, lot.w * sc);
      const uv = part(rowCell(lot, p.n(k, 1)), 0, 0, Math.min(1, span / (lot.w * sc)), 1);
      const tiers = rh * 2 < H && (lot.row === 'cans' || lot.row === 'jars' || lot.row === 'cups' || lot.row === 'creams' || lot.row === 'kibble') ? 2 : 1;
      for (let j = 0; j < tiers; j++) {
        p.pic(uv, at(span), y + j * rh, front + 0.02, span, rh, WHITE, lit ? GLOW_MAT : GOODS_MAT, lit ? 0.7 : 0.85, lit ? 0.85 : 1);
        if (p.fine && d > 0.2) p.pic(uv, at(span), y + j * rh, front + 0.15, span, rh, 0x8a8a8a, GOODS_MAT, 0.7, 0.8);
      }
    } else {
      if (left < lot.w * 0.8) break;
      const n = Math.max(1, Math.min(Math.floor(left / lot.w), varied ? 2 : 3, lot.one === 'glass' || lot.one === 'grinder' || lot.one === 'tin' || lot.one === 'candle' || lot.one === 'jar' || lot.one === 'paint' || lot.one === 'yarn' || lot.one === 'bottle' || lot.one === 'mug' ? 3 : 1));
      span = n * lot.w;
      const depth = Math.min(0.12, (d - 0.05) / 2);
      for (let j = 0; j < n; j++) single(p, lot.one, line, -w / 2 + x + (j + 0.5) * lot.w, y, front + depth, lot.w, H, d - 0.05, k * 5 + j, k);
    }
    x += span + 0.015; i++;
  }
}

export function inCase(p: Pen, line: Line, v: number, w: number, y: number, d: number, H: number) {
  const trays = TRAYS[line], n = Math.max(2, Math.round(w / 0.4)), s = w / n;
  const lots = SHELF[line] ?? SHELF.general;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * s, k = v * 19 + i, pick = (v + i) % 4;
    const riser = (h: number) => { p.box(0x3a3a42, x, y, d * 0.22, s - 0.04, h, d * 0.5, 'gloss'); return y + h; };
    if (line === 'video') {
      const top = riser(0.06);
      for (let j = 0; j < 3; j++) { const cx = x + (j - 1) * s * 0.3; p.box(0x8a8c90, cx, y, -d * 0.24, 0.1, 0.022, 0.12); p.flat(cell('disc', p.n(k, j)), cx, y + 0.024, -d * 0.24, 0.075, 0.08); }
      for (const e of [-1, 1]) p.lean(cell('disc', p.n(k, e + 7)), x + e * s * 0.23, top, d * 0.12, 0.14, Math.min(0.18, H - 0.09), 0.08);
      continue;
    }
    if (line === 'tobacco') {

      const rise = Math.min(0.08, H * 0.2), room = H - rise - 0.03;
      p.box(0x5a3a24, x, y, 0, s - 0.06, rise, d * 0.16, 'wood');
      p.pic(cell('briars', p.n(k)), x, y + rise, 0, Math.min(s - 0.04, room * 2), Math.min(room, (s - 0.04) / 2));
      for (const q of [0, 2]) {
        p.side(q);
        if ((pick + q / 2) % 2) p.lean(cell('cigars', p.n(k, q)), x, y + 0.01, -d * 0.48, s - 0.06, 0.07, d * 0.38);
        else if (pick === 2 || q) p.lean(cell('pipebox', p.n(k, q)), x, y + 0.01, -d * 0.48, s - 0.06, 0.07, d * 0.38);
        else for (const e of [-1, 1]) briar(p, x + e * s * 0.22, y, -d * 0.28, k + e);
      }
      p.side(0);
      continue;
    }
    if (line === 'devices') {
      const top = riser(0.05);
      for (const e of [-1, 1]) {
        if (pick === 3) { p.tray(cell('watches', k), x, y, -d * 0.25, s - 0.06, 0.02, d * 0.42); break; }
        p.box(INK, x + e * s * 0.22, y, -d * 0.25, 0.078, 0.01, 0.155, 'gloss');
        p.flat(cell('phone', p.n(k, e)), x + e * s * 0.22, y + 0.012, -d * 0.25, 0.074, 0.15, 0xc8c8c8, GLOW_MAT);
      }
      p.pack(cell('tech', p.n(k)), x, top, d * 0.25, 0.13, Math.min(H - 0.08, 0.15), 0.06);
      continue;
    }
    if (line === 'frames') { for (let j = 0; j < 3; j++) for (const e of [-1, 1]) p.lean(cell('specs', p.n(k, j * 2 + e)), x + e * s * 0.23, y + 0.01 + j * 0.03, -d * 0.4 + j * d * 0.3, 0.14, 0.05, 0.04); continue; }
    if (trays && (pick < 2 || !MIXED.has(line))) {
      const f = trays[(v + i) % trays.length];
      p.tray(cell(f, p.n(k)), x, y, -d * 0.24, s - 0.04, 0.025, d * 0.44);
      const top = riser(Math.min(0.08, H * 0.3));
      p.tray(cell(trays[(v + i + 1) % trays.length], p.n(k, 3)), x, top, d * 0.22, s - 0.06, 0.025, d * 0.44);
      continue;
    }
    const range = packed(line);
    if (range) {
      const top = riser(Math.min(0.1, H * 0.25));
      p.sub(x, 0, 0, () => { stockRun(p, fitting(range, k, H * 0.6), k, s - 0.04, y, -d * 0.42, d * 0.35, H * 0.6); stockRun(p, fitting(range, k + 1, H - (top - y) - 0.04), k + 3, s - 0.04, top, 0, d * 0.45, H - (top - y) - 0.04); });
      continue;
    }
    const lot = line === 'pipes' ? (pick === 2 ? O('glass', 0.13) : B('vape', 0.07, 0.15, 4, 0.06)) : lots[(v + i) % lots.length];
    const top = riser(Math.min(0.1, H * 0.25));
    for (const [yy, zz, hh] of [[y, -d * 0.25, H * 0.6], [top, d * 0.22, H - (top - y) - 0.04]] as const) {
      if ('box' in lot) {
        const sc = Math.min(1, hh / lot.h), m = Math.max(1, Math.floor((s - 0.06) / (lot.w * sc)));
        p.facing(cell(lot.box, p.n(k, zz)), x, yy, zz, Math.min(s - 0.06, m * lot.w * sc), lot.h * sc, Math.min(0.12, lot.d ?? 0.1), m);
      } else if ('row' in lot) {
        const sc = Math.min(1, hh / lot.h);
        p.pic(rowCell(lot, p.n(k, zz)), x, yy, zz, Math.min(s - 0.04, lot.w * sc), lot.h * sc);
      } else {
        const m = Math.max(1, Math.floor((s - 0.02) / lot.w));
        for (let j = 0; j < m; j++) single(p, lot.one, line, x + ((j + 0.5) / m - 0.5) * (s - 0.04), yy, zz, (s - 0.04) / m, hh, d * 0.4, k * 7 + j + (zz > 0 ? 3 : 0), k);
      }
    }
  }
}

export function onTable(p: Pen, line: Line, v: number, w: number, y: number, d: number, most = 0.6) {
  const lots = SHELF[line] ?? SHELF.general, trays = TRAYS[line];
  const green = line === 'plants' || line === 'flowers', nx = Math.max(1, Math.round(w / (green ? 0.32 : 0.4))), nz = green && d > 0.7 ? 3 : d > 0.55 ? 2 : 1, sw = w / nx, sd = d / nz;
  for (let j = 0; j < nz; j++) {
    p.side(j && j === nz - 1 ? 2 : 0);
    const z = nz > 1 ? -d / 2 + sd * ((j === nz - 1 ? 0 : j) + 0.5) : 0;
    for (let i = 0; i < nx; i++) {
      const x = -w / 2 + (i + 0.5) * sw, k = v * 23 + i + j * 7;
      const range = packed(line);
      if (range) { const hh = Math.min(most, 0.3); p.sub(x, 0, 0, () => stockRun(p, fitting(range, k, hh), k, sw - 0.06, y, z - sd * 0.35, sd * 0.7, hh, true)); continue; }
      let lot = lots[(v + i + j * 2) % lots.length];
      if (line === 'tobacco') { if ((i + j + v) % 2) humidor(p, x, y, z, 0.28, 0.2, 0.26, k); else { p.pic(cell('briars', k), x, y, z, Math.min(sw - 0.04, 0.4), 0.2); p.box(0x4a2e1c, x, y, z + 0.03, Math.min(sw - 0.04, 0.4), 0.03, 0.08, 'wood'); } continue; }
      if (line === 'fabric') { for (let q = 0; q < 4; q++) p.tray(part(cell('swatch', p.n(k, q)), 0, 0, 1, 0.85), x + q * 0.012, y + q * 0.02, z, sw - 0.12, 0.02, sd - 0.1); continue; }
      if (line === 'beauty' && 'row' in lot) { for (let q = 0; q < 3; q++) { const cx = x + (q - 1) * 0.11; p.box(p.of([0xf0b8c8, 0xe8c890, 0xc8b8e8], k), cx, y, z, 0.07, 0.1, 0.05, 'gloss'); p.box(0xc8a458, cx, y + 0.1, z, 0.035, 0.04, 0.035, 'metal'); } continue; }
      if (line === 'pipes') lot = [O('hookah', 0.3), B('cigar', 0.18, 0.11, 2, 0.12), O('tin', 0.12), B('incense', 0.06, 0.2, 6, 0.06), O('glass', 0.18), B('vape', 0.07, 0.16, 5, 0.06)][(v + i + j * 3) % 6];
      if (line === 'bread') {
        if ((i + j + v) % 3 === 2) { p.tray(cell('pastry', p.n(k)), x, y, z, sw - 0.06, 0.03, sd - 0.06); continue; }
        p.tray(cell('wicker'), x, y, z, sw - 0.06, 0.07, sd - 0.06);
        for (let q = 0; q < 3; q++) p.lump(p.of([WHITE, 0xe8d0b8, 0xfff0e0], k, 1), x + (q - 1) * (sw - 0.1) / 3, y + 0.1, z, 0.045, 0.045, Math.min(0.14, sd * 0.36), cell('crust'));
        continue;
      }
      if (trays && line !== 'pipes' && (line !== 'games' || (i + j) % 3 === 0)) { p.tray(cell(trays[(i + j) % trays.length], p.n(k)), x, y, z, sw - 0.06, 0.04, sd - 0.06); continue; }
      if (line === 'gifts' || line === 'mystic') lot = lots[(v + i * 3 + j) % lots.length];
      if (line === 'games' || line === 'media' || line === 'comics' || line === 'video' || line === 'chocolate' || line === 'books' || line === 'trading') {
        const f: Family = line === 'books' ? 'novel' : line === 'trading' ? 'card' : line === 'games' ? 'game' : line === 'media' ? 'cover' : line === 'comics' ? 'comic' : line === 'video' ? 'disc' : 'choco', m = 2 + (p.n(k) % 4), bw = Math.min(sw - 0.08, 0.28), bd = Math.min(sd - 0.08, 0.28);
        for (let q = 0; q < m; q++) p.pack(cell('spine', p.n(k, q)), x, y + q * 0.04, z, bw, 0.038, bd, { back: true, lid: cell(f, p.n(k, 9)) });
        continue;
      }
      if (line === 'liquor' || line === 'wine' || ((line === 'bottles' || line === 'olive') && (i + j) % 2 === 0) || line === 'beer' || line === 'drinks') { for (let q = 0; q < 3; q++) for (const e of [-1, 1]) bottle(p, x + (q - 1) * 0.11, y, z + e * 0.07, 0.3, k, line !== 'liquor' || v % 2 === 0, line === 'bottles' || line === 'olive'); continue; }
      if (line === 'paint') { for (let q = 0; q < 4; q++) paintCan(p, x + ((q % 2) - 0.5) * 0.18, y, z + ((q >> 1) - 0.5) * 0.18, 0.19, k); if (k % 2) paintCan(p, x, y + 0.19, z, 0.19, k); continue; }
      if (line === 'refill' && 'row' in lot) { for (let q = 0; q < 6; q++) pump(p, x + ((q % 3) - 1) * 0.1, y, z + (Math.floor(q / 3) - 0.5) * 0.12, 0.22, k); continue; }
      if (line === 'plants') { plant(p, x, y, z, Math.min(most, 0.34 + p.r(k) * 0.22), k); continue; }
      if (line === 'flowers') { flowers(p, x, y, z, 0.42 + p.r(k) * 0.08, k, (i + j) % 3 === 0); continue; }
      if (line === 'hats') { const h = 0.1 + p.r(k) * 0.25; p.cyl(0x8a6a48, x, y, z, 0.015, h, 0.015, 6, 'wood'); p.cyl(0x8a6a48, x, y, z, 0.07, 0.015, 0.07, 10, 'wood'); hat(p, x, y + h, z, k); continue; }
      if (line === 'yarn') { p.tray(cell('wicker'), x, y, z, sw - 0.06, 0.08, sd - 0.06); for (let q = 0; q < 4; q++) p.lump(p.of(YARN, k + (q >> 1)), x + ((q % 2) - 0.5) * 0.14, y + 0.12, z + ((q >> 1) - 0.5) * 0.14, 0.07, 0.065, 0.07, cell('yarn')); continue; }
      if ('box' in lot) {
        const m = Math.max(1, Math.min(lot.n ?? 2, Math.floor((sw - 0.06) / lot.w))), up = lot.h < 0.15 ? 2 : 1;
        for (const e of lot.h < 0.2 && sd > 0.3 ? [0, 1] : [0]) for (let q = 0; q < m; q++) for (let u = 0; u < up + e; u++) p.pack(cell(lot.box, p.n(k)), x + (q - (m - 1) / 2) * lot.w, y + u * lot.h, z - 0.06 + e * 0.14, lot.w - 0.005, lot.h - 0.003, Math.min(0.12, lot.d ?? 0.1), { back: true });
      } else if ('row' in lot) {
        if (lot.row === 'jars') for (let q = 0; q < 4; q++) jar(p, x + ((q % 2) - 0.5) * 0.14, y, z + ((q >> 1) - 0.5) * 0.14, 0.05, 0.12, k);
        else for (let q = 0; q < 6; q++) labelled(p, lot.row === 'cans' ? 'can' : 'tin', x + ((q % 3) - 1) * 0.1, y, z + (Math.floor(q / 3) - 0.5) * 0.12, 0.038, 0.13, k, STEEL);
      } else {
        const m = Math.max(1, Math.floor((sw - 0.02) / lot.w)), rows = lot.w < 0.2 && sd > 0.3 ? 2 : 1;
        for (let q = 0; q < m; q++) for (let e = 0; e < rows; e++) single(p, lot.one, line, x + ((q + 0.5) / m - 0.5) * (sw - 0.04), y, z + (rows > 1 ? (e - 0.5) * 0.15 : 0), (sw - 0.04) / m, 0.45, sd - 0.06, k * 11 + q + e * 5, k);
      }
    }
  }
  p.side(0);
}
