import type { Building } from '../../core/data.ts';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface TreeInfo {
  id: string;
  x: number; y: number; z: number;
  species: string;
  name: string;
  evergreen: boolean;
  height: number;
  radius: number;
  trunk: number;
  source: 'data' | 'survey' | 'inferred';
}

export interface NatureStats {
  trees: number;
  bySource: Record<TreeInfo['source'], number>;
  drawn: [number, number, number];
  plants: number;
  grass: number;
  colliders: number;
  squirrels: number;
  birds: number;
  drawCalls: number;
  triangles: number;
  streamed?: { models: number; coarse: number; fine: number; loading: number };
  closeups?: { models: string[]; mb: number; loading: number };
  assets: string[];
}

export interface PlantSpot { readonly x: number; readonly z: number; readonly yaw: number; readonly sx: number; readonly sy: number; readonly sz: number }

export interface Shrub { readonly x: number; readonly y: number; readonly z: number; readonly r: number; readonly h: number }

export interface NatureService {
  shrubsAround?(x: number, z: number): readonly Shrub[];
  keepLawnOff?(spots: (x: number, z: number, r: number) => readonly PlantSpot[], owner?: string, changed?: readonly (readonly [number, number])[]): void;
  clearGround?(taken: (x: number, z: number, r: number) => readonly PlantSpot[]): void;
  bedsOf?(b: Building): readonly PlantSpot[];
  plantingOf?(b: Building): { beds: readonly PlantSpot[]; open(beds: readonly PlantSpot[]): void };
  shrubsNear?(x: number, z: number, r: number): readonly PlantSpot[];
  readonly season: Season;
  readonly treeCount: number;
  treesNear(x: number, z: number, r: number): TreeInfo[];
  canopyAt(x: number, z: number): number;
  startle(x: number, z: number, r?: number): void;
  stats(): NatureStats;
  inspect?(): object;
}

declare module '../../core/types.ts' {
  interface Services { nature: NatureService; }
}
