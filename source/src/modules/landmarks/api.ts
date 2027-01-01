import type { Entrance, XZ } from '../../core/data.ts';
import type { RAPIER } from '../../core/physics.ts';

export interface LandmarkInfo {
  key: string;
  name: string;
  buildingId: string | null;
  at: XZ;
  radius: number;
  lod: number;
  triangles: number;
  hidden: boolean;
  ownsStorefronts?: string[] | true;
}

export interface LandmarksService {
  readonly list: readonly LandmarkInfo[];
  readonly detail?: readonly unknown[];
  get(keyOrBuildingId: string): LandmarkInfo | undefined;
  setCovered?(keyOrBuildingId: string, covered: boolean): void;
  origin?(keyOrBuildingId: string): [number, number, number] | undefined;
  buildings?(keyOrBuildingId: string): readonly string[];
  replaceCollider?(keyOrBuildingId: string, collider: RAPIER.Collider): void;
  lendLamps?(keyOrBuildingId: string, on: boolean): void;
  fitEntrances?(list: Entrance[], collider: RAPIER.Collider, baseY: number): Entrance[];
  raiseOn?(list: Entrance[], collider: RAPIER.Collider): void;
}

declare module '../../core/types.ts' {
  interface Services { landmarks: LandmarksService; }
}
