import type { Ped } from '../../pedestrians/api.ts';
import type { Temper } from '../../pedestrians/entry-lend/api.ts';

const ROWDY = /(^|[^a-z])(bar|pub|tavern|brewery|brewhouse|nightclub|night_club|saloon|taproom|beer_garden|dance_floor)([^a-z]|$)/;
const SOFT = /(coffee|juice|salad|snack|sushi|espresso|smoothie|milk|oyster|noodle|ramen|tea|oxygen|cereal|yogurt|raw|poke|candy|chocolate|nails?|brow|lash|blow[ _]?dry|granola|protein|waffle|donut|dessert|taco|burrito|boba)[ _]bar|bar[- ]?b[- ]?q/;
const MEEK = /^(library|worship|clinic|lecture|theater|computer_lab|classroom)$/;
const LIVELY = /^(gym|fitness|game_room|dorm|lounge|ballroom)$/;

export function isBar(...names: (string | undefined)[]) {
  const s = names.filter(Boolean).join(' ').toLowerCase();
  return ROWDY.test(s) && !SOFT.test(s);
}

export function temperIn(kind: string, bar: boolean): Temper {
  if (bar || kind === 'bar') return 'rowdy';
  return MEEK.test(kind) ? 'meek' : LIVELY.test(kind) ? 'lively' : 'usual';
}

export const walks = (ped: Ped) => !!(ped as { npc?: { actor?: unknown } | null }).npc?.actor;
