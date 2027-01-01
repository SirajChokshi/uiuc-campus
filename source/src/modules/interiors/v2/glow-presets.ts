import type { Kind } from '../kinds.ts';

export interface GlowPreset {
    pool: number;
    spacing: number;
    accent: 'seating' | 'desk' | 'counter' | 'none';
}
const P = (pool: number, spacing: number, accent: GlowPreset['accent']): GlowPreset => ({ pool, spacing, accent });

export const GLOW_PRESETS = {
  office: P(0.6, 3.2, 'desk'), classroom: P(0.5, 3.2, 'none'), living: P(0.8, 3.6, 'seating'), lobby: P(0.8, 5, 'seating'),
  bedroom: P(0.8, 4, 'desk'), kitchen: P(0.6, 2.6, 'counter'), bath: P(0.5, 2.6, 'none'), corridor: P(0.65, 4, 'none'),
  meeting: P(0.65, 4, 'seating'), lounge: P(0.9, 4, 'seating'), dining: P(0.9, 3.6, 'seating'), library: P(0.7, 4, 'desk'),
  worship: P(0.8, 6, 'none'), shop: P(0.55, 4.5, 'counter'), clinical: P(0.45, 3.2, 'none'), sport: P(0.5, 4.5, 'none'),
  utility: P(0.6, 4.5, 'none'), moody: P(0.7, 4.5, 'seating'),
} satisfies Record<string, GlowPreset>;

const BY_KIND: Record<Kind, keyof typeof GLOW_PRESETS> = {
  office: 'office', open_office: 'office', bank: 'office', mailroom: 'office',
  classroom: 'classroom', lecture: 'classroom', computer_lab: 'classroom', studio: 'classroom',
  living: 'living', apartment: 'living', hall: 'living', dining_room: 'living',
  bedroom: 'bedroom', dorm: 'bedroom', kitchen: 'kitchen', bathroom: 'bath', restroom: 'bath', laundry: 'bath',
  lobby: 'lobby', concourse: 'lobby', corridor: 'corridor', stairs: 'corridor', elevator: 'corridor',
  meeting: 'meeting', lounge: 'lounge', game_room: 'lounge', music: 'lounge', ballroom: 'lounge',
  cafe: 'dining', restaurant: 'dining', dining: 'dining', library: 'library', worship: 'worship',
  shop: 'shop', salon: 'shop', counter: 'shop', gallery: 'shop',
  lab: 'clinical', clinic: 'clinical', kitchen_pro: 'clinical',
  gym: 'sport', fitness: 'sport', locker: 'sport', stands: 'sport',
  storage: 'utility', workshop: 'utility', garage: 'utility', mechanical: 'utility', reserved: 'utility',
  bar: 'moody', theater: 'moody',
};

export const presetFor = (kind: Kind): GlowPreset => GLOW_PRESETS[BY_KIND[kind] ?? 'office'];
