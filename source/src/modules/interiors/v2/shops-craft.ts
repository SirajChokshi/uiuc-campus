import { rCenter } from '../geom.ts';
import type { Fitted } from './shops-draw.ts';
import { ahead, bit, facing, HALF_TURN, neg, pos, side, type Bit, type Shop } from './shops-floor.ts';

export type Craft = 'sewing' | 'tech' | 'jewel' | 'shoes' | 'locks' | 'bikes' | 'engines' | 'print' | 'apparel' | 'floral' | 'craft' | 'repair' | 'reading';

const CRAFTS: [Craft, RegExp][] = [
  ['reading', /psychic|tarot|palm read/],
  ['apparel', /screen.?print|apparel print|custom apparel|embroidery(?! and tailor)|promotional/],
  ['sewing', /alteration|tailor|sewing(?! machine)|seamstress|dressmak|upholster/],
  ['jewel', /jewel|watch|clock repair/],
  ['shoes', /shoe|cobbler|luggage|leather/],
  ['locks', /locksmith|key cutting|lock repair/],
  ['bikes', /\bbike|bicycle|cycle/],
  ['engines', /small engine|mower|lawn/],
  ['tech', /\btv\b|television|electronic|computer|phone|mobile|appliance|vacuum|sewing machine/],
  ['print', /print|press room|bindery|copy|sign (shop|fabric)/],
  ['floral', /floral|florist|flower/],
  ['craft', /candle|pottery|ceramic|art glass|glass workshop|stained glass|framing|craft/],
  ['repair', /repair|service shop|woodwork/],
];
export const craftOf = (text: string): Craft | undefined => (/contractor|foundation|roofing|auto|car\b|truck|vehicle/.test(text.toLowerCase()) ? undefined : CRAFTS.find(([, re]) => re.test(text.toLowerCase()))?.[0]);

export function furnishCraft(S: Shop, craft: Craft, serves: boolean): number {
  const A = S.r.area, c = rCenter(S.r.inner), back = S.at(0, S.D);
  const stool = S.kit('stool'), chair = S.model('chair', 'furn_home_dining_chair');
  const f = S.D > S.W ? side(S.inward) : S.inward, turned = f !== S.inward;
  let desk: Fitted | null = null;
  S.limit(220);
  [S.c, S.c2] = craft === 'sewing' || craft === 'apparel' ? [0xa88a68, 0x6a7a9a] : craft === 'jewel' || craft === 'reading' ? [0x6a4a34, 0x7a3a44] : craft === 'floral' || craft === 'craft' ? [0x7a8a70, 0xc8a070] : [0x5a6470, 0xb04a3a];

  if (serves) {
    const w = A < 40 ? 1.5 : 2.2, goal = ahead(S.entry, S.inward, 3.2);
    desk = S.counter(craft === 'jewel' || craft === 'tech' ? S.ware('casetill', craft === 'jewel' ? 'jewelry' : 'devices', [w, 1.0, 0.6]) : S.ware('till', craft === 'sewing' ? 'cloth' : 'cartons', [w, 1.0, 0.7]), goal);
    if (craft === 'jewel' || craft === 'tech') S.near([bit(S.ware('showcase', craft === 'jewel' ? 'jewelry' : 'devices'))], desk ? pos(desk) : S.entry, { off: 1.0, glass: true, reach: 5 });
    if (A > 50) S.near([bit(S.model('bench', 'furn_com_waiting_chairs'))], S.entry, { glass: true, front: 0.7, reach: 6 });
  }

  let k = 0;
  const worker = (g: Fitted[]) => { if (k++ % 4 === 0 && k < 9) { const s = g.find((i) => i.seat); if (s) S.sit(s); else S.person(ahead(pos(g[0]), facing(g[0]), g[0].d / 2 + 0.4), neg(facing(g[0]))); } };
  const seated = (it: Fitted, seat: Fitted = stool): Bit[] => [bit(it), bit(seat, 0, it.d / 2 + 0.35, HALF_TURN)];
  const wall = (make: (i: number) => Bit[], pitch: number, most: number, rear = false) => {
    const each = rear ? undefined : worker;
    const walls = rear ? S.rears() : S.flanks(), ok = (p: [number, number]) => S.works(p);
    const n = S.along(make, pitch, most, walls, { ok, front: 0.7, each });
    return n >= Math.ceil(most / 2) ? n : n + S.along((i) => make(n + i), pitch, most - n, walls, { ok, front: 0.7, glass: true, each });
  };
  const floor = (make: (i: number) => Bit[], du: number, dv: number, most: number) => {
    const n = S.grid(make, turned ? dv : du, turned ? du : dv, most, { f, gap: 0.9, work: true, each: worker });
    return n || !most ? n : +(!!S.open(make(0), c, [f, side(f)], 0.5));
  };
  const one = (it: Fitted) => () => [bit(it)];
  const pair = (it: Fitted): Bit[] => [bit(it, 0, it.d / 2), bit(it, 0, -it.d / 2, HALF_TURN), bit(stool, 0, it.d + 0.35, HALF_TURN), bit(stool, 0, -it.d - 0.35)];
  const bins = S.ware('bins', 'cartons', [1.8, 2.0, 0.5], 0x6a7078), tools = S.model('cabinet', 'furn_util_tool_cabinet');
  const rack = S.ware('garments', 'cloth', [1.8, 1.8, 0.65]);
  const many = (per: number, lo = 1, hi = 6) => S.count(A / per, lo, hi);

  switch (craft) {
    case 'sewing': {
      const sew = S.kit('sewing');
      wall(one(S.kit('bolts')), 1.9, many(50, 1, 3), true);
      wall(one(S.kit('threads')), 1.5, 1);
      const n = wall(() => seated(sew, chair), 2.0, many(16, 2, 6));
      wall(one(S.kit('ironing')), 2, 1);
      wall(one(rack), 2.2, many(40, 1, 3));
      S.open([bit(S.kit('form'))], desk ? ahead(pos(desk), facing(desk), 0.5, desk.w / 2 + 1.2) : c, [S.inward], 0.5, 4);
      return n + floor((i) => (i % 2 ? pair(sew) : [bit(S.kit('cutting'))]), 3.8, 4.0, many(50, 1, 3));
    }
    case 'apparel': {
      wall(one(S.kit('threads')), 1.5, many(60, 1, 2), true);
      wall(one(S.ware('shelving', 'cloth')), 1.9, many(50, 1, 4), true);
      const n = wall(() => seated(S.kit('sewing'), chair), 2.0, many(30, 2, 5));
      wall(one(rack), 2.2, many(50, 1, 3));
      return n + floor((i) => [bit(S.kit(i % 2 ? 'cutting' : 'carousel'))], 4.2, 4.2, many(45, 1, 5));
    }
    case 'jewel': {
      const n = wall(() => seated(S.kit('jewel')), 2.1, many(16, 2, 4));
      wall(one(S.model('cabinet', 'furn_util_storage_cabinet')), 1.0, many(30, 1, 2), true);
      wall(one(S.ware('cabinet', 'jewelry', [1.4, 2.0, 0.45])), 1.5, 1);
      return n + (A > 50 ? floor(() => pair(S.kit('jewel')), 3, 4, many(50, 1, 2)) : 0);
    }
    case 'shoes': {
      wall(one(S.kit('shoes', undefined, 0x7a5a40)), 1.9, many(20, 2, 5), true);
      const n = wall(() => seated(S.kit('bench')), 2.6, many(30, 1, 3));
      return n + wall(one(S.kit('finisher', undefined, 0x4a6a5a)), 2, 1) + (A > 60 ? floor(one(S.kit('cutting')), 4, 3.5, 1) : 0);
    }
    case 'tech': {
      const b = S.kit('techbench');
      wall(one(S.kit('sets')), 2.1, many(35, 1, 4), true);
      const n = wall(() => seated(b), 2.6, many(24, 2, 6));
      wall(one(S.ware('shelving', 'devices', undefined, 0x6a7078)), 1.9, many(60, 1, 2));
      return n + (Math.min(S.W, S.D) > 6 ? floor(() => pair(b), 3.8, 4.6, many(60, 1, 3)) : 0);
    }
    case 'bikes': {
      wall(one(S.ware('bikewall', 'gear', undefined, 0x6a7078)), 2.3, many(35, 1, 4), true);
      const n = wall(one(S.kit('bench')), 2.6, many(35, 1, 4));
      wall(one(tools), 1.2, many(50, 1, 2));
      return n + floor((i) => [bit({ ...S.ware('repair', 'gear'), tint: i })], 3.4, 3.2, many(25, 1, 6));
    }
    case 'print': {
      wall(one(bins), 1.9, many(40, 1, 5), true);
      const n = wall(one(S.model('printer', 'furn_acad_printer_mfp')), 1.6, many(50, 1, 3)) + wall(one(S.ware('plotter', 'cartons')), 2.4, many(80, 1, 2));
      return n + floor((i) => [bit(i % 2 ? S.kit('paper') : S.kit('press'))], 3.8, 3.6, many(35, 1, 6));
    }
    case 'floral': {
      wall(one(S.kit('bloomwall', undefined, 0x3a403c)), 2.1, many(30, 1, 3), true);
      wall(one(S.ware('shelving', 'plants', undefined, 0xd8d0c0)), 1.9, many(30, 1, 3));
      S.near([bit(S.model('sink', 'furn_acad_sink_cabinet'))], back, { front: 0.6, glass: true });
      return floor(one(S.kit('floral')), 3.6, 3.2, many(20, 1, 5)) || wall(one(S.kit('floral')), 2.6, 2);
    }
    case 'craft': {
      wall(one(S.ware('shelving', 'crafts')), 1.9, many(25, 1, 4), true);
      return wall(() => seated(S.kit('craft')), 2.8, many(40, 1, 3)) + floor(() => [bit(S.kit('craft')), bit(stool, -0.4, 0.8, HALF_TURN), bit(stool, 0.4, -0.8)], 3.6, 3.8, many(30, 1, 5));
    }
    case 'reading': {
      const t = S.model('cafe_table', 'furn_com_table_bistro_round'), arm = S.model('armchair', 'furn_home_armchair');
      const g = S.open([bit(S.model('rug', 'furn_home_rug')), bit(t), bit(arm, 0, 1.0, HALF_TURN), bit(arm, 0, -1.0)], c, [S.inward, side(S.inward)], 0.2)
        ?? S.open([bit(t), bit(chair, 0, 0.7, HALF_TURN), bit(chair, 0, -0.7)], c, [S.inward, side(S.inward)], 0);
      S.near([bit(S.ware('shelving', 'candles', [1.4, 1.9, 0.4]))], back, { front: 0.6 });
      S.near([bit(S.model('lamp', 'furn_home_floor_lamp'))], c, { glass: true });
      return g ? 1 : 0;
    }
    case 'locks': case 'engines': case 'repair': {
      const b = S.kit('bench');
      wall(one(craft === 'locks' ? S.ware('keywall', 'cartons', undefined, 0x6a5a48) : bins), 1.9, many(30, 1, 5), true);
      const n = wall(() => seated(b), 2.6, many(25, 2, 6));
      wall(one(tools), 1.2, many(40, 1, 3));
      if (craft === 'locks') wall(one(bins), 1.9, 1);
      if (craft === 'engines') return n + floor((i) => [bit(S.kit('mower', undefined, S.c, i % 2 ? 0x3a7a3a : 0xb03a2a), -0.6), bit(S.kit('mower', undefined, S.c, 0xd87a2a), 0.6)], 3.4, 3.4, many(25, 1, 4));
      return n + (Math.min(S.W, S.D) > 6.5 ? floor(() => pair(b), 4, 4.6, many(70, 1, 2)) : 0);
    }
    default: { const never: never = craft; return never; }
  }
}
