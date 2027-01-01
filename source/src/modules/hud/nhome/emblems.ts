import { SIGNS, signOf } from '../../activities/nhome/signs.ts';

export const EMBLEMS: Record<string, string> = {
  ...SIGNS,
  bed: 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6M7 9.5a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6z',
};

type Rule = [RegExp, string, string];
const CARE = '#d98cc0', FIT = '#e3a64a', EAT = '#e08a4f';

export const EMBLEM_RULES: Rule[] = [
  [/^(salon|barber|barbershop|hairdresser|hair salon|beauty|beauty salon|spa)$/, 'scissors', CARE],
  [/^(gym|fitness)$/, 'dumbbell', FIT],
  [/^(fast|burrito|noodles|asian|mediterranean|fresh|bbq)$/, 'food', EAT],
  [/^(apparel|electronics)$/, 'bag', '#7fb3c8'],
];

interface Style { icon: string; color: string; glyph?: string }
const style = (icon: string, color: string): Style => ({ icon, color, glyph: undefined });
const NONE = style('dot', '#c9d1dc');
const SETTLED = new Set(['office', 'apartments', 'auto']);

export function businessStyle(cat: string, sub: string | undefined, name: string, guess: (s?: string) => Style): Style {
  const what = `${sub ?? ''} ${name}`.toLowerCase();
  switch (cat) {
    case 'salon':
      if (/tattoo|piercing/.test(what)) return style('star', CARE);
      if (/tanning/.test(what)) return style('sun', CARE);
      return /nail|massage|\bspa\b|lash|brow|aesthetic/.test(what) && !/hair|barber/.test(what) ? style('person', CARE) : style('scissors', CARE);
    case 'hotel': return style('bed', '#9fb4cc');
    case 'liquor': return style('drink', '#c77db0');
    case 'entertainment': return style(/music/.test(what) ? 'music' : /photo/.test(what) ? 'camera' : 'star', '#7fb3c8');
    default: {
      if (SETTLED.has(cat)) return NONE;
      const own = guess(cat);
      if (own.icon !== 'dot') return own;
      const said = guess(sub);
      return said.icon === 'home' || (cat === 'service' && said.icon === 'car') ? NONE : said;
    }
  }
}

export const groundIcon = (kind: string | undefined, sport: string | undefined) => (sport || kind === 'pitch' ? 'trophy' : undefined);

const ACTIVITIES: Record<string, string> = {
  errand_parcel: 'box', parcel_favor: 'box', riddle_quest: 'search', treasure_quest: 'gem', stunt_challenge: 'car',
  parade_escort: 'car', ride_request: 'car', driving_school: 'car', club_fair: 'person', skate_session: 'bolt',
};
export const activityEmblem = (kind: string | undefined) => (kind ? signOf(kind) ?? (Object.hasOwn(ACTIVITIES, kind) ? ACTIVITIES[kind] : undefined) : undefined);
