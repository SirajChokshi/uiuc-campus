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

export const SHOWN: Record<string, string> = {
  'Choose a talent': 'Talent', 'Swap offer': 'Swap', 'Quick heal': 'Heal', Skateboard: 'Skate', 'Get unstuck': 'Unstick',
  'My garage': 'Garage', Headlights: 'Lights', 'Reset vehicle': 'Reset', 'Call your car': 'My car', 'Recover car': 'Recover',
};
export const MY_CAR = 'My car', RECOVER = 'Recover';
