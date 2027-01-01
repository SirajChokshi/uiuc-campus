import type { Building } from '../../core/data.ts';
import type { InteriorRoom } from './api.ts';
import type { Kind } from './kinds.ts';
import type { Fitting } from './looks/shell.ts';

export type Lamp = 'chandelier' | 'ring' | 'drum' | 'pendant' | 'track' | Fitting;
export type Weave = 'damask' | 'diamond' | 'medallion' | 'checker';
export type Setting = 'salon' | 'court' | 'court_stage' | 'foyer' | 'exhibit_hall' | 'art_gallery' | 'mixer' | 'help_desk' | 'reading' | 'commons' | 'promenade' | 'merch' | 'alumni' | 'froyo';

export interface Look {
  floor?: string; wall?: string; ceiling?: string;
  fc?: number; wc?: number; cc?: number;
  weave?: Weave;
  fc2?: number;
  trim?: number; frame?: number; drape?: number; rail?: number; accent?: number;
  wainscot?: number;
  lamp?: Lamp;
  classic?: boolean;
  sconce?: boolean;
  bays?: boolean;
  tall?: boolean;
  stained?: boolean;
  banner?: boolean;
  columns?: boolean;
  signage?: boolean;
  height?: number;
  set?: Setting;
  items?: string[];
}

export const NAVY = 0x13294b, ORANGE = 0xe84a27;
const OAK = 0x6a4428, DARK = 0x4a3020, CREAM = 0xeee6d4;

const UNION_LOUNGE: Look = { classic: true, weave: 'damask', fc: 0x5a2a28, fc2: 0x76503c, wc: 0xa8703c, cc: 0xd8c8a8, trim: 0x5a3a22, frame: CREAM, wainscot: 0x6e4628, lamp: 'chandelier', sconce: true, drape: 0x7c3030, set: 'salon' };
const COFFEE = (accent: number): Look => ({ accent, lamp: 'pendant', trim: DARK, frame: 0x2a2a2c, ceiling: 'painted_plaster', cc: 0x6a5e54, signage: true, items: ['espresso_machine'] });
const MERCH: Look = { accent: NAVY, ceiling: 'exposed_structure', cc: 0x3a3e46, floor: 'luxury_vinyl_plank', lamp: 'track', banner: true, columns: true, set: 'merch', items: ['mannequin'] };

const BUILDINGS: Record<string, [RegExp, Look][]> = {
  illini_union: [
    [/South Lounge#/, { ...UNION_LOUNGE, items: ['grand_piano', 'floor_lamp', 'study_table', 'aquarium', 'fireplace'] }],
    [/(North|President's) Lounge#/, { ...UNION_LOUNGE, items: ['fireplace', 'portrait'] }],
    [/#lounge$/, { ...UNION_LOUNGE, items: ['study_table', 'bookshelf', 'floor_lamp'] }],
    [/#courtyard$/, { height: 6.5, bays: true, trim: CREAM, frame: CREAM, wc: 0x9a6450, fc: 0xb08a60, drape: 0x6a1c24, set: 'court', items: ['communal_table'] }],
    [/Courtyard Cafe Stage#/, { height: 6.5, set: 'court_stage', floor: 'hardwood', fc: 0x4a3828, wall: 'brick', wc: 0x6a4a40, ceiling: 'painted_plaster', cc: 0x3a3634, drape: 0x6a1c24, frame: CREAM }],
    [/^Starbucks#/, COFFEE(0x1e4a3c)],
    [/^Tropical Smoothie/, { ...COFFEE(0xc8402a), floor: 'luxury_vinyl_plank', wc: 0xf0e4c8, cc: 0xe8e0d0 }],
    [/^Just BEE/, { ...COFFEE(0x6a3a78), wc: 0xf2ead8, cc: 0xe8e0d0 }],
    [/Quad Shop#/, MERCH],
    [/Art Gallery#/, { lamp: 'track', trim: 0xd8d6d0, set: 'art_gallery' }],
    [/#illini_rooms$/, { rail: DARK, trim: DARK, frame: DARK, cc: 0xb0aaa0, lamp: 'track', set: 'mixer' }],
    [/#ballroom$/, { classic: true, lamp: 'chandelier', trim: OAK, frame: OAK, rail: OAK, sconce: true }],
    [/#ballroom_union$/, { classic: true, lamp: 'chandelier', drape: 0x8a1c28, trim: CREAM, frame: CREAM, cc: 0xf0e8d8, wainscot: 0, sconce: true }],
    [/^Hotel Front Desk#/, { classic: true, lamp: 'chandelier', wainscot: 0, trim: 0xb8ac94, frame: OAK, items: ['reception_desk'] }],
    [/#lobby$/, { classic: true, lamp: 'drum', wainscot: 0, trim: 0xb8ac94, frame: OAK, set: 'foyer' }],
    [/#corridor$/, { rail: OAK, wainscot: 0, trim: DARK, frame: OAK, lamp: 'drum', set: 'alumni' }],
    [/#concourse$/, { wall: 'painted_plaster', wc: 0xe6e0d4, wainscot: 0, trim: DARK, frame: OAK, accent: NAVY, rail: ORANGE, ceiling: 'painted_plaster', lamp: 'pendant', cc: 0xd8d4cc, set: 'promenade', items: ['atm', 'vending_machine'] }],
    [/Help Desk#/, { set: 'help_desk', accent: NAVY, wainscot: 0, signage: true }],
  ],
  grainger: [
    [/#grand_gallery$/, { height: 7.8, classic: true, ceiling: 'deep_coffer', cc: 0xf0e2c6, fc: 0xc09a6a, lamp: 'ring', tall: true, wainscot: 0, trim: 0xd8c6a4, frame: CREAM, columns: true, banner: true, set: 'reading' }],
    [/#side_gallery$/, { height: 7.8, classic: true, ceiling: 'deep_coffer', cc: 0xeee2c8, weave: 'diamond', fc: 0x662828, fc2: 0x8a6440, lamp: 'drum', tall: true, wainscot: 0, trim: 0xcbb894, frame: CREAM, columns: true, set: 'reading' }],
    [/#walkway$/, { weave: 'medallion', fc: 0x2c5456, fc2: 0x7a7458, wainscot: 0 }],
    [/#group_room$/, { fc: 0x8a7c6a, trim: 0xb89870, wainscot: 0 }],
    [/^1 West Design Space#/, { columns: true, accent: ORANGE, wainscot: 0, fc: 0x5c6470, trim: 0x8a8478, signage: true, set: 'commons' }],
    [/#(lounge|library)$/, { wainscot: 0, fc: 0x666c74, trim: 0x8a8478, frame: 0x6a645c }],
    [/#lobby$/, { wainscot: 0, lamp: 'ring', set: 'foyer' }],
    [/Espresso|Cafe#/, COFFEE(0x6a3424)],
  ],
  foellinger: [
    [/^Stage#/, { height: 13, floor: 'hardwood', fc: 0x3a3028, wall: 'paint', wc: 0x3c3634, ceiling: 'painted_plaster', cc: 0x2a2626, wainscot: 0, trim: 0x1e1c1c, frame: 0x2a2828 }],
    [/#theater$/, { height: 13, classic: true, fc: 0x56545a, wainscot: 0, lamp: 'ring', trim: 0xc8a878, frame: OAK, sconce: true, cc: 0xeee0c4, drape: 0x7a1a22 }],
    [/#lobby$/, { classic: true, lamp: 'drum', wainscot: 0, trim: 0xb09a78, frame: DARK, set: 'foyer', sconce: true }],
  ],
  main_library: [
    [/#grand_reading_room$/, { height: 7.5, classic: true, tall: true, stained: true, fc: 0x7a6c54, cc: 0xe8dcc0, lamp: 'drum', wainscot: 0, trim: DARK, frame: OAK, set: 'reading' }],
    [/Marshall Gallery#/, { classic: true, lamp: 'chandelier', wainscot: 0, trim: 0xb4aa98, frame: OAK, set: 'exhibit_hall' }],
    [/#lobby$/, { classic: true, lamp: 'chandelier', wainscot: 0, trim: 0xb4aa98, frame: OAK, set: 'foyer' }],
    [/#corridor$/, { weave: 'checker', fc: 0xd8d6d0, fc2: 0x6e7074, rail: DARK, wainscot: 0, trim: DARK, frame: DARK, lamp: 'drum', set: 'foyer' }],
    [/#orange_room$/, { fc: 0x3e3e44, rail: OAK, wainscot: 0, frame: OAK, trim: OAK, accent: ORANGE, lamp: 'drum', signage: true, set: 'commons' }],
    [/#library$/, { lamp: 'drum', rail: OAK, wainscot: 0, trim: DARK, frame: OAK }],
  ],
  'Illini Union Bookstore': [
    [/Illini apparel/, { ...MERCH, signage: true }],
    [/^Starbucks#/, COFFEE(0x1e4a3c)],
    [/Tech Zone#/, { accent: NAVY, floor: 'luxury_vinyl_plank', lamp: 'track', trim: DARK, signage: true }],
  ],
  Cocomero: [
    [/#dining$/, { accent: 0xd83a5a, wc: 0xf4eee6, wall: 'painted_plaster', floor: 'luxury_vinyl_plank', ceiling: 'painted_plaster', cc: 0xf2f0ea, trim: 0x3a7a48, frame: 0x2a2a2c, lamp: 'pendant', fc: 0xdcc0a0, signage: true, set: 'froyo' }],
  ],
};

const BRANDS = [0x8a2e2a, 0x24504a, 0x24365e, 0xa85a24, 0x4a3a2e, 0x5a3460];

export function lookOf(b: Pick<Building, 'landmark' | 'name'>, r: InteriorRoom, kind: Kind): Look | undefined {
  const host = [b.landmark, b.name].find((k) => k && Object.hasOwn(BUILDINGS, k));
  const key = `${r.name ?? r.use ?? ''}#${r.finish ?? ''}`;
  let look = host ? BUILDINGS[host].find(([re]) => re.test(key))?.[1] : undefined;
  if (look) {
    if (look.set === 'foyer' && kind !== 'lobby') look = { ...look, set: undefined };
    return look;
  }
  const name = r.tenant || r.name;
  if (!name || r.unit) return undefined;
  const accent = BRANDS[[...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7) % BRANDS.length];
  if (kind === 'cafe' || kind === 'restaurant') return { accent, lamp: 'pendant', ceiling: 'painted_plaster', cc: kind === 'cafe' ? 0x5e544c : 0xcfc4b0, floor: 'luxury_vinyl_plank', rail: OAK, frame: 0x2a2a2c, signage: true };
  if (kind === 'bar') return { accent: 0x3a2420, lamp: 'pendant', ceiling: 'exposed_structure', cc: 0x4a4644, floor: 'hardwood', fc: 0x6e5038, rail: DARK, frame: DARK, signage: true };
  if (kind === 'shop') return { accent, signage: true };
  if (kind === 'counter' && /order/.test(r.kind)) return { accent, lamp: 'pendant', ceiling: 'painted_plaster' };
  return undefined;
}
