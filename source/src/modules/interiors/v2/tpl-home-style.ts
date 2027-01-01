import type { Lamp } from '../character.ts';
import type { KitName } from './tpl-home-stock.ts';

export interface Skin { m: string; c?: number }
const S = (m: string, c?: number): Skin => ({ m, c });
const paint = (c: number) => S('paint', c);

export interface Scheme {
  floor: Skin; wall: Skin; ceil: Skin;
  trim: number;
  dado?: { skin: Skin; top: number; cap: number; stripe?: number };
  feature?: Skin;
  splash?: Skin;
  crown?: boolean;
  casing?: boolean;
  panels?: boolean;
  lamp?: Lamp;
  warm: number;
  power: number;
}

export interface Home {
  name: string;
  models: Partial<Record<KitName, string>>;
  art: string[];
  cookArt: string[];
  bed: Scheme; kitchen: Scheme; bath: Scheme;
}

const WHITE = 0xece8e0, OAK = 0x7a5234, WALNUT = 0x5a3c28;
const arts = (s: string) => s.split(' ').map((a) => `hd_art_${a}`);
const v = (m: string, k: 'a' | 'b') => `hd_var_home_${m}_${k}`;
const flat = S('paint', 0xeeebe4);

export const HOMES: Home[] = [
  {
    name: 'farmhouse',
    models: { queen: v('bed_queen', 'a'), full: v('bed_full', 'a'), dresser: v('dresser', 'a'), rug: v('rug', 'b'), armchair: v('armchair', 'a'), lowTable: v('coffee_table', 'a'), deskChair: v('desk_chair', 'b'), chair: v('dining_chair', 'a') },
    art: arts('home_cove academic_river_valley home_bouquet'), cookArt: arts('cafe_still_life cafe_citrus'),
    bed: { casing: true, floor: S('wood_plank'), wall: paint(0xd9dccf), ceil: flat, trim: WHITE, feature: paint(0x7f9488), dado: { skin: S('wainscot', 0xe6e2d8), top: 1.2, cap: WHITE }, crown: true, warm: 0.85, power: 1.12 },
    kitchen: { casing: true, floor: S('wood_plank'), wall: paint(0xe6e0d0), ceil: flat, trim: WHITE, splash: S('wall_tile', 0xe9e6dc), crown: true, warm: 0.7, power: 1.12 },
    bath: { floor: S('checker_tile'), wall: paint(0xb4c4ae), ceil: flat, trim: WHITE, dado: { skin: S('wall_tile', 0xece6d6), top: 1.2, cap: 0x5c7460 }, warm: 0.95, power: 1.05 },
  },
  {
    name: 'midcentury',
    models: { queen: v('bed_queen', 'b'), full: v('bed_full', 'b'), dresser: v('dresser', 'b'), rug: v('rug', 'a'), armchair: v('armchair', 'b'), lowTable: v('coffee_table', 'b'), deskChair: v('desk_chair', 'a'), chair: v('dining_chair', 'b'), sofa: v('sofa', 'a') },
    art: arts('home_canyon home_monstera home_cranes'), cookArt: arts('cafe_coffee_hills cafe_tulips'),
    bed: { casing: true, floor: S('luxury_vinyl_plank'), wall: paint(0xe4dccd), ceil: flat, trim: WHITE, feature: S('wood_slat'), warm: 0.8, power: 1.12 },
    kitchen: { casing: true, floor: S('luxury_vinyl_plank'), wall: paint(0xe8e3d8), ceil: flat, trim: WHITE, splash: S('wall_tile', 0x8fa3b0), warm: 0.65, power: 1.12 },
    bath: { floor: S('floor_tile', 0x7c6a5a), wall: paint(0xd8c4a4), ceil: flat, trim: 0x6a5440, dado: { skin: S('wall_tile', 0x8aa49a), top: 1.2, cap: 0x4e6a62 }, warm: 0.95, power: 1.05 },
  },
  {
    name: 'traditional',
    models: { rug: v('rug', 'b'), armchair: v('armchair', 'b'), deskChair: v('desk_chair', 'b'), sofa: v('sofa', 'b'), chair: 'com_chair_wood_slat' },
    art: arts('academic_river_valley home_lake_dusk academic_coneflowers'), cookArt: arts('cafe_still_life bar_farm_sunset'),
    bed: { casing: true, floor: S('carpet', 0xa89a86), wall: paint(0xd8c8ae), ceil: flat, trim: OAK, feature: S('wallpaper', 0x8a6a58), dado: { skin: S('wainscot', 0x8a6040), top: 1.2, cap: OAK }, crown: true, warm: 0.9, power: 1.18 },
    kitchen: { casing: true, floor: S('floor_tile', 0xc8b49a), wall: paint(0xe6d8bc), ceil: flat, trim: OAK, splash: S('wall_tile', 0xd8c4a0), crown: true, warm: 0.75, power: 1.12 },
    bath: { floor: S('floor_tile', 0xa88e70), wall: S('wallpaper', 0xc8b090), ceil: flat, trim: OAK, dado: { skin: S('wainscot', 0xe8dcc4), top: 1.15, cap: OAK }, warm: 1, power: 1.08 },
  },
  {
    name: 'coastal',
    models: { queen: v('bed_queen', 'a'), full: v('bed_full', 'b'), dresser: v('dresser', 'b'), rug: v('rug', 'a'), armchair: v('armchair', 'a'), lowTable: v('coffee_table', 'b'), deskChair: v('desk_chair', 'a'), chair: v('dining_chair', 'a') },
    art: arts('home_lake_dusk home_cove academic_ink_mountains'), cookArt: arts('cafe_citrus cafe_berries'),
    bed: { casing: true, floor: S('luxury_vinyl_plank'), wall: paint(0xdfe3e2), ceil: flat, trim: WHITE, feature: paint(0x6f8498), panels: true, crown: true, warm: 0.75, power: 1.12 },
    kitchen: { casing: true, floor: S('floor_tile', 0xc9c4ba), wall: paint(0xe3e6e2), ceil: flat, trim: WHITE, splash: S('wall_tile', 0xdfe6e6), warm: 0.6, power: 1.12 },
    bath: { floor: S('floor_tile', 0xb0a898), wall: paint(0xa8bccb), ceil: flat, trim: WHITE, dado: { skin: S('wall_tile', 0xece8de), top: 1.2, cap: 0x5c7084 }, warm: 0.9, power: 1.05 },
  },
  {
    name: 'terracotta',
    models: { queen: v('bed_queen', 'b'), full: v('bed_full', 'a'), dresser: 'home_dresser', rug: 'home_rug', armchair: 'home_armchair', lowTable: 'home_coffee_table', sofa: v('sofa', 'b') },
    art: arts('home_blush_abstract home_canyon cafe_tulips'), cookArt: arts('cafe_berries cafe_sidewalk'),
    bed: { casing: true, floor: S('wood_plank'), wall: paint(0xe6d9c8), ceil: flat, trim: WHITE, feature: paint(0xb07e66), warm: 0.9, power: 1.14 },
    kitchen: { casing: true, floor: S('quarry_tile'), wall: paint(0xeae0cc), ceil: flat, trim: WALNUT, splash: S('wall_tile', 0xc99a78), warm: 0.8, power: 1.15 },
    bath: { floor: S('floor_tile', 0x9a7c68), wall: paint(0xd8b49a), ceil: flat, trim: WALNUT, dado: { skin: S('wall_tile', 0xe6d6c0), top: 1.2, cap: 0x8a5a44 }, warm: 1, power: 1.05 },
  },
];

export const HOTELS: Home[] = [
  {
    name: 'hotel-navy',
    models: { queen: v('bed_queen', 'a'), full: 'home_bed_full', armchair: v('armchair', 'a'), deskChair: v('desk_chair', 'a'), lowTable: v('coffee_table', 'b'), rug: v('rug', 'a') },
    art: arts('home_lake_dusk academic_ink_mountains home_cove'), cookArt: [],
    bed: { casing: true, floor: S('carpet', 0x9a948a), wall: S('wallpaper', 0xd8d2c6), ceil: flat, trim: WALNUT, feature: S('wallpaper', 0x6c7c92), crown: true, warm: 0.85, power: 1.3 },
    kitchen: HOMES[3].kitchen,
    bath: { floor: S('marble'), wall: paint(0xe2ded6), ceil: flat, trim: 0x6a6a6a, dado: { skin: S('wall_tile', 0xe6e4de), top: 1.4, cap: 0x56647a }, warm: 0.6, power: 1.15 },
  },
  {
    name: 'hotel-walnut',
    models: { queen: v('bed_queen', 'b'), full: v('bed_full', 'a'), armchair: v('armchair', 'b'), deskChair: v('desk_chair', 'b'), rug: 'home_rug', sofa: v('sofa', 'b') },
    art: arts('home_blush_abstract home_cranes home_canyon'), cookArt: [],
    bed: { casing: true, floor: S('carpet', 0xa8957e), wall: S('wallpaper', 0xdccfba), ceil: flat, trim: WALNUT, feature: S('wood_panel'), crown: true, warm: 0.9, power: 1.3 },
    kitchen: HOMES[2].kitchen,
    bath: { floor: S('floor_tile', 0xa89c8c), wall: S('wallpaper', 0xd8ccb8), ceil: flat, trim: 0x5e5248, dado: { skin: S('marble'), top: 1.4, cap: 0x8a7058 }, warm: 0.65, power: 1.15 },
  },
  {
    name: 'hotel-sage',
    models: { full: v('bed_full', 'b'), armchair: 'home_armchair', deskChair: v('desk_chair', 'a'), lowTable: v('coffee_table', 'b'), sofa: v('sofa', 'a') },
    art: arts('academic_coneflowers home_monstera home_cranes'), cookArt: [],
    bed: { casing: true, floor: S('carpet', 0xa39c8e), wall: paint(0xe0dcd2), ceil: flat, trim: WHITE, feature: paint(0x74867a), panels: true, crown: true, warm: 0.8, power: 1.3 },
    kitchen: HOMES[0].kitchen,
    bath: { floor: S('floor_tile', 0x9a9c96), wall: paint(0xe4e2da), ceil: flat, trim: 0x5c605c, dado: { skin: S('wall_tile', 0xa8b8aa), top: 1.4, cap: 0x4e5c52 }, warm: 0.6, power: 1.15 },
  },
];

const tiles = S('ceiling_tile', 0xe2e0da);
const tiled = (floor: Skin, wall: number, tile: number, stripe: number, o: Partial<Scheme> = {}): Scheme =>
  ({ floor, wall: paint(wall), ceil: tiles, trim: 0x4e4c4a, dado: { skin: S('wall_tile', tile), top: 1.6, cap: stripe, stripe }, lamp: 'troffer', warm: 0.45, power: 1.15, ...o });

export const WASHROOMS: Record<string, Scheme[]> = {
  campus: [tiled(S('floor_tile', 0x9c968c), 0xe0d8c6, 0xd6ccb4, 0x8a5a3c), tiled(S('floor_terrazzo', 0xb4aea4), 0xdcdcd4, 0xc8ccc4, 0x3e5468)],
  office: [tiled(S('floor_tile', 0x8a8884), 0xe2e0da, 0xd4d4d0, 0x4a5058, { ceil: flat, lamp: 'recessed' }), tiled(S('floor_terrazzo', 0xa8a6a2), 0xd8d6d0, 0xb8c0c2, 0x5a6a70)],
  clinic: [tiled(S('floor_tile', 0xb0b4b2), 0xe4e6e2, 0xc4d6d4, 0x5a8a90, { warm: 0.4 })],
  works: [tiled(S('floor_tile', 0x8e8c88), 0xd8d6d0, 0xc4c4bc, 0x5c6a5c, { dado: { skin: S('glazed_block', 0xc8c8bc), top: 1.6, cap: 0x5c6a5c, stripe: 0x5c6a5c } })],
  venue: [tiled(S('floor_tile', 0x5e5a56), 0x8a7a6a, 0x5e6e66, 0xb89248, { ceil: flat, lamp: 'recessed', warm: 0.8, power: 1.25 }), tiled(S('checker_tile'), 0xc8b8a0, 0xd8d0c0, 0x7a3a30, { ceil: flat, lamp: 'recessed', warm: 0.75, power: 1.2 })],
  grand: [tiled(S('marble'), 0xe0d6c4, 0xd8d0c0, 0x8a7050, { ceil: flat, lamp: 'recessed', warm: 0.7, crown: true, dado: { skin: S('marble'), top: 1.5, cap: 0x8a7050 } })],
  shared: [tiled(S('floor_tile', 0xa4a098), 0xe2ddd2, 0xc8d4d0, 0x4e6e78, { warm: 0.55 }), tiled(S('floor_tile', 0xa8a090), 0xe4dccc, 0xdcd4c0, 0x6a7a5a, { warm: 0.55 })],
};

export interface Den { models: Partial<Record<KitName, string>>; art: string[]; scheme: Scheme }
const den = (wall: number, panel: number, trim: number, feature?: Skin): Scheme =>
  ({ casing: true, floor: S('wood_plank'), wall: paint(wall), ceil: flat, trim, feature, dado: { skin: S('wainscot', panel), top: 1.0, cap: trim }, crown: true, warm: 0.9, power: 1.2 });
const leather = { deskChair: 'hd_var_acad_chair_conference_a', chair: 'hd_var_acad_chair_library_a', armchair: v('armchair', 'b'), sofa: v('sofa', 'b'), rug: v('rug', 'b'), lowTable: 'home_coffee_table' };
export const DENS: Den[] = [
  { models: leather, art: ['home_portrait', ...arts('academic_river_valley bar_tall_ships')], scheme: den(0x6e8070, 0x7a5234, OAK, S('wood_panel')) },
  { models: { ...leather, sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'hd_var_acad_chair_lounge_a' }, art: arts('bar_tall_ships academic_colonnade home_cove'), scheme: den(0x66768c, 0x6a4630, WALNUT) },
  { models: { ...leather, sofa: v('sofa', 'a'), armchair: v('armchair', 'a'), deskChair: v('desk_chair', 'b'), chair: 'com_chair_wood_slat' }, art: arts('home_bouquet academic_coneflowers home_lake_dusk'), scheme: den(0xd8ccb4, 0xe6e2d8, WHITE, paint(0xa88a78)) },
  { models: { ...leather, chair: 'acad_chair_library' }, art: ['home_portrait', ...arts('bar_farm_sunset academic_star_chart')], scheme: den(0x8e6458, 0x6a4630, WALNUT, S('wood_panel')) },
];
export function denOf(h: Home, i: number): Den {
  const classic = h.name === 'traditional' || h.name === 'farmhouse';
  if (classic) return DENS[h.name === 'farmhouse' ? 2 : i % 2];
  return { models: { bigDesk: 'hd_var_acad_desk_office_a', computer: 'hd_var_acad_monitor_keyboard_a', longTable: 'hd_var_acad_table_group_study_b' }, art: [...arts('academic_ink_mountains academic_star_chart'), ...h.art], scheme: { ...h.bed, wall: paint(0xcfd2c8) } };
}

const changing = (floor: Skin, wall: number, tile: Skin, stripe: number, o: Partial<Scheme> = {}): Scheme =>
  ({ floor, wall: paint(wall), ceil: tiles, trim: 0x4a4a4a, dado: { skin: tile, top: 2.2, cap: stripe, stripe }, splash: S('wall_tile', 0xdfe2e0), lamp: 'troffer', warm: 0.5, power: 1.2, ...o });
export const CHANGING: Record<string, Scheme[]> = {
  team: [changing(S('carpet', 0x3e4c66), 0x2e3e5c, S('wood_panel'), 0xd86a28, { ceil: flat, lamp: 'recessed', feature: paint(0xb0602e), warm: 0.6, power: 1.35 }),
    changing(S('carpet', 0x55585e), 0x3a4a68, S('glazed_block', 0xc8c8c4), 0xd86a28, { ceil: flat, lamp: 'recessed', feature: paint(0xb0602e), warm: 0.6, power: 1.35 })],
  gym: [changing(S('floor_tile', 0x8e9294), 0xdcdcd6, S('wall_tile', 0xc4ccd0), 0x3e5a78, { feature: paint(0x4e6a88) }),
    changing(S('floor_terrazzo', 0xa8a49c), 0xe0dcd2, S('glazed_block', 0xd0c8b4), 0x9a5a34, { feature: paint(0x8a6a50) })],
  crew: [changing(S('floor_tile', 0x7e7e7c), 0xd4d2cc, S('glazed_block', 0xb8b8b0), 0x8a3a30, { feature: paint(0x8a4a40) }),
    changing(S('floor_tile', 0x86888a), 0xd6d8d8, S('glazed_block', 0xb4bcc4), 0x2e3e5c, { feature: paint(0x4a5a74) })],
  clinic: [changing(S('floor_tile', 0xa8acaa), 0xe2e4e0, S('wall_tile', 0xc0d2d0), 0x5a8a90, { warm: 0.45 })],
  staff: [changing(S('floor_tile', 0x94928c), 0xd8d6ce, S('glazed_block', 0xc4c2b6), 0x5c6a5c, { warm: 0.45 })],
  shower: [changing(S('floor_tile', 0x8a8e90), 0xe0e0dc, S('wall_tile', 0xcfd6d8), 0x4e6e78, { dado: { skin: S('wall_tile', 0xcfd6d8), top: 2.3, cap: 0x4e6e78, stripe: 0x4e6e78 } })],
};
