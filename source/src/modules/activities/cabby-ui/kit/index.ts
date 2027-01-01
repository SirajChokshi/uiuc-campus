import type { Color } from '../../../hud/phone-os/api.ts';
import type { GigCategory, RideTier } from '../../cabby-core/api.ts';

export { svg } from './art.ts';
export { carArt } from './cars.ts';
export { CABBY_ICON, GIGS_ICON } from './icons.ts';
export { scroller, stage } from './layout.ts';
export { bars, face, figure, legs, rating } from './parts.ts';

export const BRAND = '#a8e63a';
export const GIG_BRAND = '#ff6a2b';

export const TIERS: Record<RideTier, { name: string; short: string; color: Color }> = {
  standard: { name: 'Cabby', short: 'Cabby', color: 'ink' },
  comfort: { name: 'Cabby Comfort', short: 'Comfort', color: 'blue' },
  xl: { name: 'Cabby XL', short: 'XL', color: 'indigo' },
  premier: { name: 'Cabby Premier', short: 'Premier', color: 'purple' },
};

export const CATEGORIES: Record<GigCategory, { name: string; glyph: string; color: Color }> = {
  delivery: { name: 'Delivery', glyph: 'bag', color: 'orange' },
  moving: { name: 'Moving', glyph: 'box', color: 'brown' },
  errand: { name: 'Errands', glyph: 'list', color: 'blue' },
  driving: { name: 'Driving', glyph: 'steering', color: 'teal' },
  service: { name: 'Shifts', glyph: 'shield', color: 'red' },
  other: { name: 'Other', glyph: 'briefcase', color: 'gray' },
};
