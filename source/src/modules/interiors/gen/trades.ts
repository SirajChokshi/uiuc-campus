import type { XZ } from '../../../core/data.ts';
import { knownKind, vocab } from '../catalog.ts';
import { clamp } from '../geom.ts';
import { furnishDesk, deskSet } from './desks.ts';
import { stockLiquor } from './liquor.ts';
import { Floor, Group, trim, one, type Bit, type Dir, type Ground, type Host, type Put } from './trades-floor.ts';
import { GOODS, deskIn, openToTrades, tradeIn, type Goods, type Trade, type Ware } from './wares.ts';

const WOODS = [0x7a5236, 0xa87c50, 0x5a3c2a, 0xc8a074];
const BODY: Partial<Record<Trade, number>> = {
  bikes: 0x4a4e56, scooters: 0x5a5e66, music: 0x6a4a34, jewelry: 0x34363c, pawn: 0x3a3a3e, eyewear: 0xe4e0d8, smoke: 0x2a2830, locksmith: 0x6a6e74,
  tech: 0xdcc8a8, hardware: 0x70767e, paint: 0xd8d6d0, games: 0x8a6a4a, plants: 0xa88a60, skate: 0x34363c, health: 0xe6e8ea, beauty: 0xf0e6ea,
  appliances: 0x9a9ea4, print: 0x8a9098, flooring: 0x6a5a4a, drapes: 0x6a5040, lighting: 0x4a4640, gourmet: 0xb89a70, rugs: 0x5a3a26,
};
const COMMON = 'counter reception serving_counter wall_shelf gondola display_table display_case cooler shelf clothes_rack wall_tv tv plant rug lamp bike_rack mannequin '
  + 'treadmill exercise_bike squat_rack speaker sewing_machine tasting_counter ticket_window news_rack toy_shelf pendant_light chandelier column menu';

export function furnishTrade(a: Host, feature: () => void, ways: () => XZ[]): boolean {
  const r = a.room;
  if (r.kind !== 'shop' && r.kind !== 'counter') return false;
  const trade = tradeIn(r, a.o), desk = trade ? undefined : deskIn(a.plan, r, a.o);
  if ((!trade && !desk) || a.W * a.D < 5 || !openToTrades(a.plan, r, a.o)) return false;
  const ground = { ways: ways() };
  if (desk) furnishDesk(a, ground, desk, feature);
  else if (trade === 'liquor') stockLiquor(a, ground, /convenience|food|grocer/i.test(`${a.o.tenant?.(r.src.tenant ?? '')?.subcategory ?? ''} ${r.src.name ?? ''}`), feature);
  else stockShop(a, ground, trade!, feature);
  return true;
}

const cap = (area: number, each: number, lo: number, hi: number) => clamp(Math.round(area / each), lo, hi);
const cycle = <T>(l: T[], i: number) => l[((i % l.length) + l.length) % l.length];
const RIGHT = 1, LEFT = 3;

function tableSet(t: Bit, seat: Bit): Group {
  const g = one(t), n = Math.max(1, Math.round(t.w / 0.7));
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) g.add(seat, ((i + 0.5) / n - 0.5) * t.w, s * (t.d / 2 + 0.26), s > 0 ? 2 : 0);
  return g;
}
function abreast(bits: (Bit | null)[], gap = 0.1): Group {
  const l = bits.filter((b): b is Bit => !!b), g = new Group();
  let x = -(l.reduce((n, b) => n + b.w, 0) + gap * (l.length - 1)) / 2;
  l.forEach((b, i) => { g.add(b, x + b.w / 2, 0, 0, { t: i }); x += b.w + gap; });
  return g;
}
function lounge(F: Floor, v: number, small = false): Group {
  const c = F.id('coffee_table', v % 2 ? 'furn_home_coffee_table_glass' : 'furn_home_coffee_table', () => F.m('coffee_table'))!, arm = home(F, 'armchair', v), g = one(c, v);
  if (small) { const k = c.d / 2 + 0.3 + arm.d / 2; return g.add(arm, 0, -k, 0, { t: v }).add(arm, 0, k, 2, { t: v + 1 }); }
  const sofa = home(F, 'sofa', v), back = c.d / 2 + 0.32 + sofa.d / 2, out = c.w / 2 + 0.3 + arm.d / 2;
  g.add(sofa, 0, -back, 0, { t: v });
  if (v % 2) g.add(home(F, 'sofa', v + 1), 0, back, 2, { t: v + 1 });
  else g.add(arm, out, 0.15, LEFT, { t: v }).add(arm, -out, 0.15, RIGHT, { t: v });
  g.add(F.m('lamp'), sofa.w / 2 + 0.3, -back - 0.15, 0, { opt: true });
  return g.add(F.m('rug'), 0, -0.1, 0, { opt: true, t: v });
}
const HOMES: Record<string, string[]> = {
  sofa: ['furn_home_sofa', 'furn_home_sofa_leather', 'furn_home_loveseat'], armchair: ['furn_home_armchair', 'furn_hd_var_home_armchair_a', 'furn_home_armchair'],
  bed: ['furn_home_bed_queen', 'furn_home_bed_full'], table: ['furn_home_dining_table'], chair: ['furn_home_dining_chair'], dresser: ['furn_home_dresser'],
};
const home = (F: Floor, kind: string, v = 0) => F.id(kind, cycle(HOMES[kind], v), () => F.id(kind, HOMES[kind][0], () => F.m(kind))!)!;
function bedroom(F: Floor, v: number): Group {
  const b = home(F, 'bed', v), n = F.id('nightstand', 'furn_home_nightstand', () => F.m('nightstand'))!;
  return one(b, v).add(n, (b.w + n.w) / 2 + 0.08, -b.d / 2 + n.d / 2, 0, { opt: true }).add(n, -(b.w + n.w) / 2 - 0.08, -b.d / 2 + n.d / 2, 0, { opt: true });
}
const dining = (F: Floor) => tableSet(home(F, 'table'), home(F, 'chair'));

interface Lay {
  till?: 'till' | 'case' | 'desk';
  wings?: number;
  back?: Bit;
  walls: Bit[];
  floor: Group[][];
  front?: Group[][];
  rest?: Group[];
  aisle?: number;
  each?: number;
  most?: number;
  gap?: number;
}

type Shop = Exclude<Trade, 'liquor'>;

function plan(F: Floor, trade: Shop, text: string): Lay {
  const W = (k: Ware, g?: Goods, o: { c?: number; w?: number; d?: number } = {}) => F.w(k, { g, ...o }), G = (...b: (Bit | null)[]) => b.filter((q): q is Bit => !!q).map((q, i) => one(q, i));
  const shelf = (g?: Goods) => W('shelving', g), glass = (g?: Goods) => W('cabinet', g), show = (g?: Goods) => one(W('showcase', g, { d: 0.7 }), 1);
  const isle = (g?: Goods, i = 0) => one(W('island', g), i), small = one(W('island', undefined, { w: 1.1, d: 0.7 }));
  const aisleG = (g?: Goods, i = 0) => [one(W('aisle', g), i), one(W('aisle', g, { w: 1.6, d: 0.8 }), i + 1), isle(g)];
  const clothes = F.m('clothes_rack'), racks = F.asks('clothes_rack') ? [one(clothes)] : [];
  const seats = F.asks('sofa') ? lounge(F, 1) : F.asks('armchair', 'bench', 'chair') ? lounge(F, 0, true) : null;
  const rest = seats ? [seats, lounge(F, 0, true)] : undefined, sit = (v: number) => [lounge(F, v), lounge(F, v, true)];
  switch (trade) {
    case 'bikes': case 'scooters': {
      const ride = trade === 'bikes' ? W('bikes') : W('scooters', undefined, { d: 2.0 }), pair = W(trade === 'bikes' ? 'bikes' : 'scooters', undefined, { w: 1.3, d: ride.d });
      const rides = [one(ride, 0), one(pair, 1)], more = [one(ride, 2), one(pair, 3)], fit = /fitness/.test(text) || F.asks('treadmill');
      const tm = F.m('treadmill'), eb = F.m('exercise_bike'), lift = F.id('squat_rack', 'furn_hd_sport_chest_press', () => F.id('squat_rack', 'furn_com_weight_bench', () => F.m('weight_bench'))!, 'weight_machine')!;
      const toys = /toy|train/.test(text) ? [aisleG('games')] : [];
      const hints = [...racks.map((q) => [q]), ...(F.asks('display_case') ? [[show('gear')]] : []), ...toys];
      if (!fit) return { back: shelf(), walls: trade === 'bikes' ? [W('bikewall'), W('bikewall'), shelf()] : [shelf()], floor: [rides, more, ...hints, rides, [isle('gear')]] };
      return { back: shelf(), walls: [W('bikewall'), W('bikewall'), shelf(), F.m('weights')], aisle: 1.3,
        floor: [[abreast([tm, tm, tm], 0.5)], [abreast([eb, eb, eb, eb], 0.45)], [one(lift)], [abreast([tm, tm], 0.5)]],
        front: [rides, [one(ride, 3), one(pair)], more, rides, ...hints.slice(0, 1), more, rides, ...hints.slice(1), [one(ride, 1), one(pair, 2)]] };
    }
    case 'furniture': {
      const old = /vintage|antique|mid-century|salvage|decor/.test(text), dress = home(F, 'dresser'), book = F.m('bookshelf');
      const side = [abreast([dress, dress], 0.05), one(dress)], par = [abreast([home(F, 'armchair'), home(F, 'armchair')], 0.4)];
      const extra = [...racks.map((q) => [q]), ...(/salvage/.test(text) ? [[one(W('panes'))], aisleG('crafts')] : [])];
      const decor = [isle('crafts')], cases = F.asks('display_case') ? [[show('crafts')]] : [];
      return { till: 'desk', walls: [dress, book, shelf('crafts'), dress, F.m('tv')], gap: 1.4, aisle: 1.1, each: 22, most: 16,
        floor: old ? [[lounge(F, 0), lounge(F, 0, true)], decor, ...extra, [dining(F)], side, ...cases, decor, [lounge(F, 1), lounge(F, 1, true)], par]
          : [[lounge(F, 0), lounge(F, 0, true)], [bedroom(F, 0)], [dining(F)], ...extra, [lounge(F, 1), lounge(F, 1, true)], [bedroom(F, 1)], decor, ...cases] };
    }
    case 'rugs': return { back: W('rugrack'), walls: [W('rugrack')], floor: [[one(W('rugpile'))], [one(W('rugpile'), 1)]], rest: [lounge(F, 0, true)], aisle: 1.3 };
    case 'flooring': {
      const rug = [one(W('rugpile'), 2)];
      return { till: 'desk', walls: [W('boards')], floor: [[one(W('samples'))], [one(W('samples'), 1)], rug, [one(W('samples'), 2)]], rest: sit(1), aisle: 1.4 };
    }
    case 'drapes': return { till: 'desk', walls: [W('curtains'), W('curtains'), shelf('cloth')], floor: [[one(W('drapebay'))], [one(W('drapebay'), 1)], [isle('cloth')]], rest: sit(1), aisle: 1.4 };
    case 'lighting': return { back: shelf('cartons'), walls: [W('sconces'), W('sconces'), shelf('cartons')], floor: [G(W('lamps')), [one(W('lamps'), 1)], aisleG('cartons'), [one(W('lamps'), 2)]], rest: [dining(F)], aisle: 1.4 };
    case 'music': {
      const gtr = W('guitars'), amp = [one(W('amps'), 1)], keys = one(W('keys')), deck = F.asks('mixing_console') ? F.named('mixing_console') : null;
      const spk = F.asks('speaker') ? F.named('speaker') : null;
      if (!F.a.annex && !F.lean(F.m('piano'), [0, ...F.sides()], 0.7, { gap: 0.3 })) F.lean(F.m('piano'), [2], 0.2);
      return { back: shelf('gear'), walls: [gtr, gtr, ...(spk ? [spk] : []), gtr, W('amps')], gap: 0.3,
        floor: [[one(W('drums')), keys], [keys], amp, ...(deck ? [[one(deck)]] : []), ...(F.asks('display_case') ? [[show('gear')]] : []), [keys, ...amp]], aisle: 1.3 };
    }
    case 'records': {
      const spk = F.asks('speaker') ? F.named('speaker') : null;
      return { back: W('sleeves'), walls: [W('sleeves'), W('sleeves'), ...(spk ? [spk] : [])], rest, floor: [[one(W('crates')), one(W('crates', undefined, { w: 1.2 }))], [one(W('crates'), 1), one(W('crates', undefined, { w: 1.2 }), 1)], ...racks.map((q) => [q])], aisle: 1.2 };
    }
    case 'jewelry': {
      const g: Goods = /coin|bullion|stamp/.test(text) ? 'coins' : 'jewelry', c = W('showcase', g), double = new Group().add(c, 0, -0.31, 2).add(c, 0, 0.31, 0, { t: 1 }), chat = [show(g)];
      return { till: 'case', wings: cap(F.area, 30, 1, 4), back: glass(g), walls: [glass(g)], gap: 0.8, floor: [[double, ...chat], chat], aisle: 1.5, each: 20 };
    }
    case 'pawn': return { till: 'case', wings: 3, back: glass('devices'), walls: [glass('devices'), W('guitars', undefined, { c: 0x5a5048 }), W('screens'), W('amps')], floor: [[show('jewelry')], [one(W('amps'))], [show('devices')]], aisle: 1.4 };
    case 'eyewear': return { till: 'desk', back: W('framewall'), walls: [W('framewall'), glass('frames')], gap: 0.6, floor: [[show('frames')], [deskSet(F, 'chair')], [show('frames')]], aisle: 1.6, each: 14 };
    case 'smoke': {
      const cigar = /cigar|tobacconist/.test(text), g: Goods = cigar ? 'tobacco' : 'pipes', seated = /lounge|seating/.test(text) || F.asks('bench', 'cafe_table');
      const wall = cigar ? [shelf('tobacco'), glass('tobacco')] : [glass('pipes'), glass('pipes'), shelf('pipes')];
      const mart = /convenience/.test(text), two = W('showcase', g, { d: 0.7 });
      const fl = mart ? [[show(g)], aisleG('tobacco'), [isle(g)]] : [[abreast([two, two], 0.02), show(g)], [isle(g)], [show(g)], ...(cigar ? [] : [aisleG(g)])];
      return { till: 'case', wings: cap(F.area, 40, 1, 3), back: wall[0], walls: mart ? [...wall, F.m('cooler')] : wall, floor: fl, rest: seated ? sit(0) : undefined, aisle: 1.4, each: 18 };
    }
    case 'locksmith': return { back: W('keywall'), walls: [W('keywall'), W('keywall'), shelf('cartons')], floor: [[show('cartons')], aisleG('cartons')], aisle: 1.4, each: 16 };
    case 'hats': return { back: shelf('hats'), walls: [shelf('hats'), shelf('hats'), shelf('cloth')], rest, floor: [[isle('hats'), one(W('island', 'hats', { w: 1.1, d: 0.7 }))], [one(clothes)], [isle('hats', 1), small]], aisle: 1.3 };
    case 'plants': {
      const florist = /florist|flower/.test(text) && !/houseplant/.test(text), main: Goods = florist ? 'flowers' : 'plants', store = W('flora', 'flowers', { c: 0x3a403c });
      const recs = /\brecords?\b|vinyl/.test(text) ? [[one(W('crates'))]] : [], big = F.m('plant');
      const bed = [new Group().add(W('island', main), 0, 0).add(big, 1.25, 0, 0, { opt: true }), isle(main)];
      return { back: florist ? store : shelf('plants'), walls: florist ? [store, store, shelf('plants')] : [shelf('plants'), shelf('plants'), shelf('crafts')], gap: 0.4,
        floor: [bed, [isle('plants', 1), small], ...recs, ...racks.map((q) => [q]), [abreast([big, big, big], 0.15), one(big)], [isle(/gift/.test(text) ? 'crafts' : main, 2)]], aisle: 1.3, each: 9 };
    }
    case 'games': {
      const play: Goods = /comics?\b/.test(text) ? 'media' : 'games', table = F.id('table', 'furn_com_table_four_top', () => F.m('table'))!;
      const seated = /hobby|tabletop|card/.test(text) || F.asks('chair');
      return { back: play === 'media' ? W('sleeves') : shelf(), walls: [play === 'media' ? W('sleeves') : shelf(), glass('games'), shelf('games')],
        floor: [aisleG(play), [show('cards')], ...(seated ? [[tableSet(table, F.m('chair')), show('cards')]] : [[isle(play)]]), [isle(play, 1), small]], aisle: 1.2 };
    }
    case 'tech': return { back: glass('devices'), walls: [W('screens', undefined, { c: 0x3a3e46 }), shelf('devices'), glass('devices')], floor: [[isle('devices'), small], [show('devices')], [isle('devices', 1)]], aisle: 1.5, each: 12 };
    case 'hardware': return { till: 'till', wings: F.area > 80 ? 1 : 0, back: W('bins'), walls: [shelf('cartons'), W('bins')], floor: [aisleG(), [one(F.m('crates')), isle('gear')], aisleG('machines', 1)], each: 12 };
    case 'paint': return { wings: 1, back: W('chips'), walls: [W('chips'), shelf(), shelf()], floor: [aisleG(), aisleG('paint', 1), [isle('paint')]] };
    case 'clothing': return { back: shelf(), walls: [shelf(), clothes], rest, floor: [[one(clothes)], [one(clothes, 1)], [isle('cloth')]], aisle: 1.2, each: 8, most: 24 };
    case 'thrift': return { back: shelf(), walls: [shelf(), F.m('bookshelf'), clothes, home(F, 'dresser')], floor: [[one(clothes), small], aisleG(), [isle('crafts')], [one(clothes, 1), small], [isle('cloth')]], rest: [lounge(F, 1, true)], each: 8 };
    case 'yarn': {
      const long = F.id('table', 'furn_com_table_communal', () => F.m('table'))!;
      return { back: shelf(), walls: [shelf()], floor: [[isle('yarn'), small], aisleG('yarn'), [isle('yarn', 2)]], rest: [...(F.area > 150 ? [tableSet(long, F.m('chair'))] : []), ...sit(0)], aisle: 1.3 };
    }
    case 'skate': return { back: W('decks'), walls: [W('decks'), W('decks'), shelf('cloth')], floor: [[one(clothes)], [isle('cloth'), small], [show('devices')]], aisle: 1.4 };
    case 'appliances': return { back: shelf('cartons'), walls: [W('vacuums'), shelf('machines')], floor: [[one(W('vacuums'))], [isle('machines')], [one(W('vacuums'), 1)], aisleG('cartons')], aisle: 1.3 };
    case 'print': return { wings: 1, back: W('bins'), walls: [W('plotter'), W('bins'), shelf('cloth')], floor: [[isle('cartons')], [one(W('plotter'), 1)], aisleG('cartons')], aisle: 1.6, each: 16 };
    case 'glazing': {
      const pane = /glass|glaz/.test(text) ? W('panes') : W('samples');
      return { till: 'desk', walls: [W('boards'), pane], gap: 0.8, floor: [[one(pane)], [one(pane, 1)], [one(W('samples'), 2)]], rest: [deskSet(F, 'chair')], aisle: 1.5, each: 14 };
    }
    case 'health': return { back: shelf(), walls: [shelf()], floor: [aisleG(), aisleG('remedies', 1)] };
    case 'beauty': return { back: glass(), walls: [shelf(), shelf(), glass()], floor: [aisleG(), [show('beauty')], aisleG('beauty', 1)], aisle: 1.2, each: 8 };
    case 'gourmet': return { wings: F.asks('tasting_counter') ? 1 : 0, back: shelf(), walls: [shelf()], floor: [[isle('bottles'), small], [isle('bottles', 1), small]], aisle: 1.3 };
    case 'gifts': {
      const g: Goods = /candle|crystal|tarot/.test(text) ? 'candles' : 'crafts', flowers = /flower/.test(text) ? [[isle('flowers')]] : [];
      const adult = /novelty/.test(text), cases = F.asks('display_case') || /glass/.test(text) ? [[show(g)]] : [];
      if (adult) return { back: shelf('beauty'), walls: [shelf('beauty'), glass('beauty')], floor: [aisleG('beauty'), ...racks.map((q) => [q]), ...cases, aisleG('cloth', 1)] };
      return { back: shelf(g), walls: [shelf(g), shelf('crafts'), ...(cases.length ? [glass(g)] : [])], aisle: 1.2, each: 8,
        rest, floor: [[isle(g), small], ...cases, ...flowers, ...racks.map((q) => [q]), aisleG(g, 1), [isle('crafts', 2), small]] };
    }
    default: { const never: never = trade; return never; }
  }
}

function stockShop(a: Host, ground: Ground, trade: Shop, feature: () => void) {
  const r = a.room, t = r.src.tenant ? a.o.tenant?.(r.src.tenant) : undefined;
  const text = `${t?.subcategory ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''} ${t?.name ?? r.src.tenant ?? ''}`.toLowerCase();
  const goods: Goods = trade === 'jewelry' && /coin|bullion|stamp/.test(text) ? 'coins' : trade === 'smoke' && /cigar|tobacconist/.test(text) ? 'tobacco' : GOODS[trade];
  const F = new Floor(a, ground, BODY[trade] ?? cycle(WOODS, a.tint), goods), L = plan(F, trade, text), { W, D, area } = F;
  const [far, close] = F.sides(), deep = D >= W * 0.8, narrow = Math.min(W, D) < 6.5;
  F.owns(COMMON, 'sofa armchair coffee_table chair stool bench bed dresser table cafe_table desk mirror');

  let c: Put | null = null;
  if (!a.annex) {
    const service = /counter/.test(text) || trade === 'locksmith', side = (deep || narrow) && !service;
    const own = F.own('counter') ?? F.own('reception'), cased = L.till === 'case';
    const make = (w: number): Bit => own ?? F.w(L.till === 'desk' ? 'desk' : cased ? 'casetill' : 'till', { w });
    const wing = F.w(cased ? 'showcase' : 'till', { w: 1.6 });
    c = F.counter(make, { sides: side ? [far, close, 0, 2] : [0, far, close, 2], at: side ? (area > 150 && !narrow ? 0.75 : 0.3) : 0.5,
      w: cased ? 1.8 : area > 150 ? 2.6 : 2, gap: L.back && area > 25 && !narrow ? 1.5 : 1.0, wings: own ? 0 : L.wings ?? 0, wing });
    if (c && L.back) F.behind(c, L.back, 1 + (L.wings ?? 0));
    feature();

    if (trade === 'bikes') {
      const stand = F.w('repair');
      if (!F.lean(stand, [0, close, far], 0.25, { gap: 0.2 })) F.anywhere(one(stand), 0, [W * 0.2, 1.5], 0.8);
      F.lean(F.m('workbench'), [0, close, far], 0.55);
    }
    else if (trade === 'locksmith' || F.asks('workbench')) F.lean(F.m('workbench'), [0, close, far], 0.3);
    if (trade === 'hats' || trade === 'clothing' || F.asks('mirror')) F.hang('mirror', 1, [close, far, 0]);
  }
  F.owns('workbench printer cabinet bookshelf');

  if (!a.annex) for (const k of ['printer', 'cabinet', 'bookshelf']) {
    if (!F.asks(k) || trade === 'drapes' || (k === 'bookshelf' && /thrift|furniture/.test(trade))) continue;
    const src = F.list.find((w) => knownKind(w) === k)!;
    for (let i = 0; i < clamp(F.count(k), 1, 4); i++) if (!F.lean(F.named(src) ?? F.m(k), [0, close, far], 0.2 + i * 0.25)) break;
  }

  const pitch = L.walls.reduce((n, b) => n + b.w, 0) / L.walls.length + (L.gap ?? 0.15), run = (W + 2 * D) * 0.8, most = Math.min(36, Math.ceil(run / pitch));
  const lined = F.ring((i) => cycle(L.walls, i), most, L.gap ?? 0.15);
  const want = cap(area, 25, 2, 8), short = L.walls.filter((b) => b.built && b.w > 1.2).map((b) => trim(b));
  const filled = lined + (lined < want && area < 120 && short.length ? F.ring((i) => cycle(short, i), want - lined, 0.2) : 0);
  if (filled < Math.max(want, most * 0.35) && trade !== 'furniture') {
    F.blinds = 'side';
    F.ring((i) => cycle(L.walls, i + filled), Math.max(want - filled, cap(area, 40, 2, 8)), area < 60 ? 0.4 : 1.2);
    F.blinds = '';
  }

  if (L.rest && !a.annex && area > 40) for (let i = 0; i < (area > 250 ? 2 : 1); i++) {
    const [u, v] = i ? [W * 0.3, D * 0.75] : [W * 0.6, D * 0.4];
    L.rest.slice(i ? -2 : 0).some((g) => F.near(g, u, v, 1, 3.2, 1, 1) || F.near(g, u, v, 0, 2.4, 1, 1));
  }
  const zones = (i: number, k: number) => cycle(L.front && k > 0.35 ? L.front : L.floor, i);
  const n = F.rows(zones, { aisle: L.aisle ?? 1.2, max: cap(area, L.each ?? 9, 1, L.most ?? 40), front: a.annex ? 1 : clamp(D * 0.12, 1, 1.8) });
  if (!n && area > 12) L.floor.some((l) => F.anywhere(l[l.length - 1], 1, [W / 2, D / 2], 0.75));

  if (!a.annex) {
    const form = (trade === 'clothing' || trade === 'hats' || F.asks('mannequin')) ? F.named('mannequin') : null;
    if (form) for (const u of [0.9, W - 0.9]) F.put({ b: form, u, v: D - 0.6, f: 0 });
    if (trade !== 'plants' && !/smoke|hardware|locksmith/.test(trade)) F.lean(F.m('plant'), [2, close], 0.05, { use: 0.4 });
    if (F.asks('art')) F.hang('art', 2, [0, close, far]);
    F.guests(cap(area, 80, 1, 4));
  }
  F.done();
}
