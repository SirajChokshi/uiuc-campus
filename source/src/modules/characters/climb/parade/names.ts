export const PARADE = ['parade_kazoo', 'parade_drum', 'parade_throw', 'parade_wave', 'parade_pompom', 'parade_megaphone', 'parade_score', 'parade_flag'] as const;
export type ParadeAnim = (typeof PARADE)[number];

export const PARADE_ITEMS = {
  kazoo: 'prop_parade_kazoo',
  snare: 'prop_parade_snare',
  stick: 'prop_parade_drumstick',
  megaphone: 'prop_parade_megaphone',
  pompom: 'prop_parade_pompom',
  paddle: 'prop_parade_score_paddle',
  balloon: 'prop_parade_water_balloon',
  flag: 'prop_parade_hand_flag',
} as const;
export type ParadeItem = keyof typeof PARADE_ITEMS;

const NAMES = new Set<string>(PARADE);
export const isParade = (n: string): n is ParadeAnim => NAMES.has(n);

export const THROW = { dur: 1.2, release: 0.6, from: [0.2, 1.75, -0.44] as const };
