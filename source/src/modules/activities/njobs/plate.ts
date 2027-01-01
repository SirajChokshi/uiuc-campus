import type { ShopKind } from '../goods.ts';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => s.toLowerCase();

const DROP = /\bkits?\b|take-home|\bjams\b|imported goods|holiday|movie|\bcatering\b|for groups? of|gift/i;

const FIXED: [RegExp, string][] = [
  [/all.you.can.eat sushi/, 'All-you-can-eat sushi'],
  [/all.you.(can|care).to.eat|all.you.can.eat/, 'All-you-can-eat meal'],
  [/brunch buffet/, 'Brunch buffet'],
  [/lunch buffet/, 'Lunch buffet'],
  [/prix fixe/, 'Prix fixe dinner'],
  [/two-course/, 'Two-course dinner'],
  [/tasting menu/, 'Chef’s tasting dinner'],
  [/^slice of the week$|pizza by the slice/, 'Slice of pizza'],
  [/salad bar/, 'Salad bar plate'],
  [/willis tower/, 'Willis Tower sushi platter'],
  [/^freezes$/, 'Blended coffee freeze'],
  [/blended drinks/, 'Blended shake'],
  [/spicy dry mix/, 'Spicy dry malatang'],
  [/^kung pao$/, 'Kung pao chicken'],
  [/^poke$/, 'Poke bowl'],
  [/^build-a-pita$/, 'Pita wrap'],
  [/classic egg breakfasts/, 'Eggs and hash browns'],
  [/breakfast at any hour/, 'All-day breakfast plate'],
  [/seafood and chops/, 'Grilled salmon'],
  [/crab cakes and shrimp/, 'Crab cakes'],
  [/cantonese roast meats/, 'Cantonese roast pork'],
  [/^grilled meats$/, 'Grilled skewers'],
  [/chinese barbecue/, 'Chinese barbecue skewers'],
  [/korean barbecue/, 'Korean barbecue plate'],
  [/barbecue$/, 'Barbecue plate'],
];

const CUISINES: [RegExp, string, string, string][] = [
  [/korean.mexican/, 'Bulgogi tacos', 'Kimchi quesadilla', 'Kimchi quesadilla'],
  [/indian street|chaat/, 'Samosa chaat', 'Pav bhaji', 'Chana chaat'],
  [/indian|india\b|tandoori|masala|himalaya|naan|kohinoor|paneer/, 'Chicken tikka masala', 'Chicken biryani', 'Chana masala'],
  [/thai|\blao\b/, 'Pad thai', 'Green curry', 'Vegetable green curry'],
  [/vietnam|\bpho\b/, 'Lemongrass chicken', 'Vermicelli bowl', 'Tofu vermicelli bowl'],
  [/korean|kimbap|bap\b/, 'Bibimbap', 'Bulgogi', 'Vegetable bibimbap'],
  [/japan|sushi|ramen/, 'Chicken teriyaki', 'Chicken katsu', 'Vegetable tempura bowl'],
  [/sichuan|szechuan|chongqing|spicy chinese/, 'Mapo tofu', 'Kung pao chicken', 'Eggplant in garlic sauce'],
  [/taiwan/, 'Taiwanese beef noodle soup', 'Three-cup chicken', 'Braised tofu rice'],
  [/cantonese|dim sum/, 'Wonton noodle soup', 'Sweet and sour pork', 'Vegetable chow mein'],
  [/chinese|china|wok|noodle/, 'Kung pao chicken', 'Beef chow mein', 'Vegetable fried rice'],
  [/asian/, 'Teriyaki rice bowl', 'Sesame noodles', 'Vegetable stir-fry'],
  [/morocc/, 'Chicken tagine', 'Lamb couscous', 'Vegetable couscous'],
  [/ethiopia/, 'Doro wat', 'Beef tibs', 'Misir wat'],
  [/caribbean/, 'Jerk chicken', 'Curry goat', 'Rice and peas plate'],
  [/ecuador/, 'Seco de pollo', 'Encebollado', 'Llapingachos'],
  [/latin/, 'Chicken burrito bowl', 'Carnitas tacos', 'Black bean bowl'],
  [/mexic|tex.mex|taco|burrito/, 'Chicken enchiladas', 'Carne asada plate', 'Veggie burrito'],
  [/mediterran|middle east|greek|shawarma|falafel/, 'Chicken shawarma plate', 'Lamb kebab plate', 'Falafel plate'],
  [/italian|pizz/, 'Spaghetti and meatballs', 'Chicken parmesan', 'Eggplant parmesan'],
  [/soul|southern/, 'Fried chicken plate', 'Smothered pork chop', 'Collard greens and cornbread plate'],
  [/pub|tavern|grill/, 'Pub burger', 'Fish and chips', 'Veggie burger'],
  [/cafeteria|dining/, 'Roast chicken plate', 'Baked ziti', 'Vegetable stir-fry'],
  [/comfort/, 'Mac and cheese', 'Meatloaf plate', 'Mac and cheese'],
  [/american/, 'Roast chicken', 'Meatloaf plate', 'Mushroom risotto'],
];
const BY_KIND: Partial<Record<ShopKind, string>> = { burrito: 'mexican', mediterranean: 'mediterranean', pizza: 'italian', noodles: 'chinese', asian: 'asian', bar: 'pub', dining: 'cafeteria' };
const HOUSE: Partial<Record<ShopKind, [string, string]>> = {
  coffee: ['Turkey club sandwich', 'Tomato soup and grilled cheese'], bakery: ['Ham and cheese croissant', 'Quiche'], tea: ['Chicken katsu sandwich', 'Egg salad sandwich'],
  fast: ['Cheeseburger', 'Chicken sandwich'], sandwich: ['Turkey club sandwich', 'Italian sub'], chicken: ['Fried chicken plate', 'Chicken tenders'],
  bbq: ['Pulled pork plate', 'Brisket plate'], fresh: ['Harvest grain bowl', 'Chicken Caesar salad'], dessert: ['Grilled cheese', 'Turkey wrap'],
};

const CATEGORY = /\b(dishes|foods?|meals?|cuisine|entrees?|entrées?|menus?|fare|specials?|takeout|take-out|fusion|combos?|lunch(es)?|dinners?|breakfasts?|brunch|plates|eats|specialt(y|ies)|offerings|items)$/;
const MEATLESS = /vegan|vegetarian|veggie|jain|plant.based|meatless/;

function fromCategory(t: string, kind: ShopKind, shop: string, taken: (s: string) => boolean): string {
  const veg = MEATLESS.test(t);
  if (/kosher/.test(t)) return /breakfast/.test(t) ? 'Kosher bagel breakfast' : /dinner/.test(t) ? 'Kosher roast chicken' : 'Kosher falafel plate';
  if (/jain/.test(t)) return 'Jain dal and rice';
  if (/^(daily |weekly )?(dinner )?specials?$/.test(t)) return 'Chef’s special';
  if (/noodle dishes/.test(t)) return 'Beef noodle soup';
  if (/^rice plates$/.test(t)) return 'Chicken rice plate';
  if (/breakfast/.test(t) && !/lunch/.test(t)) return 'Breakfast plate';
  if (/^breakfast and lunch/.test(t)) return 'Breakfast plate';
  const own = CUISINES.find(([re]) => re.test(t.replace(/comfort food/, /korean/.test(t) ? '' : 'comfort')));
  const cafe = kind === 'coffee' || kind === 'bakery' || kind === 'tea' || kind === 'dessert';
  const c = own ?? (cafe ? undefined : CUISINES.find(([re]) => re.test(shop)) ?? CUISINES.find(([re]) => re.test(BY_KIND[kind] ?? '')));
  const pick = (l: string[]) => l.find((s) => !taken(s)) ?? l[0];
  if (/combos?$/.test(t)) return 'Lunch combo plate';
  if (veg) return c ? c[3] : 'Veggie grain bowl';
  if (c) return pick([c[1], c[2]]);
  return pick(HOUSE[kind] ?? ['Roast chicken plate', 'Grilled salmon']);
}

const SWEETS: [RegExp, string][] = [
  [/japanese.*dessert|japanese.*baked/, 'Melon pan'],
  [/asian.*pastr/, 'Pineapple bun'],
  [/baked goods/, 'Cinnamon roll'],
  [/pastries$/, 'Butter croissant'],
  [/frozen treats/, 'Ice pop'],
  [/sweet treats/, 'Brownie'],
  [/desserts?$/, 'Slice of cake'],
];
const DRINKS: [RegExp, string][] = [
  [/espresso drinks|espresso and pour/, 'Cappuccino'],
  [/coffee drinks/, 'Iced latte'],
  [/matcha drinks/, 'Matcha latte'],
  [/boba drinks/, 'Boba milk tea'],
  [/cafe drinks|café drinks/, 'Iced latte'],
  [/(seasonal|winter|summer|holiday).*drinks/, 'Seasonal latte'],
  [/energy drinks/, 'Energy drink'],
  [/fountain drinks/, 'Fountain soda'],
  [/^(freshly |locally |house.)?roasted.*coffee$|^specialty coffee$/, 'Pour-over coffee'],
];
const SNACKS: [RegExp, string][] = [
  [/asian snacks/, 'Shrimp chips'],
  [/fried snacks/, 'Fried dumplings'],
  [/bar snacks/, 'Bar pretzels'],
  [/snacks$/, 'Bag of chips'],
  [/^chips$/, 'Bag of chips'],
  [/bites$/, 'Snack box'],
  [/appetizers?$/, ''],
];
const STARTER: Partial<Record<ShopKind, string>> = { noodles: 'Spring rolls', asian: 'Spring rolls', burrito: 'Chips and queso', mediterranean: 'Hummus and pita', bar: 'Mozzarella sticks' };

const PAIR = /shrimp and grits|fish and chips|mac and cheese|chips and (salsa|queso)|rice and (peas|beans)|hot and spicy|sweet and sour|chicken and waffles|biscuits and gravy|pork, |soup and|salt and pepper|peanut butter and|and fries$/i;

const ONE = /(burger|burrito|sandwich|calzone|panini|wrap|salad|bowl|box|torta|quesadilla|flatbread|pizza|steak|latte|tea|smoothie|refresher|shake|cookie|do(?:ugh)?nut|croissant|muffin|tart|waffle|parfait|crepe|crêpe|pretzel|bagel|hot dog|cinnamon roll|plate|buffet|haircut|facial|manicure|pedicure|class)(e?s)$/i;
function single(s: string) {
  if (/mini tarts/i.test(s)) return s;
  return s.replace(ONE, (_, w: string, e: string) => (/box|sandwich|class/i.test(w) || e.toLowerCase() === 's' ? w : w + 'e'));
}

function tidy(name: string) {
  let s = name.replace(/\s*\([^)]*\)/g, '').replace(/,?\s+\d+$/, '');
  const eg = /,? including (?:an? )?(.+)$/i.exec(s);
  if (eg) s = eg[1];
  s = s.replace(/,? (such as|recommended|in a choice of|made fresh|made with|made daily|in the (morning|evening|afternoon)|at (dinner|lunch|night|any hour)|from \d|with a (weekly|daily|flavor|choice)|with \d|on (handmade|house)).*$/i, '').replace(/ at [A-Z][\w']*'s .*$/, '');
  s = s.replace(/^(build|create|make)-your-own |^customi[sz]able |^custom |^certified |^generously portioned |^creative |^signature (?=sushi)|^(classic|hot|sweet) and (specialty|iced|savory) |^seasonal (?=latte|soft)/i, '');
  return s.replace(/ \/ .*$/, '').trim();
}

export interface Plate { name: string;   head: string }

export function plate(name: string, raw: string, kind: ShopKind, shop: string, taken: (s: string) => boolean): Plate | null {
  const all = low(raw);
  if (DROP.test(all)) return null;
  let s = tidy(name), t = low(s);
  const done = (n: string, head = n): Plate => ({ name: cap(n), head: low(head) });
  if (/breads?$/.test(t) && !/garlic|flat|corn|honey|tea/.test(t)) return done('Loaf of bread', 'fresh bread');
  for (const [re, to] of FIXED) if (to && re.test(t)) {
    return done(to, /freeze/.test(to) ? 'cold brew' : /dinner/.test(to) ? 'feast' : /hash browns/.test(to) ? 'meal' : to);
  }
  const drink = DRINKS.find(([re]) => re.test(t));
  if (drink) return done(drink[1], `${drink[1]} specialty`);
  if (/smoothie bowls?/.test(t)) return done('Açaí smoothie bowl', 'acai bowl');
  const parts = PAIR.test(t) ? [s] : s.split(/,? and | & |, /), [a, b] = parts;
  const vague = (q: string) => CATEGORY.test(low(q)) && !/(?<!lunch |dinner )combo$|shawarma|kebab/i.test(q);
  if (vague(t) || (b && vague(a))) {
    if (!b || vague(a) || !vague(parts[parts.length - 1]) || !/(s|pizza|pasta|sushi|ramen|coffee)$/i.test(a)) {
      const d = fromCategory(t, kind, low(shop), taken);
      return done(d, `${d} meal`);
    }
  }
  if (b) { s = a; t = low(s); }
  s = s.replace(/ with fries$/i, ' and fries');
  const sweet = SWEETS.find(([re]) => re.test(t));
  if (sweet) return done(kind === 'pizza' && /dessert/.test(t) ? 'Tiramisu' : /matcha/.test(low(shop)) && /dessert/.test(t) ? 'Matcha cake' : sweet[1], 'dessert');
  const snack = SNACKS.find(([re]) => re.test(t));
  if (snack) return done(snack[1] || (STARTER[kind] ?? 'Appetizer plate'), 'snack');
  s = single(s.replace(/ and fries$/i, '')) + (/ and fries$/i.test(s) ? ' and fries' : '');
  let head = low(s).replace(/ (with|and fries|topped|served)\b.*$/, '');
  if (/sundae|parfait|brownie|cheesecake/.test(head)) head += ' dessert';
  if (/cheesesteak/.test(head)) head = 'sandwich';
  if (/miso soup|samosas?|edamame/.test(head)) head = 'snack';
  if (/\(.*(soda|lemonade|juice)/.test(all)) head = 'soda';
  if (/miel quemada/.test(head) && kind === 'coffee') head = 'latte';
  return done(s, head);
}

export function session(name: string) {
  let s = tidy(name).replace(/ for (men|women|all|everyone|kids).*$/i, '').replace(/ and .*$/i, '').replace(/^in-person /i, '');
  if (/^nails$/i.test(s)) s = 'Manicure';
  if (/^styling$/i.test(s)) s = 'Hair styling';
  return cap(single(s));
}
