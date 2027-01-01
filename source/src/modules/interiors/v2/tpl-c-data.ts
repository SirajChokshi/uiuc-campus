
import type { Look } from '../character.ts';

export type Spot = [string, number, number, number];
export interface Layout { from: string; spots: Spot[] }

export const LOUNGES: Layout[] = [
  { from: 'Wymer Hall second floor lounge', spots: [['sofa', 0, 0, 0], ['coffee', 0.05, 1.15, 3], ['top', 0, 1.15, 11], ['arm', -1.4, 1.6, -113], ['arm', 1.4, 1.6, 118]] },
  { from: 'PAR main lobby', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.15, 2], ['top', 0.15, 1.15, 34], ['arm', -1.35, 1.95, -132], ['arm', 1.35, 2.0, 138]] },
  { from: 'Newman Hall main lobby', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.35, 180], ['top', 0, 1.35, 8], ['arm', 1.85, 1.3, 73], ['arm', -1.85, 1.3, -73]] },
  { from: 'The Dean lobby', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.25, 0], ['top', -0.2, 1.25, 17], ['arm', -1.5, 1.55, -102], ['arm', 1.5, 1.55, 102]] },
  { from: 'Talbot Laboratory overlook', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.3, 3], ['top', -0.2, 1.25, 11], ['arm', 1.35, 2.6, 119], ['arm', -1.5, 2.6, -124]] },
];
export const NOOKS: Layout[] = [
  { from: 'Champaign Public Library', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.12, 0], ['top', 0, 1.12, 6], ['arm', -1.4, 1.5, -109]] },
  { from: 'Orpheum', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.2, 0], ['top', -0.25, 1.2, -27], ['arm', 1.55, 1.35, 71]] },
  { from: 'Orpheum', spots: [['sofa', 0, 0, 0], ['coffee', 0, 1.3, 0], ['top', 0, 1.3, 0], ['arm', 1.75, 1.1, 73]] },
];

export const SCREENS: (Layout & { hung: boolean })[] = [
  { from: 'Green Balconies living room', hung: true, spots: [['sofa', 0, 3.0, 180], ['coffee', -0.3, 1.75, 180], ['top', -0.3, 1.75, 0], ['arm', 1.75, 2.5, 117]] },
  { from: '51 E Green St living room', hung: false, spots: [['sofa', 0.1, 3.3, 180], ['coffee', 0.05, 2.05, 0], ['top', 0.05, 2.05, 10], ['arm', 1.7, 2.9, 115]] },
  { from: 'Barton Hall lounge', hung: true, spots: [['sofa', 0, 3.5, 180], ['coffee', 0, 2.2, 180], ['top', 0, 2.2, 170], ['arm', -1.4, 2.1, -76], ['arm', 1.4, 2.5, 56]] },
];

export const FLATS: (Layout & { hung: boolean })[] = [
  { from: '211 E John St living room', hung: false, spots: [['sofa', 0.1, 3.1, 180], ['coffee', 0.1, 1.85, 180], ['top', 0.1, 1.85, 12], ['arm', 1.6, 1.95, 80]] },
  { from: '411 E Healey St living room', hung: true, spots: [['sofa', -0.3, 3.4, 180], ['coffee', -0.3, 2.15, 180], ['top', -0.3, 2.15, 180], ['arm', -1.85, 2.4, -73]] },
];
export const KITCHENS: Record<string, string[]> = {
  john: ['fridge', 'base', 'stove', 'run'],
  healey: ['fridge', 'stove', 'run', 'base'],
  long: ['fridge', 'run', 'stove'],
  mid: ['fridge', 'base', 'stove', 'sink'],
  short: ['fridge', 'sink', 'stove'],
};

export const CLUSTERS: Layout[] = [
  { from: 'Digital Computer Lab study hall', spots: [['table', 0, 0, 0], ['chair', -0.48, 0.88, 177], ['chair', 0.45, -0.82, -1], ['chair', -0.41, -0.88, -6], ['chair', 0.41, 0.9, 172], ['top', -0.45, 0.27, 174], ['top2', 0.45, -0.27, -1], ['top3', 0.68, 0, 69]] },
  { from: 'Wymer Hall upper commons', spots: [['table', 0, 0, 0], ['chair', -0.45, -0.82, -2], ['chair', 0.45, -0.82, 4], ['chair', -0.45, 0.8, 174], ['chair', 0.45, 0.81, -170], ['top', -0.45, -0.27, 0], ['top2', 0.45, 0.27, 176]] },
  { from: 'Buell Hall', spots: [['table', 0, 0, 0], ['chair', -0.5, 0.8, 171], ['chair', 0.46, 0.8, 173], ['chair', -1.17, 0.04, -94], ['chair', -0.49, -0.81, 2], ['chair', 1.22, -0.06, 96], ['top', 0.45, 0.3, 174], ['top2', -0.45, -0.27, 0]] },
];

export const ROWS = {
  noyes: { from: 'Noyes Laboratory 157', pitch: 1.34, seat: 0.9, first: 2.9, teach: 1.45 },
  lincoln: { from: 'Lincoln Hall 1022', pitch: 1.25, seat: 0.86, first: 3.0, teach: 1.4 },
  beckman: { from: 'Beckman Institute', pitch: 1.1, seat: 0.8, first: 2.7, teach: 1.35 },
};

export const DESKS = {
  dean: { off: 1.75, monitor: -0.2, paper: 0.42 },
  lease: { chair: 0.75, turn: 6 },
  island: { from: 'Champaign Public Library', across: 0.8 },
};

const ids = (pre: string, l: string) => l.split(' ').map((s) => `${pre}${s}`);
export const ART = {
  campus: ids('hd_art_academic_', 'river_valley coneflowers star_chart colonnade ink_mountains nebula lecture'),
  home: ids('hd_art_home_', 'cove blush_abstract monstera cranes lake_dusk bouquet canyon good_company'),
  calm: ['hd_art_home_cove', 'hd_art_home_lake_dusk', 'hd_art_home_cranes', 'hd_art_academic_coneflowers', 'hd_art_academic_ink_mountains', 'hd_art_home_bouquet', 'hd_art_cafe_tulips'],
  old: ['hd_art_academic_colonnade', 'hd_art_academic_river_valley', 'hd_art_cafe_still_life', 'hd_art_bar_tall_ships', 'hd_art_bar_farm_sunset', 'hd_hall_framed_print'],
};

export interface Dress { from: string; look: Look; light: number; power: number; accent?: number; }

const OAK = 0x6a4a30, WHITE = 0xeeeae2, GREY = 0x6e6a64;
export const DRESS = {
  lincoln: { from: 'Lincoln Hall', look: { floor: 'carpet_tile', fc: 0x77746f, wc: 0xe6dcc6, ceiling: 'acoustic_tile', trim: OAK, frame: OAK, wainscot: 0x7a5638, lamp: 'troffer' }, light: 0xfef3e4, power: 1.08, accent: 0xcbb894 },
  lincolnClass: { from: 'Lincoln Hall classrooms', look: { floor: 'hardwood', wc: 0xe8e0d0, ceiling: 'acoustic_tile', trim: OAK, frame: OAK, wainscot: 0x7a5638, lamp: 'troffer' }, light: 0xfef3e4, power: 1.1, accent: 0xc9b892 },
  lincolnHall: { from: 'Lincoln Hall corridors', look: { floor: 'terrazzo', wc: 0xeadfc4, ceiling: 'painted_plaster', cc: 0xece6d8, trim: OAK, frame: OAK, wainscot: 0x6e4c32, lamp: 'drum' }, light: 0xfee7c8, power: 1.12 },
  noyes: { from: 'Noyes Laboratory', look: { floor: 'carpet', fc: 0x6e6862, wc: 0xe6e2d8, ceiling: 'acoustic_tile', trim: GREY, frame: 0x5a5650, wainscot: 0, lamp: 'troffer' }, light: 0xfff4e8, power: 1.1, accent: 0x8e9aa6 },
  wassaja: { from: 'Wassaja Hall', look: { floor: 'carpet_tile', fc: 0x6f7278, wc: 0xe4ddcf, ceiling: 'acoustic_tile', trim: GREY, frame: 0x6a6258, wainscot: 0, lamp: 'troffer' }, light: 0xfff0dc, power: 1.08, accent: 0xb9a98c },
  wassajaHall: { from: 'Wassaja Hall main lobby', look: { floor: 'tile_large_light', wc: 0xe8dcc6, ceiling: 'painted_plaster', cc: 0xf0ece4, trim: GREY, frame: 0x5a5650, wainscot: 0, lamp: 'pendant' }, light: 0xffe6c8, power: 1.12 },
  newman: { from: 'Newman Hall', look: { floor: 'tile_large_light', fc: 0xcfc4b0, wc: 0xe8dcc6, ceiling: 'painted_plaster', cc: 0xf2eee6, trim: 0x6e5a48, frame: 0xeeeae2, wainscot: 0, lamp: 'drum' }, light: 0xffe4c4, power: 1.12, accent: 0x5c6680 },
  newmanOffice: { from: 'Newman Hall offices', look: { floor: 'carpet', fc: 0x7a7268, wc: 0xe2d6c0, ceiling: 'acoustic_tile', trim: 0x77726c, frame: WHITE, wainscot: 0, lamp: 'troffer' }, light: 0xffeedd, power: 1.08, accent: 0x7c8698 },
  dean: { from: 'The Dean lobby', look: { floor: 'wood_plank', wc: 0xe2ded6, ceiling: 'painted_plaster', cc: 0xeeeae4, trim: 0x4a4642, frame: 0x3a3a3c, wainscot: 0, lamp: 'pendant' }, light: 0xffdcb8, power: 1.14 },
  deanOffice: { from: 'The Dean leasing office', look: { floor: 'carpet', fc: 0x6a7896, wc: 0xe4e0d8, ceiling: 'painted_plaster', cc: 0xf0eee8, trim: 0x5a5652, frame: WHITE, wainscot: 0, lamp: 'recessed' }, light: 0xffe3c7, power: 1.1, accent: 0x8a96a8 },
  terminal: { from: 'Illinois Terminal service centre', look: { floor: 'terrazzo', wc: 0xe4e0d6, ceiling: 'acoustic_tile', trim: GREY, frame: 0x55585c, wainscot: 0, lamp: 'troffer' }, light: 0xffe8d0, power: 1.12, accent: 0x7e8c98 },
  healey: { from: 'Healey home', look: { floor: 'vinyl_plank_grey', wc: 0xd6d8da, ceiling: 'painted_plaster', cc: 0xf0f0ec, trim: WHITE, frame: WHITE, wainscot: 0, lamp: 'recessed' }, light: 0xffe5c8, power: 1.1, accent: 0xa8b0b4 },
  john: { from: 'John St home', look: { floor: 'luxury_vinyl_plank', wc: 0xdcdad4, ceiling: 'painted_plaster', cc: 0xf0eee8, trim: WHITE, frame: WHITE, wainscot: 0, lamp: 'recessed' }, light: 0xffe6cc, power: 1.1, accent: 0xb4a898 },
  parlour: { from: 'Orpheum and the chapter houses', look: { floor: 'hardwood', wc: 0xdccfb6, ceiling: 'painted_plaster', cc: 0xeee8dc, trim: 0xece6d8, frame: 0xece6d8, wainscot: 0xe4dccb, lamp: 'drum' }, light: 0xffdcb4, power: 1.12, accent: 0x8c9a8a },
  clinic: { from: 'clinic example', look: { floor: 'luxury_vinyl_plank', wc: 0xe2e2da, ceiling: 'acoustic_tile', trim: 0x8a847a, frame: 0x8a6a4c, wainscot: 0, lamp: 'troffer' }, light: 0xfff0e0, power: 1.12, accent: 0x8fa6a0 },
  works: { from: 'workshop example', look: { floor: 'polished_concrete', wall: 'painted_block', wc: 0xd8d6d0, ceiling: 'acoustic_tile', trim: GREY, frame: 0x55585c, wainscot: 0, lamp: 'troffer' }, light: 0xfff4e8, power: 1.1 },
  formal: { from: 'Lincoln Hall offices', look: { floor: 'hardwood', wc: 0xe4dccb, ceiling: 'painted_plaster', cc: 0xeee8dc, trim: 0x5a3a24, frame: 0x5a3a24, wainscot: 0x6a4630, lamp: 'drum' }, light: 0xffe6c8, power: 1.12, accent: 0x7e8a78 },
  bank: { from: 'bank example', look: { floor: 'marble', wc: 0xe6e0d4, ceiling: 'painted_plaster', cc: 0xf0ece4, trim: 0x5a3a24, frame: 0x5a3a24, wainscot: 0x6a4630, lamp: 'drum' }, light: 0xffe8cc, power: 1.12 },
  studio: { from: 'studio example', look: { floor: 'polished_concrete', wc: 0xe8e6e0, ceiling: 'painted_plaster', cc: 0xeeece8, trim: 0x3a3a3c, frame: 0x3a3a3c, wainscot: 0, lamp: 'linear' }, light: 0xfff0e0, power: 1.12, accent: 0x8a9aa8 },
  gallery: { from: 'gallery example', look: { floor: 'wood_plank', wc: 0xeeebe6, ceiling: 'painted_plaster', cc: 0xf0eeea, trim: 0x8a847a, frame: 0x3a3a3c, wainscot: 0, lamp: 'track' }, light: 0xfff0e0, power: 1.12 },
  barn: { from: 'farm example', look: { floor: 'concrete', wall: 'painted_block', wc: 0xd8ccb4, ceiling: 'acoustic_tile', trim: 0x6a4a30, frame: 0x6a4a30, wainscot: 0, lamp: 'troffer' }, light: 0xffecd4, power: 1.1 },
} satisfies Record<string, Dress>;
