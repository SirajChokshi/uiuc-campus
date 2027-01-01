import { makeRng } from '../../../core/load.ts';
import type { Mat, UV } from '../mesher.ts';

export const RETAIL_MAT: Mat = 'weave:goodsretail';
export const RETAIL_W = 2048, RETAIL_H = 2560;

export type Form = 'box' | 'bottle' | 'pill' | 'tube' | 'pump' | 'spray' | 'jug' | 'bag' | 'card' | 'can' | 'jar' | 'rolls' | 'aerosol' | 'tray' | 'battery' | 'filter' | 'carton' | 'bin' | 'blanket' | 'toolcase';
type Spec = [Form, number, number];
type Shelf = [number, number, Spec[]];

const CATS = {
  pain: [14, 2, [['box', 11, 6], ['box', 7, 12], ['pill', 5.5, 10], ['box', 9, 6.5], ['pill', 6.5, 12], ['box', 6, 11]]],
  cold: [18, 2, [['box', 7, 15], ['box', 11, 14], ['bottle', 6.5, 16], ['box', 5, 12], ['box', 12, 8], ['box', 8, 16]]],
  vitamins: [15, 2, [['pill', 6.5, 12], ['pill', 7, 13.5], ['jar', 8, 12], ['box', 8, 13], ['pill', 5.5, 10.5]]],
  aid: [17, 2, [['box', 13, 7.5], ['box', 10, 15], ['bottle', 7, 16], ['box', 15, 5], ['card', 11, 16], ['box', 8, 14]]],
  stomach: [17, 2, [['box', 12, 7.5], ['bottle', 7.5, 16], ['pill', 6, 12], ['box', 9, 15], ['can', 8, 14]]],
  rx: [16, 2, [['box', 10, 7], ['box', 7, 13], ['pill', 6, 11], ['pill', 8, 14], ['box', 13, 5], ['box', 9, 14], ['bin', 16, 12], ['bottle', 6.5, 15]]],
  hair: [24, 2, [['bottle', 7, 22], ['pump', 7.5, 23], ['tube', 6.5, 19], ['aerosol', 5.5, 22], ['bottle', 8, 20]]],
  oral: [19, 1, [['box', 18, 4.5], ['card', 5.5, 18], ['box', 9, 16], ['box', 16, 5.5]]],
  rinse: [26, 1, [['bottle', 9, 24], ['bottle', 7.5, 21], ['jug', 12, 24]]],
  body: [22, 2, [['pump', 8, 21], ['bottle', 7, 20], ['tube', 6.5, 18], ['box', 10, 6.5], ['jar', 9, 9]]],
  deo: [18, 1, [['can', 6, 14], ['aerosol', 5, 17], ['card', 10, 17], ['can', 6.5, 15]]],
  skin: [18, 2, [['tube', 5.5, 16], ['pump', 5.5, 16], ['box', 6, 15], ['jar', 7, 7.5], ['bag', 12, 17], ['box', 9, 8]]],
  makeup: [17, 2, [['card', 6, 16], ['card', 10, 15], ['box', 4.5, 14], ['bottle', 4.5, 12], ['box', 10, 7.5]]],
  tissue: [26, 2, [['rolls', 32, 22], ['box', 23, 11], ['box', 12, 13], ['rolls', 24, 25], ['box', 22, 12]]],
  clean: [29, 2, [['spray', 10, 27], ['jug', 17, 27], ['bottle', 8, 25], ['aerosol', 6.5, 24], ['bag', 18, 24]]],
  kitchen: [20, 1, [['box', 30, 6], ['box', 22, 17], ['card', 12, 19], ['can', 10, 18], ['box', 20, 9]]],
  cards: [20, 1, [['box', 13, 18], ['box', 12, 16], ['box', 15, 18]]],
  school: [29, 1, [['box', 21, 28], ['card', 12, 22], ['box', 20, 27]]],
  office: [19, 1, [['box', 14, 5.5], ['card', 9, 18], ['box', 12, 17], ['box', 28, 5.5]]],
  chips: [28, 2, [['bag', 18, 26], ['can', 7.5, 24], ['bag', 15, 22], ['bag', 20, 27]]],
  candy: [19, 2, [['bag', 13, 17], ['tray', 18, 8.5], ['box', 20, 8.5], ['bag', 11, 15], ['box', 14, 16]]],
  sweets: [16, 1, [['box', 22, 7], ['box', 15, 14], ['bag', 11, 15], ['box', 18, 5]]],
  parts: [22, 2, [['box', 13, 19], ['box', 26, 10], ['filter', 9, 11], ['card', 10, 20], ['box', 18, 18], ['filter', 8, 13]]],
  heavy: [27, 1, [['battery', 28, 22], ['battery', 24, 21], ['jug', 18, 26], ['battery', 30, 23], ['box', 30, 24]]],
  fluids: [29, 2, [['jug', 18, 27], ['bottle', 10, 24], ['aerosol', 6.5, 22], ['spray', 10, 27], ['bottle', 9, 23]]],
  tools: [26, 2, [['toolcase', 34, 24], ['box', 20, 12], ['box', 16, 24], ['box', 28, 22], ['toolcase', 30, 12]]],
  fixings: [23, 1, [['card', 10, 20], ['card', 14, 22], ['can', 9, 18], ['tube', 5, 22], ['box', 12, 10]]],
  bulbs: [20, 1, [['box', 12, 17], ['box', 22, 18], ['card', 10, 19], ['box', 7, 16]]],
  garden: [34, 1, [['bag', 26, 32], ['jug', 16, 28], ['spray', 10, 28], ['box', 18, 28], ['bag', 22, 28]]],
  tech: [21, 1, [['box', 11, 19], ['card', 10, 19], ['box', 9, 9.5], ['box', 14, 18]]],
  techbig: [30, 1, [['box', 20, 26], ['box', 28, 14], ['box', 17, 22], ['box', 24, 27]]],
  herb: [15, 1, [['bag', 9, 13.5], ['jar', 6, 7], ['box', 4.5, 13], ['box', 10, 6.5], ['pill', 5, 10]]],
  moving: [34, 2, [['carton', 38, 32], ['carton', 30, 16], ['blanket', 32, 16], ['rolls', 26, 32], ['carton', 32, 30], ['card', 14, 24]]],
  holiday: [24, 2, [['box', 16, 22], ['box', 20, 11], ['bag', 13, 20], ['box', 24, 22], ['jar', 9, 11], ['box', 12, 11]]],
  smokes: [12, 1, [['box', 5.6, 9], ['box', 5.6, 9.5], ['box', 11, 10], ['box', 6, 10]]],
  pantry: [24, 2, [['box', 16, 22], ['can', 7.5, 11], ['jar', 8, 14], ['box', 14, 11], ['bag', 14, 20]]],
  drinks: [26, 1, [['box', 27, 12], ['box', 20, 24], ['box', 32, 13], ['box', 26, 22]]],
  lube: [30, 1, [['box', 26, 26], ['box', 30, 14], ['jug', 18, 28], ['box', 24, 24]]],
} satisfies Record<string, Shelf>;
export type Cat = keyof typeof CATS;
export const CATS_ALL = Object.keys(CATS) as Cat[];
export const heightOf = (c: Cat) => CATS[c][0] / 100;

export interface Group { form: Form; x: number; w: number; h: number; n: number; up: number; i: number; solid: boolean; uv: UV }
export interface Run { cat: Cat; w: number; h: number; px: number; x: number; y: number; groups: Group[] }

const SOLID = new Set<Form>(['box', 'rolls', 'card', 'tray', 'battery', 'carton', 'bin', 'blanket', 'toolcase']);
const STACKS = new Set<Form>(['box', 'jar', 'tray', 'filter', 'carton', 'blanket', 'toolcase']);
const PAD = 3;
const density = (h: number) => Math.min(400, Math.max(250, 70 / h));

export const runUV = (r: Run, x0: number, x1: number, h: number): UV => [(r.x + x0 * r.px + 0.5) / RETAIL_W, 1 - (r.y + r.h * r.px - 0.5) / RETAIL_H, (r.x + x1 * r.px - 0.5) / RETAIL_W, 1 - (r.y + (r.h - h) * r.px + 0.5) / RETAIL_H];

export const WEAR_N = 32, WEAR_ROW = 16, WEAR_CELL = 128;
export const COLOURWAYS: [number, number][] = [[0xe2601c, 0x16294e], [0x1c2f58, 0xf07a28], [0xeceae4, 0x1c2f58], [0x9a9ca0, 0x1c2f58], [0x2a2a2e, 0xf07a28], [0xe2601c, 0xf6f2ea], [0x1c2f58, 0xf6f2ea], [0xe8dcc4, 0xd85a1c]];

function lay() {
  const runs: Run[] = [], by = {} as Record<Cat, Run[]>;
  for (const cat of CATS_ALL) {
    const [H, pieces, specs] = CATS[cat] as Shelf, h = H / 100, px = density(h), R = makeRng(7, cat), most = (RETAIL_W / 2 - PAD * 2 - 1) / px;
    let i = 0, last = -1;
    by[cat] = [];
    for (let q = 0; q < pieces; q++) {
      const run: Run = { cat, w: 0, h, px, x: 0, y: 0, groups: [] };
      while (run.w < most) {
        let s = Math.floor(R() * specs.length);
        if (s === last && R() < 0.6) s = (s + 1) % specs.length;
        last = s;
        const [form, cw, ch] = specs[s], k = 0.94 + R() * 0.1, w = (cw * k) / 100, ph = Math.min(h, (ch * k) / 100);
        const up = STACKS.has(form) ? Math.max(1, Math.min(4, Math.floor((h + 0.002) / ph))) : 1;
        const n = Math.min(Math.floor((most - run.w) / w), Math.max(1, Math.min(4, Math.round((0.12 + R() * 0.12 + (w > 0.15 ? 0.06 : 0)) / w))));
        if (n < 1) break;
        run.groups.push({ form, x: run.w, w, h: ph, n, up, i: i++, solid: SOLID.has(form), uv: [0, 0, 1, 1] });
        run.w += w * n;
      }
      runs.push(run); by[cat].push(run);
    }
  }
  const rows: { y: number; h: number; x: number }[] = [];
  let used = 0;
  for (const r of runs.slice().sort((a, b) => b.h * b.px - a.h * a.px)) {
    const W = RETAIL_W / 2, H = Math.ceil(r.h * r.px) + PAD * 2;
    let row = rows.find((o) => o.x + W <= RETAIL_W);
    if (!row) { row = { y: used, h: H, x: 0 }; rows.push(row); used += H; }
    r.x = row.x + PAD; r.y = row.y + PAD; row.x += W;
    for (const g of r.groups) g.uv = runUV(r, g.x, g.x + g.w * g.n, g.h * g.up);
  }
  const tags: UV[] = [0, 1].map((k) => { const x = k * 1024 + PAD, y = used + PAD; return [x / RETAIL_W, 1 - (y + 32) / RETAIL_H, (x + 1000) / RETAIL_W, 1 - y / RETAIL_H]; });
  const wearY = used + 32 + PAD * 2 + PAD, wear: UV[] = Array.from({ length: WEAR_N }, (_, i) => {
    const x = (i % WEAR_ROW) * WEAR_CELL + 4, y = wearY + Math.floor(i / WEAR_ROW) * WEAR_CELL + 4, s = WEAR_CELL - 8;
    return [x / RETAIL_W, 1 - (y + s) / RETAIL_H, (x + s) / RETAIL_W, 1 - y / RETAIL_H];
  });
  return { runs, by, tags, tagY: used + PAD, wear, wearY, used: wearY + Math.ceil(WEAR_N / WEAR_ROW) * WEAR_CELL };
}
export const RETAIL = lay();
export const wearCell = (i: number): UV => RETAIL.wear[i];
