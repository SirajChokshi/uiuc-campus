import type { XZ } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { rCenter, rectOf } from '../geom.ts';



const FEATURES = 'fireplace escalator balcony mezzanine glass_walls curtain_wall interior_windows lockers benches display_cases mural plants pool stage reception living_wall columns signage_wall wayfinding tiered_seating rugs curtains screens brick_accent arches';
const SIGNATURES = 'stair fountain sculpture trophy_case clock monumental_sign bookcases bar counter column_rows archway rotunda skylight windows_tall stained_glass chandeliers piano scoreboard aquarium seating_steps indoor_trees';
export const WORDS = {
  weave: 'damask diamond medallion checker',
  lamp: 'chandelier ring drum pendant track troffer recessed linear can strip',
  set: 'salon court court_stage foyer exhibit_hall art_gallery mixer help_desk reading commons promenade merch alumni froyo',
  ceilingShape: 'flat coffered beams trusses joists barrel_vault groin_vault dome sloped exposed open_air skylight',
  stair: 'open grand spiral switchback bleacher ramp',
  layout: 'rows clusters perimeter lounge banquet informal open islands',
  density: 'sparse medium dense',
  light: 'warm neutral cool dim bright',
  features: FEATURES,
  feature: `${FEATURES} ${SIGNATURES}`,
  pattern: 'spine loop atrium open cross branching',
  openness: 'open mixed cellular',
  trim: 'historic modern',
  side: 'N NE E SE S SW W NW center',
  from: 'entrance corridor any',
  shape: 'rect L round octagon semicircle',
  enclosed: 'open glass walls',
  accentOn: 'opposite_entrance entrance N E S W floor ceiling',
  on: 'opposite_entrance entrance left right center perimeter ceiling N E S W',
};
export const LOOK_COLORS = ['fc', 'wc', 'cc', 'fc2', 'trim', 'frame', 'drape', 'rail', 'accent', 'wainscot'] as const;
export const LOOK_FLAGS = ['classic', 'sconce', 'bays', 'tall', 'stained', 'banner', 'columns', 'signage'] as const;

export type Roof = 'flat' | 'coffered' | 'beams' | 'trusses' | 'joists' | 'barrel_vault' | 'groin_vault' | 'dome' | 'sloped' | 'exposed' | 'open_air' | 'skylight';
export type StairKind = 'open' | 'grand' | 'spiral' | 'switchback' | 'bleacher' | 'ramp';
export type Arrangement = 'rows' | 'clusters' | 'perimeter' | 'lounge' | 'banquet' | 'informal' | 'open' | 'islands';
export type Mood = 'warm' | 'neutral' | 'cool' | 'dim' | 'bright';
export type Direction = 'opposite_entrance' | 'entrance' | 'left' | 'right' | 'center' | 'perimeter' | 'ceiling' | 'N' | 'E' | 'S' | 'W';

export interface Circulation {
  corridorWidth?: number;
  pattern?: 'spine' | 'loop' | 'atrium' | 'open' | 'cross' | 'branching';
  axis?: XZ;
  mainEntrance?: string;
  openness?: 'open' | 'mixed' | 'cellular';
}
export interface Placement {
  levels: number[];
  side?: string; at?: XZ; from?: 'entrance' | 'corridor' | 'any'; connects?: string[];
  size?: [number, number];
  share?: number; shape?: 'rect' | 'L' | 'round' | 'octagon' | 'semicircle'; count?: number; enclosed?: 'open' | 'glass' | 'walls';
}
export interface Was { id: string; level: number; at: XZ; kind: string; area: number }
export interface Skin { asset?: string; color?: number }
export interface Piece { kind: string; asset?: string; color?: number; count?: number }
export interface Accent { on: 'opposite_entrance' | 'entrance' | 'N' | 'E' | 'S' | 'W' | 'floor' | 'ceiling'; finish?: string; color?: number; asset?: string }
export interface Signature { feature: string; on?: Direction;   size?: [number, number, number]; count?: number; color?: number; color2?: number; finish?: string; asset?: string; text?: string; stair?: StairKind }

export interface Space {
  name: string;
  kinds?: string[]; rooms?: Was[]; tenant?: string; place?: Placement;
  look?: Look;
  surfaces?: Partial<Record<'floor' | 'wall' | 'ceiling', Skin>>;
  ceilingShape?: Roof; spanLevels?: number; stair?: StairKind; light?: Mood;
  furniture?: Piece[]; layout?: Arrangement; density?: 'sparse' | 'medium' | 'dense'; seats?: number;
  signs?: { text: string; color?: number; background?: number }[];
  accents?: Accent[];
  features?: Signature[];
  shared?: boolean;
  derived?: boolean;
}
export interface BuildingLooks { trim?: 'historic' | 'modern'; circulation?: Circulation; spaces: Space[] }

export const MIN_HALL = 2.5;

const BEARINGS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compass(side: string | undefined): XZ | null {
  const i = BEARINGS.indexOf(side ?? '');
  if (i < 0) return null;
  const a = (i * Math.PI) / 4;
  return [Math.round(Math.sin(a) * 1e6) / 1e6 || 0, Math.round(-Math.cos(a) * 1e6) / 1e6 || 0];
}

const CELL = 800;
export function areaOf(polygon: XZ[][]) {
  const [x, z] = rCenter(rectOf(polygon[0]));
  return `${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`;
}
