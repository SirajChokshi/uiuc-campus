import type { Act, Context } from '../scheme.ts';

const OFFERS: Partial<Record<Act, string>> = { talent: 'Choose a talent', swap: 'Swap offer' };
const COMMON: Partial<Record<Act, string>> = { ...OFFERS, heal: 'Quick heal', activities: 'Activities', map: 'Map', phone: 'Phone', camera: 'Camera' };
const FOOT: Partial<Record<Act, string>> = { ...COMMON, walk: 'Walk', unstick: 'Get unstuck', horn: 'My garage' };

export const SLICES: Record<Context, Partial<Record<Act, string>>> = {
  foot: { ...FOOT, skateboard: 'Skateboard' },
  fight: FOOT,
  skate: { ...COMMON, skateboard: 'Get off', unstick: 'Get unstuck' },
  drive: { ...COMMON, lights: 'Headlights', radio: 'Radio', unstick: 'Reset vehicle' },
  ride: COMMON,
  game: { ...OFFERS, leave: 'Leave', map: 'Map', camera: 'Camera' },
};
