import type { Item } from '../furnish.ts';
import { rCenter } from '../geom.ts';
import type { RoomPurpose, Trade } from './sense-purpose.ts';
import { foodOf } from './sense-trades.ts';
import type { Food } from './tpl-e-food.ts';
import { GEAR, type Gear } from './tpl-e-gear.ts';
import { bit, dist, mv, type At, type Bit, type Dir, type Edge, type Room } from './tpl-e-room.ts';

const RANGE = 'com_range_commercial', SINK = 'com_kitchen_sink';
const g = (k: Gear) => `gear_${k}`;
const COLD = g('reachin'), FRY = g('fryer'), OVEN = g('oven'), ICE = g('ice');

export type Cuisine = 'scoop' | 'boba' | 'smoothie' | 'cafe' | 'bake' | 'sweet' | 'pizza' | 'pasta' | 'taco' | 'wok' | 'noodle' | 'curry' | 'meze' | 'sushi' | 'deli' | 'burger' | 'chicken' | 'diner' | 'bbq' | 'grill' | 'hall' | 'line';

const OF: Partial<Record<Trade, Cuisine>> = {
  ice_cream: 'scoop', bubble_tea: 'boba', smoothie: 'smoothie', coffee: 'cafe', cafe: 'cafe', bakery: 'bake', sweets: 'sweet', pizza: 'pizza', italian: 'pasta',
  latin: 'taco', chinese: 'wok', asian: 'wok', hot_pot: 'wok', noodles: 'noodle', indian: 'curry', mediterranean: 'meze', sushi: 'sushi', sandwiches: 'deli', butcher: 'deli',
  burgers: 'burger', fast_food: 'burger', concession: 'burger', chicken: 'chicken', diner: 'diner', barbecue: 'bbq',
  steakhouse: 'grill', bar: 'grill', pub: 'grill', sports_bar: 'grill', taproom: 'grill', cocktail_bar: 'grill', wine_bar: 'grill', nightclub: 'grill', music_venue: 'grill',
  cafeteria: 'hall', food_hall: 'hall', catering: 'hall',
};
const NAMED: [RegExp, Cuisine][] = [
  [/\bscoop|creamery|custard|dairy queen|cold stone|baskin|froyo|yogurt/, 'scoop'], [/taco bell|chipotle|qdoba|taqueria|cantina/, 'taco'],
  [/dunkin|krispy|crumbl|cupcake/, 'sweet'], [/starbucks/, 'cafe'], [/domino|papa john|little caesars/, 'pizza'], [/jimmy john|subway|potbelly|jersey mike|panera/, 'deli'],
  [/mcdonald|wendy|culver|five guys|steak 'n shake|white castle/, 'burger'], [/kfc|popeye|raising cane|chick-fil-a/, 'chicken'], [/gyro|shawarma|kebab|greek (grill|kitchen)/, 'meze'],
  [/curry|tandoor|masala/, 'curry'], [/grill line/, 'diner'], [/tavern|tap house|brewpub/, 'grill'], [/wok|szechuan|hunan/, 'wok'], [/trattoria|osteria|ristorante|pasta/, 'pasta'], [/bakehouse|bread (co|shop)/, 'bake'],
];

interface Menu {
  line: string[];
  pass?: Food;
  more: string[];
  top: Food[];
  shelf?: Food; ledge?: Food; pile?: Food;
  wall?: Food;
  floor: string; tile: number; paint: number;
  sign?: [string, string, number, number];
  cold?: boolean;
}

const MENUS: Record<Cuisine, Menu> = {
  scoop: { line: [g('churn'), g('softserve'), g('toppings'), g('churn'), COLD], pass: 'dip', more: [ICE, g('dip'), g('churn')], top: ['cones', 'sundae', 'icecake'], shelf: 'scoopShelf', ledge: 'scoopLedge', pile: 'tubPile', floor: 'checker_tile', tile: 0xf0b8c8, paint: 0xf6e6ea, sign: ['ICE CREAM', 'Small-batch churning · 24 flavors', 0xd8507a, 0xffffff], cold: true },
  boba: { line: [g('brewer'), g('pearls'), ICE, g('brewer')], pass: 'brewer', more: [g('pearls')], top: ['bobaCups', 'bobaCups', 'smoothies'], shelf: 'teaShelf', ledge: 'cafeLedge', floor: 'epoxy', tile: 0xc8b0d8, paint: 0xeee6f0, sign: ['BUBBLE TEA', 'Brew station · Fresh tapioca pearls', 0x6a4a8a, 0xffffff] },
  smoothie: { line: [g('blenders'), g('fruitLine'), ICE, g('blenders')], pass: 'fruitLine', more: [g('blenders')], top: ['smoothies', 'limes', 'smoothies'], shelf: 'fruitShelf', ledge: 'scoopLedge', pile: 'fruitPile', floor: 'epoxy', tile: 0xb8d8a0, paint: 0xf0f2e0, sign: ['SMOOTHIES', 'Blending station · Fresh fruit daily', 0x3a8a4a, 0xffffff], cold: true },
  cafe: { line: ['com_coffee_bar', g('brewBar'), g('bench'), ICE, 'com_coffee_bar'], pass: 'brewBar', more: [OVEN, g('breadRack')], top: ['coffees', 'donuts', 'coffees'], shelf: 'cafeShelf', ledge: 'cafeLedge', pile: 'flourPile', floor: 'epoxy', tile: 0xc8b49a, paint: 0xeee4d4, sign: ['COFFEE', 'Espresso bar · Brew schedule', 0x4a3024, 0xf0dcc0] },
  bake: { line: [g('deck'), g('mixer'), g('breadRack'), OVEN, g('breadRack')], more: [g('breadRack'), g('mixer'), g('breadRack')], top: ['loaves', 'dough', 'loaves', 'icecake'], shelf: 'bakeShelf', pile: 'flourPile', floor: 'quarry_tile', tile: 0xe8d8b8, paint: 0xf2e8d4, sign: ['BAKERY', 'Fresh bread · Baking schedule', 0x8a5a2a, 0xfff4e0] },
  sweet: { line: [g('donutFryer'), g('mixer'), g('sweetRack'), OVEN, g('sweetRack')], pass: 'toppings', more: [g('sweetRack'), g('mixer')], top: ['donuts', 'icecake', 'donuts'], shelf: 'sweetShelf', ledge: 'scoopLedge', pile: 'flourPile', floor: 'checker_tile', tile: 0xf0c8a0, paint: 0xf8ece0, sign: ['DONUTS & SWEETS', 'Glazing station · Fresh every morning', 0xe8702a, 0xffffff] },
  pizza: { line: ['com_pizza_oven', g('pizzaLine'), g('deck'), g('mixer')], pass: 'pizzaLine', more: [g('deck'), g('mixer')], top: ['pizza', 'dough', 'pizzaStack'], shelf: 'pizzaShelf', pile: 'flourPile', wall: 'peels', floor: 'quarry_tile', tile: 0xd8a080, paint: 0xf0e2d0, sign: ['PIZZA', 'Hand-tossed · Oven 500°', 0xa82a20, 0xffffff] },
  pasta: { line: [g('pastaPots'), RANGE, g('pastaPots'), OVEN, g('char')], pass: 'hotLine', more: [g('mixer')], top: ['pasta', 'dough', 'chop', 'loaves'], shelf: 'pastaShelf', pile: 'flourPile', wall: 'salami', floor: 'quarry_tile', tile: 0xc8c8a0, paint: 0xf0e6d2, sign: ['CUCINA', 'Fresh pasta · Sauces of the day', 0x2e5a34, 0xf8f0dc] },
  taco: { line: [g('comal'), g('salsaLine'), FRY, RANGE, g('comal')], pass: 'tacoLine', more: [g('salsaLine'), ICE], top: ['tacos', 'tortillas', 'limes'], shelf: 'tacoShelf', ledge: 'tacoLedge', wall: 'chiles', floor: 'quarry_tile', tile: 0x5aa8a0, paint: 0xf0d8b0, sign: ['TACOS Y BURRITOS', 'Salsa bar · Fresh tortillas', 0xc8501e, 0xfff0c8] },
  wok: { line: [g('wok'), g('dimsum'), FRY, g('wok'), g('cookers')], pass: 'wokLine', more: [g('cookers'), g('dimsum')], top: ['steamers', 'takeout', 'chop', 'noodles'], shelf: 'wokShelf', ledge: 'wokLedge', pile: 'ricePile', wall: 'ducks', floor: 'quarry_tile', tile: 0xd8c8b0, paint: 0xf0e4d0, sign: ['WOK STATION', 'Stir-fry · Dim sum · Rice', 0xa8201a, 0xf8d878] },
  noodle: { line: [g('boiler'), g('boiler'), g('wok'), g('cookers')], pass: 'wokLine', more: [g('kettle'), g('cookers')], top: ['noodles', 'chop', 'noodles'], shelf: 'wokShelf', ledge: 'wokLedge', pile: 'ricePile', floor: 'quarry_tile', tile: 0x8a9ab0, paint: 0xeee6d8, sign: ['NOODLE BAR', 'Broth simmered 12 hours', 0x2a2a30, 0xf0e0c0] },
  curry: { line: [g('tandoor'), g('curryPots'), g('curryPots'), FRY, g('tandoor')], pass: 'curryLine', more: [g('kettle'), g('cookers')], top: ['curries', 'naan', 'chop'], shelf: 'curryShelf', ledge: 'spiceLedge', pile: 'ricePile', floor: 'quarry_tile', tile: 0xe0a860, paint: 0xf4e4c8, sign: ['TANDOOR & CURRY', 'Fresh naan · Masala station', 0x9a3a14, 0xffe0a0] },
  meze: { line: [g('spit'), g('char'), FRY, g('spit'), RANGE], pass: 'mezeLine', more: [OVEN], top: ['pita', 'chop', 'pita'], shelf: 'mezeShelf', ledge: 'spiceLedge', floor: 'quarry_tile', tile: 0x6a90c0, paint: 0xf2eee4, sign: ['GYROS & KEBABS', 'Shawarma · Falafel · Hummus', 0x1e4a8a, 0xffffff] },
  sushi: { line: [g('sushiBar'), g('cookers'), g('bench'), g('sushiBar')], pass: 'sushiBar', more: [g('cookers'), ICE], top: ['sushi', 'fish', 'sushi'], shelf: 'wokShelf', ledge: 'wokLedge', pile: 'ricePile', floor: 'epoxy', tile: 0xc8b898, paint: 0xeee8dc, sign: ['SUSHI', 'Fish prep · Rice station', 0x22262a, 0xf4ece0], cold: true },
  deli: { line: [g('deliLine'), OVEN, g('breadRack'), g('deliLine')], pass: 'deliLine', more: [g('breadRack'), ICE], top: ['subs', 'slicer', 'loaves'], shelf: 'bakeShelf', floor: 'quarry_tile', tile: 0xa8c0a0, paint: 0xeeeede, sign: ['DELI', 'Sandwich line · Sliced to order', 0x2e6a3a, 0xffffff] },
  burger: { line: [g('patties'), FRY, FRY, g('fryDump'), g('patties')], pass: 'burgerLine', more: [ICE, g('fryDump')], top: ['burgers', 'chop', 'burgers'], shelf: 'burgerShelf', floor: 'quarry_tile', tile: 0xd88a7a, paint: 0xf2e8dc, sign: ['BURGERS & FRIES', 'Grill station · Assembly line', 0xb8241c, 0xffd860] },
  chicken: { line: [FRY, FRY, g('warmer'), FRY, FRY, g('bench')], more: [g('warmer'), ICE], top: ['chicken', 'chicken', 'burgers'], shelf: 'chickenShelf', pile: 'flourPile', floor: 'quarry_tile', tile: 0xe0b070, paint: 0xf4e8d4, sign: ['FRIED CHICKEN', 'Breading station · Fryer times', 0xa82020, 0xffffff] },
  diner: { line: [g('pancakes'), RANGE, FRY, g('patties')], pass: 'hotLine', more: [g('brewBar'), ICE], top: ['breakfast', 'breakfast', 'coffees'], floor: 'checker_tile', tile: 0x9ac8c0, paint: 0xf4ecdc, sign: ['DINER', 'Breakfast all day', 0x2a7a78, 0xffffff] },
  bbq: { line: [g('smoker'), g('char'), FRY, g('smoker')], pass: 'hotLine', more: [g('woodPile')], top: ['ribs', 'steaks', 'ribs'], shelf: 'bbqShelf', pile: 'woodPile', floor: 'quarry_tile', tile: 0x8a6a58, paint: 0xe4d4c0, sign: ['SMOKEHOUSE BBQ', 'Low and slow · Brisket & ribs', 0x3a2418, 0xf0b060] },
  grill: { line: [g('char'), RANGE, FRY, g('patties'), OVEN], pass: 'hotLine', more: [g('kegs'), ICE], top: ['steaks', 'chop', 'burgers', 'stockpot'], pile: 'kegs', floor: 'quarry_tile', tile: 0xb0a898, paint: 0xe6ded2 },
  hall: { line: [RANGE, g('kettle'), g('patties'), OVEN, RANGE, FRY], pass: 'hotLine', more: [g('pans'), g('mixer'), ICE], top: ['trays', 'chop', 'stockpot', 'trays'], floor: 'quarry_tile', tile: 0xd8d4c8, paint: 0xeae6dc },
  line: { line: [RANGE, g('char'), RANGE, FRY, OVEN], pass: 'hotLine', more: [g('pans'), ICE], top: ['chop', 'stockpot', 'trays', 'steaks'], floor: 'quarry_tile', tile: 0xd4ccc0, paint: 0xece6da },
};

const HALLS = new Set(['greek', 'dorm', 'school', 'hospital', 'dining_hall', 'union', 'hotel', 'event', 'worship', 'community', 'apartments', 'shelter', 'fire_station']);

export function cuisineOf(R: Pick<Room, 'f' | 'r'>, p: RoomPurpose): Cuisine {
  const read = (t: string) => { const s = t.toLowerCase().replace(/nutrition|cultural|center|centre|community/g, ''), k = foodOf(s); return NAMED.find(([re]) => re.test(s))?.[1] ?? (k && OF[k]); };
  const own = read(`${R.r.src.name ?? ''} ${R.r.src.use ?? ''}`), trade = p.trade && OF[p.trade];
  if (own && own !== 'cafe' && own !== 'hall') return own;
  if (trade && !(trade === 'cafe' && /donut|dunkin/i.test(p.tenant?.name ?? ''))) return trade;
  const host = p.tenant ? read(p.tenant.name ?? '') : HALLS.has(p.building) ? undefined : read(R.f.b.name ?? '');
  if (host || own || trade) return (host ?? own ?? trade)!;
  if (p.building === 'cafe') return 'cafe';
  if (p.building === 'bar') return 'grill';
  if (HALLS.has(p.building) && !p.tenant) return 'hall';
  return 'line';
}
export const tradeKitchen = (r: { src: { name?: string } }, p: RoomPurpose) => p.id === 'break_room' && !!p.trade && !!OF[p.trade] && !/break|staff|employee|crew/i.test(r.src.name ?? '');
export const menuOf = (c: Cuisine) => MENUS[c];
export const ofTrade = (c: Cuisine) => !!MENUS[c].sign;

const kindOf = (id: string) => (id.startsWith('gear_') ? GEAR[id.slice(5) as Gear][0] : '');

export function kitchen(R: Room, p: RoomPurpose): boolean {
  if (!R.has(RANGE, 'com_prep_table', SINK)) return false;
  const c = cuisineOf(R, p), M = MENUS[c], PREP = M.top.includes('chop') ? 'com_prep_table' : g('bench');
  const ok = (id: string) => (R.m(id) && R.m(id)!.h < R.r.h - 0.05 ? id : c === 'pizza' ? g('deck') : PREP);
  const big = R.area > 90, [cx, cz] = rCenter(R.rects[0]), mid = { x: cx, z: cz };
  const shelf = g(M.shelf ?? 'pantry'), ledge = g(M.ledge ?? 'pantryLedge'), passId = M.pass ? g(M.pass) : PREP;
  let n = 0;
  const next = () => g(M.top[n++ % M.top.length]);
  const dress = (it: Item | null | undefined) => {
    if (!it || R.of(it).id !== PREP) return;
    R.on(it, next(), -0.37, 0.08);
    R.on(it, next(), 0.37, 0.08);
  };

  const wallScore = (e: Edge, t: number, q: At) => Math.min(e.len, 10) * 0.6 + R.far(q) * 0.35 + (e.o.f === ((R.entry.f + 2) % 4) ? 2.5 : e.o.f === R.entry.f ? -3 : 0) - R.edgewise(e, t, 2) * 0.15 + Math.min(e.depth, 6) * 0.4;
  const full = M.line.map(ok), most = R.area < 25 ? 3 : R.area < 45 ? 4 : full.length;
  const isHot = (id: string) => id === RANGE || kindOf(id) === 'stove';
  const order = (l: string[]) => [...l.filter(isHot), ...l.filter((id) => !isHot(id))];
  let line: ReturnType<Room['row']> = null;
  for (let k = Math.min(most, full.length); k >= 1 && !line; k--) line = R.row(order(full.slice(0, k)), wallScore, { use: 1.0, flip: R.seed % 2 === 1 });
  if (!line) line = R.row([PREP], wallScore, { use: 0.7 });
  if (!line) return false;
  line.items.forEach(dress);
  const L = line, deep = Math.max(...L.items.map((i) => i.d));
  const hot = L.items.filter((i) => isHot(R.of(i).id));
  if (hot.length && c !== 'boba') {
    const t0 = Math.max(0, Math.min(...hot.map((i) => R.tOf(L.e, i) - i.w / 2)) - 0.1), t1 = Math.min(L.e.len, Math.max(...hot.map((i) => R.tOf(L.e, i) + i.w / 2)) + 0.1), y = Math.min(2.0, R.r.h - 0.5);
    R.patches.push({ e: L.e, t0, t1, y0: 0.3, y1: y, mat: 'steel' });
    R.mount(g('hood'), L.e, (t0 + t1) / 2, y, t1 - t0, Math.min(R.r.h - y - 0.02, 1.6), 1.12);
    R.accent = L.e.wall;
  }

  const along: Dir = L.e.o.f, P = R.m(passId)!;
  if (R.reach(L.e, L.t) > deep + 3.4) {
    const want = R.at(L.e, L.t, deep + 1.35 + 0.45);
    for (let k = L.t1 - L.t0 > 3.4 ? 2 : 1; k >= 1; k--) {
      const step = P.w + 0.02;
      const got = R.float(k * step, P.d, (q) => -dist(q, want), (q) => Array.from({ length: k }, (_, i) => bit(i ? PREP : P, mv(q, 0, (i - (k - 1) / 2) * step, M.cold ? 0 : 2))), { dirs: [along], pad: 1.0 });
      if (got) { got.items.forEach(dress); break; }
    }
  }

  const others = R.edges.filter((e) => e !== L.e), rest = others.length ? others : R.edges;
  const tuck = (w: number) => (e: Edge, t: number) => -R.edgewise(e, t, w) * 0.8 - (e === L.e ? 2 : 0);
  const nearDoor = (w: number) => (e: Edge, t: number, q: At) => -R.far(q) * 0.5 - R.edgewise(e, t, w) * 0.6;
  const station = (id: string) => { const s = R.m(id); return s && R.seek(s, tuck(s.w), { use: 0.9, tries: 12 }); };
  if (passId !== PREP && !R.items.some((i) => R.of(i) === P)) station(passId);

  const pit = (R.area > 70 && !M.cold && R.row([g('dish'), SINK], tuck(4.2), { edges: rest, use: 0.95 })) || (R.area > 40 && R.row([g('dish')], tuck(2.4), { edges: rest, use: 0.95 })) || R.row([SINK], tuck(1.8), { use: 0.9 });
  if (pit) { R.patches.push({ e: pit.e, t0: pit.t0, t1: pit.t1, y0: 0.9, y1: 1.6, mat: 'steel' }); for (const i of pit.items) if (R.of(i).id === SINK) R.mount(g('pantryLedge'), pit.e, R.tOf(pit.e, i), 1.6, 1.6, 0.35, 0.32); }

  const walkin = R.area > 75 && R.r.h > 2.7 ? R.seek(g('walkin'), tuck(2.6), { edges: rest, use: 1.1, tries: 12 }) : null;
  const cold = big && !walkin ? [COLD, COLD] : [COLD];
  if (!R.row(cold, tuck(1.4), { edges: rest, use: 0.9 })) R.row([COLD], tuck(1.4), { use: 0.8 });

  const more = M.more.slice(0, R.area < 35 ? 1 : big ? 3 : 2);
  if (more[0]) station(more[0]);

  for (let i = 0; i < (big ? 2 : 1); i++) {
    const got = (R.area > 50 && R.row([shelf, shelf], tuck(3.5), { use: 0.85, tries: 10 })) || R.row([shelf], tuck(1.8), { use: 0.8, tries: 10 });
    if (!got) break;
  }
  for (const id of more.slice(1)) station(id);
  R.seek(g('hand'), nearDoor(0.5), { use: 0.6, tries: 8 });

  const islands = Math.min(6, Math.floor(R.area / 28));
  for (let i = 0; i < islands; i++) {
    const score = (q: At) => -dist(q, mid) * 0.3 - Math.abs(((R.aOf(L.e, q) - deep) % 3.6) - 1.8) * 0.5;
    const four = (q: At): Bit[] => [-0.77, 0.77].flatMap((s) => [bit(PREP, mv(q, 0.385, s)), bit(PREP, mv(q, -0.385, s, 2))]);
    const got = (big && R.float(3.06, 1.53, score, four, { dirs: [along], pad: 1.15, tries: 8 }))
      || R.float(3.06, 0.76, score, (q) => [bit(PREP, mv(q, 0, -0.77)), bit(PREP, mv(q, 0, 0.77))], { dirs: [along], pad: 1.1, tries: 8 })
      || R.float(1.52, 0.76, score, (q) => [bit(PREP, q)], { dirs: [along], pad: 1.05, tries: 6 });
    if (!got) break;
    got.items.forEach(dress);
  }

  for (let i = 0; i < Math.min(5, 1 + Math.floor(R.area / 24)); i++) {
    if (i % 3 === 2 && passId !== PREP) { if (!station(passId)) break; continue; }
    const s = R.seek(PREP, tuck(1.5), { use: 1.0, tries: 8 });
    if (!s) break;
    dress(s.items[0]);
    R.mount(ledge, s.e, s.t, 1.5, 1.4, 0.35, 0.32);
  }

  R.corner(g('bin'), pit?.p ?? L.p);
  if (R.area > 30) R.corner(g(M.pile ?? 'vegPile'));

  const seen = (e: Edge, t: number) => (e.o.f === ((R.entry.f + 2) % 4) ? 3 : e.o.f === R.entry.f ? -3 : 0) + Math.min(e.len, 6) * 0.3 - Math.abs(t - e.len / 2) * 0.4;
  if (M.sign) {
    const [title, sub, bg, fg] = M.sign;
    for (const y of [1.75, 1.95, 1.3]) if (R.sign(title, sub, bg, fg, 1.8, 0.6, y, seen)) break;
    const first = R.signs[0];
    if (first) R.sign(title, sub, bg, fg, 1.5, 0.5, 1.95, (e, t) => (e.o.f === first.e.o.f ? -Infinity : Math.min(e.len, 6) * 0.3 - Math.abs(t - e.len / 2) * 0.4));
  }
  if (M.wall) R.hangAny(g(M.wall), 1.45, seen);
  if (c === 'taco' && R.r.h >= 2.7) for (let i = 0; i < 3; i++) R.hangAny(g('papel'), Math.min(R.r.h - 0.55, 2.5), (e, t) => seen(e, t) + i * (e.o.f % 2 ? 2 : -2));
  R.hangAny(g('extinguisher'), 0.9, (e, t) => -R.far(R.at(e, t)));
  return true;
}
