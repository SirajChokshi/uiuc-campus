import { underfoot } from '../../../core/paved-floors.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../homes/api.ts';
import type { InteriorLayout, InteriorRoom } from '../../interiors/api.ts';
import type {} from '../../render/api.ts';

export type Ground = 'paving' | 'grass' | 'dirt' | 'gravel' | 'wet' | 'wood' | 'tile' | 'carpet' | 'metal' | 'snow' | 'water';
export type Stuff = 'wall' | 'car' | 'wood' | 'tree' | 'hedge' | 'fence' | 'post' | 'hollow' | 'plastic' | 'soft';

export const clamp = (v: number, a = 0, b = 1) => (v > a ? (v < b ? v : b) : a);

export type Cue = readonly [string, number, number?, number?];

export interface Floor {
  loop: string; gain: number; tone: number;
  scuff: string; grain: string; step: string;
  give: number;
  rough: number;
  dust?: string; dusty: number;
  bits?: string;
}

export const FLOORS: Record<Ground, Floor> = {
  paving: { loop: 'road_sand', gain: 1.15, tone: 1.35, scuff: 'scuff_hard', grain: 'stride_push', step: 'step_concrete', give: 0, rough: 1, dust: '#b8b2a8', dusty: 0.35 },
  grass: { loop: 'road_grass', gain: 1.3, tone: 1.25, scuff: 'scuff_soft', grain: 'stride_soft', step: 'step_grass', give: 0.8, rough: 0.6, dust: '#a29470', dusty: 0.3, bits: '#5a6e36' },
  dirt: { loop: 'skid_dirt', gain: 0.95, tone: 1.05, scuff: 'scuff_loose', grain: 'stride_loose', step: 'step_dirt', give: 0.5, rough: 0.85, dust: '#ad9d86', dusty: 1, bits: '#62503f' },
  gravel: { loop: 'road_gravel', gain: 1.05, tone: 1.2, scuff: 'scuff_loose', grain: 'step_gravel', step: 'step_gravel', give: 0.35, rough: 1.3, dust: '#b3aea4', dusty: 0.8, bits: '#95918a' },
  wet: { loop: 'road_wet', gain: 1.25, tone: 1.1, scuff: 'puddle_splash', grain: 'step_wet', step: 'step_wet', give: 0.1, rough: 0.7, dusty: 0 },
  wood: { loop: 'road_sand', gain: 1, tone: 0.9, scuff: 'scuff_hard', grain: 'step_wood', step: 'step_wood', give: 0.15, rough: 0.8, dusty: 0 },
  tile: { loop: 'speed_wind', gain: 1, tone: 1.5, scuff: 'scuff_hard', grain: 'step_tile', step: 'step_tile', give: 0, rough: 0.5, dusty: 0 },
  carpet: { loop: 'speed_wind', gain: 0.9, tone: 1.1, scuff: 'scuff_soft', grain: 'stride_cloth', step: 'step_carpet', give: 0.7, rough: 0.45, dusty: 0 },
  metal: { loop: 'road_sand', gain: 1, tone: 1.5, scuff: 'scuff_hard', grain: 'step_metal', step: 'step_metal', give: 0, rough: 1.1, dusty: 0 },
  snow: { loop: 'skid_snow', gain: 1, tone: 1.1, scuff: 'scuff_soft', grain: 'stride_soft', step: 'step_grass', give: 0.8, rough: 0.5, dust: '#f2f5f8', dusty: 0.8 },
  water: { loop: 'road_wade', gain: 0.8, tone: 1.1, scuff: 'splash', grain: 'step_water', step: 'step_water', give: 1, rough: 0.6, dusty: 0 },
};

const WORDS: [RegExp, Ground][] = [
  [/water|creek|pond|pool|shallow/, 'water'],
  [/wet|puddle|damp/, 'wet'],
  [/snow/, 'snow'],
  [/carpet|rug|fabric|cork|tatami/, 'carpet'],
  [/gravel|pebble|ballast|crushed|cinder/, 'gravel'],
  [/woodchip|bark|dirt|mud|soil|earth|mulch|unpaved|clay|sand(?!stone)|^ground$|field/, 'dirt'],
  [/wood|parquet|plank|deck|laminate|timber|maple|oak/, 'wood'],
  [/metal|steel|grate|iron/, 'metal'],
  [/tile|terrazzo|marble|ceramic|lino|vinyl|epoxy|polished/, 'tile'],
  [/grass|turf|lawn|meadow|moss|leaf|leaves/, 'grass'],
];

export function groundOf(name: string | undefined, wet = 0, snow = 0, indoors = false): Ground {
  const n = String(name ?? '').toLowerCase();
  let g: Ground = indoors ? 'tile' : 'paving';
  for (const [re, k] of WORDS) if (re.test(n)) { g = k; break; }
  if (indoors) return g === 'grass' || g === 'dirt' || g === 'gravel' ? 'tile' : /rubber/.test(n) ? 'carpet' : g;
  if (g === 'water') return g;
  const loose = g === 'grass' || g === 'dirt' || g === 'gravel';
  if (snow > 0.4 && loose) return 'snow';
  if (wet > 0.4 && (g === 'paving' || g === 'tile' || g === 'wood' || g === 'metal')) return 'wet';
  return g;
}

export const indoorsOf = (ctx: Ctx) => !!(ctx.services.interiors?.inside || ctx.services.homes?.current);

export function groundAt(ctx: Ctx, name: string | undefined, p: V3): Ground {
  const S = ctx.services, inside = S.interiors?.inside;
  if (inside) {
    const room: InteriorRoom | null = inside.room, given = room?.floorMaterial || (room?.finish && (inside.interior as InteriorLayout | undefined)?.finishes?.[room.finish]?.floor);
    return groundOf(given && (!name || name === 'floor_tile') ? given : name, 0, 0, true);
  }
  if (S.homes?.current) return groundOf(name, 0, 0, true);
  const under = underfoot(S, name, p.x, p.y, p.z);
  let wet = S.env?.wetness || 0, snow = S.env?.snow || 0;
  if ((wet > 0.4 || snow > 0.4) && S.env?.sheltered?.(p.x, p.y + 0.5, p.z)) wet = snow = 0;
  return groundOf(S.homes?.footing?.(p.x, p.y, p.z, under) ?? under, wet, snow);
}

export function stuffOf(kind: string | undefined, id?: string): Stuff {
  const k = (kind ?? '').toLowerCase(), n = (k === 'prop' || k === 'asset' || k === 'furniture') && id ? `${k} ${id.toLowerCase()}` : k;
  if (k === 'vehicle') return 'car';
  if (/build|landmark|wall|planter|brick|stone|statue/.test(n)) return 'wall';
  if (/street_sign|street_light/.test(n)) return 'post';
  if (/tree|trunk/.test(n)) return 'tree';
  if (/hedge|shrub|bush/.test(n)) return 'hedge';
  if (/sofa|couch|bed\b|armchair|cushion/.test(n)) return 'soft';
  if (/wood|bench|picnic|pallet|table|desk|shelf|counter|porch|notice|utility_pole|door/.test(n)) return 'wood';
  if (/fence|chain|rail|guard|gate|rack/.test(n)) return 'fence';
  if (/cone|plastic|cooler|chair/.test(n)) return 'plastic';
  if (/bin|dumpster|mailbox|cabinet|shelter|kiosk|newsbox|transformer|condenser|locker|vending|pump|shed/.test(n)) return 'hollow';
  if (/lamp|light|pole|signal|sign|bollard|hydrant|post|meter/.test(n)) return 'post';
  return 'wall';
}

export function stuffAhead(ctx: Ctx, from: V3, dx: number, dz: number, reach: number): Stuff {
  const l = Math.hypot(dx, dz), ph = ctx.physics;
  if (!(l > 1e-3) || !ph?.raycast) return 'wall';
  for (const up of [0, 0.35, -0.15]) {
    const hit = ph.raycast({ x: from.x, y: from.y + up, z: from.z }, { x: dx / l, y: 0, z: dz / l }, reach, GROUP.static | GROUP.prop | GROUP.vehicle);
    if (hit) return stuffOf(hit.tag?.kind, typeof hit.tag?.id === 'string' ? hit.tag.id : undefined);
  }
  return 'wall';
}

export function knockOf(s: Stuff, k: number): Cue {
  switch (s) {
    case 'wall': return k > 0.6 ? ['hit_masonry', 0.25 + k * 0.35, 1.15] : ['nudge_stone', 0.6 + k * 0.8, 1.05];
    case 'car': return k > 0.65 ? ['crash_body', 0.3 + k * 0.4, 1] : ['nudge_bumper', 0.7 + k * 0.8, 0.95];
    case 'wood': return ['impact_wood', 0.35 + k * 0.6, 0.95];
    case 'tree': return ['nudge_trunk', 0.7 + k * 0.9, 1.1];
    case 'hedge': return ['nudge_brush', 0.9 + k, 1.05];
    case 'fence': return ['rail_shake', 0.8 + k, 0.95];
    case 'post': return ['impact_metal', 0.2 + k * 0.35, 0.9];
    case 'hollow': return ['nudge_box', 0.7 + k * 0.9, 1];
    case 'plastic': return ['impact_plastic', 0.4 + k * 0.6, 0.95];
    case 'soft': return ['touchdown_soft', 0.6 + k * 0.6, 1];
    default: { const never: never = s; return never; }
  }
}
