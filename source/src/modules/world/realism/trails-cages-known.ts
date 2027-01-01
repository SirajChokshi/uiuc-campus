import type { XZ } from '../../../core/data.ts';
import type { Known } from '../grounds.ts';

export type Floor = 'clay' | 'turf' | 'dark' | 'blue';
export interface Lane {
  floor: [Floor, number][];
  plates: number[];
}
export interface CageSite {
  building: string;
  back: number; front: number;
  sides: [number, number][];
  lanes: Lane[];
}

export const CAGES: CageSite[] = [
  {
    building: 'osm:way/856838423', back: 1096.9, front: 1117.2,
    sides: [[-263.3, -262.9], [-257.9, -257.7], [-252.5, -252.5], [-241.6, -245]],
    lanes: [
      { floor: [['clay', 1]], plates: [0.5] },
      { floor: [['clay', 1]], plates: [0.5] },
      { floor: [['dark', 0.2], ['turf', 0.8], ['dark', 1]], plates: [0.3, 0.7] },
    ],
  },
  {
    building: 'osm:way/856838421', back: 1079.3, front: 1096.2,
    sides: [[141.8, 141.8], [146, 146], [151.2, 151.2]],
    lanes: [
      { floor: [['clay', 0.27], ['turf', 1]], plates: [0.5] },
      { floor: [['blue', 0.36], ['clay', 0.73], ['turf', 1]], plates: [0.3, 0.7] },
    ],
  },
];

export const CAGE_GROUNDS: Known[] = [
  { building: 'osm:way/856838423', at: [-265, 1125.3], ground: [
    { surface: 'sidewalk', border: 0, polygon: [[-281, 1123.2], [-245.6, 1122.9], [-246.4, 1127.5], [-281, 1127.8]] },
  ] },
];
