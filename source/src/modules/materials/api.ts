import type * as THREE from 'three/webgpu';
import type { SurfaceFamily, SurfaceInfo, SurfaceOpts, SurfacePixels, SurfacePixelsOpts, SurfaceQuery, SurfaceSet, SurfaceStreamStats } from './surface-api.ts';
import type { Weathering } from './weathering.ts';

export type * from './surface-api.ts';
export type * from './weathering.ts';

export const MATERIAL_KEYS = [
  'asphalt', 'concrete', 'sidewalk', 'pavers', 'gravel', 'dirt', 'grass', 'mulch', 'sand', 'water', 'snow',
  'brick_red', 'brick_brown', 'brick_tan', 'limestone', 'sandstone', 'granite', 'stucco', 'siding', 'metal_panel', 'terracotta',
  'glass', 'glass_dark', 'roof_slate', 'roof_shingle', 'roof_membrane', 'roof_metal', 'roof_copper',
  'wood', 'bark', 'steel', 'paint', 'fabric',
  'floor_wood', 'floor_tile', 'floor_carpet', 'floor_terrazzo', 'wall_paint', 'ceiling_tile',
] as const;
export type MaterialKey = (typeof MATERIAL_KEYS)[number];

export interface MaterialOpts {
  color?: THREE.ColorRepresentation;
  vertexColors?: boolean;
  weather?: boolean;
  opacity?: number;
  variant?: number | string;
  raw?: boolean;
  relief?: 'none' | 'parallax' | 'displace';
}

export interface MaterialInfo {
  key: MaterialKey;
  tileSize: [number, number];
  color: THREE.Color;
  roughness: number;
  metalness: number;
  asset?: string;
}

export interface BuildingMaterial extends MaterialInfo {
  asset: string;
  name: string;
  aliases: readonly string[];
  buildings: readonly string[];
  indoor: boolean;
  placement?: 'floor' | 'wall' | 'ceiling' | 'roof';
  tintable: boolean;
  tags: readonly string[];
}

export interface MaterialLookup {
  get(key: MaterialKey | string, opts?: MaterialOpts): THREE.MeshStandardNodeMaterial;
  clone(key: MaterialKey | string, opts?: MaterialOpts): THREE.MeshStandardNodeMaterial;
  resolve(key: string): MaterialKey | undefined;
  info(key: MaterialKey | string): MaterialInfo;
}

export interface MaterialsService extends MaterialLookup {
  weathering?: Weathering;
  buildingMaterials(id?: string): readonly BuildingMaterial[];
  forBuilding(id: string): Promise<BuildingScope>;
  uploaded?(): Promise<void> | undefined;


  surfaces(which?: MaterialKey | string | { family: SurfaceFamily } | { facade: true }): readonly SurfaceInfo[];
  matchSurface(key: MaterialKey | string, query?: SurfaceQuery): SurfaceInfo;
  surface(key: MaterialKey | string, opts?: SurfaceOpts): SurfaceSet;
  surfacePixels(key: MaterialKey | string, opts?: SurfacePixelsOpts): Promise<SurfacePixels>;
  settle(): Promise<void>;
  streamStats(): SurfaceStreamStats;
}

export interface BuildingScope extends MaterialLookup {
  readonly own: readonly BuildingMaterial[];
  find(key: string): BuildingMaterial | undefined;
  release(): void;
}

declare module '../../core/types.ts' {
  interface Services { materials: MaterialsService; }
}
