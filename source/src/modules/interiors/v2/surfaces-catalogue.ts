import type { Look } from '../character.ts';
import { blend } from './surfaces-tone.ts';
import type { Theme } from './surfaces-trades.ts';

export const STYLES = ['classic', 'modern', 'warm', 'institutional'] as const;
export type Style = (typeof STYLES)[number];
export const ROOM_TYPES = ['office', 'classroom', 'living', 'lobby', 'open_office', 'meeting', 'bedroom', 'lounge', 'corridor', 'clinic', 'dining', 'cafe', 'restroom', 'kitchen',
  'bathroom', 'dorm', 'hotel_room', 'waiting', 'break_room', 'laundry', 'commercial_kitchen', 'lab', 'library', 'lecture',
  'storage', 'workshop', 'event_hall', 'fitness', 'theater', 'shop', 'restaurant', 'worship', 'gallery', 'studio'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export interface Skin {
  mat: string;
  colour?: number;
  variant?: string;
}
export interface Ceiling extends Skin {
  shape: 'flat' | 'grid' | 'beams' | 'coffers' | 'open';
  lamp?: Look['lamp'];
}
export interface Wainscot extends Skin {
  kind: 'kit' | 'band' | 'rail';
  height: number;
  cap: number;
}
export interface FinishSet {
  id: string;
  theme?: Theme;
  keeps?: boolean;
  type: RoomType;
  style: Style;
  floor: Skin;
  walls: Skin;
  accent?: Skin & { kit?: boolean };
  ceiling: Ceiling;
  baseboard: { colour: number; height: number; kit: boolean };
  trim: { colour: number; crown: boolean; frieze?: number;   picture?: number };
  wainscot?: Wainscot;
  inlay?: { border: number; rug?: number };
  palette: { wall: number; accent: number; wood: number; soft: number };
}

const SCHEMES: Record<Style, [number, number, number][]> = {
  classic: [[0xd8cbb0, 0x5f7566, 0x6e4a40], [0xd6c6a8, 0x7a6450, 0x5c6450], [0xd2cbb8, 0x566a7c, 0x74583f], [0xdccfb6, 0x7a6a4c, 0x5a5a68]],
  modern: [[0xdcd8d0, 0x5c7078, 0x77726c], [0xd8d6cc, 0x6f7f6a, 0x7a746c], [0xded6ca, 0x7d7468, 0x80766c], [0xd6d6d2, 0x5e6a80, 0x70706e]],
  warm: [[0xe0d2bc, 0x7c8a6c, 0x9a8670], [0xdccfba, 0xa0705a, 0x9c8a76], [0xdcd4c2, 0x6a8088, 0xa08c74], [0xe2d4b8, 0x8a7a64, 0x94806a]],
  institutional: [[0xd4d2c4, 0x5e7a78, 0x74706a], [0xd8d0be, 0x6c7c60, 0x7c7266], [0xd2d2cc, 0x5c6e84, 0x70706e], [0xdacfb8, 0x6e7a86, 0x7e7264]],
};
const WOOD: Record<Style, number[]> = { classic: [0x6a4630, 0x744c32], modern: [0x9a7654, 0x8a6a4e], warm: [0x8e6644, 0x7e5a3c], institutional: [0x8a6848, 0x7a5c42] };

const WHITE = 0xece8e0, PLASTER = 0xe8e3d8, DARK = 0x4a423c;
const paint = (colour: number): Skin => ({ mat: 'painted_drywall', colour });
const paper = (colour: number): Skin => ({ mat: 'wallpaper', colour });
const block = (colour: number): Skin => ({ mat: 'painted_block', colour });
const carpet = (colour: number, variant?: string): Skin => ({ mat: 'carpet', colour, variant });
const tiles = (colour: number): Skin => ({ mat: 'floor_carpet', colour });
const oak: Skin = { mat: 'wood_plank' }, lvp: Skin = { mat: 'luxury_vinyl_plank' };
const parquet: Skin = { mat: 'wood_plank', variant: 'herringbone_parquet' }, walnut: Skin = { mat: 'wood_plank', variant: 'vinyl_plank_walnut' };
const terrazzo = (colour: number): Skin => ({ mat: 'terrazzo', colour });
const tile = (colour: number, variant?: string): Skin => ({ mat: 'ceramic_tile', colour, variant });
const flat = (lamp?: Look['lamp']): Ceiling => ({ shape: 'flat', mat: 'painted_plaster', colour: PLASTER, lamp });
const grid: Ceiling = { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6, variant: 'acoustic_tegular_panel' };
const beams: Ceiling = { shape: 'beams', mat: 'painted_plaster', colour: 0xdccfb8, lamp: 'drum' };
const deck: Ceiling = { shape: 'open', mat: 'exposed_structure' };
const washable: Ceiling = { shape: 'grid', mat: 'vinyl_ceiling_tile' };
const concrete: Skin = { mat: 'sealed_concrete' }, polished: Skin = { mat: 'polished_concrete' };
const coffers: Ceiling = { shape: 'coffers', mat: 'painted_plaster', colour: 0xe0d6c2, lamp: 'drum' };

type Parts = Omit<FinishSet, 'id' | 'type' | 'style' | 'palette'>;

export function compose(type: RoomType, style: Style, seed: number): FinishSet {
  const n = seed >>> 0, list = SCHEMES[style], [wall, accent, soft] = list[n % list.length], wood = WOOD[style][(n >>> 5) % 2];
  const mid = blend(wall, accent, 0.5), deep = blend(accent, wall, 0.25), alt = (n >>> 9) % 2 === 1;
  const kit: Wainscot = { kind: 'kit', mat: 'wainscot', colour: wood, height: 1.05, cap: wood };
  const band = (colour: number, cap = blend(colour, 0x2a2420, 0.2), height = 0.95): Wainscot => ({ kind: 'band', mat: 'painted_drywall', colour, height, cap });
  const panel = (colour: number, cap = colour): Wainscot => ({ kind: 'band', mat: 'wainscot', colour, height: 1.0, cap });
  const rail = (cap: number): Wainscot => ({ kind: 'rail', mat: 'painted_drywall', colour: wall, height: 0.95, cap });
  const darkBase = { colour: wood, height: 0.16, kit: true }, whiteBase = { colour: WHITE, height: 0.14, kit: false }, greyBase = { colour: DARK, height: 0.11, kit: true };
  const woodTrim = { colour: wood, crown: true }, whiteTrim = { colour: WHITE, crown: true }, plainTrim = { colour: 0x5e5044, crown: false };
  const slats = { mat: 'wood_slat' }, veneer = { mat: 'wood_panel' };

  const parts = ((): Parts => {
    const home = { walls: paint(wall), accent: paint(deep), ceiling: flat(), baseboard: whiteBase, trim: whiteTrim };
    const old = { walls: paint(wall), accent: paint(deep), ceiling: flat(), baseboard: darkBase, trim: woodTrim };
    const work = { walls: paint(wall), accent: paint(deep), ceiling: grid, baseboard: greyBase, trim: plainTrim };
    switch (type) {
      case 'office':
        if (style === 'classic') return { ...old, floor: alt ? oak : carpet(soft), wainscot: rail(wood) };
        if (style === 'warm') return { ...home, floor: lvp, ceiling: flat('recessed'), trim: { colour: WHITE, crown: false } };
        if (style === 'modern') return { ...work, floor: alt ? lvp : tiles(soft), accent: alt ? paint(deep) : veneer, ceiling: flat('recessed') };
        return { ...work, floor: tiles(soft) };
      case 'open_office':
        if (style === 'classic') return { ...old, floor: carpet(soft), ceiling: flat('drum'), trim: { colour: wood, crown: false } };
        if (style === 'warm') return { ...work, floor: lvp, accent: slats, ceiling: flat('recessed') };
        return { ...work, floor: tiles(soft), accent: style === 'modern' ? veneer : paint(deep) };
      case 'meeting':
        if (style === 'classic') return { ...old, floor: alt ? parquet : carpet(soft), walls: paper(wall), wainscot: kit };
        if (style === 'warm') return { ...home, floor: lvp, accent: slats, ceiling: flat('drum'), trim: { colour: WHITE, crown: false } };
        if (style === 'modern') return { ...work, floor: tiles(soft), accent: slats, ceiling: flat('recessed') };
        return { ...work, floor: tiles(soft) };
      case 'classroom':
        if (style === 'classic') return { ...old, floor: alt ? oak : carpet(soft), wainscot: kit };
        if (style === 'warm') return { ...work, floor: lvp, wainscot: band(mid, wood), trim: { colour: wood, crown: false } };
        if (style === 'modern') return { ...work, floor: tiles(soft), wainscot: band(mid, blend(mid, 0x2a2420, 0.25)) };
        return { ...work, walls: block(wall), accent: block(deep), floor: alt ? { mat: 'vinyl_tile', variant: 'vct_soft_checker', colour: 0xb4ab9a } : tiles(soft), wainscot: { ...band(mid), mat: 'painted_block' } };
      case 'living':
        if (style === 'classic') return { ...old, floor: alt ? parquet : oak, wainscot: rail(wood) };
        if (style === 'modern') return { ...home, floor: alt ? walnut : lvp, accent: alt ? paint(deep) : slats, ceiling: flat('recessed'), trim: { colour: WHITE, crown: false } };
        if (style === 'institutional') return { ...home, floor: carpet(blend(soft, 0xb0a290, 0.5)), trim: { colour: WHITE, crown: false } };
        return { ...home, floor: alt ? oak : lvp };
      case 'bedroom':
        if (style === 'classic') return { ...old, floor: oak, wainscot: rail(wood) };
        if (style === 'institutional') return { ...work, floor: lvp, ceiling: flat() };
        return { ...home, floor: alt ? carpet(blend(soft, 0xb8aa98, 0.5)) : lvp, trim: { colour: WHITE, crown: style === 'warm' } };
      case 'lobby':
        if (style === 'classic') return { walls: paper(wall), accent: { ...veneer, kit: true }, floor: alt ? parquet : terrazzo(0xc2b29a), ceiling: coffers, baseboard: darkBase, trim: woodTrim, wainscot: kit };
        if (style === 'warm') return { walls: paint(wall), accent: { ...slats, kit: true }, floor: alt ? oak : terrazzo(0xbfb09a), ceiling: beams, baseboard: darkBase, trim: { colour: wood, crown: false }, wainscot: kit };
        if (style === 'modern') return { walls: paint(wall), accent: { ...veneer, kit: true }, floor: alt ? { mat: 'marble', colour: 0xcfc8bc } : terrazzo(0xb8b0a4), ceiling: flat('recessed'), baseboard: { colour: DARK, height: 0.12, kit: true }, trim: { colour: 0x3e3c3a, crown: false }, wainscot: kit };
        return { ...work, accent: { ...veneer, kit: true }, floor: terrazzo(0xb9ab96), ceiling: flat('recessed'), wainscot: kit };
      case 'lounge':
        if (style === 'classic') return { ...old, floor: carpet(soft, 'carpet_diamond_checker'), walls: paper(wall), ceiling: coffers, wainscot: kit };
        if (style === 'modern') return { ...home, floor: alt ? walnut : carpet(soft), accent: slats, ceiling: flat('drum'), trim: { colour: WHITE, crown: false } };
        if (style === 'institutional') return { ...work, floor: carpet(soft), wainscot: band(mid) };
        return { ...home, floor: alt ? oak : carpet(soft), ceiling: beams, trim: { colour: wood, crown: false } };
      case 'corridor':
        if (style === 'classic') return { ...old, accent: undefined, floor: terrazzo(0xbcae98), wainscot: panel(wood), trim: { colour: wood, crown: false } };
        if (style === 'institutional') return { ...work, accent: undefined, floor: terrazzo(0xb4a894), wainscot: band(mid, wood) };
        return { ...home, accent: undefined, floor: carpet(soft), ceiling: flat('recessed'), trim: { colour: WHITE, crown: false }, wainscot: band(blend(wall, accent, 0.35), wood) };
      case 'clinic':
        return { ...work, floor: lvp, wainscot: band(mid, 0xc8b49a) };
      case 'dining':
        if (style === 'classic') return { ...old, floor: parquet, ceiling: coffers, wainscot: kit };
        if (style === 'institutional') return { ...work, floor: terrazzo(0xb4a690), wainscot: panel(wood) };
        return { ...home, floor: alt ? walnut : oak, accent: slats, ceiling: style === 'warm' ? beams : flat('drum'), trim: { colour: wood, crown: false } };
      case 'cafe':
        return { walls: paint(wall), accent: style === 'modern' ? slats : { mat: 'brick', colour: 0xa8705c }, floor: style === 'classic' ? tile(0xb0a898, 'octagon_dot_mosaic') : alt ? walnut : oak,
          ceiling: style === 'modern' ? { shape: 'flat', mat: 'wood_slat', lamp: 'pendant' } : { ...beams, lamp: 'pendant' }, baseboard: darkBase, trim: { colour: wood, crown: false }, wainscot: style === 'modern' ? undefined : panel(wood) };
      case 'restroom':
        return { floor: tile(blend(soft, 0x8a847c, 0.5), style === 'classic' ? 'octagon_dot_mosaic' : undefined), walls: paint(blend(wall, PLASTER, 0.4)), ceiling: flat('recessed'), baseboard: { colour: 0x6a645e, height: 0.1, kit: false }, trim: plainTrim,
          wainscot: { kind: 'band', mat: 'wall_tile', colour: blend(accent, 0xe8e4dc, 0.55), height: 1.4, cap: blend(accent, 0x2a2420, 0.2) } };
      case 'kitchen':
        return { floor: style === 'institutional' ? tile(0xa89c8a) : lvp, walls: paint(blend(wall, PLASTER, 0.4)), ceiling: style === 'institutional' ? grid : flat('recessed'), baseboard: style === 'institutional' ? greyBase : whiteBase, trim: { colour: WHITE, crown: false } };
      case 'bathroom':
        return { floor: tile(blend(soft, 0xa8a094, 0.6), style === 'classic' ? 'octagon_dot_mosaic' : undefined), walls: paint(blend(wall, accent, 0.12)), ceiling: flat(), baseboard: whiteBase, trim: { colour: WHITE, crown: false },
          wainscot: { kind: 'band', mat: 'wall_tile', colour: 0xe4e0d8, height: 1.2, cap: blend(accent, 0xe4e0d8, 0.3) } };
      case 'dorm':
        return { ...work, walls: style === 'modern' ? paint(wall) : block(wall), accent: style === 'modern' ? paint(deep) : block(deep), floor: alt ? lvp : carpet(blend(soft, 0x9a8e80, 0.4)), ceiling: flat(), wainscot: style === 'modern' ? undefined : { ...band(blend(wall, accent, 0.35)), mat: 'painted_block' } };
      case 'hotel_room':
        return { ...home, walls: paper(wall), accent: alt ? paper(deep) : veneer, floor: carpet(blend(soft, 0x8a7c6e, 0.5), style === 'classic' ? 'carpet_diamond_checker' : undefined), trim: { colour: WHITE, crown: style === 'classic' } };
      case 'waiting':
        if (style === 'classic') return { ...old, floor: carpet(soft), wainscot: kit };
        return { ...work, floor: alt ? carpet(soft) : lvp, ceiling: style === 'institutional' ? grid : flat('recessed'), wainscot: band(mid, wood) };
      case 'break_room':
        return { ...work, floor: lvp, ceiling: style === 'institutional' || style === 'classic' ? grid : flat('recessed') };
      case 'laundry':
        return { floor: tile(0xa39c90), walls: paint(blend(wall, accent, 0.1)), ceiling: style === 'institutional' ? grid : flat(), baseboard: { colour: DARK, height: 0.11, kit: false }, trim: plainTrim, wainscot: band(mid) };
      case 'commercial_kitchen':
        return { floor: { mat: 'quarry_tile' }, walls: { mat: 'wall_tile', colour: 0xe2e0da }, ceiling: washable, baseboard: { colour: 0x5a4a44, height: 0.12, kit: false }, trim: { colour: 0x8a8c8e, crown: false } };
      case 'lab':
        return { ...work, walls: paint(blend(wall, PLASTER, 0.3)), accent: paint(deep), floor: alt ? { mat: 'epoxy', colour: 0x9a968e } : tile(0xa8a294), wainscot: band(mid) };
      case 'library':
        if (style === 'classic') return { ...old, floor: carpet(soft), ceiling: beams, wainscot: kit };
        return { ...home, floor: tiles(soft), accent: slats, ceiling: style === 'institutional' ? grid : flat('drum'), trim: { colour: wood, crown: false } };
      case 'lecture':
        return { floor: tiles(blend(soft, 0x4a4a50, 0.3)), walls: veneer, ceiling: style === 'classic' ? coffers : flat('recessed'), baseboard: darkBase, trim: { colour: wood, crown: style === 'classic' } };
      case 'storage':
        return { floor: concrete, walls: block(0xcfcabe), ceiling: { shape: 'flat', mat: 'painted_plaster', colour: 0xd8d4cc, lamp: 'strip' }, baseboard: { colour: 0x5a5650, height: 0.1, kit: false }, trim: { colour: 0x6a6a68, crown: false } };
      case 'workshop':
        return { floor: concrete, walls: block(0xd0ccc2), ceiling: deck, baseboard: { colour: 0x5a5650, height: 0.1, kit: false }, trim: { colour: 0x6a6a68, crown: false }, wainscot: { kind: 'band', mat: 'painted_block', colour: blend(accent, 0x8a8884, 0.5), height: 1.2, cap: 0x6a6864 } };
      case 'event_hall':
        if (style === 'classic') return { ...old, walls: paper(wall), floor: carpet(soft, 'carpet_diamond_checker'), ceiling: { ...coffers, lamp: 'chandelier' }, wainscot: kit };
        if (style === 'institutional') return { ...work, floor: alt ? oak : carpet(soft), wainscot: kit };
        return { ...home, walls: paper(wall), accent: { ...slats, kit: true }, floor: carpet(soft, 'carpet_diamond_checker'), ceiling: style === 'warm' ? beams : flat('drum'), trim: { colour: wood, crown: false } };
      case 'fitness':
        return { floor: { mat: 'rubber_floor', colour: 0x55575a }, walls: paint(0xd6d4ce), accent: paint(accent), ceiling: { ...deck, lamp: 'linear' }, baseboard: { colour: 0x3a3a3c, height: 0.11, kit: false }, trim: { colour: 0x3a3a3c, crown: false } };
      case 'theater':
        return { floor: carpet(0x6a3a38), walls: style === 'classic' ? paint(0x8a5e50) : { mat: 'acoustic_panel' }, ceiling: style === 'classic' ? { ...coffers, colour: 0xb8a88c } : { shape: 'flat', mat: 'painted_plaster', colour: 0x5a5450, lamp: 'recessed' },
          baseboard: { colour: 0x3a2c26, height: 0.14, kit: false }, trim: { colour: 0x4a3428, crown: style === 'classic' }, wainscot: style === 'classic' ? panel(0x5a3a2a) : undefined };
      case 'shop':
        return { floor: style === 'institutional' ? tile(0xbab2a4) : style === 'modern' ? (alt ? polished : lvp) : alt ? oak : lvp, walls: paint(blend(wall, PLASTER, 0.5)), accent: style === 'classic' ? { mat: 'brick', colour: 0xa8705c } : paint(deep),
          ceiling: style === 'institutional' ? grid : flat('track'), baseboard: greyBase, trim: { colour: 0x3e3c3a, crown: false } };
      case 'restaurant':
        return { floor: style === 'classic' ? parquet : alt ? walnut : oak, walls: paint(blend(wall, accent, 0.25)), accent: style === 'modern' ? slats : { mat: 'brick', colour: 0x9a6450 },
          ceiling: style === 'classic' ? { ...coffers, lamp: 'chandelier' } : style === 'modern' ? { shape: 'flat', mat: 'painted_plaster', colour: 0x6e665e, lamp: 'pendant' } : { ...beams, lamp: 'pendant' }, baseboard: darkBase, trim: woodTrim, wainscot: kit };
      case 'worship':
        return { floor: style === 'classic' ? oak : carpet(blend(soft, 0x7a4a44, 0.4)), walls: paint(0xe0d6c0), accent: style === 'classic' ? paint(0xd2c4a8) : veneer, ceiling: { ...beams, lamp: style === 'classic' ? 'chandelier' : 'drum' }, baseboard: darkBase, trim: woodTrim, wainscot: style === 'classic' ? kit : panel(wood) };
      case 'gallery':
        return { floor: style === 'modern' ? polished : style === 'classic' ? parquet : oak, walls: paint(0xe6e3dc), accent: paint(blend(accent, 0xe6e3dc, 0.2)), ceiling: flat('track'), baseboard: whiteBase, trim: { colour: WHITE, crown: style === 'classic' } };
      case 'studio':
        return { floor: style === 'classic' ? oak : concrete, walls: paint(0xe2dfd8), ceiling: style === 'classic' ? flat('recessed') : { ...deck, lamp: 'strip' }, baseboard: { colour: DARK, height: 0.11, kit: false }, trim: plainTrim };
      default: { const never: never = type; return never; }
    }
  })();
  return { id: `${type}/${style}/${n % list.length}`, type, style, ...parts, palette: { wall, accent, wood, soft } };
}
