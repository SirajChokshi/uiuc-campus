import { boardOf } from './njobs/boards.ts';
import { CATALOGS, SNACKS, type Buff, type Item, type ShopKind } from './goods.ts';
import { plate, session } from './njobs/plate.ts';

export interface MenuEntry { item: Item;   local: boolean }
export interface ShopMenu { entries: MenuEntry[];   notes: string[]; about: string }

const NOT_SOLD = /catering|\bevents?\b|live music|comedy|(^|\b(and|night|free) )deliver|delivery( and|$)|^take ?(out|away)|^carry|^food takeaway|take ?(out|away) and|carry.?out|to go$|drive.?(thr|through)|order(ing| ahead)|shipping|\boptions?\b|^(roughly|about|approximately|more than|over \d|wide selection)|^foods?(,?|$) (and|&|drinks)|^food$|^(drinks?|beverages|bar|full bar|bakery|deli|merchandise|pool|snacks and drinks)$|dine.?in|seating|reservations?|\bmugs?\b|merch|apparel|gift|\bbooks\b|games|billiards|\bcats\b|\bplans?\b|sauces$|half.?price|discount|\bdeals?\b|happy hour|rewards|membership|^free\b|service|^handmade (tapioca|organic|corn)|pearls$|essentials|(monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekday|weekend)s?\b|every |movie/i;
const ALCOHOL = /\bbeers?\b|\bales?\b|\bwines?\b|cocktail|\bdrafts?\b|draught|\bipa\b|lager|liquor|vodka|\bgin\b|\brum\b|whisk(e)?y|bourbon|tequila|margarita|mimosa|sangria|\bsake\b|soju|\bshots?\b|pitcher|bucket|spiked|boozy|seltzer|hurricane|martini|\bmule\b|spirits|twisted tea/i;
const COFFEE = /coffee|espresso|\blattes?\b|cappuccino|cold brew|americano|cortado|macchiato|mocha|\bchai\b|matcha|\bteas?\b|boba/i;
const DRINK = /smoothie|juice|\bsoda\b|slush|lemonade|horchata|lassi\b|\bshakes?\b|agua fresca|refresher|\bdrinks?\b|\bpunch\b/i;
const SWEET = /(?<!pan|crab |rice |fish )cakes?\b|cookie|do(ugh)?nut|pastr|croissant|muffin|\btarts?\b|ice cream|custard|gelato|soft serve|frozen yogurt|froyo|yogurt|dessert|sweets|candy|chocolate|cinnamon|p[aą]czki|baked goods|mochi|cr[eê]pe|churro|baklava|treats|dippin|tiramisu|bingsu|waffle|taiyaki|a[cç]a[ií] bowl|sago/i;
const MEAL = /dishes|food|meals?\b|burger|sandwich|entree|noodle|sushi|pizza|pasta|plates|all.you/i;
const SIDE = /\bfries|snack|appetizer|sampler|\bnaan\b|hummus|chips|popcorn|edamame|pretzel|bagel|(?<!french )\btoast\b|spring roll|egg roll|\bslices?\b|hot dogs?|^[\w-]+ breads?$/i;
const BIG = /buffet|all.you|steak|platter|party|feast|hot pot|omakase|tasting menu|prix fixe|for groups/i;
const PUB_FOOD = SIDE.source + '|burger|wings|nachos|pizza|sandwich|pub food|tavern food|grill|tacos|tenders|salad|wraps?\\b|pickle|curds';
const pubFood = new RegExp(PUB_FOOD, 'i');

const CAFFEINE: Buff = { name: 'Caffeinated', seconds: 160, stamina: 4.5 };
const SUGAR: Buff = { name: 'Sugar rush', seconds: 80, stamina: 6 };
const FED: Buff = { name: 'Local favorite', seconds: 160, health: 0.7, stamina: 2 };
const FRESH: Buff = { name: 'Refreshed', seconds: 150, stamina: 3.5 };
const RESTED: Buff = { name: 'Recharged', seconds: 220, health: 0.5, stamina: 3 };

export const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function label(raw: string) {
  const m = /\$\s?(\d+(?:\.\d+)?)/.exec(raw), price = m ? Math.max(2, Math.round(Number(m[1]))) : 0;
  let name = raw.replace(/\s*\(([^)]*)\)/g, (all, inner: string) => (/\$|20\d\d|chain|reported|menu|guide|seasonal|estimate|discount|extra|\bc\./i.test(inner) ? '' : all));
  name = name.replace(/,?\s*(for )?((about|around|over|under|from) )?\$\s?[\d.]+(\s?[-–]\s?\$?\d+)?( (for \d+|per person|each))?/g, '').trim().replace(/[,;:\s]+$/, '');
  if (name.length > 44) name = name.replace(/,? (such as|including|in \d+|in a choice|recommended|with a weekly)\b.*$/, '').replace(/ \([^)]*\)$/, '');
  return { name: cap(name), price: price <= 60 ? price : 0 };
}

function dish(kind: ShopKind, raw: string, n: number, shop: string, taken: (s: string) => boolean): Item | null {
  const { name: listed, price } = label(raw), l = listed.toLowerCase(), all = raw.toLowerCase();
  if (listed.length < 3 || listed.length > 48 || NOT_SOLD.test(l) || ALCOHOL.test(all) || /^\$/.test(raw)) return null;
  if (kind === 'bar' && !pubFood.test(l)) return null;
  const one = plate(listed, raw, kind, shop, taken);
  if (!one) return null;
  const { name, head: t } = one;
  const make = (id: string, p: number, health: number, stamina: number, buff?: Buff): Item => ({ id: `${id}${n}`, name, price: price || p, health, stamina, buff });
  const meal = MEAL.test(t);
  const coffee = COFFEE.test(t) && !meal && !/(cake|pastr|croissant)s?\b(?!.*(and|&))/.test(t.replace(/cookie butter/, ''));
  if (coffee) return make('tea', /latte|boba|bubble|matcha|brew|specialty|drinks/.test(t) ? 6 : 4, 8, 60, CAFFEINE);
  if (DRINK.test(t) && !meal && !/^(asian )?snacks/.test(t)) return make('drink', 6, 10, 50, FRESH);
  if (SWEET.test(t) && !meal) return make('sweet', kind === 'bakery' ? 4 : 6, 15, 40, SUGAR);
  if (BIG.test(`${t} ${all.replace(/cheese ?steak/, '')}`) && !/sandwich/.test(t)) return make('feast', kind === 'dining' ? 11 : 20, 85, 40, FED);
  if (SIDE.test(t) && !(meal && !/slice/.test(t)) && !/with fries/.test(t)) return make('side', 5, 22, 18);
  if (kind === 'grocery' || kind === 'convenience') return null;
  const light = kind === 'coffee' || kind === 'tea' || kind === 'bakery' || kind === 'dessert';
  return make('dish', light ? 8 : kind === 'dining' ? 10 : 13, light ? 35 : 55, 30, FED);
}

function care(kind: ShopKind, raw: string, n: number): Item | null {
  const { name: listed, price } = label(raw), t = listed.toLowerCase(), name = session(listed);
  const ok = kind === 'salon' ? /haircut|trim|\bcuts?\b|massage|facial|manicure|pedicure|styling|nails|shave/.test(t) : kind === 'gym' && /class|yoga|climb|boulder|training|workout|session|pilates/.test(t);
  if (!ok || listed.length > 48 || /booking|products|kit|plans|online/.test(t)) return null;
  return { id: `care${n}`, name, price: price || (kind === 'gym' ? 10 : 15), health: 25, stamina: kind === 'gym' ? 100 : 65, buff: RESTED };
}

const role = (i: Item) => (i.buff?.health && i.buff.health > 0.55 || (i.health ?? 0) >= 30 ? 'meal' : i.buff?.name === 'Caffeinated' || i.buff?.name === 'Supercharged' ? 'coffee' : 'light');

export function shopMenu(kind: ShopKind, b: { offerings?: unknown; flavor?: unknown; name?: unknown; subcategory?: unknown }): ShopMenu {
  const raw = (Array.isArray(b.offerings) ? b.offerings : []).map(text).filter(Boolean);
  const food = SNACKS.has(kind) || kind === 'bar';
  const local: Item[] = [], notes: string[] = [], shop = `${text(b.subcategory)} ${text(b.name)} ${raw.join(' ')}`;
  const taken = (s: string) => local.some((i) => i.name.toLowerCase() === s.toLowerCase()) || raw.some((r) => r.toLowerCase() === s.toLowerCase());
  raw.forEach((r, n) => {
    const item = food ? dish(kind, r, n, shop, taken) : care(kind, r, n);
    if (item && local.length < 4 && !local.some((i) => i.name.toLowerCase() === item.name.toLowerCase())) local.push(item);
    else notes.push(cap(r));
  });
  const lead = kind === 'coffee' || kind === 'tea' ? 'coffee' : kind === 'dessert' || kind === 'bakery' ? 'light' : 'meal';
  if (food) local.sort((m, n) => Number(role(n) === lead) - Number(role(m) === lead));
  const staples = CATALOGS[kind].items as Item[], instant = staples.filter((i) => !i.carry && !i.perk), carried = staples.filter((i) => i.carry || i.perk);
  let fill = instant;
  if (local.length) {
    fill = !food || local.length >= 3 ? [] : instant.filter((i) => !local.some((l) => role(l) === role(i))).slice(0, 3 - local.length);
    if (food && !fill.length && local.length < 2) fill = instant.slice(1, 2);
  }
  const entry = (item: Item): MenuEntry => ({ item, local: false });
  const board = SNACKS.has(kind) ? boardOf(b as { name?: unknown; brand?: unknown }) : undefined;
  if (board) return { entries: board.map((item) => ({ item, local: true })), notes: [], about: text(b.flavor) };
  return { entries: [...local.map((item) => ({ item, local: true })), ...fill.map(entry), ...carried.map(entry)], notes, about: text(b.flavor) };
}
