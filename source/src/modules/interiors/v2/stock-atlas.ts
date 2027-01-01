import type { Mat, UV } from '../mesher.ts';

export const GOODS_MAT: Mat = 'weave:goods';
export const GLOW_MAT: Mat = 'weave:goodsglow';
export const GLASS_MAT: Mat = 'weave:goodsglass';
export const SHEET = 2048;

export const FAMILIES = {
  vape: [48, 112, 10], juice: [48, 96, 8], smokes: [64, 96, 8], cigar: [128, 80, 6], papers: [96, 48, 6], incense: [40, 128, 6],
  tech: [96, 112, 12], techwide: [128, 80, 6], remedy: [80, 96, 12], cosmetic: [56, 112, 12], soap: [96, 64, 6],
  tool: [80, 128, 10], locks: [80, 112, 8], parts: [112, 80, 8], carton: [128, 96, 4], paper: [128, 64, 4], bulb: [64, 96, 6],
  game: [128, 128, 10], spine: [160, 28, 8], cover: [112, 112, 12], comic: [80, 120, 12], card: [56, 80, 8], disc: [72, 96, 9],
  strings: [72, 96, 6], cycle: [72, 112, 8], appliance: [128, 112, 6], tea: [64, 96, 8], pantry: [80, 112, 8], gift: [96, 96, 6], greet: [64, 88, 8],
  choco: [112, 80, 6], frozen: [112, 80, 8], bakery: [112, 72, 4], beercase: [160, 80, 8],
  snack: [80, 112, 10], household: [112, 96, 8], stationery: [80, 104, 6], hardware: [112, 84, 8], garden: [96, 120, 4], pet: [96, 120, 8], aqua: [80, 112, 6], beans: [72, 120, 6], novel: [80, 120, 12], brush: [80, 128, 6], garage: [192, 160, 6], siding: [128, 96, 4], herb: [64, 96, 6],
  spirit: [80, 80, 10], wine: [80, 80, 8], can: [64, 112, 10], jar: [80, 56, 8], tin: [80, 96, 8], candle: [80, 64, 6], paintcan: [192, 96, 6], label: [128, 96, 8], lid: [48, 48, 1],
  bottles: [192, 128, 12], cans: [160, 64, 8], drinks: [192, 112, 8], pumps: [160, 112, 8], jars: [160, 64, 6], dairy: [192, 112, 6], vials: [160, 80, 6],
  jugs: [192, 112, 6], oils: [192, 128, 6], refills: [192, 112, 6], tins: [192, 96, 4], care: [160, 112, 6], kibble: [160, 64, 4], leashes: [192, 128, 2],
  jewels: [128, 96, 6], coins: [128, 96, 3], cigars: [128, 96, 3], lighters: [128, 96, 3], handpipes: [128, 96, 3], cards: [128, 96, 3], watches: [128, 96, 2],
  meat: [128, 96, 4], deli: [128, 96, 4], pastry: [128, 96, 4], chocolates: [128, 96, 2], fruit: [128, 96, 6], stones: [128, 96, 3],
  folds: [128, 80, 1], knit: [96, 96, 1], tee: [128, 128, 3], garment: [128, 160, 3], yarn: [96, 96, 1], rug: [128, 192, 6], plank: [96, 192, 4], tile: [128, 128, 4],
  carpet: [96, 96, 2], drape: [96, 192, 4], crust: [96, 96, 1], wicker: [96, 64, 1], glaze: [64, 96, 10], frame: [96, 120, 6], woven: [96, 96, 4], grille: [128, 96, 3],
  leaf: [64, 128, 3], sprig: [128, 128, 4], fern: [96, 160, 1], bloom: [96, 96, 8], bunch: [160, 160, 6], specs: [128, 48, 6], keys: [192, 96, 2],
  pegs: [192, 128, 3], bust: [96, 128, 3], deck: [48, 176, 8], spines: [256, 80, 2], books: [256, 96, 3],
  ramen: [112, 84, 8], cups: [160, 64, 4], sauces: [192, 128, 8], sack: [112, 144, 8], sackside: [160, 48, 4], spice: [72, 104, 10], latino: [80, 112, 10],
  bites: [80, 112, 8], veg: [128, 96, 6], chill: [112, 80, 6],
  briars: [192, 96, 3], pipebox: [128, 96, 3], leafjar: [160, 96, 3], makeup: [160, 80, 6], perfume: [160, 96, 4], mask: [80, 112, 8], creams: [160, 64, 4],
  swatch: [96, 128, 8], door: [96, 224, 6], sash: [112, 160, 4], bench: [192, 128, 3], circuit: [128, 96, 3], scope: [128, 80, 2], knobs: [128, 96, 3],
  tv: [256, 144, 6], phone: [64, 128, 6], laptop: [160, 100, 3], tags: [256, 24, 2], chips: [256, 128, 1], poster: [192, 128, 3], tank: [192, 112, 6], guitar: [96, 256, 8], piano: [256, 64, 1], white: [16, 16, 1],
} satisfies Record<string, [number, number, number]>;
export type Family = keyof typeof FAMILIES;
export interface Cell { f: Family; i: number; x: number; y: number; w: number; h: number; uv: UV }
const SCALE = 0.575;

const PAD = 3;
function pack() {
  const all: Cell[] = [];
  for (const [f, [w, h, n]] of Object.entries(FAMILIES) as [Family, [number, number, number]][]) for (let i = 0; i < n; i++) all.push({ f, i, x: 0, y: 0, w: Math.round(w * SCALE), h: Math.round(h * SCALE), uv: [0, 0, 1, 1] });
  let x = 0, y = 0, row = 0;
  for (const c of all.slice().sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + c.w + PAD * 2 > SHEET) { x = 0; y += row; row = 0; }
    c.x = x + PAD; c.y = y + PAD; x += c.w + PAD * 2; row = Math.max(row, c.h + PAD * 2);
    c.uv = [(c.x + 1) / SHEET, 1 - (c.y + c.h - 1) / SHEET, (c.x + c.w - 1) / SHEET, 1 - (c.y + 1) / SHEET];
  }
  const by = {} as Record<Family, Cell[]>;
  for (const c of all) (by[c.f] ??= []).push(c);
  return { all, by, used: y + row };
}
export const LAYOUT = pack();
export const CELL_PAD = PAD;
export const count = (f: Family) => FAMILIES[f][2];
export const cell = (f: Family, i = 0): UV => { const l = LAYOUT.by[f], n = l.length; return l[((Math.floor(i) % n) + n) % n].uv; };
export const part = (u: UV, a: number, b: number, c: number, d: number): UV => {
  const w = u[2] - u[0], h = u[3] - u[1];
  return [u[0] + a * w, u[1] + b * h, u[0] + c * w, u[1] + d * h];
};
