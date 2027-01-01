
import type { SpeciesId } from '../species.ts';

export const LEAVES = ['oak', 'maple', 'oval', 'heart', 'ginkgo', 'locust', 'spruce', 'pine'] as const;
export type Leaf = (typeof LEAVES)[number];
export const BARKS = ['oak', 'maple', 'elm', 'pine', 'sycamore', 'smooth', 'cypress', 'ginkgo'] as const;
export type Bark = (typeof BARKS)[number];

export interface Kind {
  id: string;
  name: string;
  sci: string;
  cls: SpeciesId;
  h: number;
  w: number;
  spread: number; girth: number; clear: number; leader: number;
  waist: number; foot: number; cone: number;
  limbs: number; rise: number; bend: number; gnarl: number;
  lobe: number; flat: number; fill: number; density: number;
  card: number;
  blade?: number;
  droop?: number;
  leaf: Leaf; bark: Bark;
  pale?: boolean;
  green: number;
  whorls?: number;
  evergreen?: boolean;
  stems?: number;
  rank: number;
  seed?: number;
}

type Base = Omit<Kind, 'id' | 'name' | 'sci' | 'h' | 'w' | 'rank' | 'green'>;
const OAK: Base = { cls: 'oak', spread: 0.46, girth: 0.022, clear: 0.24, leader: 0.8, waist: 0.42, foot: 0.75, cone: 0, limbs: 9, rise: 0.45, bend: 0.2, gnarl: 0.22, lobe: 2.6, flat: 0.8, fill: 0.8, density: 1, card: 1.7, leaf: 'oak', bark: 'oak' };
const MAPLE: Base = { cls: 'maple', spread: 0.38, girth: 0.019, clear: 0.22, leader: 0.85, waist: 0.38, foot: 0.75, cone: 0.05, limbs: 10, rise: 0.6, bend: 0.25, gnarl: 0.1, lobe: 2.3, flat: 0.85, fill: 0.95, density: 1.15, card: 1.6, leaf: 'maple', bark: 'maple' };
const ELM: Base = { ...OAK, cls: 'elm', spread: 0.44, girth: 0.021, clear: 0.32, leader: 0.28, waist: 0.7, foot: 0.45, limbs: 5, rise: 0.95, bend: -0.8, gnarl: 0.1, lobe: 2.5, flat: 0.85, fill: 0.85, density: 1, droop: 0.5, leaf: 'oval', bark: 'elm' };
const LOCUST: Base = { ...OAK, cls: 'locust', spread: 0.44, girth: 0.02, clear: 0.3, leader: 0.55, waist: 0.55, foot: 0.7, limbs: 6, rise: 0.6, bend: -0.05, gnarl: 0.2, lobe: 2.6, flat: 0.6, fill: 0.85, density: 0.8, card: 1.5, leaf: 'locust', bark: 'elm' };
const GINKGO: Base = { ...MAPLE, cls: 'ginkgo', spread: 0.32, leader: 0.95, waist: 0.3, cone: 0.65, limbs: 13, rise: 0.45, gnarl: 0.15, lobe: 1.6, fill: 0.95, density: 1.15, card: 1.2, leaf: 'ginkgo', bark: 'ginkgo' };
const SMALL: Base = { ...OAK, cls: 'redbud', spread: 0.52, girth: 0.022, clear: 0.3, leader: 0.38, waist: 0.5, foot: 0.75, limbs: 5, rise: 0.6, bend: 0.1, gnarl: 0.2, lobe: 1.1, flat: 0.8, fill: 0.95, density: 1.1, card: 0.85, leaf: 'oval', bark: 'smooth' };
const CONIFER: Base = { ...OAK, cls: 'spruce', spread: 0.26, girth: 0.018, clear: 0.06, leader: 1, waist: 0.12, foot: 0.9, cone: 1, limbs: 0, rise: 0.2, bend: 0.1, gnarl: 0.05, lobe: 1.2, flat: 0.7, card: 1.5, leaf: 'spruce', bark: 'pine', whorls: 20, evergreen: true };
const PINE: Base = { ...CONIFER, cls: 'pine', spread: 0.3, girth: 0.018, clear: 0.22, waist: 0.35, foot: 0.8, cone: 0.6, rise: 0.3, bend: 0.3, gnarl: 0.12, lobe: 1.9, flat: 0.7, card: 1.6, leaf: 'pine', whorls: 13, density: 1.1 };

const BLADE: Record<string, number> = { sugar_maple: 0.16, red_maple: 0.14, sweetgum: 0.145, linden: 0.11, sycamore: 0.2, red_oak: 0.18, bur_oak: 0.19, american_elm: 0.145, hackberry: 0.13, ginkgo: 0.1, crabapple: 0.09, redbud: 0.1 };
const k = (b: Base, id: string, name: string, sci: string, h: number, w: number, rank: number, green: number, o: Partial<Kind> = {}): Kind => ({ ...b, id, name, sci, h, w, rank, green, blade: BLADE[id], ...o });
const young = (lobe: number, card: number, o: Partial<Kind> = {}): Partial<Kind> => ({ leader: 0.92, girth: 0.017, cone: 0.25, lobe, card, seed: 2, ...o });

export const KINDS: Kind[] = [
  k(OAK, 'red_oak', 'Northern red oak', 'Quercus rubra', 19, 0.035, 0, 0x445a28, { lobe: 2.8, card: 1.9 }),
  k(OAK, 'red_oak', 'Northern red oak', 'Quercus rubra', 25, 0.03, 2, 0x425828, { spread: 0.4, girth: 0.021, clear: 0.3, waist: 0.48, limbs: 9, lobe: 3.4, card: 2.0, seed: 9 }),
  k(OAK, 'bur_oak', 'Bur oak', 'Quercus macrocarpa', 18, 0.025, 1, 0x455c28, { spread: 0.52, girth: 0.028, clear: 0.22, leader: 0.6, limbs: 7, rise: 0.3, gnarl: 0.32, lobe: 3, card: 2, fill: 0.75, seed: 3 }),
  k(OAK, 'red_oak', 'Northern red oak', 'Quercus rubra', 11, 0.03, 2, 0x465e2a, young(1.8, 1.3, { spread: 0.4 })),
  k(OAK, 'sycamore', 'American sycamore', 'Platanus occidentalis', 23, 0.02, 2, 0x4c6228, { clear: 0.26, leader: 0.75, girth: 0.024, limbs: 8, rise: 0.5, lobe: 3.4, card: 2.3, fill: 0.7, density: 0.9, leaf: 'maple', bark: 'sycamore', pale: true, seed: 5 }),
  k(OAK, 'red_oak', 'Northern red oak', 'Quercus rubra', 7, 0.03, 1, 0x465e2a, young(1.2, 0.9, { spread: 0.36, clear: 0.4, seed: 11 })),

  k(MAPLE, 'sugar_maple', 'Sugar maple', 'Acer saccharum', 18, 0.035, 0, 0x48602a, { lobe: 2.7, card: 1.8 }),
  k(MAPLE, 'sugar_maple', 'Sugar maple', 'Acer saccharum', 25, 0.035, 2, 0x465e2a, { spread: 0.36, clear: 0.3, waist: 0.45, lobe: 3.2, card: 1.9, seed: 8 }),
  k(MAPLE, 'red_maple', 'Red maple', 'Acer rubrum', 14, 0.045, 1, 0x465c2a, { spread: 0.36, leader: 0.7, rise: 0.7, limbs: 8, cone: 0.15, seed: 4 }),
  k(MAPLE, 'linden', 'Littleleaf linden', 'Tilia cordata', 12, 0.03, 2, 0x3f5524, { spread: 0.34, clear: 0.22, leader: 0.92, waist: 0.3, cone: 0.4, rise: 0.55, bend: -0.2, lobe: 1.8, card: 1.35, fill: 1, density: 1.25, droop: 0.25, leaf: 'heart', seed: 6 }),
  k(MAPLE, 'sweetgum', 'Sweetgum', 'Liquidambar styraciflua', 15, 0.02, 3, 0x405a24, { spread: 0.3, leader: 0.96, waist: 0.3, cone: 0.45, limbs: 13, rise: 0.45, lobe: 2, fill: 0.8, bark: 'elm', seed: 7 }),
  k(MAPLE, 'red_maple', 'Red maple', 'Acer rubrum', 7, 0.04, 1, 0x485e2a, young(1.2, 0.9, { spread: 0.34, clear: 0.4, cone: 0.3, seed: 12 })),
  k(MAPLE, 'sugar_maple', 'Sugar maple', 'Acer saccharum', 16, 0.03, 2, 0x4a612b, { spread: 0.42, leader: 0.7, limbs: 8, gnarl: 0.18, lobe: 2.5, card: 1.7, fill: 0.9, seed: 21 }),

  k(ELM, 'american_elm', 'American elm', 'Ulmus americana', 19, 0.015, 0, 0x485e28, { leader: 0.3, lobe: 2.8, card: 1.9 }),
  k(ELM, 'hackberry', 'Common hackberry', 'Celtis occidentalis', 16, 0.02, 1, 0x4c602a, { leader: 0.5, bend: -0.35, waist: 0.58, droop: 0.3, gnarl: 0.18, card: 1.7, seed: 3 }),
  k(ELM, 'hackberry', 'Common hackberry', 'Celtis occidentalis', 7, 0.015, 2, 0x4c602a, young(1.2, 0.9, { spread: 0.36, clear: 0.4, bend: 0, droop: 0.1, seed: 13 })),

  k(GINKGO, 'ginkgo', 'Ginkgo', 'Ginkgo biloba', 10, 0.012, 0, 0x56702e),
  k(GINKGO, 'ginkgo', 'Ginkgo', 'Ginkgo biloba', 7.5, 0.01, 2, 0x56702e, { spread: 0.27, clear: 0.38, card: 0.95, lobe: 1.3, seed: 15 }),

  k(LOCUST, 'honeylocust', 'Thornless honeylocust', 'Gleditsia triacanthos', 14, 0.04, 0, 0x54692e),
  k(LOCUST, 'black_walnut', 'Black walnut', 'Juglans nigra ash walnut coffeetree', 17, 0.015, 2, 0x4e6228, { spread: 0.38, leader: 0.7, limbs: 8, flat: 0.8, lobe: 2.6, card: 1.9, density: 0.95, seed: 5 }),
  k(LOCUST, 'honeylocust', 'Thornless honeylocust', 'Gleditsia triacanthos', 7.5, 0.03, 1, 0x54692e, young(1.3, 1.0, { spread: 0.4, clear: 0.4, limbs: 6, seed: 14 })),
  k(LOCUST, 'honeylocust', 'Thornless honeylocust', 'Gleditsia triacanthos', 13, 0.03, 2, 0x56692e, { spread: 0.48, leader: 0.4, limbs: 5, gnarl: 0.28, seed: 22 }),

  k(CONIFER, 'norway_spruce', 'Norway spruce', 'Picea abies fir hemlock', 13, 0.03, 0, 0x34482c, { bend: -0.25, droop: 0.45 }),
  k(CONIFER, 'blue_spruce', 'Colorado blue spruce', 'Picea pungens', 11, 0.015, 1, 0x4a5c56, { spread: 0.27, rise: 0.3, bend: 0.15, card: 1.2, whorls: 22, seed: 3 }),

  k(PINE, 'white_pine', 'Eastern white pine', 'Pinus strobus', 19, 0.045, 0, 0x42583a),
  k(PINE, 'white_pine', 'Eastern white pine', 'Pinus strobus', 11, 0.035, 1, 0x46603c, { spread: 0.32, clear: 0.14, waist: 0.2, cone: 0.85, whorls: 13, card: 1.3, lobe: 1.3, seed: 4 }),

  k(SMALL, 'crabapple', 'Flowering crabapple', 'Malus crabapple pear plum cherry serviceberry', 6.5, 0.07, 0, 0x465c28),
  k(SMALL, 'redbud', 'Eastern redbud', 'Cercis canadensis dogwood', 6.5, 0.025, 1, 0x4e642a, { stems: 3, clear: 0.25, girth: 0.016, spread: 0.58, flat: 0.7, gnarl: 0.28, leaf: 'heart', seed: 3 }),

  k({ ...CONIFER, cls: 'cypress', spread: 0.27, girth: 0.022, clear: 0.16, waist: 0.2, cone: 0.7, rise: 0.3, bend: 0.05, gnarl: 0.1, card: 1.5, whorls: 18, leaf: 'locust', bark: 'cypress', density: 1, evergreen: false }, 'bald_cypress', 'Bald cypress', 'Taxodium distichum', 17, 0.02, 0, 0x546c30),
];

export type RGB = [number, number, number];
export const linear = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const rgb = (hex: number): RGB => [linear(hex >> 16), linear((hex >> 8) & 255), linear(hex & 255)];

export interface AtlasInfo {
  version: number;
  leaves: Record<Leaf, { cell: number; cover: number[]; mean: RGB }>;
  bark: Record<Bark, { cell: number; mean: RGB; relief: string }>;
}
