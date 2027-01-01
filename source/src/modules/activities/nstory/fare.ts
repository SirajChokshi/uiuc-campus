import type { Item } from '../goods.ts';

export type Fare = 'coffee' | 'iced' | 'boba' | 'bottle' | 'can' | 'burger' | 'sub' | 'wrap' | 'slice' | 'fries' | 'chicken' | 'box' | 'donut' | 'cookie' | 'cone' | 'apple' | 'bar';

const NONE = /^(care|firstaid|bandage|vitamins|checkup|workout|trim$|perk_)/;

const DRINKS: [RegExp, Fare][] = [
  [/boba|bubble|milk tea|taro|thai (iced )?tea/, 'boba'],
  [/water|sports ?drink|gatorade/, 'bottle'],
  [/energy|\bcan\b|spritzer|mocktail/, 'can'],
  [/iced|cold|smoothie|juice|soda|slush|lemonade|horchata|lassi|shake|agua|refresher|frapp|fruit ?tea|punch/, 'iced'],
];
const FOODS: [RegExp, Fare][] = [
  [/granola|protein bar|churro/, 'bar'],
  [/ice cream|gelato|custard|soft serve|scoop|sundae|froyo|frozen yogurt|yogurt|bingsu|dippin|a[cç]a[ií]/, 'cone'],
  [/do(ugh)?nut|bagel|cruller|p[aą]czki/, 'donut'],
  [/pizz|flatbread|calzone|\bpie\b|leftovers/, 'slice'],
  [/cookie|brownie|muffin|pastr|croissant|cake|scone|cinnamon|bread|biscuit|waffle|pretzel|knots|mochi|sweet|dessert|treat|bak|toast|pancake|cr[eê]pe/, 'cookie'],
  [/slice/, 'slice'],
  [/burger|combo meal|slider|patty/, 'burger'],
  [/burrito|wrap|shawarma|shawerma|gyro|taco|quesadilla|tortilla|kebab|kabab|falafel/, 'wrap'],
  [/sandwich|\bsub\b|halfsub|wholesub|hoagie|panini|banh|hot dog|melt|grilled cheese|reuben|po.?boy|torta|cheesesteak/, 'sub'],
  [/tender|wing|nugget|fried chicken|strips|karaage/, 'chicken'],
  [/fries|chips|nacho|popcorn|curds|frit/, 'fries'],
  [/fruit|apple/, 'apple'],
];

const find = (list: [RegExp, Fare][], t: string) => list.find(([re]) => re.test(t))?.[1];

export function fareOf(i: Item): Fare | null {
  if (i.perk || NONE.test(i.id)) return null;
  const id = i.id.toLowerCase(), name = i.name.toLowerCase();
  const drink = /^(tea|drink)\d+$/.test(id) || /^(drip|coldbrew|latte|boba|matcha|fruittea|greentea|soda|lemonade|smoothie|mocktail|slushie|shake|water|energy|study|sportsdrink)$/.test(id);
  if (drink) return /bowl/.test(name) ? 'cone' : find(DRINKS, name) ?? find(DRINKS, id) ?? (/^drink/.test(id) ? 'iced' : 'coffee');
  if (/^(rice|crab|fish|pan) ?cake|rice cake|crab cake/.test(name)) return 'box';
  if (/pizz/.test(name)) return 'slice';
  if (/bowl|salad|soup|ramen|noodle|pho\b|curry|plate|platter|tray|pasta|sushi|rice|cereal|dumpling|hummus|special/.test(name) && !/fries|nacho/.test(name)) return 'box';
  return find(FOODS, name) ?? find(FOODS, id) ?? 'box';
}

export const isDrink = (f: Fare) => f === 'coffee' || f === 'iced' || f === 'boba' || f === 'bottle' || f === 'can';
