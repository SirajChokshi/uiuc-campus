import type { Polygon, WorldData } from '../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash } from '../../core/geo.ts';
import { C, type RGB } from './effects.ts';

export interface Surface {
  kind: 'hard' | 'turf' | 'soft' | 'water' | 'snow';
  dust: number;
  color: RGB;
  bits?: RGB;
}

const HARD: Surface = { kind: 'hard', dust: 0, color: C.concrete };
const TURF: Surface = { kind: 'turf', dust: 0, color: C.concrete };
const WATER: Surface = { kind: 'water', dust: 0, color: C.water };
const SNOW: Surface = { kind: 'snow', dust: 0.6, color: C.snow };
const DIRT: Surface = { kind: 'soft', dust: 1, color: C.dust, bits: [0.12, 0.08, 0.05] };
const GRAVEL: Surface = { kind: 'soft', dust: 0.8, color: [0.45, 0.42, 0.37], bits: [0.3, 0.28, 0.25] };
const SAND: Surface = { kind: 'soft', dust: 0.9, color: C.sand, bits: [0.5, 0.4, 0.25] };
const GRASS: Surface = { kind: 'soft', dust: 0.5, color: C.grassDust, bits: [0.1, 0.16, 0.04] };
const MULCH: Surface = { kind: 'soft', dust: 0.4, color: [0.3, 0.22, 0.15], bits: [0.15, 0.08, 0.04] };

const TABLE = new Map<string, Surface>(Object.entries({
  grass: GRASS, dirt: DIRT, ground: DIRT, earth: DIRT, soil: DIRT, mud: DIRT, gravel: GRAVEL, unpaved: GRAVEL,
  sand: SAND, mulch: MULCH, woodchips: MULCH, bark: MULCH, water: WATER, snow: SNOW, artificial_turf: TURF,
}));

export const classify = (key: string | undefined): Surface => TABLE.get(key ?? '') ?? HARD;

export class Turf {
  private hash = new SpatialHash<Polygon>(128);
  constructor(data: WorldData) {
    for (const a of data.areas ?? [])
      if (a.tags?.surface === 'artificial_turf' && a.polygon?.[0]?.length >= 3) this.hash.insert(a.polygon, boundsOf(a.polygon[0]));
  }
  refine(s: Surface, x: number, z: number) {
    return s === GRASS && this.hash.query(x, z).some((p) => inPolygon(p, x, z)) ? TURF : s;
  }
}
