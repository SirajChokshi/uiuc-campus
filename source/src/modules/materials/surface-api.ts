import type * as THREE from 'three/webgpu';
import type { MaterialKey, MaterialOpts } from './api.ts';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

export type SurfaceFamily = 'brick' | 'stone' | 'concrete' | 'paving' | 'ground' | 'plaster' | 'cladding' | 'roof' | 'wood' | 'bark' | 'metal' | 'cloth' | 'floor' | 'other';

export type SurfaceStructure = 'loose' | 'courses' | 'grid' | 'fixed';

export interface SurfaceInfo {
  id: string;
  title: string;
  group: string;
  key: MaterialKey;
  family: SurfaceFamily;
  variant: number;
  asset?: string;
  scanned: boolean;
  tileSize: readonly [number, number];
  color: THREE.Color;
  roughness: number;
  metalness: number;
  depth: number;
  meanHeight: number;
  structure: SurfaceStructure;
  units?: { cols: number; rows: number; phase: readonly [number, number] };
  maxResolution: number;
  tintable: boolean;
  indoor: boolean;
  placement?: 'ground' | 'floor' | 'wall' | 'ceiling' | 'roof';
  tags: readonly string[];
}

export interface FacadeOf { id: string; kind?: string; style?: string; yearBuilt?: number; levels?: number }

export interface SurfaceQuery {
  building?: FacadeOf;
  family?: boolean;
  color?: THREE.ColorRepresentation;
  tags?: readonly string[];
  structure?: SurfaceStructure;
  seed?: string | number;
}

export interface SurfaceOpts extends SurfaceQuery {
  variant?: number | string;
  raw?: boolean;
  minResolution?: number;
  maxResolution?: number;
  priority?: number;
}

export interface SurfaceMaps<T> {
  map: T;
  normalMap: T;
  ormMap: T;
}

export interface SampleOpts {
  grad?: [V2, V2];
  level?: F | number;
  scale?: F | number;
}

export interface SurfaceSample {
  albedo: V3;
  normal: V3;
  ao: F;
  roughness: F;
  metalness: F;
  height: F;
  offset: F;
}

export interface DisplaceOpts {
  uv?: V2;
  scale?: F | number;
  spacing?: number;
  fade?: readonly [number, number] | null;
}

export interface ParallaxOpts {
  scale?: number;
  steps?: number;
  fade?: readonly [number, number];
}

export interface SurfaceMaterialOpts extends Omit<MaterialOpts, 'variant' | 'raw' | 'relief'> {
  relief?: 'none' | 'parallax' | 'displace';
  uv?: V2;
  spacing?: number;
}

export interface SurfaceSet {
  readonly info: SurfaceInfo;
  readonly raw: boolean;
  readonly resolution: number;
  readonly nodes: Readonly<SurfaceMaps<THREE.TextureNode>>;
  readonly textures: Readonly<SurfaceMaps<THREE.Texture>>;
  sample(uv?: V2, opts?: SampleOpts): SurfaceSample;
  heightAt(u: number, v: number): number;
  offset(opts?: DisplaceOpts): F;
  displacement(opts?: DisplaceOpts): V3;
  parallax(uv?: V2, opts?: ParallaxOpts): V2;
  recolor(albedo: V3, color: V3 | THREE.ColorRepresentation): V3;
  material(opts?: SurfaceMaterialOpts): THREE.MeshStandardNodeMaterial;
  setDistance(metres: number | null): void;
  load(resolution?: number): Promise<this>;
  onChange(fn: (set: SurfaceSet) => void): () => void;
  release(): void;
}

export interface SurfacePixelsOpts extends SurfaceOpts {
  resolution?: number;
  exact?: boolean;
  strict?: boolean;
}

export interface SurfacePixels {
  info: SurfaceInfo;
  size: number;
  ormSize: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  orm: Uint8Array;
  height: Uint8Array;
  color: THREE.Color;
  roughness: number;
  metalness: number;
}

export interface SurfaceStreamStats {
  budget: number;
  used: number;
  minResolution: number;
  maxResolution: number;
  pending: number;
  resident: { id: string; raw: boolean; resolution: number; bytes: number; distance: number }[];
  near?: { id: string; resolution: number; want: number; distance: number; state: 'ready' | 'loading' | 'failed' }[];
}
