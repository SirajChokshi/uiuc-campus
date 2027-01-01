import type { Business } from '../../../core/data.ts';

type Rules<T extends string> = readonly (readonly [RegExp, T])[];

const FOOD = [
  [/concession/, 'concession'], [/cafeteria|dining hall/, 'cafeteria'], [/food hall/, 'food_hall'],
  [/bubble tea|boba|milk tea|matcha/, 'bubble_tea'], [/smoothie|juice|nutrition/, 'smoothie'],
  [/^(?!.*burger).*(ice cream|frozen yogurt|frozen custard|gelato)/, 'ice_cream'],
  [/donut|doughnut|cookie|chocolat|dessert/, 'sweets'], [/^(?!.*restaurant).*(bakery|patisserie|bagel)/, 'bakery'],
  [/coffee|espresso|roaster/, 'coffee'],
  [/pizz|calzone/, 'pizza'], [/sushi|poke/, 'sushi'], [/hot pot|malatang|korean (tofu soup and )?barbecue/, 'hot_pot'],
  [/ramen|soba|\bpho\b|noodle/, 'noodles'], [/chinese|cantonese|dim sum|sichuan/, 'chinese'],
  [/japan|korean|thai|vietnam|asian/, 'asian'], [/indian|nepal/, 'indian'],
  [/mexican|tex-mex|taco|burrito|latin|salvador|ecuador|caribbean/, 'latin'],
  [/mediterranean|middle eastern|halal|falafel/, 'mediterranean'],
  [/italian|trattoria/, 'italian'], [/steak/, 'steakhouse'], [/barbecue|bbq/, 'barbecue'],
  [/burger/, 'burgers'], [/chicken|wings/, 'chicken'], [/sandwich|deli|\bsubs?\b|wraps/, 'sandwiches'],
  [/diner|breakfast/, 'diner'], [/caf[eé]|bistro|crepe/, 'cafe'],
] as const satisfies Rules<string>;

const DRINK = [
  [/nightclub|night club/, 'nightclub'], [/gaming/, 'gaming_lounge'], [/cocktail|speakeasy/, 'cocktail_bar'], [/wine/, 'wine_bar'],
  [/brew|tap ?room|beer bar/, 'taproom'], [/sports bar/, 'sports_bar'], [/music/, 'music_venue'], [/pub|tavern|irish/, 'pub'],
] as const satisfies Rules<string>;

const RETAIL = [
  [/comic|hobby game|video game|metaphysical|fantasy/, 'hobby'], [/book/, 'books'], [/record (store|shop)|vinyl/, 'records'],
  [/guitar|music/, 'instruments'], [/bike|bicycle|\bcycle/, 'bikes'], [/skate/, 'skate'],
  [/jewel|coin|bullion/, 'jewelry'], [/pawn/, 'pawn'], [/eyewear|optical/, 'eyewear'],
  [/florist|flower|\bplants?\b|houseplant/, 'flowers'], [/cloth|apparel|fashion|boutique|thrift|sportswear/, 'clothing'],
  [/furniture|furnish|mattress|salvage|antique/, 'furniture'], [/flooring|\brugs?\b|drapery|window treatment/, 'showroom'],
  [/decor|gift|candle|yarn|lifestyle|home goods|bazaar/, 'gifts'], [/beauty|cosmetic/, 'beauty'],
  [/smoke|vape|tobacc|cannabis|dispensary/, 'smoke'], [/wireless|phone|computer|electronic/, 'electronics'],
  [/hardware|\bpaint|supply|auto parts|locksmith|rental|vacuum/, 'hardware'], [/\bpet\b|aquarium/, 'pets'],
  [/art gallery/, 'art'], [/discount/, 'discount'], [/grocery|supermarket/, 'grocery'], [/olive oil|tea and coffee|refillery/, 'specialty_food'],
] as const satisfies Rules<string>;

const GROCERY = [
  [/liquor|spirits/, 'liquor'], [/butcher|\bdeli\b|\bmeats?\b/, 'butcher'], [/asian|indian|international|latin/, 'international_grocery'],
  [/convenience|gas station|campus market|snack|sundry|sundries/, 'convenience'],
] as const satisfies Rules<string>;

const BEAUTY = [
  [/tattoo|piercing/, 'tattoo'], [/nail/, 'nails'], [/tanning/, 'tanning'], [/massage/, 'massage'],
  [/barber/, 'barber'], [/hair/, 'hair'], [/\bspa\b|aesthetic/, 'spa'],
] as const satisfies Rules<string>;

const CARE = [
  [/veterinar|animal/, 'veterinary'], [/dent|orthodon/, 'dental'], [/optom|eye/, 'optometry'],
  [/^(?!.*hospital).*(counsel|psycholog|group therapy|behavioral)/, 'counseling'], [/physical therapy|rehab/, 'physical_therapy'],
  [/chiropract|acupunct/, 'chiropractic'], [/massage/, 'massage'], [/donat|donor|plasma|iv hydration/, 'donation'],
  [/urgent|walk-in/, 'urgent_care'], [/pediatric|children/, 'pediatrics'],
] as const satisfies Rules<string>;

const SPORT = [
  [/yoga|pilates/, 'yoga'], [/boulder|climb/, 'climbing'], [/boxing|jiu|martial|karate/, 'martial_arts'], [/group fitness/, 'group_fitness'],
] as const satisfies Rules<string>;

const FUN = [
  [/escape/, 'escape_room'], [/bowl/, 'bowling'], [/gaming/, 'gaming_lounge'], [/museum/, 'museum'], [/photo/, 'photo_studio'],
  [/theat/, 'theater'], [/music/, 'music_venue'], [/wedding|banquet|event/, 'event_venue'],
] as const satisfies Rules<string>;

const SERVICE = [
  [/laundr|dry clean/, 'laundry'], [/alteration|tailor|embroider/, 'tailoring'], [/bike/, 'bikes'], [/jewel/, 'jewelry'],
  [/phone|electronics repair|computer|shoe/, 'repair'], [/contractor|builder/, 'contractor'],
  [/print|shipping|sign shop|apparel/, 'printing'], [/preschool|child care/, 'childcare'], [/tutor/, 'tutoring'],
  [/music school/, 'music_school'], [/pottery/, 'pottery'], [/glass studio|woodwork/, 'craft'], [/photograph/, 'photo_studio'],
  [/post office/, 'post_office'], [/rail|transit/, 'transit'], [/funeral/, 'funeral'], [/cowork/, 'coworking'],
  [/storage/, 'self_storage'], [/cater/, 'catering'], [/psychic/, 'psychic'], [/ticket/, 'tickets'], [/locksmith|rental|engine/, 'hardware'],
] as const satisfies Rules<string>;

const WORK = [
  [/insur/, 'finance'], [/software|\bai\b|analytics|cyber|app\b|computing|fintech|financial technology|it services|technology$|data/, 'tech'],
  [/insur|financ|wealth|invest|venture|loan|account|tax|title/, 'finance'], [/\blaw\b|legal|attorney/, 'law'],
  [/real estate/, 'real_estate'], [/architect|design|marketing|advertis/, 'design'], [/radio|television|media|record label|publish/, 'media'],
  [/bio|crop|seed|genetic|diagnostic|r&d|laborator|agtech|microscop|discovery|food r&d/, 'biotech'],
  [/robot|drone|engineer|machin|electronic|hardware|battery|energy|photon|semiconductor|materials|devices|sensor/, 'engineering'],
] as const satisfies Rules<string>;

const AUTO = [[/car wash/, 'car_wash'], [/dealer/, 'car_dealer'], [/parts/, 'hardware']] as const satisfies Rules<string>;

type Of<R> = R extends Rules<infer T> ? T : never;
export type Trade = Of<typeof FOOD> | Of<typeof DRINK> | Of<typeof RETAIL> | Of<typeof GROCERY> | Of<typeof BEAUTY> | Of<typeof CARE>
  | Of<typeof SPORT> | Of<typeof FUN> | Of<typeof SERVICE> | Of<typeof WORK> | Of<typeof AUTO>
  | 'restaurant' | 'fast_food' | 'bar' | 'retail' | 'grocery' | 'pharmacy' | 'medical' | 'gym' | 'bank' | 'auto_repair' | 'office' | 'lodging';

const first = <T extends string>(rules: Rules<T>, text: string): T | undefined => rules.find(([re]) => re.test(text))?.[1];
const low = (s: unknown) => String(s ?? '').toLowerCase();

export const foodOf = (text: string) => first(FOOD, text);
export const drinkOf = (text: string) => first(DRINK, text);
export function goodsOf(text: string): Trade | undefined {
  let at = Infinity, got: Trade | undefined;
  for (const [re, t] of [...RETAIL, ...GROCERY] as Rules<Trade>) { const i = text.search(re); if (i >= 0 && i < at) { at = i; got = t; } }
  return got;
}
export const beautyOf = (text: string) => first(BEAUTY, text);
export const careOf = (text: string) => first(CARE, text);

export function tradeOf(t: Business): Trade {
  const c = low(t.category), s = low(t.subcategory), n = low(`${t.name} ${t.brand ?? ''}`);
  const read = <T extends string>(rules: Rules<T>) => first(rules, s) ?? (s ? undefined : first(rules, n));
  switch (c) {
    case 'restaurant': return read(FOOD) ?? 'restaurant';
    case 'fast_food': return read(FOOD) ?? 'fast_food';
    case 'cafe': return read(FOOD) ?? 'coffee';
    case 'dessert': return read(FOOD) ?? 'sweets';
    case 'campus_dining': return s === 'dining hall' ? 'cafeteria' : s === 'dessert' ? 'sweets' : s === 'cafe' ? 'coffee' : first(FOOD, n) ?? (s === 'restaurant' ? 'restaurant' : 'fast_food');
    case 'bar': return read(DRINK) ?? 'bar';
    case 'store': return read(RETAIL) ?? 'retail';
    case 'grocery': return read(GROCERY) ?? 'grocery';
    case 'convenience': return 'convenience';
    case 'liquor': return 'liquor';
    case 'pharmacy': return 'pharmacy';
    case 'salon': return read(BEAUTY) ?? 'hair';
    case 'health': return read(CARE) ?? 'medical';
    case 'fitness': return read(SPORT) ?? 'gym';
    case 'entertainment': return read(FUN) ?? 'event_venue';
    case 'service': return read(SERVICE) ?? 'retail';
    case 'auto': return read(AUTO) ?? 'auto_repair';
    case 'bank': return /bank|credit union/.test(s) ? 'bank' : read(WORK) ?? 'bank';
    case 'apartments': case 'hotel': return 'lodging';
    default: return read(WORK) ?? 'office';
  }
}

export const quickService = (t: Business | undefined) => !!t && (t.category === 'fast_food' || (t.category === 'campus_dining' && t.subcategory === 'fast_food') || /fast.?casual|takeout|carryout|delivery|counter|canteen/.test(low(t.subcategory)));
