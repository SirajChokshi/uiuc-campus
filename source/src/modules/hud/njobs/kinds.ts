
export const DETAILED = 20;

export const MORE_KINDS: [string, ...string[]][] = [
  ['gym', 'workout', 'rec center', 'recreation center', 'fitness center'],
  ['parking', 'parking lot', 'car park', 'place to park'],
  ['parking garage', 'parking deck', 'parking structure'],
  ['park'],
  ['pool', 'swimming', 'swimming pool'],
  ['theatre', 'theater'],
  ['church', 'churches'],
  ['dining hall', 'dining center'],
  ['convenience store', 'corner store'],
  ['barber', 'barbershop', 'barber shop', 'haircut'],
  ['salon', 'hair salon'],
  ['bookstore', 'book store', 'bookshop'],
  ['bike shop', 'bicycle shop'],
  ['chicken', 'wings', 'fried chicken'],
  ['sandwich', 'sandwiches', 'deli'],
  ['burrito'],
  ['noodle'],
  ['ice cream', 'icecream'],
  ['dessert'],
  ['bakery'],
  ['donut', 'doughnut'],
  ['thai'], ['korean'], ['italian'], ['japanese'], ['vietnamese', 'pho'], ['mediterranean', 'middle eastern'],
  ['bbq', 'barbecue'], ['hot pot', 'hotpot'], ['smoothie'], ['food truck'],
];

const FOODS: [string, RegExp][] = [
  ['dining hall', /dining hall/i],
  ['chicken', /chicken|\bwings?\b|wingstop|\bkfc\b|raising cane|popeye|chick-fil/i],
  ['sandwich', /sandwich|\bsubs\b|\bdeli\b|subway|jimmy john|potbelly/i],
  ['burrito', /burrito|chipotle|qdoba|southwest grill/i],
  ['noodle', /noodle|ramen|\bpho\b|udon|malatang/i],
  ['ice cream', /ice cream|creamery|custard|gelato|baskin|frozen yogurt|froyo|dairy queen|\bdq\b/i],
  ['dessert', /dessert|ice cream|cookie|chocolate|frozen yogurt/i],
  ['bakery', /bakery|bakehouse|bake shop|pastr|patisserie/i],
  ['donut', /do(ugh)?nut|dunkin/i],
  ['thai', /\bthai\b/i], ['korean', /korean/i], ['italian', /italian/i], ['japanese', /japanese|sushi|ramen/i],
  ['vietnamese', /vietnam|\bpho\b/i], ['mediterranean', /mediterran|middle east|shawarma|falafel/i],
  ['bbq', /\bbbq\b|barb?e[cq]ue|bar-b-q/i], ['hot pot', /hot ?pot/i], ['smoothie', /smoothie/i], ['food truck', /food truck/i],
];
const CUISINE = new Set(['thai', 'korean', 'italian', 'japanese', 'vietnamese', 'mediterranean']);
const TRADES: [string, RegExp][] = [
  ['barber', /barber/i], ['salon', /hair|beauty salon|\bsalon\b/i], ['bookstore', /book ?(store|shop)/i],
  ['bike shop', /(bicycle|\bbike).*(shop|workshop)|bike ?shop/i], ['theatre', /theat(re|er)|movie|cinema(?! gallery)/i],
];

export function moreShopKinds(out: Set<string>, cat: string, trade: string, name: string) {
  const t = `${trade} ${name}`;
  if (cat === 'convenience') out.add('convenience store');
  if (cat === 'dessert') out.add('dessert');
  if (out.has('food')) {
    for (const [k, re] of FOODS) if (re.test(t) && !(CUISINE.has(k) && (cat === 'cafe' || cat === 'dessert'))) out.add(k);
    if (/book ?(store|shop)/i.test(t)) out.add('bookstore');
  } else if (/^(salon|store|service|entertainment)$/.test(cat)) {
    for (const [k, re] of TRADES) if (re.test(t) && !(k === 'salon' && (cat !== 'salon' || /nail|tanning/i.test(trade)))) out.add(k);
  }
  return out;
}

const REC = /recreation cent(er|re)( east)?$/i;

export function moreSiteKinds(out: Set<string>, kind: string, name: string) {
  if (REC.test(name) || /fitness (cent(er|re)|club)/i.test(name)) out.add('gym');
  if (kind === 'dining') out.add('dining hall');
  if (kind === 'park' && !/cemetery|plaza|playing field/i.test(name)) out.add('park');
  if (kind === 'pool' || (kind === 'sports' && /\bpool$/i.test(name))) out.add('pool');
  if (/^theat(re|er)$/.test(kind) || (kind !== 'residential' && /theat(re|er)$|performing arts$/i.test(name))) out.add('theatre');
  if (kind === 'religious' && /church|chapel|cathedral/i.test(name)) out.add('church');
  return out;
}

interface Place { name: string; cat: string; lot?: { garage: boolean }; building?: { kind: string }; area?: { kind: string } }

export function parks(k: string, s: Place) {
  if (k !== 'parking' && k !== 'parking garage') return false;
  const garage = !!s.lot?.garage || (s.building?.kind === 'parking' && s.cat !== 'business' && !/^\d/.test(s.name));
  if (k === 'parking garage') return garage;
  return garage || !!s.lot || (s.area?.kind === 'parking' && !/^\d/.test(s.name));
}

export const lean = (k: string, name: string) => (k === 'gym' && REC.test(name) ? 50 : k === 'park' && /\bpark$/i.test(name) ? 30 : 0);
