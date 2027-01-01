import type * as THREE from 'three/webgpu';

export type DecalKind =
  | 'leak' | 'leak_drip' | 'leak_base'
  | 'stain' | 'stain_oil' | 'stain_dirt' | 'stain_moss' | 'scuff'
  | 'crack' | 'crack_web' | 'crack_seal' | 'broken_slab' | 'pothole' | 'patch'
  | 'manhole' | 'drain' | 'hatch'
  | 'crosswalk' | 'lane_line' | 'lane_line_double' | 'lane_arrow' | 'bike_symbol'
  | 'tyre' | 'tyre_curve' | 'tyre_mud' | 'tyre_wear'
  | 'gum'
  | 'poster' | 'poster_cluster' | 'poster_remnant';

export type DecalVec = { x: number; y: number; z: number } | readonly [number, number, number];
export type DecalAnchor = 'center' | 'top' | 'bottom';

export interface DecalInfo {
  readonly id: string;
  readonly kind: string;
  readonly tags: readonly string[];
  readonly size: readonly [number, number];
  readonly surface: 'ground' | 'wall' | 'any';
  readonly blend: 'multiply' | 'cover';
  readonly anchor: DecalAnchor;
  readonly suits: readonly string[];
  readonly axis?: 'u' | 'v';
  readonly wallHeight?: number;
  readonly relief?: number;
  readonly color: string;
  readonly uv: readonly [number, number, number, number];
}

interface DecalOpts {
  size?: number | readonly [number, number];
  scale?: number;
  anchor?: DecalAnchor;
  opacity?: number;
  tint?: THREE.ColorRepresentation;
  flip?: boolean;
  seed?: number;
  on?: string;
  layer?: number;
  range?: number;
}

export interface DecalPlacement extends DecalOpts {
  kind: DecalKind | (string & {});
  at: DecalVec;
  normal?: DecalVec;
  up?: DecalVec;
  rotation?: number;
  indoor?: boolean;
  depth?: number;
}

export interface GroundDecalOpts extends DecalOpts {
  yaw?: number;
  y?: number;
  height?: (x: number, z: number) => number;
  fit?: boolean;
  indoor?: boolean;
}

export interface TrackOpts {
  gauge?: number;
  width?: number;
  opacity?: number;
  tint?: THREE.ColorRepresentation;
  y?: number;
  height?: (x: number, z: number) => number;
}

export interface DecalGroup {
  readonly count: number;
  visible: boolean;
  add(p: DecalPlacement): DecalInfo | null;
  ground(kind: DecalPlacement['kind'], x: number, z: number, o?: GroundDecalOpts): DecalInfo | null;
  track(kind: DecalPlacement['kind'], path: readonly (readonly [number, number])[], o?: TrackOpts): number;
  scatter(kind: DecalPlacement['kind'], x: number, z: number, radius: number, count: number, o?: GroundDecalOpts & { where?: (x: number, z: number) => boolean }): number;
  cast(kind: DecalPlacement['kind'], from: DecalVec, dir: DecalVec, maxDist?: number, o?: Omit<DecalPlacement, 'kind' | 'at' | 'normal'>): DecalInfo | null;
  clear(): void;
}

export interface DecalAtlas {
  readonly map: THREE.Texture;
  readonly surface: THREE.Texture | null;
  readonly resolution: number;
}

export interface DecalStats {
  placed: number;
  drawn: number;
  drawCalls: number;
  resolution: number;
  bytes: number;
}

export interface DecalsService {
  readonly available: boolean;
  list(filter?: DecalPlacement['kind']): readonly DecalInfo[];
  pick(kind: DecalPlacement['kind'], seed?: number): DecalInfo | null;
  group(attach?: { onDispose(fn: () => void): void }): DecalGroup;
  atlas(): Promise<DecalAtlas | null>;
  stats(): DecalStats;
}

declare module '../../core/types.ts' {
  interface Services { decals: DecalsService; }
}
